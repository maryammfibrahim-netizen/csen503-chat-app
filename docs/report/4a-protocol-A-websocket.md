## 4. Application layer — two protocols
**Common message object** (JSON): `id` (server, increasing), `senderId`, `senderName`, `chatType` (`direct`|`group`), `targetId` (user or group id), `body`, `clientMsgId` (random id chosen by the phone), `sentAt` (phone time), `createdAt` (server time).

**Protocol A — WebSocket + custom JSON protocol** (`server/protocols/websocket.js`, `ws://host:3000/ws?token=…`)
- One frame = one JSON object ⇒ messages are never merged or split (WebSocket frames carry their own length).
- Phone → server: `send {clientMsgId, chatType, targetId, body, sentAt}`, `sync {sinceId}`, `ping {t}`.
- Server → phone: `ack {clientMsgId, message}`, `message {message}`, `sync {messages[]}`, `pong`, `error {clientMsgId?, error}`, `event {name}`.
- Rules: the phone sends `sync` with its last id on every (re)connect; a `send` is not done until its `ack` arrives.
