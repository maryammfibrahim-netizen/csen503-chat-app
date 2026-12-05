// =====================================================================
// websocket.js - PROTOCOL A: our JSON message protocol over WebSocket.
// Owner: marco waseem person 3 
//
// Idea: like a phone call. The phone opens ONE connection to
// ws://<laptop>:3000/ws?token=... and keeps it open. Either side can send a
// message at any moment. Each message is one WebSocket "frame" containing
// one JSON object, so messages never get merged or split.
//
// Messages the PHONE sends (client -> server):
//   { "type": "send", "clientMsgId": "...", "chatType": "direct"|"group",
//     "targetId": 5, "body": "hello", "sentAt": 1733222400000 }
//   { "type": "sync", "sinceId": 41 }        "give me everything after id 41"
//   { "type": "ping", "t": 1733222400000 }   "are you still there?"
//
// Messages the SERVER sends (server -> client):
//   { "type": "ack",     "clientMsgId": "...", "message": {...} }  "saved it"
//   { "type": "message", "message": {...} }                         new message
//   { "type": "sync",    "messages": [ {...}, ... ] }               missed ones
//   { "type": "pong",    "t": ... }                                 "still here"
//   { "type": "error",   "clientMsgId": "..."?, "error": "text" }
//   { "type": "event",   "name": "users_changed" | "groups_changed" }
//
// Dead connections (airplane mode, tab closed): the PAGE sends
// { "type": "ping" } every 4 seconds. If the server hears nothing at all
// from the page for 8 seconds, the phone is gone, so we close the connection
// and remove it from the active list (within about 8-9 seconds), the same
// rule as Protocol B.
// Why not use WebSocket's built-in ping/pong frames for this? On iPhones the
// browser answers those by itself even when the page is closed or frozen,
// so the server would think a closed phone is still there. We still send
// built-in pings, but only to measure round-trip time for the metrics page.
// =====================================================================
const { WebSocketServer, WebSocket } = require('ws');
const auth = require('../auth/auth');
const connections = require('../core/connections');
const chatService = require('../core/chatService');
const metrics = require('../metrics/metrics');

const PROTOCOL = 'websocket';
const CHECK_EVERY_MS = 1000;  // how often we look for silent connections
const SILENT_LIMIT_MS = 8000; // nothing from the page for this long = gone
const RTT_PING_MS = 4000;     // how often we measure round-trip time

// Size of a WebSocket frame header (used only to count bytes for metrics).
// Phone -> server frames also carry a 4-byte "mask".
function frameBytes(payloadBytes, fromClient) {
  const header = payloadBytes < 126 ? 2 : payloadBytes < 65536 ? 4 : 10;
  return payloadBytes + header + (fromClient ? 4 : 0);
}

function attach(httpServer) {
  const wss = new WebSocketServer({ noServer: true });

  // A WebSocket starts as a normal HTTP request asking to "upgrade".
  // We only accept it on /ws and only with a valid token.
  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/ws') return socket.destroy();
    const user = auth.userFromToken(auth.tokenFromRequest(req));
    if (!user) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      return socket.destroy();
    }
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, user));
  });

  // Heartbeat: find and close dead connections.
  const timer = setInterval(() => {
    const now = Date.now();
    for (const ws of wss.clients) {
      if (now - ws.lastHeard > SILENT_LIMIT_MS) {
        ws.terminate(); // triggers 'close' below, which removes it from the list
        continue;
      }
      if (!ws.pingSentAt || now - ws.pingSentAt >= RTT_PING_MS) {
        ws.pingSentAt = now;
        ws.ping(); // only for the round-trip time on the metrics page
      }
    }
  }, CHECK_EVERY_MS);
  wss.on('close', () => clearInterval(timer));
  return wss;
}

function onConnection(ws, user) {
  ws.lastHeard = Date.now(); // last time the PAGE itself sent us something
  ws.on('pong', () => {
    if (ws.pingSentAt) metrics.recordRtt(PROTOCOL, Date.now() - ws.pingSentAt);
  });

  const conn = {
    userId: user.id,
    username: user.username,
    protocol: PROTOCOL,
    send(data) {
      if (ws.readyState !== WebSocket.OPEN) throw new Error('socket is not open');
      const text = JSON.stringify(data);
      ws.send(text);
      metrics.recordOut(PROTOCOL, frameBytes(Buffer.byteLength(text), false));
    },
    close() {
      ws.terminate();
    },
  };
  connections.add(conn);

  ws.on('message', (raw) => {
    ws.lastHeard = Date.now();
    metrics.recordIn(PROTOCOL, frameBytes(raw.length, true));
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      return safeSend(conn, { type: 'error', error: 'Invalid JSON' });
    }
    handle(conn, user, msg);
  });

  // 'close' fires for a normal close (tab closed) AND after terminate().
  // Removing the connection here means one broken phone never affects others.
  ws.on('close', () => connections.remove(conn));
  ws.on('error', (err) => console.warn(`[websocket] ${user.username}: ${err.message}`));
}

function handle(conn, user, msg) {
  switch (msg && msg.type) {
    case 'send': {
      try {
        const { message } = chatService.sendMessage(user, msg);
        safeSend(conn, { type: 'ack', clientMsgId: msg.clientMsgId, message });
      } catch (err) {
        safeSend(conn, { type: 'error', clientMsgId: msg.clientMsgId, error: err.message });
      }
      break;
    }
    case 'sync':
      safeSend(conn, { type: 'sync', messages: chatService.getMessagesSince(user.id, msg.sinceId) });
      break;
    case 'ping':
      safeSend(conn, { type: 'pong', t: msg.t });
      break;
    default:
      safeSend(conn, { type: 'error', error: `Unknown message type: ${msg && msg.type}` });
  }
}

// Sending can fail if the socket died a moment ago; that must never crash the server.
function safeSend(conn, data) {
  try {
    conn.send(data);
  } catch (err) {
    console.warn(`[websocket] could not reply to ${conn.username}: ${err.message}`);
  }
}

module.exports = { attach };
