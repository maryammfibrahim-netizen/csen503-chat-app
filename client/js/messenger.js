// =====================================================================
// messenger.js - reliable delivery on the phone.   Owner: Adham Abdelrahaman Person 2
//
// Sits between the screen (ui.js) and the protocol (wsTransport.js or
// sseTransport.js). This is where "no message loss" and "no message
// duplication" are guaranteed on the phone side:
//
//  NO LOSS (sending):
//   - Every message gets a clientMsgId BEFORE it is sent and is put in the
//     OUTBOX (also saved in localStorage, so it survives closing the page).
//   - It leaves the outbox only when the server confirms it (ack).
//   - Every 3 s, and right after reconnecting, everything still in the
//     outbox is sent again.
//  NO LOSS (receiving):
//   - We remember the highest message id we have (lastSeenId). After every
//     reconnect we ask the server for everything after it.
//  NO DUPLICATES:
//   - A re-sent message has the same clientMsgId, so the server stores it
//     only once (UNIQUE rule in the database).
//   - We remember every message id we have shown (seenIds) and ignore any
//     message that arrives a second time.
// =====================================================================
import { WsTransport } from './transports/wsTransport.js';
import { SseTransport } from './transports/sseTransport.js';

const RESEND_AFTER_MS = 3000;

/** A unique id for a message. (crypto.randomUUID only works on https, so we make our own.) */
function newClientMsgId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
}

export class Messenger {
  /**
   * session: { token, user }
   * callbacks: onMessage(message), onPendingChange(), onStatus(status), onEvent(name), onSendError(text)
   */
  constructor(session, callbacks) {
    this.session = session;
    this.cb = callbacks;
    this.seenIds = new Set();
    this.lastSeenId = 0;
    this.outboxKey = `chat.outbox.${session.user.id}`;
    this.outbox = this.loadOutbox(); // clientMsgId -> { payload, lastTry }
    this.transport = null;

    // Phone came back from airplane mode / Wi-Fi returned: reconnect immediately.
    window.addEventListener('online', () => this.transport && this.transport.reconnectNow());
    // Phone screen turned back on / app brought back: make sure we are connected.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.transport && !this.transport.isOpen()) {
        this.transport.reconnectNow();
      }
    });

    this.resendTimer = setInterval(() => this.flushOutbox(false), 1000);
  }

  /** protocolName: 'websocket' or 'http-sse'. Can be called again to switch protocol. */
  start(protocolName) {
    if (this.transport) this.transport.close();
    const handlers = {
      onStatus: (status) => {
        this.cb.onStatus(status, protocolName);
        if (status === 'online') this.flushOutbox(true);
      },
      onMessage: (m) => this.receive(m),
      onSync: (list) => list.forEach((m) => this.receive(m)),
      onAck: (clientMsgId, message) => {
        this.removeFromOutbox(clientMsgId);
        this.receive(message);
      },
      onError: (clientMsgId, error) => {
        // The server refused the message (e.g. empty, not a group member). Retrying won't help.
        if (clientMsgId) this.removeFromOutbox(clientMsgId);
        this.cb.onSendError(error);
      },
      onEvent: (name) => this.cb.onEvent(name),
    };
    const Transport = protocolName === 'http-sse' ? SseTransport : WsTransport;
    this.transport = new Transport(this.session.token, handlers);
    this.transport.connect(() => this.lastSeenId);
  }

  /** Called by the screen when the user presses Send. */
  send(chatType, targetId, body) {
    const payload = { clientMsgId: newClientMsgId(), chatType, targetId, body, sentAt: Date.now() };
    this.outbox.set(payload.clientMsgId, { payload, lastTry: 0 });
    this.saveOutbox();
    this.cb.onPendingChange();
    this.flushOutbox(true);
  }

  /** Send everything in the outbox that has not been tried in the last 3 s (or all, if force). */
  flushOutbox(force) {
    if (!this.transport || !this.transport.isOpen()) return;
    const now = Date.now();
    for (const entry of this.outbox.values()) {
      if (force || now - entry.lastTry > RESEND_AFTER_MS) {
        if (this.transport.send(entry.payload)) entry.lastTry = now;
      }
    }
  }

  /** Every received message passes through here exactly once per id. */
  receive(message) {
    if (!message || this.seenIds.has(message.id)) return; // duplicate -> ignore
    this.seenIds.add(message.id);
    if (message.id > this.lastSeenId) this.lastSeenId = message.id;
    // If this is our own message coming back, it is confirmed: drop it from the outbox.
    if (message.senderId === this.session.user.id) this.removeFromOutbox(message.clientMsgId);
    this.cb.onMessage(message);
  }

  /** Messages typed but not confirmed yet (the screen shows them as "sending..."). */
  pending() {
    return [...this.outbox.values()].map((e) => e.payload);
  }

  removeFromOutbox(clientMsgId) {
    if (this.outbox.delete(clientMsgId)) {
      this.saveOutbox();
      this.cb.onPendingChange();
    }
  }

  loadOutbox() {
    try {
      const list = JSON.parse(localStorage.getItem(this.outboxKey)) || [];
      return new Map(list.map((payload) => [payload.clientMsgId, { payload, lastTry: 0 }]));
    } catch {
      return new Map();
    }
  }

  saveOutbox() {
    try {
      localStorage.setItem(this.outboxKey, JSON.stringify(this.pending()));
    } catch {
      /* storage full or blocked: the outbox still works in memory */
    }
  }

  stop() {
    clearInterval(this.resendTimer);
    if (this.transport) this.transport.close();
  }
}
