// =====================================================================
// groupRoutes.js - HTTP routes for group chats.   Owner: Dina (Person 4)
//
//   GET  /api/groups                           -> { groups: [{ id, name, members }] }
//   POST /api/groups  { name, memberIds: [..] } -> { group }
//
// Sending a message TO a group uses the normal messaging protocols with
// chatType: "group" and targetId: <group id>.
// =====================================================================
const express = require('express');
const auth = require('../auth/auth');
const groups = require('../core/groups');

const router = express.Router();

router.get('/', auth.requireAuth, (req, res) => {
  res.json({ groups: groups.listGroupsForUser(req.user.id) });
});

router.post('/', auth.requireAuth, (req, res) => {
  try {
    const { name, memberIds } = req.body || {};
    res.status(201).json({ group: groups.createGroup(req.user.id, name, memberIds) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
