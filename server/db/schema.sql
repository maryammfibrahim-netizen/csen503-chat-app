-- =====================================================================
-- Database schema (SQLite).  Owner: Dina (Person 4)
--
-- The database is the "notebook" of the server: every account, login
-- session, group and message is written here, so nothing is lost when
-- a phone is offline or the server restarts.
-- =====================================================================

-- One row per registered account.
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,              -- bcrypt hash, never the real password
  created_at    INTEGER NOT NULL               -- milliseconds since 1970 (Date.now())
);

-- A login session. The phone keeps the token and sends it with every request.
CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT    PRIMARY KEY,              -- long random string
  user_id    INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);

-- Group chats ("groups" is a reserved word in SQL, so the table is chat_groups).
CREATE TABLE IF NOT EXISTS chat_groups (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);

-- Who is in which group (one row per member).
CREATE TABLE IF NOT EXISTS group_members (
  group_id INTEGER NOT NULL REFERENCES chat_groups(id),
  user_id  INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (group_id, user_id)
);

-- Every message ever accepted by the server.
--   id            : given by the server, always increasing. Phones remember the
--                   highest id they have seen, and after being offline they ask
--                   for "everything after id X".
--   chat_type     : 'direct' (one-to-one) or 'group'
--   target_id     : the receiving user's id (direct) or the group's id (group)
--   client_msg_id : random id the phone gives the message BEFORE sending it.
--                   If the phone sends the same message twice (because it never
--                   got the confirmation), the UNIQUE rule below stops a duplicate.
CREATE TABLE IF NOT EXISTS messages (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id     INTEGER NOT NULL REFERENCES users(id),
  chat_type     TEXT    NOT NULL CHECK (chat_type IN ('direct', 'group')),
  target_id     INTEGER NOT NULL,
  body          TEXT    NOT NULL,
  client_msg_id TEXT    NOT NULL,
  sent_at       INTEGER NOT NULL,             -- time on the sending phone
  created_at    INTEGER NOT NULL,             -- time the server stored it
  UNIQUE (sender_id, client_msg_id)           -- => no duplicates, ever
);

CREATE INDEX IF NOT EXISTS idx_messages_target ON messages (chat_type, target_id, id);
CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages (sender_id, id);
