**Protocol B — HTTP + Server-Sent Events** (`server/protocols/httpSse.js`)
- Send: `POST /sse/send` with the same JSON fields; the HTTP response (200 `ack` / 400 `error`) is the confirmation.
- Receive: `GET /sse/stream?token=…&since=<id>` returns `text/event-stream`. Each event is `id: <msg id>`, `event: <type>`, `data: <json>`, blank line. Types: `hello {connId}`, `message`, `event`, `ping`.
- Rules: on connect the server sends everything after `since` (or the `Last-Event-ID` header the browser sends on auto-reconnect).
