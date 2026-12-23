// Load test: 8 players in one room, each sending 30 packets a second for 15 s. Reports what each player
// receives, the server's CPU and memory, and the gaps between received batches.
'use strict';
const fs = require('fs');
const { startServer, connect, until, packet, sleep } = require('./helpers.js');

const PLAYERS = 8, SECONDS = 15, HZ = 30;
function procStat(pid) {
  const f = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
  const rss = Number(fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/)[1]) / 1024;
  return { cpu: (Number(f[11]) + Number(f[12])) / 100, rss }; // utime, stime in clock ticks
}
async function run() {
  const s = await startServer();
  const first = await connect(s.url); first.send({ t: 'join', code: 'NEW', name: 'P0' });
  const w = await until(first, m => m.t === 'welcome');
  const clients = [first];
  for (let i = 1; i < PLAYERS; i++) { const c = await connect(s.url); c.send({ t: 'join', code: w.code, name: 'P' + i }); await until(c, m => m.t === 'welcome'); clients.push(c); }
  await sleep(300);
  for (const c of clients) c.msgs.length = 0;
  const cpu0 = procStat(s.child.pid);
  const t0 = Date.now();
  const sendTimers = clients.map((c, i) => setInterval(() => { if (c.ws.readyState === 1) c.ws.send(packet(i * 12 + Math.sin(Date.now() / 900) * 3, i * 5, 0, Date.now() >>> 0)); }, 1000 / HZ));
  const gaps = [], lastAt = clients.map(() => 0), entries = clients.map(() => 0), bytes = clients.map(() => 0);
  clients.forEach((c, idx) => { const orig = c.ws.onmessage; c.ws.onmessage = e => { orig(e); if (e.data instanceof ArrayBuffer) { const now = Date.now(); if (lastAt[idx]) gaps.push(now - lastAt[idx]); lastAt[idx] = now; entries[idx] += new DataView(e.data).getUint8(1); bytes[idx] += e.data.byteLength; } }; });
  await sleep(SECONDS * 1000);
  sendTimers.forEach(clearInterval);
  const elapsed = (Date.now() - t0) / 1000, cpu1 = procStat(s.child.pid);
  gaps.sort((a, b) => a - b);
  const p = q => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))];
  const perSec = entries.map(e => e / elapsed);
  const rowsOut = [
    ['players', PLAYERS], ['sent per player', HZ + ' packets/s'],
    ['car updates received per player, per s (expect ' + (PLAYERS - 1) * HZ + ')', (perSec.reduce((a, b) => a + b, 0) / PLAYERS).toFixed(1)],
    ['min / max per player per s', Math.min(...perSec).toFixed(1) + ' / ' + Math.max(...perSec).toFixed(1)],
    ['batch gap median / p95 ms', p(.5) + ' / ' + p(.95)],
    ['download per player kB/s', (bytes.reduce((a, b) => a + b, 0) / PLAYERS / elapsed / 1000).toFixed(1)],
    ['server CPU %', (((cpu1.cpu - cpu0.cpu) / elapsed) * 100).toFixed(1)],
    ['server memory MB (after)', cpu1.rss.toFixed(1)],
  ];
  for (const [k, v] of rowsOut) console.log(k.padEnd(62) + String(v));
  for (const c of clients) c.ws.close();
  await sleep(100);
  const logs = s.log(); s.stop();
  const ok = perSec.every(v => v > (PLAYERS - 1) * HZ * .8);
  console.log(ok ? 'load: every player got at least 80% of the expected updates' : 'load: FAIL, some player got under 80% of the updates');
  if (logs.trim()) console.log('server log:\n' + logs.trim());
  process.exitCode = ok ? 0 : 1;
}
run().catch(e => { console.error('load test failed:', e); process.exitCode = 1; });
