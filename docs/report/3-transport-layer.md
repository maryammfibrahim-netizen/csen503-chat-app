## 3. Transport layer
- Both protocols use **TCP** (reliable, ordered byte stream). Protocol A keeps one long TCP connection; Protocol B keeps one long TCP connection for the SSE stream and makes short HTTP requests for sending.
- **Many clients at once:** Node's event loop handles every socket without blocking; a silent phone never delays others.
- **Dead connections** (airplane mode gives no TCP close): WebSocket: the page sends a JSON `ping` every 4 s; a socket that sends nothing for 8 s is terminated (detected within about 8–9 s, same rule as SSE). Built-in ping frames are not trusted for this because iOS answers them even for a closed or frozen page; they are only used to measure round-trip time. SSE server sends a ping event every 3 s; the phone answers `POST /sse/pong`; streams silent for 8 s are closed. The active-connection count drops accordingly, and other phones are unaffected.
- `TCP_NODELAY` on SSE sockets so small events are sent immediately.

**Reliable delivery (same rules for both protocols)**
- *No loss:* the phone keeps every unconfirmed message in an **outbox** (also in `localStorage`) and re-sends it every 3 s and on reconnect. The server writes to SQLite **before** acknowledging. Receivers ask for `everything after lastSeenId` on reconnect.
- *No duplication:* `UNIQUE(sender_id, client_msg_id)` in the database ignores re-sent copies; each phone ignores message ids it has already shown.
- *Offline sync:* the phone reconnects as soon as the browser reports `online` (or its heartbeat times out) and immediately syncs, so missed messages appear without a refresh.
