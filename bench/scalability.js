// =====================================================================
// Performance metric 2: SCALABILITY (more connected clients)
// Owner: Maryam Fouad (network + interface)
//
// Setup: K fake phones (K = 2, 5, 10, 20) all connected at once. Every
// phone sends 10 messages to the next phone in a circle, all phones at the
// same time. We measure send -> receive time for every message.
//
// Run:  npm run bench:scale
// Use the other protocol:  npm run bench:scale -- --protocol=http-sse
// =====================================================================
const { arg, makeUser, FakePhone, sleep, stats, printTable } = require('./lib/clients');

const PROTOCOL = arg('protocol', 'websocket');
const SIZES = [2, 5, 10, 20];
const PER_PHONE = 10;

async function run(k) {
  const sessions = [];
  for (let i = 0; i < k; i++) sessions.push(await makeUser('scale'));
  const phones = sessions.map((s) => new FakePhone(s, PROTOCOL));
  await Promise.all(phones.map((p) => p.connect()));

  const startTimes = new Map(); // body text -> start time
  const latencies = [];
  let expected = k * PER_PHONE;
  let done;
  const finished = new Promise((r) => (done = r));
  phones.forEach((p, i) => {
    p.onMessage = (m) => {
      if (m.senderId === sessions[i].user.id) return; // our own echo
      latencies.push(performance.now() - startTimes.get(m.body));
      if (--expected === 0) done();
    };
  });

  await Promise.all(
    phones.map(async (p, i) => {
      const to = sessions[(i + 1) % k].user.id;
      for (let j = 0; j < PER_PHONE; j++) {
        const body = `p${i}-m${j}-${Math.random()}`;
        startTimes.set(body, performance.now());
        await p.send('direct', to, body);
        await sleep(10 + Math.random() * 20);
      }
    })
  );
  await Promise.race([finished, sleep(10000)]);
  phones.forEach((p) => p.close());
  return stats(latencies);
}

(async () => {
  const rows = [];
  for (const k of SIZES) {
    const s = await run(k);
    rows.push([k, s.n, s.avg, s.median, s.p95, s.max]);
    await sleep(500);
  }
  printTable(
    `Scalability (${PROTOCOL}): every client sends ${PER_PHONE} messages at the same time`,
    ['Clients', 'Samples', 'Avg ms', 'Median ms', 'p95 ms', 'Max ms'],
    rows
  );
  process.exit(0);
})().catch((err) => {
  console.error('Benchmark failed (is the server running?):', err.message);
  process.exit(1);
});
