## 6. Performance evaluation
- **Method (all three tests):** fake phones (`bench/`) use the real protocols against a separate test server (`npm run start:bench`, port 3001, its own database), so test users never appear in the real chat.
- All fake phones and the test server run on **one machine** — our demo laptop (Windows) — so send and receive times use the **same clock** (no clock-sync error) and there is **no Wi-Fi distance** involved (messages go over the laptop's own network loopback). Latency = time from starting to send until the recipient has the message. Body = 64 characters.
- Run with `npm run bench`. The fake phones share the laptop's processor with the server, so this is a worst case.
- **p95** = 95% of messages were faster than this (shows the slowest cases).
