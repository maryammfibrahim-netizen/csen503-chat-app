# Real-Time Chat — CSEN 503 Project

A WhatsApp-style chat for a local network. **One laptop is the server**; every phone opens the chat in its **browser** (nothing to install). Messages travel over **two application-layer protocols that run at the same time**:

- **Protocol A: WebSocket** with our own JSON message format (one two-way connection)
- **Protocol B: HTTP + Server-Sent Events** (HTTP POST to send, an SSE stream to receive)

Additional features: **registration + persistent storage** and **group chat**. Live server metrics are at `/metrics.html`.

Design document: [`docs/design.pdf`](docs/design.pdf) (written section by section in [`docs/report/`](docs/report/)).

## How to run

**You need:** [Node.js LTS](https://nodejs.org) (version 22.13 or newer; the database is built into Node) on the laptop, and the laptop and phones on the **same hotspot**.

```bash
npm install     # once: downloads the libraries
npm start       # starts the server on port 3000
```

1. The terminal prints ONE phone address (e.g. `http://192.168.43.12:3000`) and ONE QR code. Virtual network adapters (WSL, Hyper-V, Docker, VirtualBox) are skipped automatically.
2. Each phone scans the QR code (or types the address), then registers and logs in.
3. Open `http://localhost:3000/metrics.html` on the laptop to see live metrics.
4. Pick the protocol on each phone with the **WebSocket / HTTP + SSE** menu at the top. Phones on different protocols can chat with each other.

**If a phone cannot connect:**
- Allow Node.js through the laptop firewall (Windows asks the first time: tick **Private networks**).
- Some hotspots block devices from reaching each other ("client isolation"). Use a phone hotspot or the laptop's own hotspot.
- Phones and laptop must be on the same Wi-Fi/hotspot. Turn off mobile data on the phones so they stay on it.
- If the printed address is ever wrong, choose it yourself: `npm start -- --ip=192.168.x.x`.

## Performance tests

```bash
npm run start:bench        # terminal 1: a separate test server (port 3001, separate database)
npm run bench              # terminal 2: runs all three tests and prints tables
```

Single tests: `npm run bench:protocols`, `npm run bench:scale`, `npm run bench:groups`.
Options: `npm run bench:scale -- --protocol=http-sse`, `npm run bench:protocols -- --server=http://<ip>:3001` (run from a second laptop to measure over Wi-Fi).

## Folder layout

```
server/                  runs on the laptop
  index.js               starts everything
  db/                    SQLite database: schema.sql (tables), db.js (opens the file)
  auth/                  registration, login, password hashing, tokens
  core/                  chatService.js (store + deliver), connections.js (who is online), groups.js
  protocols/             websocket.js (Protocol A), httpSse.js (Protocol B)
  routes/                HTTP routes for accounts and groups
  metrics/               live statistics
client/                  the web page the phones open
  index.html, styles.css
  js/app.js              main file: login, chats, buttons
  js/ui.js               drawing on the screen
  js/messenger.js        reliable delivery: outbox, retries, no duplicates
  js/transports/         wsTransport.js (Protocol A), sseTransport.js (Protocol B)
  metrics.html           live metrics page
bench/                   performance tests (fake phones)
docs/                    design document (report/ = one file per section)
```

## Team

The work is split the same way as the grading rubric:

| Member | Rubric section | Part of the system |
|---|---|---|
| Maryam Fouad (Person 1) | Network/link layer + interface | Connecting phones, many clients at once, closed sockets, live metrics, phone interface |
| Adham Abdelrahman (Person 2) | Transport layer (reliable delivery) | Two-way messaging, offline sync, no loss, no duplication |
| Marco Waseem (Person 3) | Application layer | Protocol A (WebSocket) and Protocol B (HTTP + SSE), message format and encapsulation |
| Dina Elessawy (Person 4) | Additional features | Registration + persistent storage, group chat |
