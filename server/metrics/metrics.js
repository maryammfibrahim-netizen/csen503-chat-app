// =====================================================================
// metrics.js - live statistics for monitoring and debugging.
// Owner: Maryam Fouad (network + interface)
//
// The protocol files call the record...() functions every time data goes
// in or out. Every second, snapshot() turns those numbers into rates
// (per second) and the metrics page shows them without reloading.
//
// Metrics shown:
//   - active connections (total and per protocol) and who is connected
//   - messages per second
//   - bytes per second in and out (per protocol)
//   - average round-trip time (RTT) per protocol: how long a tiny "ping"
//     takes to go server -> phone -> server. Measured with the server's own
//     clock only, so phone clocks being a bit wrong does not matter.
// =====================================================================
const connections = require('../core/connections');

const WINDOW_MS = 5000; // rates are averaged over the last 5 seconds
const RTT_SAMPLES = 20; // average of the last 20 pings per protocol

const startedAt = Date.now();
const totals = { messages: 0, bytesIn: 0, bytesOut: 0 };
const recent = []; // [{ t, kind: 'msg' | 'in' | 'out', protocol, bytes }]
const rtt = { websocket: [], 'http-sse': [] };

function pushRecent(entry) {
  recent.push(entry);
  const cutoff = Date.now() - WINDOW_MS;
  while (recent.length && recent[0].t < cutoff) recent.shift();
}

function recordMessage() {
  totals.messages++;
  pushRecent({ t: Date.now(), kind: 'msg' });
}

function recordIn(protocol, bytes) {
  totals.bytesIn += bytes;
  pushRecent({ t: Date.now(), kind: 'in', protocol, bytes });
}

function recordOut(protocol, bytes) {
  totals.bytesOut += bytes;
  pushRecent({ t: Date.now(), kind: 'out', protocol, bytes });
}

function recordRtt(protocol, ms) {
  const list = rtt[protocol];
  if (!list || !Number.isFinite(ms) || ms < 0) return;
  list.push(ms);
  if (list.length > RTT_SAMPLES) list.shift();
}

const avg = (arr) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);

function snapshot() {
  const cutoff = Date.now() - WINDOW_MS;
  const win = recent.filter((e) => e.t >= cutoff);
  const seconds = WINDOW_MS / 1000;
  const sum = (kind, protocol) =>
    win.filter((e) => e.kind === kind && (!protocol || e.protocol === protocol)).reduce((a, e) => a + e.bytes, 0);

  return {
    time: Date.now(),
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    connections: connections.snapshot(),
    messagesPerSecond: Math.round((win.filter((e) => e.kind === 'msg').length / seconds) * 10) / 10,
    bytesInPerSecond: Math.round(sum('in') / seconds),
    bytesOutPerSecond: Math.round(sum('out') / seconds),
    perProtocol: {
      websocket: {
        bytesInPerSecond: Math.round(sum('in', 'websocket') / seconds),
        bytesOutPerSecond: Math.round(sum('out', 'websocket') / seconds),
        avgRttMs: avg(rtt.websocket),
      },
      'http-sse': {
        bytesInPerSecond: Math.round(sum('in', 'http-sse') / seconds),
        bytesOutPerSecond: Math.round(sum('out', 'http-sse') / seconds),
        avgRttMs: avg(rtt['http-sse']),
      },
    },
    totals: { ...totals },
  };
}

/** Adds GET /api/metrics (one snapshot) and GET /metrics/stream (live, every second). */
function mountRoutes(app) {
  app.get('/api/metrics', (req, res) => res.json(snapshot()));

  app.get('/metrics/stream', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    const send = () => res.write(`data: ${JSON.stringify(snapshot())}\n\n`);
    send();
    const timer = setInterval(send, 1000);
    req.on('close', () => clearInterval(timer));
  });
}

module.exports = { recordMessage, recordIn, recordOut, recordRtt, snapshot, mountRoutes };
