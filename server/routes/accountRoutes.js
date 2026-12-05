// =====================================================================
// accountRoutes.js - HTTP routes for accounts.   Owner: Dina (Person 4)
//
// These are helper routes for logging in and listing users. They are NOT
// one of our two messaging protocols: chat messages themselves travel over
// Protocol A (WebSocket) or Protocol B (HTTP + SSE).
//
//   POST /api/register  { username, password } -> { token, user }
//   POST /api/login     { username, password } -> { token, user }
//   GET  /api/me                               -> { user }
//   GET  /api/users                            -> { users: [{ id, username, online }] }
// =====================================================================
const express = require('express');
const auth = require('../auth/auth');
const connections = require('../core/connections');

const router = express.Router();

function handleAuthError(res, err) {
  const status = err instanceof auth.AuthError ? err.status : 500;
  res.status(status).json({ error: err.message });
}

router.post('/register', (req, res) => {
  try {
    const { username, password } = req.body || {};
    const result = auth.register(username, password);
    // Everyone online refreshes their contact list so the new user appears.
    connections.broadcast({ type: 'event', name: 'users_changed' });
    res.status(201).json(result);
  } catch (err) {
    handleAuthError(res, err);
  }
});

router.post('/login', (req, res) => {
  try {
    const { username, password } = req.body || {};
    res.json(auth.login(username, password));
  } catch (err) {
    handleAuthError(res, err);
  }
});

router.get('/me', auth.requireAuth, (req, res) => res.json({ user: req.user }));

router.get('/users', auth.requireAuth, (req, res) => {
  const users = auth.listUsers().map((u) => ({ ...u, online: connections.isOnline(u.id) }));
  res.json({ users });
});

module.exports = router;
