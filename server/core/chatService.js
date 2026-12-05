// =====================================================================
// chatService.js - the heart of the server.   Owner: Adham Abdelrahman person 2
//
// Both protocols call the SAME two functions here:
//   sendMessage(sender, data)        -> store a message and deliver it
//   getMessagesSince(userId, lastId) -> everything a phone missed
// So the rules (no loss, no duplicates, who receives what) are written once
// and both protocols follow them automatically.
//
// The path of one message:
//   phone -> protocol file -> sendMessage() -> saved in database
//         -> pushed to every online recipient -> confirmation ("ack") to sender
// =====================================================================
const db = require('../db/db');
const connections = require('./connections');
const groups = require('./groups');
const metrics = require('../metrics/metrics');

const MAX_BODY_LENGTH = 4000;

const stmt = {
  // INSERT OR IGNORE: if (sender_id, client_msg_id) already exists, nothing is inserted.
  insert: db.prepare(`
    INSERT OR IGNORE INTO messages
      (sender_id, chat_type, target_id, body, client_msg_id, sent_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`),
  byClientId: db.prepare(`
    SELECT m.*, u.username AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id
    WHERE m.sender_id = ? AND m.client_msg_id = ?`),
  userExists: db.prepare('SELECT 1 FROM users WHERE id = ?'),
  // Every message this user is allowed to see, newer than sinceId, oldest first.
  since: db.prepare(`
    SELECT m.*, u.username AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id
    WHERE m.id > @sinceId AND (
         (m.chat_type = 'direct' AND (m.target_id = @userId OR m.sender_id = @userId))
      OR (m.chat_type = 'group'  AND m.target_id IN
            (SELECT group_id FROM group_members WHERE user_id = @userId))
    )
    ORDER BY m.id
    LIMIT 5000`),
};

/** Turns a database row into the object we send to phones (same for both protocols). */
function toPublic(row) {
  return {
    id: row.id,
    senderId: row.sender_id,
    senderName: row.sender_name,
    chatType: row.chat_type,
    targetId: row.target_id,
    body: row.body,
    clientMsgId: row.client_msg_id,
    sentAt: row.sent_at,
    createdAt: row.created_at,
  };
}

/** Checks the data a phone sent. Throws an Error with a readable message if invalid. */
function validate(sender, data) {
  if (!data || typeof data !== 'object') throw new Error('Message must be an object');
  const { chatType, body, clientMsgId } = data;
  const targetId = Number(data.targetId);
  if (chatType !== 'direct' && chatType !== 'group') throw new Error('chatType must be direct or group');
  if (!Number.isInteger(targetId)) throw new Error('targetId must be a number');
  if (typeof body !== 'string' || body.length === 0) throw new Error('Message is empty');
  if (body.length > MAX_BODY_LENGTH) throw new Error(`Message is longer than ${MAX_BODY_LENGTH} characters`);
  if (typeof clientMsgId !== 'string' || clientMsgId.length < 1 || clientMsgId.length > 100) {
    throw new Error('clientMsgId is missing');
  }
  if (chatType === 'direct') {
    if (targetId === sender.id) throw new Error('You cannot message yourself');
    if (!stmt.userExists.get(targetId)) throw new Error('That user does not exist');
  } else if (!groups.isMember(targetId, sender.id)) {
    throw new Error('You are not a member of that group');
  }
  const sentAt = Number.isFinite(data.sentAt) ? data.sentAt : Date.now();
  return { chatType, targetId, body, clientMsgId, sentAt };
}

/** The user ids that should receive a message (the sender too, for their other devices). */
function recipientsOf(message) {
  if (message.chatType === 'group') return groups.memberIds(message.targetId);
  return [message.targetId, message.senderId];
}

/**
 * Store a message and deliver it.
 * Returns { message, duplicate }.
 *   duplicate = true means the phone re-sent a message we already had
 *   (it never received our confirmation). We do NOT store or deliver it
 *   again; we just confirm it again with the original message.
 */
function sendMessage(sender, data) {
  const m = validate(sender, data);
  // The message is written to disk BEFORE we confirm it, so a confirmed
  // message survives even if the server crashes right after.
  const info = stmt.insert.run(sender.id, m.chatType, m.targetId, m.body, m.clientMsgId, m.sentAt, Date.now());
  const message = toPublic(stmt.byClientId.get(sender.id, m.clientMsgId));

  if (info.changes === 0) return { message, duplicate: true };

  metrics.recordMessage();
  for (const userId of recipientsOf(message)) {
    connections.pushToUser(userId, { type: 'message', message });
  }
  return { message, duplicate: false };
}

/** All messages for this user with id > sinceId (used after reconnecting). */
function getMessagesSince(userId, sinceId) {
  const n = Number(sinceId);
  return stmt.since.all({ userId, sinceId: Number.isFinite(n) && n > 0 ? n : 0 }).map(toPublic);
}

module.exports = { sendMessage, getMessagesSince };
