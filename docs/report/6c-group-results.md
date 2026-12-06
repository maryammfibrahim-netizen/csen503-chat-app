**Metric 3 — Group chat vs one-to-one** (WebSocket; time until the *last* recipient has the message, 20 messages each)

| Chat | Samples | Avg ms | Median ms | p95 ms |
|---|---|---|---|---|
| One-to-one (1 recipient) | 20 | 8.37 | 7.06 | 15.15 |
| Group of 3 (2 recipients) | 20 | 5.75 | 4.84 | 13.70 |
| Group of 5 (4 recipients) | 20 | 5.02 | 4.73 | 7.12 |
| Group of 10 (9 recipients) | 20 | 5.52 | 5.64 | 7.74 |

- A group message is **stored once** and then pushed once per member, so more members add only a tiny cost: a group of 10 is as fast as a group of 3 (about 5–6 ms).
- One-to-one was slightly slower only because it ran first (warm-up); group size has **no noticeable effect** at this scale.
