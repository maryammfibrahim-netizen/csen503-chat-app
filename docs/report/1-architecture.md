# Real-Time Client-Server Messaging — Design Document (CSEN 503)

## 1. Architecture
- **Server:** one laptop running Node.js (`server/`). **Clients:** phones open a mobile web page served by the same laptop (`client/`); no app install.
- Both messaging protocols run **at the same time** and call the same core (`core/chatService.js`), so storage, routing and reliability rules are written once.
- **Live metrics** (`/metrics.html`, pushed every second over SSE): active connections per protocol, messages/s, bytes/s in and out, average ping round-trip per protocol (server clock only).
- Message path: phone → protocol adapter → `chatService.sendMessage()` → saved in SQLite → pushed to every online recipient → confirmation (ack) to the sender.
