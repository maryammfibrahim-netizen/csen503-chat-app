## 5. Additional features
**Registration + persistent storage** (`server/auth/`, `server/db/`)
- Does: accounts with username/password; full history on any device; nothing lost on server restart.
- How: bcrypt hash (10 rounds) stored, never the password. Login returns a random 256-bit token kept in `localStorage`. All data in one SQLite file (WAL mode) via `node:sqlite`, built into Node.js; it writes synchronously, so an acknowledged message is already on disk.
- Limits: tokens never expire; no password reset; SQLite suits one server, not many.
