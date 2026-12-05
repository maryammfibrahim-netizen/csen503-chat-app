// =====================================================================
// bench/lib/clients.js - fake phones for the performance tests.
// Owner: Adham Abdelrahman Person 2 
//
// The benchmark scripts create many fake users that talk to the real
// server exactly like the phones do (same protocols, same message format).
// All fake phones run on ONE computer, so they share one clock: the time
// "sent on A" and "received on B" can be compared directly to get latency.
// =====================================================================
const WebSocket = require('ws');

/** Reads an option like --protocol=http-sse from the command line. */
function arg(name, fallback) {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : fallback;
}

// The benchmark server (npm run start:bench) listens on port 3001.
// To test over real Wi-Fi from a second laptop: --server=http://<server-ip>:3001
const BASE = arg('server', 'http://localhost:3001');

/** Small random id, like the phone's clientMsgId. */
function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

async function post(path, body, token) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.status);
  return data;
}

/** Registers a throw-away user and returns { token, user }. */
async function makeUser(prefix = 'bench') {
  const name = `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
  return post('/api/register', { username: name, password: 'benchpass' });
}

async function makeGroup(token, name, memberIds) {
  return (await post('/api/groups', { name, memberIds }, token)).group;
}

/**
 * A fake phone. protocol: 'websocket' or 'http-sse'.
 * onMessage(message) is called for every chat message received.
 */
class FakePhone {
  constructor(session, protocol) {
    this.session = session;
    this.protocol = protocol;
    this.onMessage = () => {};
  }

  async connect() {
    if (this.protocol === 'websocket') return this.connectWs();
    return this.connectSse();
  }

  connectWs() {
    return new Promise((resolve, reject) => {
      const url = `${BASE.replace('http', 'ws')}/ws?token=${this.session.token}`;
      this.ws = new WebSocket(url);
      this.ws.on('open', () => {
        // Like the real page: a small "ping" every 4 s, so the server knows we are alive.
        this.pinger = setInterval(() => this.ws.send(JSON.stringify({ type: 'ping', t: Date.now() })), 4000);
        resolve();
      });
      this.ws.on('error', reject);
      this.ws.on('message', (raw) => {
        const data = JSON.parse(raw.toString());
        if (data.type === 'message') this.onMessage(data.message);
        if (data.type === 'sync') data.messages.forEach((m) => this.onMessage(m));
      });
    });
  }

  async connectSse() {
    this.abort = new AbortController();
    const res = await fetch(`${BASE}/sse/stream?token=${this.session.token}&since=999999999`, {
      signal: this.abort.signal,
    });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let resolveHello;
    const hello = new Promise((r) => (resolveHello = r));
    (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let end;
          while ((end = buffer.indexOf('\n\n')) !== -1) {
            const block = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const line = block.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            const data = JSON.parse(line.slice(6));
            if (data.type === 'hello') resolveHello();
            if (data.type === 'message') this.onMessage(data.message);
            if (data.type === 'ping') {
              post('/sse/pong', { connId: data.connId, t: data.t }, this.session.token).catch(() => {});
            }
          }
        }
      } catch {
        /* stream closed */
      }
    })();
    await hello;
  }

  /** Sends a message; resolves when the server confirms it. */
  send(chatType, targetId, body) {
    const payload = { clientMsgId: newId(), chatType, targetId, body, sentAt: Date.now() };
    if (this.protocol === 'http-sse') return post('/sse/send', payload, this.session.token);
    return new Promise((resolve) => {
      const onAck = (raw) => {
        const data = JSON.parse(raw.toString());
        if (data.type === 'ack' && data.clientMsgId === payload.clientMsgId) {
          this.ws.off('message', onAck);
          resolve(data);
        }
      };
      this.ws.on('message', onAck);
      this.ws.send(JSON.stringify({ type: 'send', ...payload }));
    });
  }

  close() {
    clearInterval(this.pinger);
    if (this.ws) this.ws.close();
    if (this.abort) this.abort.abort();
  }
}

async function getMetrics() {
  return (await fetch(`${BASE}/api/metrics`)).json();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Basic statistics of a list of numbers (milliseconds). */
function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const pick = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const r = (x) => Math.round(x * 100) / 100;
  return { n: values.length, avg: r(avg), median: r(pick(0.5)), p95: r(pick(0.95)), min: r(sorted[0]), max: r(sorted[sorted.length - 1]) };
}

/** Prints a markdown table you can paste straight into the report. */
function printTable(title, headers, rows) {
  console.log(`\n### ${title}\n`);
  console.log(`| ${headers.join(' | ')} |`);
  console.log(`|${headers.map(() => '---').join('|')}|`);
  for (const row of rows) console.log(`| ${row.join(' | ')} |`);
}

module.exports = { arg, BASE, makeUser, makeGroup, FakePhone, getMetrics, sleep, stats, printTable };
