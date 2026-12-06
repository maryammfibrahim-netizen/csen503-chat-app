**Metric 2 — Scalability** (WebSocket; every client sends 10 messages at the same moment)

| Clients | Samples | Avg ms | Median ms | p95 ms |
|---|---|---|---|---|
| 2 | 20 | 6.08 | 4.81 | 13.00 |
| 5 | 50 | 8.59 | 7.81 | 16.06 |
| 10 | 100 | 22.15 | 22.55 | 30.34 |
| 20 | 200 | 64.00 | 58.53 | 116.02 |

- Latency **grows with the number of clients**: with 20 clients, 200 messages reach the server's single event loop at the same moment, so they wait in a queue — and in this test the 20 fake phones also compete with the server for the same laptop processor.
- Even so, the slowest message took 127 ms, under the ~0.2 s a person would notice; real phones have their own processors, so the growth would be smaller.
