// =====================================================================
// Performance metric 3: ADDITIONAL FEATURE COMPARISON
//                       (group chat vs one-to-one chat)
// Owner: Dina (Person 4)
//
// Setup: one sender sends 20 messages. We measure the time until the LAST
// recipient has the message:
//   - one-to-one chat (1 recipient)
//   - groups of 3, 5 and 10 members (2, 4 and 9 recipients)
// A group message is stored once and pushed to each member, so we expect
// the time to grow slightly with the number of members.
//
// Run:  npm run bench:groups
// =====================================================================
const { arg, makeUser, makeGroup, FakePhone, sleep, stats, printTable } = require('./lib/clients');

const PROTOCOL = arg('protocol', 'websocket');
const N = 20;

async function run(members) {
  const sessions = [];
  for (let i = 0; i < members; i++) sessions.push(await makeUser('grp'));
  const phones = sessions.map((s) => new FakePhone(s, PROTOCOL));
  await Promise.all(phones.map((p) => p.connect()));

  let chatType = 'direct';
  let targetId = sessions[1].user.id;
  if (members > 2) {
    const group = await makeGroup(sessions[0].token, `bench ${members}`, sessions.slice(1).map((s) => s.user.id));
    chatType = 'group';
    targetId = group.id;
  }

  const recipients = phones.slice(1);
  const latencies = [];
  for (let i = 0; i < N; i++) {
    const body = `msg ${i} ${Math.random()}`;
    const start = performance.now();
    const allGot = Promise.all(
      recipients.map((p) => new Promise((r) => (p.onMessage = (m) => m.body === body && r())))
    );
    await phones[0].send(chatType, targetId, body);
    await allGot;
    latencies.push(performance.now() - start);
    await sleep(20);
  }
  phones.forEach((p) => p.close());
  return stats(latencies);
}

(async () => {
  const rows = [];
  for (const members of [2, 3, 5, 10]) {
    const s = await run(members);
    const label = members === 2 ? 'One-to-one (1 recipient)' : `Group of ${members} (${members - 1} recipients)`;
    rows.push([label, s.n, s.avg, s.median, s.p95, s.max]);
  }
  printTable(
    `Group vs one-to-one (${PROTOCOL}): time until the LAST recipient has the message`,
    ['Chat', 'Samples', 'Avg ms', 'Median ms', 'p95 ms', 'Max ms'],
    rows
  );
  process.exit(0);
})().catch((err) => {
  console.error('Benchmark failed (is the server running?):', err.message);
  process.exit(1);
});
