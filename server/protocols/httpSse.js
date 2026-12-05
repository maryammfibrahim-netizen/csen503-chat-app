// =====================================================================
// httpSse.js - PROTOCOL B: HTTP requests + Server-Sent Events (SSE).
// Owner: marco waseem Person 3 (application-layer protocols)
//
// Idea: like posting letters + listening to a radio.
//   SENDING   = a normal HTTP request for every message:
//               POST /sse/send   body: { clientMsgId, chatType, targetId, body, sentAt }
//               reply: { type: "ack", clientMsgId, message }  (or { type: "error", error })
//   RECEIVING = one long HTTP response that never ends (the "radio"):
//               GET /sse/stream?token=...&since=41
//               The server writes text events into it whenever something happens:
//
//                 id: 42
//                 event: message
//                 data: {"type":"message","message":{...}}
//                 (empty line = end of one event)
//
// Differences from Protocol A (WebSocket):
//   - two channels (requests up, stream down) instead of one two-way channel
//   - every sent message carries full HTTP headers (hundreds of bytes)
//     instead of a 2-6 byte WebSocket frame header
//   - SSE is plain text, one-way, and the browser reconnects it by itself.
//     Each message event has an "id:" line, so on reconnect the browser
//     can tell the server the last id it got (Last-Event-ID header).
//
// Dead connections: the server sends a "ping" event every 3 s and the phone
// answers with POST /sse/pong. No answer for 8 s => connection is dead =>
// we close it and remove it from the active list.
// =====================================================================
const auth = require('../auth/auth');
const connections = require('../core/connections');
const chatService = require('../core/chatService');
const metrics = require('../metrics/metrics');

const PROTOCOL = 'http-sse';
const PING_MS = 3000;
const DEAD_AFTER_MS = 8000;

const streams = new Map(); // connection id -> connection (only SSE ones)

// Rough size of an HTTP request (request line + headers + body), for metrics.
function requestBytes(req) {
  let size = `${req.method} ${req.url} HTTP/1.1\r\n`.length + 2;
  for (let i = 0; i < req.rawHeaders.length; i += 2) {
    size += req.rawHeaders[i].length + req.rawHeaders[i + 1].length + 4;
  }
  return size + Number(req.headers['content-length'] || 0);
}

// Formats one SSE event. JSON never contains a real newline (it writes \n
// as the two characters \ and n), so one "data:" line is always enough.
function formatEvent(data) {
  const id = data.type === 'message' ? `id: ${data.message.id}\n` : '';
  return `${id}event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`;
}

// Sends a JSON reply to a POST and counts the bytes.
function reply(res, status, data) {
  const text = JSON.stringify(data);
  metrics.recordOut(PROTOCOL, Buffer.byteLength(text) + 150); // ~150 bytes of response headers
  res.status(status).json(data);
}

function mount(app) {
  // ---------------- the "radio": one long-lived stream per phone ----------------
  app.get('/sse/stream', auth.requireAuth, (req, res) => {
    metrics.recordIn(PROTOCOL, requestBytes(req));
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    req.socket.setNoDelay(true); // send small events immediately
    req.socket.setTimeout(0);    // never time out this long request

    const conn = {
      userId: req.user.id,
      username: req.user.username,
      protocol: PROTOCOL,
      lastSeen: Date.now(),
      send(data) {
        if (res.writableEnded || res.destroyed) throw new Error('stream is closed');
        const text = formatEvent(data);
        res.write(text);
        metrics.recordOut(PROTOCOL, Buffer.byteLength(text));
      },
      close() {
        res.end();
        connections.remove(conn);
        streams.delete(conn.id);
      },
    };

    // 1) Register FIRST, so no new message can slip by between steps 2 and 3.
    connections.add(conn);
    streams.set(conn.id, conn);

    // 2) Tell the phone its connection id (needed for pongs) and the reconnect delay.
    res.write('retry: 2000\n\n');
    conn.send({ type: 'hello', connId: conn.id });

    // 3) Send everything it missed. Browser auto-reconnects send the
    //    Last-Event-ID header; our own reconnects send ?since=.
    const since = req.headers['last-event-id'] || req.query.since || 0;
    for (const message of chatService.getMessagesSince(req.user.id, since)) {
      conn.send({ type: 'message', message });
    }
    // A message that arrives during step 3 may be sent twice; the phone
    // ignores message ids it already has, so the user never sees a duplicate.

    req.on('close', () => {
      connections.remove(conn);
      streams.delete(conn.id);
    });
  });

  // ---------------- sending a message: one HTTP request each ----------------
  app.post('/sse/send', auth.requireAuth, (req, res) => {
    metrics.recordIn(PROTOCOL, requestBytes(req));
    const data = req.body || {};
    try {
      const { message } = chatService.sendMessage(req.user, data);
      reply(res, 200, { type: 'ack', clientMsgId: data.clientMsgId, message });
    } catch (err) {
      reply(res, 400, { type: 'error', clientMsgId: data.clientMsgId, error: err.message });
    }
  });

  // ---------------- heartbeat answer from the phone ----------------
  app.post('/sse/pong', auth.requireAuth, (req, res) => {
    metrics.recordIn(PROTOCOL, requestBytes(req));
    const conn = streams.get(Number(req.body && req.body.connId));
    if (!conn || conn.userId !== req.user.id) return reply(res, 404, { error: 'Unknown connection' });
    conn.lastSeen = Date.now();
    metrics.recordRtt(PROTOCOL, Date.now() - Number(req.body.t));
    reply(res, 200, { ok: true });
  });

  // Every 3 s: ping every stream.
  setInterval(() => {
    for (const conn of streams.values()) {
      try {
        conn.send({ type: 'ping', t: Date.now(), connId: conn.id });
      } catch {
        conn.close();
      }
    }
  }, PING_MS);

  // Every second: close the streams that stopped answering pings.
  setInterval(() => {
    const now = Date.now();
    for (const conn of streams.values()) {
      if (now - conn.lastSeen > DEAD_AFTER_MS) conn.close();
    }
  }, 1000);
}

module.exports = { mount };
