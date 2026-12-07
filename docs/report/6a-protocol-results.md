**Metric 1 — Protocol comparison** (2 clients, 100 messages, one at a time)

| Protocol | Samples | Avg ms | Median ms | p95 ms | Bytes per message* |
|---|---|---|---|---|---|
| WebSocket (A) | 100 | 6.45 | 4.98 | 9.91 | 1040 |
| HTTP + SSE (B) | 100 | 7.31 | 6.55 | 11.00 | 1551 |

\*All bytes the server sends and receives for one message: the send, the ack to the sender and the delivery to the recipient.
- WebSocket is faster: the **median is about 25% lower** (5.0 vs 6.6 ms), because each HTTP + SSE send is a new HTTP request that must be built, parsed and answered from scratch. (WebSocket's average is pulled up by one slow first message, max 84.7 ms.)
- HTTP + SSE uses about **500 more bytes per message** — the HTTP request and response headers. WebSocket adds only a 2–6 byte frame header.
