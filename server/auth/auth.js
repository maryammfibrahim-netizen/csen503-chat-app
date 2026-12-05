// =====================================================================
// auth.js - registration, login and "who is this request from?".
// Owner: Dina (Person 4)
//
// How it works:
//  1. Register: the password is turned into a bcrypt HASH and only the hash
//     is saved. A hash is one-way: you cannot turn it back into the password.
//  2. Login: bcrypt hashes the typed password again and compares the hashes.
//  3. On success the server creates a random TOKEN (like a wristband at an
//     event). The phone stores it and shows it on every request, so the
//     server knows which user it is talking to without asking for the
//     password again.
// =====================================================================
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../db/db');

const BCRYPT_ROUNDS = 10; // how slow the hash is: slower = harder to brute-force

const stmt = {
  insertUser: db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)'),
  userByName: db.prepare('SELECT * FROM users WHERE username = ?'),
  userById: db.prepare('SELECT id, username FROM users WHERE id = ?'),
  allUsers: db.prepare('SELECT id, username FROM users ORDER BY username'),
  insertSession: db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)'),
  userByToken: db.prepare(
    'SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'
  ),
};

// A simple error type so the HTTP layer can send the right status code.
class AuthError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function validateCredentials(username, password) {
  if (typeof username !== 'string' || !/^[\p{L}\p{N}_.-]{3,20}$/u.test(username)) {
    throw new AuthError('Username must be 3-20 letters, numbers, _ . or -');
  }
  if (typeof password !== 'string' || password.length < 4 || password.length > 100) {
    throw new AuthError('Password must be 4-100 characters');
  }
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex'); // 64 random hex characters
  stmt.insertSession.run(token, userId, Date.now());
  return token;
}

/** Create a new account and log it in. Returns { token, user }. */
function register(username, password) {
  validateCredentials(username, password);
  if (stmt.userByName.get(username)) throw new AuthError('Username already taken', 409);
  const hash = bcrypt.hashSync(password, BCRYPT_ROUNDS);
  const info = stmt.insertUser.run(username, hash, Date.now());
  const user = { id: Number(info.lastInsertRowid), username };
  return { token: createSession(user.id), user };
}

/** Check a username + password. Returns { token, user } or throws. */
function login(username, password) {
  const row = typeof username === 'string' ? stmt.userByName.get(username) : null;
  // Same error for "no such user" and "wrong password", so an attacker
  // cannot find out which usernames exist.
  if (!row || typeof password !== 'string' || !bcrypt.compareSync(password, row.password_hash)) {
    throw new AuthError('Wrong username or password', 401);
  }
  const user = { id: row.id, username: row.username };
  return { token: createSession(user.id), user };
}

/** Returns the user that owns this token, or null. */
function userFromToken(token) {
  if (typeof token !== 'string' || token.length === 0) return null;
  return stmt.userByToken.get(token) || null;
}

/**
 * Reads the token from a request. Normal requests send it in the header
 * "Authorization: Bearer <token>". Browsers cannot add headers to
 * WebSocket or EventSource (SSE) connections, so those send it as ?token=...
 */
function tokenFromRequest(req) {
  const header = req.headers['authorization'] || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  const url = new URL(req.url, 'http://localhost');
  return url.searchParams.get('token');
}

/** Express "middleware": stops the request with 401 unless the token is valid. */
function requireAuth(req, res, next) {
  const user = userFromToken(tokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Not logged in' });
  req.user = user;
  next();
}

module.exports = {
  AuthError,
  register,
  login,
  userFromToken,
  tokenFromRequest,
  requireAuth,
  getUser: (id) => stmt.userById.get(id) || null,
  listUsers: () => stmt.allUsers.all(),
};
