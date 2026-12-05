// =====================================================================
// connections.js - the list of phones that are connected RIGHT NOW.
// Owner: Maryam Fouad (network + interface)
//
// Both protocols (WebSocket and HTTP+SSE) register every open connection
// here. The rest of the server does not care which protocol a phone uses:
// it just calls pushToUser(userId, data) and this file hands the data to
// every open connection of that user, whatever the protocol.
//
// A "connection" object looks like:
//   { id, userId, username, protocol: 'websocket' | 'http-sse',
//     connectedAt, send(dataObject), close() }
// =====================================================================
const { EventEmitter } = require('events');

const byId = new Map();     // connection id -> connection
const byUser = new Map();   // user id -> Set of connections (a user can have 2 devices)
const events = new EventEmitter(); // emits 'change' when someone connects/disconnects

let nextId = 1;

/** Called by a protocol when a phone connects. Returns the connection's id. */
function add(conn) {
  conn.id = nextId++;
  conn.connectedAt = Date.now();
  byId.set(conn.id, conn);
  const cameOnline = !byUser.has(conn.userId); // this user's first device?
  if (cameOnline) byUser.set(conn.userId, new Set());
  byUser.get(conn.userId).add(conn);
  events.emit('change');
  // Tell every phone "the users changed", so their "online" labels refresh.
  if (cameOnline) broadcast({ type: 'event', name: 'users_changed' });
  return conn.id;
}

/** Called by a protocol when a connection closes or is found dead. Safe to call twice. */
function remove(conn) {
  if (!byId.has(conn.id)) return;
  byId.delete(conn.id);
  const set = byUser.get(conn.userId);
  let wentOffline = false;
  if (set) {
    set.delete(conn);
    if (set.size === 0) {
      byUser.delete(conn.userId);
      wentOffline = true; // that was this user's last device
    }
  }
  events.emit('change');
  // Tell the remaining phones, so the "online" label disappears.
  if (wentOffline) broadcast({ type: 'event', name: 'users_changed' });
}

/**
 * Send a data object to every open connection of one user.
 * If one send fails (broken socket), we skip it; the phone will get the
 * message later through sync when it reconnects, so nothing is lost.
 */
function pushToUser(userId, data) {
  const set = byUser.get(userId);
  if (!set) return 0;
  let delivered = 0;
  for (const conn of set) {
    try {
      conn.send(data);
      delivered++;
    } catch (err) {
      console.warn(`[connections] send to connection ${conn.id} failed: ${err.message}`);
    }
  }
  return delivered;
}

/** Send a data object to everybody who is connected (e.g. "a new user registered"). */
function broadcast(data) {
  for (const userId of byUser.keys()) pushToUser(userId, data);
}

/** A short summary for the metrics page. */
function snapshot() {
  const list = [...byId.values()].map((c) => ({
    id: c.id,
    username: c.username,
    protocol: c.protocol,
    connectedFor: Math.round((Date.now() - c.connectedAt) / 1000),
  }));
  return {
    total: list.length,
    websocket: list.filter((c) => c.protocol === 'websocket').length,
    httpSse: list.filter((c) => c.protocol === 'http-sse').length,
    onlineUsers: byUser.size,
    list,
  };
}

module.exports = {
  add,
  remove,
  pushToUser,
  broadcast,
  snapshot,
  isOnline: (userId) => byUser.has(userId),
  events,
};
