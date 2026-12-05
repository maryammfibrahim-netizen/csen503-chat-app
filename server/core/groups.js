// =====================================================================
// groups.js - group chats.   Owner: Dina (Person 4)
//
// Main design decision: a group message is stored ONCE in the messages
// table (chat_type = 'group', target_id = group id). When it is sent, the
// server looks up the members and pushes the same message to each member
// who is online. Members who are offline get it from the database when
// they reconnect (sync), exactly once, because each phone ignores message
// ids it has already seen.
// =====================================================================
const db = require('../db/db');
const connections = require('./connections');

const stmt = {
  insertGroup: db.prepare('INSERT INTO chat_groups (name, created_by, created_at) VALUES (?, ?, ?)'),
  insertMember: db.prepare('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)'),
  userExists: db.prepare('SELECT 1 FROM users WHERE id = ?'),
  isMember: db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?'),
  memberIds: db.prepare('SELECT user_id FROM group_members WHERE group_id = ?'),
  groupsForUser: db.prepare(`
    SELECT g.id, g.name, g.created_by AS createdBy
    FROM chat_groups g JOIN group_members m ON m.group_id = g.id
    WHERE m.user_id = ? ORDER BY g.name`),
  membersWithNames: db.prepare(`
    SELECT u.id, u.username FROM group_members m JOIN users u ON u.id = m.user_id
    WHERE m.group_id = ? ORDER BY u.username`),
};

/**
 * Create a group. The creator is always a member.
 * memberIds: array of user ids to add. A group needs at least 3 members in
 * total (otherwise it is just a one-to-one chat).
 */
function createGroup(creatorId, name, memberIds) {
  name = typeof name === 'string' ? name.trim() : '';
  if (name.length < 1 || name.length > 40) throw new Error('Group name must be 1-40 characters');
  const ids = new Set([creatorId, ...(Array.isArray(memberIds) ? memberIds.map(Number) : [])]);
  for (const id of ids) {
    if (!stmt.userExists.get(id)) throw new Error(`User ${id} does not exist`);
  }
  if (ids.size < 3) throw new Error('A group needs at least 3 members (you + 2 others)');

  // A transaction: either the group AND all members are saved, or nothing is.
  const groupId = db.transaction(() => {
    const info = stmt.insertGroup.run(name, creatorId, Date.now());
    const gid = Number(info.lastInsertRowid);
    for (const id of ids) stmt.insertMember.run(gid, id);
    return gid;
  });

  // Tell the members' phones to refresh their chat list.
  for (const id of ids) connections.pushToUser(id, { type: 'event', name: 'groups_changed' });
  return { id: groupId, name, createdBy: creatorId, members: stmt.membersWithNames.all(groupId) };
}

function listGroupsForUser(userId) {
  return stmt.groupsForUser.all(userId).map((g) => ({
    ...g,
    members: stmt.membersWithNames.all(g.id),
  }));
}

module.exports = {
  createGroup,
  listGroupsForUser,
  isMember: (groupId, userId) => !!stmt.isMember.get(groupId, userId),
  memberIds: (groupId) => stmt.memberIds.all(groupId).map((r) => r.user_id),
};
