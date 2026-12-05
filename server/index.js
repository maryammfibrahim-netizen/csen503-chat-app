// =====================================================================
// index.js - starts the server.   Owner: Maryam Fouad (network + interface)
//
// Run with:  npm start
// The laptop becomes the server. It:
//   1. serves the chat web page (folder client/) to the phones
//   2. offers the account and group routes (/api/...)
//   3. runs BOTH messaging protocols at the same time:
//        Protocol A: WebSocket       at ws://<laptop-ip>:3000/ws
//        Protocol B: HTTP + SSE      at http://<laptop-ip>:3000/sse/...
//   4. shows live metrics at http://<laptop-ip>:3000/metrics.html
// =====================================================================
// "npm run start:bench" starts a SEPARATE test server (port 3001, its own
// database file), so the fake benchmark users never show up in the real chat.
// This must run before the database file is opened (the require()s below).
if (process.argv.includes('--bench')) {
  const path = require('path');
  process.env.DB_PATH = path.join(__dirname, '..', 'data', 'bench.db');
  process.env.PORT = '3001';
}

const http = require('http');
const os = require('os');
const path = require('path');
const express = require('express');
const qrcode = require('qrcode-terminal');

const accountRoutes = require('./routes/accountRoutes');
const groupRoutes = require('./routes/groupRoutes');
const websocketProtocol = require('./protocols/websocket');
const httpSseProtocol = require('./protocols/httpSse');
const metrics = require('./metrics/metrics');

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.json({ limit: '64kb' }));
app.use(express.static(path.join(__dirname, '..', 'client')));

app.use('/api', accountRoutes);
app.use('/api/groups', groupRoutes);
metrics.mountRoutes(app);
httpSseProtocol.mount(app);

// Bad JSON in a request body -> 400 instead of a crash.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: err.message || 'Server error' });
});

const server = http.createServer(app);
websocketProtocol.attach(server);

// One broken phone must never stop the server: log unexpected errors and keep running.
process.on('uncaughtException', (err) => console.error('[server] unexpected error:', err));
process.on('unhandledRejection', (err) => console.error('[server] unexpected error:', err));

// ---------------------------------------------------------------------
// Which address should the phones use?
// A laptop can have several network adapters: the real Wi-Fi card, plus
// "virtual" ones made by programs like WSL, Hyper-V, Docker or VirtualBox.
// Phones can only reach the REAL one (the Wi-Fi/hotspot the laptop joined),
// so we skip the virtual ones and print exactly ONE address and ONE QR code.
// ---------------------------------------------------------------------
const VIRTUAL_ADAPTER = /vethernet|wsl|hyper-v|virtualbox|vbox|vmware|docker|loopback|tailscale|zerotier|utun|bridge|vnic/i;
const WIFI_ADAPTER = /wi-?fi|wlan|wireless|^en0$/i;

/** Picks the one address phones should use, e.g. 192.168.1.5. */
function phoneAddress() {
  // Escape hatch, only if the automatic choice is ever wrong:  npm start -- --ip=192.168.1.5
  const forced = process.argv.find((a) => a.startsWith('--ip='));
  if (forced) return forced.slice(5);

  const candidates = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      if (VIRTUAL_ADAPTER.test(name)) continue;
      candidates.push({ name, address: a.address });
    }
  }
  // Prefer the Wi-Fi card (on demo day the laptop joins the phone hotspot by Wi-Fi).
  const wifi = candidates.find((c) => WIFI_ADAPTER.test(c.name));
  return (wifi || candidates[0] || { address: 'localhost' }).address;
}

// 0.0.0.0 = accept connections from other devices, not only from this laptop.
server.listen(PORT, '0.0.0.0', () => {
  const ip = phoneAddress();
  const phoneUrl = `http://${ip}:${PORT}`;
  console.log(`\nChat server running on port ${PORT}`);
  console.log(`  Phones (scan the QR code or type):  ${phoneUrl}`);
  console.log(`  Metrics (open on this laptop):      http://localhost:${PORT}/metrics.html`);
  if (!process.env.NO_QR) {
    console.log(`\nQR code for ${phoneUrl}  (scan with the phone camera):`);
    qrcode.generate(phoneUrl, { small: true });
  }
});

module.exports = server;
