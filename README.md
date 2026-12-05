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
