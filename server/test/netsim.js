// Simulated network for the remote-car estimator: real packet code (src/mods/net.js) on a link with
// one-way latency, jitter and 2 % loss. Reports drawn position error against the true car, at 100 and 300 mph.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const code = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'mods', 'net.js'), 'utf8');
const NETW = vm.runInContext(code + ';NETW', vm.createContext({}));

function rng(seed) { // mulberry32: same numbers every run
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const MPH = 0.44704;
// A car on a weaving path: constant speed, yaw rate swinging between -w and +w every 8 s.
function truth(speed, wmax) {
  const dt = 0.001, N = 90000, s = [];
  let x = 0, z = 0, yaw = 0;
  for (let i = 0; i < N; i++) {
    const t = i * dt; s.push({ t, x, z, yaw, w: wmax * Math.sin(2 * Math.PI * t / 8) });
    yaw += wmax * Math.sin(2 * Math.PI * t / 8) * dt;
    x += Math.sin(yaw) * speed * dt; z += Math.cos(yaw) * speed * dt;
  }
  return s;
}
function at(path, t) { return path[Math.min(path.length - 1, Math.round(t * 1000))]; }

function run({ latencyMs, jitterMs = 10, loss = 0.02, speedMph, wmax = 0.25, seed = 1, seconds = 60, clockMs = null }) {
  const R = rng(seed * 7919 + latencyMs), gauss = () => (R() + R() + R() + R() - 2) * 1.2;
  const speed = speedMph * MPH, path = truth(speed, wmax);
  // Residual clock-sync error, ms: about half the jitter (min-RTT samples), unless the test fixes it.
  const clockErr = clockMs !== null ? clockMs : (R() * 2 - 1) * jitterMs / 2;
  // Sender packets at 30 Hz, each arriving after latency plus jitter, some lost.
  const arrivals = [];
  for (let k = 0; k * 33.33 < seconds * 1000; k++) {
    const ts = k / 30, st = at(path, ts);
    if (R() < loss) continue;
    const pk = { t: Math.round(ts * 1000), x: st.x, y: 0, z: st.z, yaw: st.yaw, pitch: 0, roll: 0, vx: Math.sin(st.yaw) * speed, vy: 0, vz: Math.cos(st.yaw) * speed, delta: 0, flags: 0 };
    const buf = new DataView(new ArrayBuffer(NETW.SIZE)); NETW.pack(buf, 0, pk);
    arrivals.push({ at: ts * 1000 + latencyMs + R() * jitterMs, p: NETW.unpack(buf, 0) });
  }
  arrivals.sort((a, b) => a.at - b.at);
  const rem = new NETW.Remote(); let ai = 0; const errs = []; let maxAge = 0;
  for (let f = 0; f <= seconds * 60; f++) { // render frames at 60 Hz, local time = true time
    const now = f / 60, tms = now * 1000;
    while (ai < arrivals.length && arrivals[ai].at <= tms) { rem.push(arrivals[ai].p, tms + clockErr, now); ai++; }
    if (!rem.p || now < 3) continue;
    const P = rem.pose(tms + clockErr, now), T = at(path, now);
    errs.push(Math.hypot(P.x - T.x, P.z - T.z));
    maxAge = Math.max(maxAge, rem.age(tms + clockErr));
  }
  errs.sort((a, b) => a - b);
  const mean = errs.reduce((a, b) => a + b, 0) / errs.length, p95 = errs[Math.floor(errs.length * .95)], max = errs[errs.length - 1];
  return { mean, p95, max, maxAge };
}

if (require.main === module) {
  const rows = [];
  const avg = (latencyMs, speedMph, clockMs) => {
    const rs = [1, 2, 3].map(seed => run({ latencyMs, speedMph, seed, clockMs }));
    return { mean: rs.reduce((a, r) => a + r.mean, 0) / 3, p95: rs.reduce((a, r) => a + r.p95, 0) / 3, maxAge: Math.max(...rs.map(r => r.maxAge)) };
  };
  for (const latencyMs of [20, 50, 100, 200]) for (const speedMph of [100, 300]) {
    const r = avg(latencyMs, speedMph, null), z = avg(latencyMs, speedMph, 0);
    rows.push({ latency: latencyMs + ' ms', speed: speedMph + ' mph', 'mean m': r.mean.toFixed(3), 'p95 m': r.p95.toFixed(3), 'p95 m, clock exact': z.p95.toFixed(3), 'max age s': r.maxAge.toFixed(3) });
  }
  console.table(rows);
  console.log('Jitter 10 ms, 2 % loss, clock sync error +-5 ms (column "clock exact" has none). Mean of 3 seeds, 60 s weaving path, 60 Hz draw, from 3 s on.');
}
module.exports = { run, NETW };
