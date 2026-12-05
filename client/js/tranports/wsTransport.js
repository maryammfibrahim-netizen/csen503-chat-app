// =====================================================================
// wsTransport.js - PROTOCOL A on the phone: WebSocket.   Owner: marco waseem Person 3 (application-layer protocols)
//
// Opens ONE two-way connection to the server and keeps it alive.
// It does not decide anything about retries or duplicates; it only moves
// data and reports what happened to messenger.js through "handlers":
//   onStatus('online' | 'offline'), onMessage(message), onSync(messages),
//   onAck(clientMsgId, message), onError(clientMsgId, errorText), onEvent(name)
//
// Detecting a dead connection (airplane mode): a socket that silently died
// does not always report "closed". So every 4 s we send { type: "ping" };
// the server answers "pong". If we hear NOTHING for 9 s, we treat the
// connection as dead and open a new one. When the new one opens we ask
// for everything we missed: { type: "sync", sinceId: <last id we have> }.
// =====================================================================

const PING_EVERY_MS = 4000;
const DEAD_AFTER_MS = 9000;

export class WsTransport {
  constructor(token, handlers) {
    this.name = 'websocket';
    this.token = token;
    this.h = handlers;
    this.ws = null;
    this.stopped = false;
    this.retryDelay = 500;
  }

  /** getSinceId: a function that returns the highest message id we already have. */
  connect(getSinceId) {
    this.getSinceId = getSinceId;
    this.stopped = false;
    this.open();
  }

  open() {
    clearTimeout(this.reconnectTimer);
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${scheme}://${location.host}/ws?token=${encodeURIComponent(this.token)}`);
    this.ws = ws;

    ws.onopen = () => {
      this.retryDelay = 500;
      this.lastHeard = Date.now();
      ws.send(JSON.stringify({ type: 'sync', sinceId: this.getSinceId() })); // catch up first
      this.startHeartbeat();
      this.h.onStatus('online');
    };

    ws.onmessage = (event) => {
      this.lastHeard = Date.now();
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      switch (data.type) {
        case 'message': return this.h.onMessage(data.message);
        case 'sync':    return this.h.onSync(data.messages);
        case 'ack':     return this.h.onAck(data.clientMsgId, data.message);
        case 'error':   return this.h.onError(data.clientMsgId, data.error);
        case 'event':   return this.h.onEvent(data.name);
        case 'pong':    return; // lastHeard was already updated
      }
    };

    ws.onclose = () => this.handleDrop(ws);
    ws.onerror = () => {}; // onclose always follows; handled there
  }

  startHeartbeat() {
    clearInterval(this.heartbeat);
    this.heartbeat = setInterval(() => {
      if (Date.now() - this.lastHeard > DEAD_AFTER_MS) return this.reconnectNow();
      if (this.isOpen()) this.ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
    }, PING_EVERY_MS);
  }

  /** The connection dropped: report it and try again a bit later (0.5 s, 1 s, 2 s ... max 5 s). */
  handleDrop(ws) {
    if (ws !== this.ws) return; // an old socket we already replaced
    clearInterval(this.heartbeat);
    this.ws = null;
    this.h.onStatus('offline');
    if (this.stopped) return;
    this.reconnectTimer = setTimeout(() => this.open(), this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, 5000);
  }

  /** Throw away the current socket (maybe half-dead) and open a fresh one right now. */
  reconnectNow() {
    if (this.stopped) return;
    const old = this.ws;
    this.ws = null;
    clearInterval(this.heartbeat);
    if (old) {
      old.onclose = old.onmessage = old.onopen = null;
      try { old.close(); } catch {}
      this.h.onStatus('offline');
    }
    this.retryDelay = 500;
    this.open();
  }

  isOpen() {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  /** Send one chat message. Returns false if we are not connected (messenger will retry later). */
  send(payload) {
    if (!this.isOpen()) return false;
    this.ws.send(JSON.stringify({ type: 'send', ...payload }));
    return true;
  }

  close() {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    clearInterval(this.heartbeat);
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }
}
