// =====================================================================
// sseTransport.js - PROTOCOL B on the phone: HTTP + Server-Sent Events.
// Owner: marco waseem Person 3 
//
// Receiving: one EventSource (a built-in browser object) keeps a long HTTP
//   response open: GET /sse/stream?token=...&since=<last id>.
//   The server writes events into it: "hello", "message", "event", "ping".
// Sending: a normal HTTP POST /sse/send for every message. The reply to
//   the POST is the confirmation (ack).
// Heartbeat: for every "ping" event we answer POST /sse/pong, so the
//   server knows we are alive. If we hear nothing for 9 s, we close the
//   stream and open a new one with since=<last id we have>, which makes the
//   server send everything we missed.
//
// Same handlers as wsTransport.js, so messenger.js works with both.
// =====================================================================

const DEAD_AFTER_MS = 9000;
const POST_TIMEOUT_MS = 5000;

export class SseTransport {
  constructor(token, handlers) {
    this.name = 'http-sse';
    this.token = token;
    this.h = handlers;
    this.es = null;
    this.connId = null;
    this.online = false;
    this.stopped = false;
  }

  connect(getSinceId) {
    this.getSinceId = getSinceId;
    this.stopped = false;
    this.open();
    // Watchdog: if the stream went silent, it is dead: replace it.
    clearInterval(this.watchdog);
    this.watchdog = setInterval(() => {
      if (this.es && Date.now() - this.lastHeard > DEAD_AFTER_MS) this.reconnectNow();
    }, 2000);
  }

  open() {
    const url = `/sse/stream?token=${encodeURIComponent(this.token)}&since=${this.getSinceId()}`;
    const es = new EventSource(url);
    this.es = es;
    this.lastHeard = Date.now();

    const listen = (name, fn) =>
      es.addEventListener(name, (event) => {
        if (es !== this.es) return; // an old stream we already replaced
        this.lastHeard = Date.now();
        fn(JSON.parse(event.data));
      });

    listen('hello', (data) => {
      this.connId = data.connId;
      this.setOnline(true);
    });
    listen('message', (data) => this.h.onMessage(data.message));
    listen('event', (data) => this.h.onEvent(data.name));
    listen('ping', (data) => this.post('/sse/pong', { connId: data.connId, t: data.t }).catch(() => {}));

    es.onerror = () => {
      if (es !== this.es) return;
      this.setOnline(false);
      // The browser retries by itself, unless the stream is CLOSED for good (e.g. 401).
      if (es.readyState === EventSource.CLOSED && !this.stopped) {
        setTimeout(() => this.reconnectNow(), 2000);
      }
    };
  }

  setOnline(value) {
    if (this.online === value) return;
    this.online = value;
    this.h.onStatus(value ? 'online' : 'offline');
  }

  reconnectNow() {
    if (this.stopped) return;
    if (this.es) this.es.close();
    this.es = null;
    this.setOnline(false);
    this.open();
  }

  isOpen() {
    return this.online;
  }

  /** POST JSON with a timeout (a request sent in airplane mode could otherwise hang). */
  async post(url, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), POST_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}` },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      return { status: res.status, data: await res.json() };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Send one chat message as an HTTP POST. Returns false if offline (messenger retries later). */
  send(payload) {
    if (!this.online) return false;
    this.post('/sse/send', payload)
      .then(({ status, data }) => {
        if (status === 200) this.h.onAck(data.clientMsgId, data.message);
        else if (status === 400) this.h.onError(data.clientMsgId, data.error);
        // other statuses: keep it in the outbox, it will be retried
      })
      .catch(() => {
        /* network problem: the message stays in the outbox and is retried */
      });
    return true;
  }

  close() {
    this.stopped = true;
    clearInterval(this.watchdog);
    if (this.es) this.es.close();
    this.es = null;
    this.online = false;
  }
}
