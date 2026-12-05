**How they differ**
- A is **full-duplex on one connection**; B is **two channels**: request/response up, one-way stream down.
- Overhead: A adds a 2–6 byte frame header per message (+4-byte mask from the phone); B sends full HTTP headers (hundreds of bytes) with every message sent.
- B is plain text and reconnects automatically (`retry:`, `Last-Event-ID`); A needs our own heartbeat and reconnect logic.
- Encapsulation for both: `JSON.stringify` escapes quotes, backslashes and newlines, so Arabic, `{}`, `|`, `\n` typed as text and multi-line messages arrive exactly as typed; the page displays them with `textContent` (never run as HTML).
