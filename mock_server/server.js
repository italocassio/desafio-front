/**
 * Mock WebSocket Server — Canal de Networking do Evento
 *
 * Uso:
 *   npm install
 *   npm start                # porta 8080
 *   PORT=9000 npm start
 *   CHAOS=false npm start    # desliga quedas aleatórias de conexão
 *
 * Protocolo completo documentado em DESAFIO.md
 */

import { WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.PORT || 8080);
const CHAOS = process.env.CHAOS !== 'false';
const HEARTBEAT_TIMEOUT_MS = 45_000;

// ---------------------------------------------------------------------------
// Participantes fictícios do evento (os "bots")
// ---------------------------------------------------------------------------

const PARTICIPANTS = [
  { id: 'p-01', name: 'Ana Beatriz Moraes', role: 'Head of Product', company: 'Nuvem Labs', avatarColor: '#E4572E' },
  { id: 'p-02', name: 'Rafael Tanaka', role: 'Staff Engineer', company: 'Fintech Vector', avatarColor: '#17BEBB' },
  { id: 'p-03', name: 'Juliana Prado', role: 'Design Lead', company: 'Estúdio Norte', avatarColor: '#76B041' },
  { id: 'p-04', name: 'Marcos Vinícius Alves', role: 'CTO', company: 'Cargo.io', avatarColor: '#FFC914' },
  { id: 'p-05', name: 'Camila Rezende', role: 'Data Scientist', company: 'Instituto Vega', avatarColor: '#A15EA5' },
  { id: 'p-06', name: 'Diego Fontes', role: 'Recrutador Tech', company: 'TalentBridge', avatarColor: '#2E86AB' },
  { id: 'p-07', name: 'Letícia Barros', role: 'Founder', company: 'Semente Verde', avatarColor: '#D7263D' },
  { id: 'p-08', name: 'Otávio Lima', role: 'Engineering Manager', company: 'Órbita Systems', avatarColor: '#3F784C' },
  { id: 'p-09', name: 'Priscila Nunes', role: 'Product Designer', company: 'Kaleido', avatarColor: '#F46036' },
  { id: 'p-10', name: 'Henrique Salgado', role: 'DevRel', company: 'OpenStack BR', avatarColor: '#5B5F97' },
  { id: 'p-11', name: 'Tatiane Ribeiro', role: 'QA Lead', company: 'Meridiano', avatarColor: '#C05299' },
  { id: 'p-12', name: 'Bruno Carvalho', role: 'Investidor Anjo', company: 'Pilar Ventures', avatarColor: '#0B7A75' },
];

const OPENERS = [
  'Oi! Vi sua badge na fila do credenciamento, você também é da área de front-end?',
  'Olá! Acabei de sair da keynote. O que achou da parte sobre arquitetura orientada a eventos?',
  'Oi, tudo bem? Estamos com uma vaga aberta no time e seu perfil parece encaixar. Posso te contar mais?',
  'E aí! Vamos no coffee break das 15h? Estou juntando um grupo pra trocar ideia sobre design systems.',
  'Oi! Adorei sua pergunta no painel. Tem algum material sobre isso pra compartilhar?',
  'Olá! Trabalho com times remotos e queria saber como vocês lidam com onboarding. Topa trocar uma ideia?',
  'Oi! Somos vizinhos de stand. Passa lá depois pra pegar um adesivo :)',
  'Boa tarde! Estou montando um mapa de contatos do evento, posso te adicionar?',
  'Oi! Você comentou que usa Vue em produção. Migraram do Options API ou já começaram no Composition?',
  'Fala! Tem alguém do seu time por aqui? Queria marcar um papo mais longo amanhã.',
];

const REPLIES = [
  'Boa, faz sentido! Aqui a gente resolveu de um jeito parecido.',
  'Interessante. Consegue me mandar um resumo depois?',
  'Perfeito, vou anotar isso.',
  'Show! Te chamo no LinkedIn pra continuar depois do evento.',
  'Concordo em partes — o trade-off de manutenção me preocupa um pouco.',
  'Nunca tinha pensado por esse ângulo. Vou levar pro meu time.',
  'Combinado! Nos falamos no intervalo então.',
  'Legal, obrigado por compartilhar!',
  'Hmm, e como vocês lidam com reconexão nesse cenário?',
  'Top demais. Bora marcar um café.',
];

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

const now = () => new Date().toISOString();
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

function log(...args) {
  console.log(`[${new Date().toLocaleTimeString('pt-BR')}]`, ...args);
}

// ---------------------------------------------------------------------------
// Servidor
// ---------------------------------------------------------------------------

const wss = new WebSocketServer({ port: PORT });
log(`Servidor de networking ouvindo em ws://localhost:${PORT}`);
log(`Modo caos: ${CHAOS ? 'LIGADO (quedas aleatórias de conexão)' : 'desligado'}`);

wss.on('connection', (socket) => {
  const session = {
    id: randomUUID(),
    user: null,
    timers: new Set(),
    lastPing: Date.now(),
  };

  const send = (type, payload = {}) => {
    if (socket.readyState === socket.OPEN) {
      socket.send(JSON.stringify({ type, payload, ts: now() }));
    }
  };

  const later = (fn, ms) => {
    const t = setTimeout(() => {
      session.timers.delete(t);
      if (socket.readyState === socket.OPEN) fn();
    }, ms);
    session.timers.add(t);
    return t;
  };

  const every = (fn, ms) => {
    const t = setInterval(() => {
      if (socket.readyState !== socket.OPEN) return;
      fn();
    }, ms);
    session.timers.add(t);
    return t;
  };

  const cleanup = () => {
    for (const t of session.timers) {
      clearTimeout(t);
      clearInterval(t);
    }
    session.timers.clear();
  };

  // Autenticação obrigatória em até 10s
  const authDeadline = later(() => {
    if (!session.user) {
      send('error', { code: 'AUTH_TIMEOUT', message: 'Handshake de autenticação não recebido.' });
      socket.close(4001, 'auth timeout');
    }
  }, 10_000);

  log(`Conexão aberta (${session.id.slice(0, 8)})`);

  // -------------------------------------------------------------------------
  // Simulações que rodam após o login
  // -------------------------------------------------------------------------

  function startSimulation() {
    // Mensagem de boas-vindas de um participante aleatório
    later(() => sendIncoming(pick(PARTICIPANTS), pick(OPENERS)), rand(1500, 3500));

    // Fluxo contínuo de mensagens novas
    const scheduleNext = () => {
      later(() => {
        const author = pick(PARTICIPANTS);
        sendTyping(author, true);
        later(() => {
          sendTyping(author, false);
          sendIncoming(author, pick(OPENERS));
        }, rand(1200, 2600));
        scheduleNext();
      }, rand(6000, 16000));
    };
    scheduleNext();

    // Rajada: várias mensagens quase simultâneas (teste de renderização)
    every(() => {
      const burst = rand(6, 12);
      log(`Rajada de ${burst} mensagens`);
      for (let i = 0; i < burst; i++) {
        later(() => sendIncoming(pick(PARTICIPANTS), pick(OPENERS)), i * rand(40, 160));
      }
    }, 75_000);

    // Presença entrando e saindo
    every(() => {
      send('presence', {
        userId: pick(PARTICIPANTS).id,
        status: Math.random() > 0.4 ? 'online' : 'offline',
        lastSeenAt: now(),
      });
    }, 9_000);

    // Heartbeat: derruba quem não mandar ping
    every(() => {
      if (Date.now() - session.lastPing > HEARTBEAT_TIMEOUT_MS) {
        log('Cliente sem heartbeat, encerrando.');
        send('error', { code: 'HEARTBEAT_TIMEOUT', message: 'Nenhum ping recebido.' });
        socket.close(4002, 'heartbeat timeout');
      }
    }, 10_000);

    // Modo caos: derruba a conexão de tempos em tempos
    if (CHAOS) {
      later(() => {
        log('CAOS: derrubando conexão (o cliente deve reconectar sozinho).');
        socket.close(1012, 'service restart');
      }, rand(70_000, 140_000));
    }
  }

  function sendIncoming(author, text) {
    send('message:new', {
      id: randomUUID(),
      from: author,
      to: session.user?.id,
      text,
      sentAt: now(),
    });
  }

  function sendTyping(author, isTyping) {
    send('typing', { from: author.id, isTyping });
  }

  // -------------------------------------------------------------------------
  // Mensagens recebidas do cliente
  // -------------------------------------------------------------------------

  socket.on('message', (raw) => {
    let event;
    try {
      event = JSON.parse(raw.toString());
    } catch {
      return send('error', { code: 'BAD_JSON', message: 'Payload não é um JSON válido.' });
    }

    const { type, payload = {} } = event ?? {};

    switch (type) {
      case 'auth': {
        const name = String(payload.name ?? '').trim();
        if (name.length < 3) {
          send('auth:error', { code: 'INVALID_NAME', message: 'O nome precisa ter ao menos 3 caracteres.' });
          return socket.close(4003, 'invalid name');
        }
        if (name.toLowerCase() === 'erro') {
          // gatilho manual para o candidato testar a tela de erro
          return send('auth:error', { code: 'REJECTED', message: 'Inscrição não encontrada para este evento.' });
        }

        clearTimeout(authDeadline);
        session.user = {
          id: `me-${session.id.slice(0, 8)}`,
          name,
          role: payload.role ?? '',
          company: payload.company ?? '',
          interests: Array.isArray(payload.interests) ? payload.interests : [],
          avatarColor: '#1F2933',
        };

        send('auth:ok', {
          user: session.user,
          event: { id: 'evt-2026', name: 'Encontro Nacional de Tecnologia 2026' },
          serverTime: now(),
        });

        log(`Login: ${session.user.name}`);
        startSimulation();
        break;
      }

      case 'message:send': {
        if (!session.user) {
          return send('error', { code: 'UNAUTHENTICATED', message: 'Autentique-se antes de enviar mensagens.' });
        }

        const { clientMessageId, to, text } = payload;
        if (!clientMessageId || !to || !String(text ?? '').trim()) {
          return send('error', {
            code: 'INVALID_PAYLOAD',
            message: 'clientMessageId, to e text são obrigatórios.',
            clientMessageId,
          });
        }

        // 10% das mensagens falham de propósito — o cliente precisa permitir reenvio
        if (Math.random() < 0.1) {
          return later(() => {
            send('message:error', {
              clientMessageId,
              code: 'DELIVERY_FAILED',
              message: 'Não foi possível entregar a mensagem.',
            });
          }, rand(400, 1200));
        }

        const messageId = randomUUID();
        later(() => {
          send('message:ack', { clientMessageId, id: messageId, status: 'sent', sentAt: now() });
        }, rand(150, 700));

        later(() => send('message:status', { id: messageId, status: 'delivered' }), rand(900, 2000));
        later(() => send('message:status', { id: messageId, status: 'read' }), rand(2500, 6000));

        // O participante responde
        const author = PARTICIPANTS.find((p) => p.id === to);
        if (author) {
          later(() => {
            sendTyping(author, true);
            later(() => {
              sendTyping(author, false);
              sendIncoming(author, pick(REPLIES));
            }, rand(1000, 2500));
          }, rand(1500, 4000));
        }
        break;
      }

      case 'message:read': {
        send('message:read:ok', { contactId: payload.contactId, readAt: now() });
        break;
      }

      case 'typing': {
        // apenas aceito; nada a devolver
        break;
      }

      case 'ping': {
        session.lastPing = Date.now();
        send('pong', { serverTime: now() });
        break;
      }

      default:
        send('error', { code: 'UNKNOWN_TYPE', message: `Evento desconhecido: ${type}` });
    }
  });

  socket.on('close', (code) => {
    cleanup();
    log(`Conexão encerrada (${session.id.slice(0, 8)}) código ${code}`);
  });

  socket.on('error', () => cleanup());
});
