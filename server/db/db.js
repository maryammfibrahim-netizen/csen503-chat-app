// =====================================================================
// db.js - opens the SQLite database file.   Owner: Dina (Person 4)
//
// SQLite keeps the whole database in ONE file (data/chat.db), so there is
// no database server to install. We use node:sqlite, which is built into
// Node.js (nothing extra to install or compile). It is "synchronous": when
// a line like  insert.run(...)  finishes, the row is already safely on disk.
// That is why a server restart never loses an accepted message.
// =====================================================================
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

// The file location can be changed with the DB_PATH environment variable
// (the benchmark server uses its own file, data/bench.db).
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'chat.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);

// WAL ("write-ahead log") mode: faster writes, and readers never block writers.
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

// Create the tables if they do not exist yet.
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

/**
 * Runs fn() as ONE transaction: either every change inside it is saved,
 * or (if an error happens) none of them are.
 */
db.transaction = (fn) => {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
};

module.exports = db;
