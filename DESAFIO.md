# Desafio Técnico — Front-end

## Canal de Networking do Evento

Bem-vindo(a)! Leia tudo antes de começar — o **README que você vai escrever conta tanto quanto o código**.

---

## 1. Contexto

Organizamos um evento de tecnologia com milhares de participantes. Dentro do app do evento existe um **canal de networking**: a pessoa se cadastra, entra no canal e passa a receber mensagens de outros participantes em tempo real.

O ponto central do produto é este: **a lista de contatos não vem pronta**. Ela nasce das mensagens que chegam. Cada participante que te manda uma mensagem vira um contato na sua lista, e a partir daí vocês conversam.

Você vai construir o front-end desse canal. O back-end já existe — entregamos um mock server de WebSocket junto com este desafio.

---

## 2. Stack obrigatória

| Item | Requisito |
|---|---|
| Framework | **Vue 3** com Composition API e `<script setup>` |
| Build | **Vite** |
| Gerenciamento de estado | Pinia |
| Rotas | Vue Router |
| Estilo | Livre — CSS puro, SCSS, Tailwind |
| Testes | Livre (sugerimos Vitest + Vue Test Utils) |
| TypeScript | Opcional |
| Gerenciador de pacotes | Livre (npm, pnpm, yarn, bun) |

**Não use** bibliotecas prontas de chat (Stream Chat, SendBird, Chatscope e similares) nem wrappers de WebSocket que resolvam reconexão por você (`reconnecting-websocket`, `socket.io-client`). A forma como você lida com o transporte é justamente o que queremos avaliar. Bibliotecas de UI, utilitários de data e ícones são bem-vindos.

---

## 3. O mock server

Está na pasta `mock_server/`. Ele não precisa ser alterado.

```bash
cd mock_server
npm install
npm start                     # ws://localhost:8080
PORT=9000 npm start           # outra porta
CHAOS=false npm start         # desliga as quedas de conexão propositais
```

O servidor simula 12 participantes do evento que te mandam mensagens sozinhos, respondem quando você escreve, digitam antes de responder, ficam online e offline, e ocasionalmente causam problemas — porque a rede real também causa.

**Comportamentos propositais que você precisa tratar:**

| Comportamento | O que acontece |
|---|---|
| Handshake obrigatório | Se você não enviar `auth` em até 10s, o servidor fecha a conexão (código `4001`) |
| Heartbeat | Se você não enviar `ping` a cada 45s, a conexão cai (código `4002`) |
| Modo caos | A cada 70–140s o servidor derruba a conexão com o código `1012`. O app deve se reconectar sozinho, sem intervenção do usuário |
| Falha de envio | ~10% das mensagens enviadas retornam `message:error` em vez de `message:ack` |
| Rajadas | A cada ~75s chegam de 6 a 12 mensagens em menos de 2 segundos |
| Nome inválido | Nome com menos de 3 caracteres → conexão fechada com `4003` |
| Erro de cadastro | Cadastre-se com o nome exatamente `erro` para receber um `auth:error` e testar a tela de falha |

---

## 4. Protocolo WebSocket

Todo evento — nos dois sentidos — é um JSON no formato:

```json
{ "type": "nome:do:evento", "payload": { }, "ts": "2026-08-25T18:00:00.000Z" }
```

### 4.1 Cliente → Servidor

**`auth`** — primeiro evento após abrir a conexão.
```json
{ "type": "auth", "payload": {
    "name": "Maria Silva",
    "role": "Front-end Engineer",
    "company": "Acme",
    "interests": ["vue", "design systems"]
}}
```

**`message:send`** — envio de mensagem. O `clientMessageId` é gerado por você e é o que amarra a mensagem otimista ao `ack`.
```json
{ "type": "message:send", "payload": {
    "clientMessageId": "9f1c...", "to": "p-02", "text": "Oi! Tudo bem?"
}}
```

**`message:read`** — marca a conversa como lida.
```json
{ "type": "message:read", "payload": { "contactId": "p-02" } }
```

**`typing`** — sinaliza que você está digitando.
```json
{ "type": "typing", "payload": { "to": "p-02", "isTyping": true } }
```

**`ping`** — heartbeat. Envie a cada ~30s.
```json
{ "type": "ping", "payload": {} }
```

### 4.2 Servidor → Cliente

| Evento | Payload | Significado |
|---|---|---|
| `auth:ok` | `{ user, event, serverTime }` | Cadastro aceito, sessão iniciada |
| `auth:error` | `{ code, message }` | Cadastro recusado |
| `message:new` | `{ id, from: { id, name, role, company, avatarColor }, to, text, sentAt }` | Mensagem recebida de um participante |
| `message:ack` | `{ clientMessageId, id, status: "sent", sentAt }` | Sua mensagem foi aceita pelo servidor |
| `message:error` | `{ clientMessageId, code, message }` | Sua mensagem falhou — precisa permitir reenvio |
| `message:status` | `{ id, status: "delivered" \| "read" }` | Evolução do status da mensagem enviada |
| `message:read:ok` | `{ contactId, readAt }` | Confirmação de leitura |
| `typing` | `{ from, isTyping }` | Participante está digitando |
| `presence` | `{ userId, status: "online" \| "offline", lastSeenAt }` | Mudança de presença |
| `pong` | `{ serverTime }` | Resposta ao `ping` |
| `error` | `{ code, message }` | Erro genérico |

> **Atenção:** o servidor **não** envia histórico nem lista de participantes ao conectar. A lista de contatos e as conversas são construídas a partir do que chega durante a sessão — e precisam sobreviver a um refresh da página.

---

## 5. Requisitos funcionais

### 5.1 Cadastro no evento
- Formulário com nome (obrigatório, mín. 3 caracteres), empresa, cargo e interesses.
- Validação no cliente antes de conectar.
- Estados visuais de carregando, sucesso e erro (incluindo `auth:error` vindo do servidor).
- Ao recarregar a página com uma sessão válida, o usuário volta direto para o canal — não refaz o cadastro.

### 5.2 Lista de contatos
- Contém **apenas** participantes que trocaram mensagens com você.
- Ordenada pela mensagem mais recente, no topo.
- Cada item mostra: nome, empresa/cargo, prévia da última mensagem, horário relativo (`agora`, `há 3 min`, `14:32`), contador de não lidas e indicador de presença.
- Busca por nome ou empresa.
- Estado vazio bem resolvido — é a primeira tela que a pessoa vê ao entrar.
- O contador de não lidas zera ao abrir a conversa.

### 5.3 Conversa
- Histórico da sessão com bolhas diferenciando enviado e recebido.
- Auto-scroll para a última mensagem, **exceto** quando o usuário rolou para cima lendo o histórico — nesse caso, mostre um botão de "novas mensagens".
- Indicador de status da mensagem enviada: enviando → enviado → entregue → lido, e **falhou** com ação de reenviar.
- Envio otimista: a mensagem aparece na tela antes do `ack`.
- Indicador de "está digitando".
- Envio com `Enter`, quebra de linha com `Shift+Enter`.

### 5.4 Conexão
- Indicador visível do estado: conectando, online, reconectando, offline.
- **Reconexão automática com backoff exponencial** e teto de tentativas, respeitando `navigator.onLine`.
- Mensagens escritas enquanto offline entram em fila e são enviadas ao reconectar.
- Heartbeat implementado.

### 5.5 Persistência
- Sessão, contatos e mensagens sobrevivem ao refresh.
- Botão de sair do canal que limpa tudo.

### 5.6 Interface

> **Referência visual:** `design/canal-networking.svg` (abra no navegador ou importe no Figma via `File → Import`). A prancha traz as 5 telas, todos os estados de mensagem e conexão, a anatomia do item da lista e os tokens sugeridos.
>
> **Não é um pedido de cópia pixel a pixel.** Trocar paleta, tipografia ou layout é permitido — desde que todos os estados representados continuem existindo e o README explique a decisão. O que avaliamos é hierarquia, densidade de informação e cobertura de estados, não semelhança com o mockup.

- Responsivo: no mobile, lista e conversa são telas separadas; no desktop, layout dividido.
- Acessibilidade básica: navegação por teclado, foco visível, `aria-live` para mensagens que chegam, contraste adequado.

### 5.7 Testes
Não queremos cobertura total. Queremos ver **o que você escolhe testar**. No mínimo:
- Um teste da camada de WebSocket (reconexão, fila offline ou reconciliação de `ack`) com o transporte mockado.
- Um teste da lógica de ordenação/não lidas da lista de contatos.
- Um teste de componente relevante.

---

## 6. Diferenciais

Não são obrigatórios. Escolha um ou dois que você faça bem em vez de tocar em todos superficialmente.

- TypeScript em modo estrito, com os eventos do protocolo tipados.
- Camada de transporte abstraída atrás de uma interface, permitindo trocar WebSocket por um fake nos testes.
- Virtualização da lista de mensagens ou de contatos.
- Testes E2E (Playwright/Cypress) com servidor WebSocket falso.
- Notificações do navegador para mensagens novas com a aba em segundo plano, e contador no `title`.
- Tema claro/escuro respeitando `prefers-color-scheme`.
- Docker Compose subindo app + mock server.

---

## 7. O que você precisa entregar

1. **Repositório Git público** (GitHub/GitLab).
2. **README.md** contendo:
   - Como rodar (app + mock server), em passos que funcionem numa máquina limpa.
   - **Decisões de arquitetura**: como você organizou o projeto e por quê.
   - Como você tratou reconexão, fila offline e reconciliação de mensagens otimistas.
   - O que você faria diferente com mais tempo.
   - Bugs conhecidos, se houver.
3. Instruções de teste (`npm test`) funcionando.

---

## 8. Prazo e expectativa de esforço

- **Prazo:** 7 dias corridos a partir do recebimento.
- **Esforço esperado:** 8 a 12 horas. Não queremos tomar seu fim de semana inteiro.
- **Profundidade importa mais que quantidade.** Preferimos 70% dos requisitos bem feitos, testados e explicados a 100% frágil e sem README.
- Se algo não couber no tempo, escreva isso no README junto com a abordagem que você tomaria.
- Precisa de mais alguns dias? Só avisar — combinamos sem problema.

---

## 9. Critérios de avaliação

| Peso | Critério | O que olhamos |
|---:|---|---|
| 25% | **Arquitetura** | Separação entre transporte, estado e UI. Composables com responsabilidade clara. Facilidade de estender o app. |
| 20% | **Qualidade do código** | Legibilidade, nomes, consistência, ausência de repetição desnecessária, tratamento de erro. |
| 20% | **Requisitos** | O que foi entregue de fato e funciona. |
| 15% | **Robustez do tempo real** | Reconexão, heartbeat, fila offline, mensagens duplicadas, reconciliação de otimista, comportamento durante rajadas. |
| 10% | **UX e responsividade** | Estados de carregamento, vazio e erro. Comportamento no mobile. Acessibilidade. |
| 10% | **Testes e documentação** | Escolha do que testar e clareza do README. |


---

## 10. Regras

- Pode usar IA como ferramenta, do mesmo jeito que usaria no trabalho.
- Não copie um projeto pronto de chat e adapte.
- Dúvidas sobre o enunciado: mande um e-mail. Perguntar não desconta nada; entregar interpretando errado, sim.

---

## 11. O que acontece depois

1. Avaliamos o código e retornamos com feedback — independentemente do resultado.
2. Se avançar, marcamos uma conversa com RH.

Boa sorte!
