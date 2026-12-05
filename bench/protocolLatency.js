// =====================================================================
// Performance metric 1: PROTOCOL COMPARISON (WebSocket vs HTTP + SSE)
// Owner: marco waseem Person 3 
//
// Setup: 2 fake phones on the same protocol. Phone A sends N messages of
// 64 characters to phone B, one after another. For each message we measure
// the time from "A starts sending" to "B receives it" (same clock, since
// both fake phones run on this computer). We also read the server's byte
// counters to get the bytes on the wire per message.
//
// Run (with the benchmark server running in another terminal: npm run start:bench):
//   npm run bench:protocols
// To measure over the real Wi-Fi, run it on a SECOND laptop with:
//   npm run bench:protocols -- --server=http://<server-ip>:3001
// =====================================================================
const { arg, makeUser, FakePhone, getMetrics, sleep, stats, printTable } = require('./lib/clients');

const N = Number(arg('n', 100));
const BODY = 'x'.repeat(64);

async function run(protocol) {
  const a = await makeUser('lat');
  const b = await makeUser('lat');
  const phoneA = new FakePhone(a, protocol);
  const phoneB = new FakePhone(b, protocol);
  await phoneA.connect();
  await phoneB.connect();

  const latencies = [];
  let waiting = null;
  phoneB.onMessage = () => waiting && waiting();

  const before = await getMetrics();
  for (let i = 0; i < N; i++) {
    const start = performance.now();
    const received = new Promise((r) => (waiting = r));
    await phoneA.send('direct', b.user.id, BODY);
    await received;
    latencies.push(performance.now() - start);
    await sleep(20);
  }
  const after = await getMetrics();
  phoneA.close();
  phoneB.close();

  const bytes = after.totals.bytesIn + after.totals.bytesOut - before.totals.bytesIn - before.totals.bytesOut;
  return { protocol, ...stats(latencies), bytesPerMessage: Math.round(bytes / N) };
}

(async () => {
  const rows = [];
  for (const protocol of ['websocket', 'http-sse']) {
    const r = await run(protocol);
    rows.push([r.protocol, r.n, r.avg, r.median, r.p95, r.min, r.max, r.bytesPerMessage]);
  }
  printTable(
    `Protocol comparison: ${N} messages of 64 chars, 2 clients`,
    ['Protocol', 'Samples', 'Avg ms', 'Median ms', 'p95 ms', 'Min ms', 'Max ms', 'Bytes on wire / msg'],
    rows
  );
  process.exit(0);
})().catch((err) => {
  console.error('Benchmark failed (is the server running?):', err.message);
  process.exit(1);
});
