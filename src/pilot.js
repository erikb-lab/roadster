/* Self-driving. Racer is Autopilot: it plans the fastest line round the lap and drives it at the limit.
   Fsd drives and flies anywhere: it plans a route over the whole map and past its edge, steers round or climbs over whatever it sees, and parks. Racer uses Fsd to get back to the road. */
const PILOT = (() => {
const S = typeof SIM !== 'undefined' ? SIM : require('./sim.js'), { clamp, lerp, smooth, wrapA, G, M, FAN, fanGrip } = S, WB = 2.72;
const idle = o => Object.assign({ steer: 0, thr: 0, brk: 0, boost: false, hover: false, hand: false, fan: true, tc: true, drift: false, analog: true, noRev: true, noWall: true }, o);
const blur = (A, w, closed) => { const n = A.length, o = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -w; k <= w; k++) { const j = closed ? (i+k+n)%n : i+k; if (j >= 0 && j < n) { s += A[j]; c++; } } o[i] = s/c; } return o; };

/* Racing line: the sideways offset at each road sample that bends the least, found coarse to fine. Then the speed the tyres can hold at every point,
   with braking and power worked backwards and forwards round the lap. */
function raceLine(T, p, grip) {
  const { N, X, Z, TX, TZ } = T, W = T.def.half - 1.5; let n = null, m0 = 0;
  for (const step of [48, 24, 12, 6]) { const m = Math.max(16, Math.round(T.L/step)), id = i => Math.round(((i+m)%m)*N/m) % N, q = new Float64Array(m); if (n) for (let i = 0; i < m; i++) { const f = i*m0/m, a = Math.floor(f); q[i] = lerp(n[a%m0], n[(a+1)%m0], f-a); }
    const px = new Float64Array(m), pz = new Float64Array(m), set = i => { const k = id(i); px[i] = X[k] + TZ[k]*q[i]; pz[i] = Z[k] - TX[k]*q[i]; }; for (let i = 0; i < m; i++) set(i);
    for (let r = 0; r < 260; r++) for (let i = 0; i < m; i++) { const a = (i+m-2)%m, b = (i+m-1)%m, c = (i+1)%m, d = (i+2)%m, k = id(i), ox = (4*px[b] + 4*px[c] - px[a] - px[d])/6 - px[i], oz = (4*pz[b] + 4*pz[c] - pz[a] - pz[d])/6 - pz[i]; q[i] = clamp(q[i] + (ox*TZ[k] - oz*TX[k])*1.5, -W, W); set(i); }
    n = q; m0 = m; }
  const full = new Float64Array(N); for (let i = 0; i < N; i++) { const f = i*m0/N, a = Math.floor(f); full[i] = lerp(n[a%m0], n[(a+1)%m0], f-a); }
  const base = blur(blur(full, 4, true), 4, true); let best = null; for (const k of T.def.open ? [0, -.5, .4, 1] : [1, .8]) { const l = pace(T, p, grip, Float64Array.from(base, v => k < 0 ? k*W : v*k)); if (!best || l.time < best.time) best = l; } return best;
}
const USE = .93; // share of the tyres' grip the plan spends
function pace(T, p, grip, d, learnt) { // learnt: share of the planned speed that practice showed to work at each point
  const { N } = T, x = new Float64Array(N), z = new Float64Array(N), yaw = new Float64Array(N), len = new Float64Array(N), v = new Float64Array(N), lat = new Float64Array(N), lon = new Float64Array(N), o = { i: -1 }; let time = 0;
  for (let i = 0; i < N; i++) { x[i] = T.X[i] + T.TZ[i]*d[i]; z[i] = T.Z[i] - T.TX[i]*d[i]; }
  for (let i = 0; i < N; i++) { const a = (i+N-1)%N, b = (i+1)%N; yaw[i] = Math.atan2(x[b]-x[a], z[b]-z[a]); len[i] = Math.hypot(x[b]-x[i], z[b]-z[i]); }
  let k = new Float64Array(N); for (let i = 0; i < N; i++) { const a = (i+N-2)%N, b = (i+2)%N; k[i] = wrapA(yaw[b]-yaw[a])/(4*T.ds); } k = blur(blur(k, 3, true), 2, true);
  const ls = Math.pow(1 + FAN, -.22), mu = p.muy*grip*ls*USE, mx = p.mux*grip*ls*USE, g = T.def.g || G, c1 = .62*(T.def.air ?? 1)/M, w0 = g + G*FAN;
  for (let i = 0; i < N; i++) { o.i = i; T.at(x[i], z[i], o); const s = Math.sin(yaw[i]), c = Math.cos(yaw[i]); lat[i] = -g*(c*o.gx - s*o.gz); lon[i] = -g*(s*o.gx + c*o.gz); }
  for (let i = 0; i < N; i++) { const q = Math.abs(k[i]), b = lat[i]*Math.sign(k[i]); v[i] = q > mu*c1 + 1e-6 ? Math.sqrt(Math.max(9, mu*w0 + b)/(q - mu*c1)) : 1e3; const kv = (lon[(i+6)%N] - lon[(i+N-6)%N])/(12*T.ds*G); if (kv > 1e-4) v[i] = Math.min(v[i], Math.sqrt(.8*G/kv)); v[i] = Math.min(v[i], Math.min(p.vmax + 4, 112)); if (learnt) v[i] *= learnt[i]; }
  const left = (i, u) => { const a = mu*(w0 + c1*u*u); return Math.sqrt(Math.max(.02, 1 - Math.min(1, Math.abs(u*u*k[i] - lat[i])/a)**2)); };
  for (let r = 0; r < 2; r++) for (let i = N-1; i >= 0; i--) { const j = (i+1)%N, u = v[j], a = Math.max(3, mx*(w0 + c1*u*u)*left(j, u)*.9 - lon[i]); v[i] = Math.min(v[i], Math.sqrt(u*u + 2*a*len[i])); }
  const cap = v.slice(); for (let r = 0; r < 2; r++) for (let i = 0; i < N; i++) { const j = (i+1)%N, u = Math.max(v[i], 3), a = Math.min(Math.min(p.force, p.power/u)/M, mx*(w0 + c1*u*u)*left(i, u)) - .3*u*u/M + lon[i]; v[j] = Math.min(v[j], Math.sqrt(Math.max(9, u*u + 2*a*len[i]))); }
  for (let i = 0; i < N; i++) time += len[i]/v[i]; return { d, x, z, yaw, k, v: cap, run: v, len, time }; // cap: limit from corners and braking. run: reached with motors alone
}
// Steering that holds a path: its curvature, plus corrections for being off it or pointing away from it
function hold(c, k, e, he, w) { const v = Math.max(c.vx, 0), u = Math.max(v, 7), lim = c.muE*(c.g || G)*1.02/(u*u), q = clamp(k - (2*.9*w*u*Math.sin(clamp(he, -1.4, 1.4)) + w*w*clamp(e, -6, 6))/(u*u), -Math.max(lim, .02), Math.max(lim, .02));
  return clamp(Math.atan(WB*q*(1 + v*v/2600))/c.maxSteer(c.muE), -1, 1); }

class Racer {
  // Practice: a copy of the car drives laps nobody sees. Wherever it runs wide it plans to arrive slower, until a lap is clean. Yields often so it can be spread over frames
  *practise(T, p, grip, boost) {
    const N = T.N, learnt = new Float64Array(N).fill(1); let L = raceLine(T, p, grip); yield L; const name = Object.keys(S.PERF).find(k => S.PERF[k] === p);
    for (let lap = 0; lap < 14; lap++) { const c = new S.Car(name), R = new Racer(), put = i => { i = (i+N)%N; c.reset(L.x[i], L.z[i], L.yaw[i], T); c.fan = 1; c.vx = Math.min(L.v[i], L.run[i])*.97; }; R.key = [T.def.id, p.name, grip].join(); R.T = T; R.L = L; R.dry = true; put(0); let bad = 0, last = -1e9, done = 0, n = 0, i0 = 0;
      const mark = (i, k) => { bad++; const a = Math.round(75/T.ds), b = Math.round(25/T.ds); for (let q = -a; q <= b; q++) { const j = (i+q+N)%N, w = q < 0 ? smooth(-a, -a*.5, q) : 1 - smooth(0, b, q); learnt[j] *= 1 - k*w; } };
      while (done < T.L*1.05 && n++ < 80000) { const s0 = c.prog; c.tank = 1; c.step(1/240, R.drive(c, T, { grip, boost }), T, grip); done += Math.max(0, c.prog - s0); const i = Math.max(0, c.surf.i), e = Math.abs(c.surf.d - L.d[i]); if (e > 1.2 && done - last > 45 && done > 30) { mark(i, e > 2.5 ? .08 : .045); last = done; } if (R.back || c.air || Math.abs(c.surf.d) > T.def.half + 2) { if (done - i0 > 20) mark(i, .10); i0 = done; put(i + Math.round(40/T.ds)); done += 40; R.back = false; } if (n % 400 === 0) yield L; }
      if (!bad) break; L = pace(T, p, grip, L.d, learnt); yield L; } return L; }
  constructor() { this.key = null; this.off = 0; this.fsd = new Fsd(); this.back = false; this.state = ''; }
  // Gives practice up to ms milliseconds. True once it is finished
  think(ms) { if (!this.study) return true; const t = Date.now(); do { const r = this.study.next(); if (r.value) this.next = r.value; if (r.done) { this.L = r.value; this.study = null; this.ready = true; return true; } } while (Date.now() - t < ms); return false; }
  prep(T, p, grip, boost) { const key = [T.def.id, p.name, grip].join(); if (this.key === key && this.T === T) return; this.key = key; this.T = T; this.back = false; this.off = 0; this.study = this.practise(T, p, grip, !!boost && !!p.thrust); this.L = this.study.next().value; this.ready = false; } // src: another Racer whose line and practice this one uses
  // e: { grip, cars, gas: share of a tank this run may use up by now, or null for none, boost: allow thrusters }
  drive(c, T, e = {}, dt = 1/240) {
    const grip = e.grip ?? 1; if (this.src) { this.src.prep(T, c.p, grip, e.boost); this.L = this.src.L; this.ready = this.src.ready; this.T = T; } else this.prep(T, c.p, grip, e.boost); const L = this.L, N = T.N, o = c.surf;
    if (c.air) { this.state = 'Landing'; return idle({ soft: true, thr: 0 }); }
    const f = ((o.s/T.ds) % N + N) % N, i = Math.floor(f), j = (i+1)%N, g = f-i, at = A => lerp(A[i], A[j], g), v = Math.max(c.vx, 0), beta = v > 3 ? Math.atan2(c.vy, c.vx) : 0, he = wrapA(c.yaw + beta - (L.yaw[i] + wrapA(L.yaw[j]-L.yaw[i])*g));
    if (this.back && this.fsd.stuck) { this.fsd.stuck = false; this.fsd.cruise(1); } // no way through: plan again instead of waiting for ever
    const lostIt = Math.abs(o.d) > T.def.half + (this.back ? .3 : 4) || Math.abs(he) > (this.back ? .5 : 1.3) || o.i < 0; if (lostIt || (this.slow > 2.5 && v < 2)) { if (!this.back) { this.back = true; this.fsd.style = 'max'; this.fsd.cruise(1); this.slow = 0; } } else if (this.back) { this.back = false; this.off = o.d - at(L.d); }
    if (this.back) { this.state = 'Finding the road'; return this.fsd.drive(c, T, { grip, cars: e.cars }, dt); }
    this.state = 'Racing line'; this.slow = v < 2 ? (this.slow || 0) + dt : 0;
    // Traffic: pick the clear side, or follow until there is one
    let cap = 1e3, goal = 0; const n = at(L.d), W = T.def.half - 1.2; if (e.cars && e.cars.length > 1) { const near = []; for (const b of e.cars) if (b !== c && !b.air) { let ds = b.surf.s - o.s; ds -= Math.round(ds/T.L)*T.L; const cl = v - b.vx, tc = ds > 5.5 ? cl > .5 ? (ds - 5.5)/cl : 99 : 0; if (ds > -5.5 && (ds < 9 + v*.08 || (tc < 3.2 && ds < 110))) near.push([ds, b.surf.d, b.vx, L.d[(i + Math.round(clamp(ds > 0 ? Math.min(tc, 2.5)*v : 0, 0, 110)/T.ds)) % N]]); } // last: where the racing line will be when the cars meet
      if (near.length) { let bc = 1e9; for (let d = -2*W; d <= 2*W; d += .4) { let s = d*d*.05 + (d - this.off)**2*.08; for (const q of near) { const y = q[3] + d, gap = Math.abs(clamp(y, -W, W) - q[1]); if (Math.abs(y) > W) s += (Math.abs(y) - W)*1.5; if (gap < 2.7) s += (2.7-gap)*30/(1 + Math.max(0, q[0])*.03); } if (s < bc) { bc = s; goal = d; } }
        if (Math.abs(goal) > .5 || Math.abs(this.off) > 1) this.state = 'Overtaking'; for (const q of near) if (q[0] > 2 && Math.abs(o.d - q[1]) < 2.15) cap = Math.min(cap, q[2] + Math.sqrt(2*9*Math.max(0, q[0] - 5.4))); } }
    this.off += clamp(goal - this.off, -dt*(1.5 + v*.07), dt*(1.5 + v*.07)); const te = clamp(n + this.off, -W, W); this.cap = cap; this.te = te;
    const ia = (i + Math.round(v*.10/T.ds)) % N, steer = hold(c, L.k[ia], o.d - te, he, 2.6);
    // Speed: the plan a moment ahead, less when off line or without the fans
    const wide = Math.max(0, Math.abs(o.d - te) - 1), fs = Math.sqrt(fanGrip(c.fan)/fanGrip(1)), ip = (i + Math.round(v*.06/T.ds)) % N, iq = (ip+1)%N, flat = L.v[ip] > c.p.vmax && Math.abs(L.k[ip]) < .002, vt = Math.min(cap, L.v[ip]*(flat ? .45 + .55*Math.min(1, e.k ?? 1) : fs*(1 - Math.min(.25, wide*.05))*(Math.abs(this.off) > 1 ? .97 : 1)*(e.k ?? 1)*(this.dry || this.ready ? 1 : .9))), dv = vt - v, ff = (L.v[iq]**2 - L.v[ip]**2)/(2*L.len[ip]), amax = c.p.mux*grip*Math.pow(1 + FAN*c.fan, -.22)*(G*(1 + FAN*c.fan) + .62*v*v/M);
    const cars2 = e.cars && e.cars.length > 1; let thr = 0, brk = 0; if (dv > .4) thr = clamp(dv*.6, 0, 1); else if (dv > -.4 && ff > -2) thr = clamp(.35 + dv*.5, 0, 1); if (ff < -4 && dv < 1.5) { thr = 0; brk = clamp((-ff - 2 - dv*7)/amax, 0, 1); } else if (dv < -1) brk = clamp(-dv*7/amax, 0, 1);
    // Thrusters where they pay: out of corners, with room before the next braking point
    let boost = false; if (e.boost && c.p.thrust && dv > 5 && brk === 0 && Math.abs(steer) < (cars2 ? .45 : .75) && wide < 1 && !(cars2 && Math.abs(this.off) > 1 && Math.abs(L.k[ip]) > .003)) { let room = 0; for (let q = 1; q < 40; q++) { const w = (i + q*Math.round(6/T.ds)) % N; if (L.v[w] < v + 6) break; room = q*6; } const need = this.on ? 10 : 45 + v*.4; boost = room > need && c.tank > (e.gas ?? 0) + (this.on ? 0 : .04); } this.on = boost;
    return idle({ steer, thr, brk, boost });
  }
}

/* Map for route finding: 8 m squares, each with a cost of driving over it */
const CELL = 8;
// The map is built a row at a time, so the game can spread it over frames (costWarm). Asking for it early finishes it on the spot
function costMap(T) { if (!T.cost) costWarm(T, Infinity); return T.cost; }
function costWarm(T, ms) { if (T.cost) return true; const g = T.costJob || (T.costJob = costRows(T)), t = performance.now(); do { if (g.next().done) { T.costJob = null; return true; } } while (performance.now() - t < ms); return false; }
function* costRows(T) {
  T.land(0, 0); const g = T.grid, nx = Math.floor(g.nx*g.cs/CELL), nz = Math.floor(g.nz*g.cs/CELL), c = new Float32Array(nx*nz), road = new Int32Array(nx*nz).fill(-1), o = { i: -1 }, H = T.def.half, h = CELL*.33;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { if (!(i & 15)) yield; const x = g.x0 + (i+.5)*CELL, z = g.z0 + (j+.5)*CELL, q = j*nx+i; o.i = -1; T.at(x, z, o); const ad = Math.abs(o.d); let gr = Math.hypot(o.gx, o.gz), surf = o.surf, h0 = o.h;
    if (ad < H + .5 && Math.hypot(T.X[o.i]-x, T.Z[o.i]-z) < H + 3) { c[q] = 1; road[q] = o.i; }
    else { if (surf === 1 && ad < T.wall + 60) for (const [a, b] of [[h,h],[-h,h],[h,-h],[-h,-h]]) { T.at(x+a, z+b, o); if (o.surf === 1) gr = Math.max(gr, Math.hypot(o.gx, o.gz)*.9, Math.abs(o.h - h0)/(h*1.42)*.8); }
      c[q] = surf === 2 ? 9 : surf === 0 ? 1.3 : gr > .72 ? 400 : 2.4 + 26*gr*gr; if (T.tun && o.i > T.tun[0]-6 && o.i < T.tun[1]+6 && ad < T.wall + 11) c[q] = 4000; }
    const l = T.solidsAt(x, z); if (l && road[q] < 0) for (const b of l) if (b.r) { if (Math.hypot(b.x-x, b.z-z) < b.r + 4.5) c[q] += b.r > 1.5 ? 400 : 5; } else { const u = Math.cos(b.a)*(x-b.x) - Math.sin(b.a)*(z-b.z), w = Math.sin(b.a)*(x-b.x) + Math.cos(b.a)*(z-b.z); if (Math.abs(u) < b.hx + 5 && Math.abs(w) < b.hz + 5) c[q] = 4000; } }
  return T.cost = { nx, nz, c, road, x0: g.x0, z0: g.z0, id: (x, z) => clamp(Math.floor((z-g.z0)/CELL), 0, nz-1)*nx + clamp(Math.floor((x-g.x0)/CELL), 0, nx-1) };
}
// The same kind of map for a square of land around a point, for trips past the edge
function areaMap(T, cx, cz, n) {
  const F = costMap(T), x0 = Math.floor(cx/CELL - n/2)*CELL, z0 = Math.floor(cz/CELL - n/2)*CELL, c = new Float32Array(n*n), road = new Int32Array(n*n).fill(-1), city = T.def.theme === 'city', coast = T.def.theme === 'coast';
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = x0 + (i+.5)*CELL, z = z0 + (j+.5)*CELL, q = j*n+i; if (T.inside(x, z, CELL)) { const k = F.id(x, z); c[q] = F.c[k]; road[q] = F.road[k]; continue; }
    const h = T.land(x, z), gr = Math.hypot(T.land(x+4, z) - T.land(x-4, z), T.land(x, z+4) - T.land(x, z-4))/8; c[q] = coast && z < -30 && h < -3.4 ? 9 : gr > .68 ? 400 : (city ? 1.2 : 2.4) + 26*gr*gr; for (const b of T.solidsAt(x, z) || []) if (!b.r && Math.abs(x-b.x) < b.hx + 5 && Math.abs(z-b.z) < b.hz + 5) c[q] = 4000; }
  return { nx: n, nz: n, c, road, x0, z0, id: (x, z) => clamp(Math.floor((z-z0)/CELL), 0, n-1)*n + clamp(Math.floor((x-x0)/CELL), 0, n-1) };
}
// Shortest way by cost (A*). avoid: squares found blocked on the way
function search(C, x0, z0, x1, z1, avoid) {
  const { nx, nz, c } = C, a = C.id(x0, z0), b = C.id(x1, z1), D = new Float32Array(nx*nz).fill(1e18), from = new Int32Array(nx*nz).fill(-1), done = new Uint8Array(nx*nz), bx = b%nx, bz = (b/nx)|0, H = q => { const u = Math.abs(q%nx - bx), w = Math.abs(((q/nx)|0) - bz); return Math.max(u, w) + .414*Math.min(u, w); };
  const hk = [], hv = [], push = (k, q) => { let i = hk.length; hk.push(k); hv.push(q); while (i) { const p = (i-1)>>1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = q; }, pop = () => { const r = hv[0], k = hk.pop(), q = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let m = 2*i+1; if (m >= n) break; if (m+1 < n && hk[m+1] < hk[m]) m++; if (hk[m] >= k) break; hk[i] = hk[m]; hv[i] = hv[m]; i = m; } hk[i] = k; hv[i] = q; } return r; };
  D[a] = 0; push(H(a), a); while (hk.length) { const q = pop(); if (done[q]) continue; done[q] = 1; if (q === b) break; const i = q%nx, j = (q/nx)|0; for (let w = -1; w <= 1; w++) for (let u = -1; u <= 1; u++) { if (!u && !w) continue; const m = i+u, n = j+w; if (m < 0 || n < 0 || m >= nx || n >= nz) continue; const r = n*nx+m; if (done[r] || (c[r] >= 400 && c[q] < 400)) continue; const d = D[q] + (c[q] + c[r] + ((avoid && avoid.get(r)) || 0))*.5*(u && w ? 1.414 : 1); if (d < D[r]) { D[r] = d; from[r] = q; push(d + H(r), r); } } }
  let e = b; if (!done[b]) { let m = 1e18; for (let q = 0; q < done.length; q++) if (done[q] && c[q] < 400) { const k = H(q); if (k < m) { m = k; e = q; } } }
  const out = []; for (let q = e; q >= 0; q = from[q]) out.push(q); out.reverse(); out.short = e !== b; return out;
}
// How each style drives. flat: no speed target at all, only what the tyres, the bends and the view ahead allow. air, over: flying speed and clearance. lat, acc, dec in m/s2. road: share of the road's speed limit. off: top speed over open ground in m/s
const STYLE = { chill: { name: 'Chill', lat: 2.6, acc: 2.2, dec: 2.4, road: .75, off: 11, air: 30, over: 40 }, std: { name: 'Standard', lat: 4.5, acc: 4, dec: 3.6, road: 1, off: 18, air: 55, over: 28 }, max: { name: 'Mad Max', lat: 9.5, acc: 60, dec: 8, road: 99, off: 99, flat: true, air: 999, over: 16 } };
const LIMIT = { city: 20, desert: 36, gold: 29, forest: 29, alpine: 25, coast: 31, hub: 22 }; // m/s

class Fsd {
  constructor() { this.style = 'std'; this.fly = false; this.mayFly = false; this.clear(); }
  clear() { this.goal = null; this.P = null; this.loop = 0; this.want = null; this.stuck = false; this.arrived = false; this.off = 0; this.cand = 0; this.i = 0; this.tick = 0; this.still = 0; this.rev = 0; this.avoid = new Map(); this.see = []; this.vlim = 0; this.tries = 0; this.dig = 0; this.real = 0; this.block = 1e9; this.busy = 0; this.short = false; this.msg = ''; this.head = null; this.t0 = -1e3; this.last = null; this.trap = 0; this.hop = null; this.climb = undefined; this.leg = false; this.spot = null; this.up = false; this.C = null; this.alt = 0; this.need = 0; }
  cruise(dir) { const s = this.style; this.clear(); this.style = s; this.loop = dir || 2; } // 2: whichever way the car points
  roam(yaw) { this.clear(); this.head = yaw; } // straight on, for ever
  to(x, z) { this.clear(); this.goal = { x, z }; }
  // Turns squares into a smooth path. On a road it follows the lane itself
  build(pts, closed) { // pts: [x, z, stiffness]
    const x = [], z = [], w = []; let rest = 0; for (let i = 0; i + 1 < pts.length + (closed ? 1 : 0); i++) { const a = pts[i], b = pts[(i+1)%pts.length], l = Math.hypot(b[0]-a[0], b[1]-a[1]); if (l < .01) continue; let t = rest; for (; t < l; t += 2) { const f = t/l; x.push(lerp(a[0], b[0], f)); z.push(lerp(a[1], b[1], f)); w.push(lerp(a[2], b[2], f)); } rest = t - l; }
    if (!closed) { const e = pts[pts.length-1]; x.push(e[0]); z.push(e[1]); w.push(1); } const n = x.length, C = this.C;
    if (!closed) for (let r = 0; r < 160; r++) for (let q = r&1 ? 1 : n-2, s = r&1 ? 1 : -1; q > 0 && q < n-1; q += s) { const k = (1 - w[q])*.8; if (k <= 0) continue; const mx = x[q] + ((x[q-1]+x[q+1])/2 - x[q])*k, mz = z[q] + ((z[q-1]+z[q+1])/2 - z[q])*k; if (C.c[C.id(mx, mz)] > Math.max(60, C.c[C.id(x[q], z[q])])) continue; x[q] = mx; z[q] = mz; }
    const yaw = new Float64Array(n), at = i => closed ? (i+n)%n : clamp(i, 0, n-1); for (let i = 0; i < n; i++) yaw[i] = Math.atan2(x[at(i+1)]-x[at(i-1)], z[at(i+1)]-z[at(i-1)]); let k = new Float64Array(n); for (let i = 0; i < n; i++) { const a = at(i-1), b = at(i+1); k[i] = a === b ? 0 : wrapA(yaw[b]-yaw[a])/Math.max(1, Math.hypot(x[b]-x[i], z[b]-z[i]) + Math.hypot(x[i]-x[a], z[i]-z[a])); } k = blur(k, 2, closed);
    const o = { i: -1 }, on = new Uint8Array(n), gr = new Float32Array(n); for (let i = 0; i < n; i++) { if (i%60 === 0) o.i = -1; this.T.at(x[i], z[i], o); on[i] = Math.abs(o.d) < this.T.def.half + .5 ? 1 : 0; gr[i] = Math.sin(yaw[i])*o.gx + Math.cos(yaw[i])*o.gz; }
    this.P = { x, z, yaw, k, on, gr, n, closed }; this.i = 0; this.off = 0; this.cand = 0; }
  lane(dir) { const T = this.T; return -dir*(T.def.half > 4 ? T.def.half*.45 : 0); }
  plan(c, T) {
    this.T = T; this.C = costMap(T); this.leg = false; const o = c.surf, rd = T.def.half; let g = this.goal; if (!g && this.head === null) { // the loop, or first the way to it
      const dir = this.loop === 2 ? (Math.sin(c.yaw)*o.tx + Math.cos(c.yaw)*o.tz >= 0 ? 1 : -1) : this.loop; if (Math.abs(o.d) < rd + 3 && !c.lost) { const d = this.lane(dir), pts = []; for (let i = 0, s = Math.max(o.i, 0); i < T.N; i += 2) { const k = ((s + dir*i) % T.N + T.N) % T.N; pts.push([T.X[k] + T.TZ[k]*d, T.Z[k] - T.TX[k]*d, 1]); } this.loop = dir; this.build(pts, true); this.onLoop = true; return; }
      this.loop = dir; this.onLoop = false; const s0 = c.strict && c.lost ? Math.round((((c.lastS % T.L) + T.L) % T.L)/T.ds) : T.near(c.x, c.z, -1), k = ((s0 + dir*Math.round(26/T.ds)) % T.N + T.N) % T.N, d = this.lane(dir); g = { x: T.X[k] + T.TZ[k]*d, z: T.Z[k] - T.TX[k]*d }; } else this.onLoop = false;
    // Trips that leave the map go in legs: to its edge first, then square by square over whatever land is there
    let C = this.C, q; const F = Math.sin(c.yaw), D = Math.cos(c.yaw), run = c.vx > 6 ? clamp(c.vx*.7, 6, 40) : 0, spots = Cx => { const m = new Map(), put = (x, z, k) => { const i = Cx.id(x, z); m.set(i, (m.get(i) || 0) + k); }; for (const [x, z, k] of this.avoid.values()) if (Math.abs(x-c.x) < 900 && Math.abs(z-c.z) < 900) put(x, z, k); if (T.wildAt) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const t of T.wildAt(c.x + a*96, c.z + b*96) || []) put(t.x, t.z, t.r > 1.2 ? 60 : 7); return m; };
    let sx = c.x + F*run, sz = c.z + D*run; const far = !g || !T.inside(g.x, g.z, 12), out = !T.inside(c.x, c.z, 60);
    if (far || !T.inside(c.x, c.z, 12)) { const yaw = g ? Math.atan2(g.x - c.x, g.z - c.z) : this.head, rest = g ? Math.hypot(g.x - c.x, g.z - c.z) : 1e9; if (!out) { let r = 0; while (r < rest && T.inside(c.x + Math.sin(yaw)*r, c.z + Math.cos(yaw)*r, 30)) r += 10; if (C.c[C.id(sx, sz)] > 60) { sx = c.x; sz = c.z; } q = search(C, sx, sz, c.x + Math.sin(yaw)*r, c.z + Math.cos(yaw)*r, spots(C)); this.leg = true; }
      else { C = this.C = areaMap(T, c.x, c.z, 110); const av = spots(C), near = rest < 390; let bv = -1e9; if (C.c[C.id(sx, sz)] > 60) { sx = c.x; sz = c.z; } for (const t of near ? [0] : [0, .35, -.35, .8, -.8, 1.4, -1.4, 2.2, -2.2]) { const x = near ? g.x : c.x + Math.sin(yaw + t)*390, z = near ? g.z : c.z + Math.cos(yaw + t)*390, w = search(C, sx, sz, x, z, av), e = w[w.length-1], ex = C.x0 + (e%C.nx + .5)*CELL - c.x, ez = C.z0 + (((e/C.nx)|0) + .5)*CELL - c.z, val = ex*Math.sin(yaw) + ez*Math.cos(yaw) - Math.abs(t)*30 - (this.trap || 0)*(t ? 0 : 200); if (val > bv) { bv = val; q = w; } if (near || val > 230) break; } this.leg = !near; }
      if (this.leg) { const e = q[q.length-1]; g = { x: C.x0 + (e%C.nx + .5)*CELL, z: C.z0 + (((e/C.nx)|0) + .5)*CELL }; q.short = false; } }
    else { if (C.c[C.id(sx, sz)] > 60) { sx = c.x; sz = c.z; } q = search(C, sx, sz, g.x, g.z, spots(C)); }
    const pts = [[c.x, c.z, 1]]; if (sx !== c.x || sz !== c.z) pts.push([lerp(c.x, sx, .5), lerp(c.z, sz, .5), 1], [sx, sz, .7]); for (let i = 1; i < q.length - 1;) { const r = C.road[q[i]]; if (r >= 0) { let e = i; while (e + 1 < q.length - 1 && C.road[q[e+1]] >= 0) { let u = C.road[q[e+1]] - C.road[q[e]]; u -= Math.round(u/T.N)*T.N; if (Math.abs(u)*T.ds > 40) break; e++; } let u = C.road[q[e]] - r; u -= Math.round(u/T.N)*T.N; if (Math.abs(u)*T.ds > 28) { const dir = Math.sign(u), d = this.lane(dir), m = Math.abs(u), ramp = 16/T.ds; for (let a = Math.round(8/T.ds); a <= m; a += 2) { const k = ((r + dir*a) % T.N + T.N) % T.N; pts.push([T.X[k] + T.TZ[k]*d, T.Z[k] - T.TX[k]*d, clamp(Math.min(a, m-a)/ramp, .1, 1)]); } i = e + 1; continue; } }
      pts.push([C.x0 + (q[i]%C.nx + .5)*CELL, C.z0 + (((q[i]/C.nx)|0) + .5)*CELL, 0]); i++; }
    if (q.short && this.goal && this.leap(c, true)) { this.build([[c.x, c.z, 1], [c.x + F*6, c.z + D*6, 1]], false); return; } if (q.short) { const e = q[q.length-1]; g = { x: C.x0 + (e%C.nx + .5)*CELL, z: C.z0 + (((e/C.nx)|0) + .5)*CELL }; if (this.goal) { this.goal = g; this.short = true; } } pts.push([g.x, g.z, 1]); this.build(pts, false); }
  away() { const g = this.spot || this.goal, c = this.car; return (this.fly || this.leg) && g && c ? Math.hypot(g.x-c.x, g.z-c.z) : this.left(); } // distance to show
  left() { return this.P ? (this.P.closed ? this.P.n : this.P.n - 1 - this.i)*2 : 0; }
  // Land it cannot drive over: take off, and come down again once past it. all: fly the whole way
  leap(c, all) { if (!this.mayFly || !(c.p.lift > 0)) return false; this.fly = true; this.climb = undefined; this.hop = [c.x, c.z, all ? 1e9 : 650]; this.trap = 0; this.spot = null; this.tries = 0; return true; }
  // Everything solid within reach, as circles or boxes
  sense(c, T, cars) { const out = [], seen = new Set(), v = Math.max(0, c.vx), R = this.R = clamp(30 + v*v/14, 75, 240), n1 = Math.ceil(R/48), n2 = Math.ceil(R/96), add = b => { if (seen.has(b)) return; seen.add(b); const D = Math.hypot(b.x-c.x, b.z-c.z) - (b.r || Math.hypot(b.hx, b.hz)); if (D < R && !(b.r && c.y - c.gnd > b.h)) out.push(b); };
    for (let a = -n1; a <= n1; a++) for (let b = -n1; b <= n1; b++) for (const s of T.solidsAt(c.x + a*48, c.z + b*48) || []) add(s); if (T.wildAt) for (let a = -n2; a <= n2; a++) for (let b = -n2; b <= n2; b++) for (const s of T.wildAt(c.x + a*96, c.z + b*96) || []) add(s); for (const b of T.obs) add(b);
    if (cars) for (const b of cars) if (b !== c && Math.hypot(b.x-c.x, b.z-c.z) < R) out.push({ x: b.x, z: b.z, r: 1.6, car: b, wx: Math.sin(b.yaw)*b.vx, wz: Math.cos(b.yaw)*b.vx }); return this.see = out; }
  // Picks a sideways offset from the path that is clear of everything ahead
  steerRound(c, T) { const P = this.P, v = Math.max(c.vx, 2), reach = Math.max(18, v*3, Math.min(this.R || 75, v*v/14 + 10)), m = Math.min(Math.ceil(reach/2), P.closed ? P.n-1 : P.n - 1 - this.i), sx = [], sz = [], hx = [], hz = [], on = []; for (let a = 0; a <= m; a++) { const i = (this.i + a) % P.n; sx.push(P.x[i]); sz.push(P.z[i]); hx.push(Math.cos(P.yaw[i])); hz.push(-Math.sin(P.yaw[i])); on.push(P.on[i]); }
    const near = this.see.filter(b => { const r = (b.r || Math.hypot(b.hx, b.hz)) + 11; for (let a = 0; a <= m; a += 3) if (Math.abs(sx[a]-b.x) < r && Math.abs(sz[a]-b.z) < r) return true; return !!b.car; });
    if (!near.length) { this.block = 1e9; this.busy = 0; return 0; } let best = 0, bc = 1e18, bs = 1e9; const aL = Math.min((STYLE[this.style] || STYLE.std).lat, 7) + 1.5, road = T.def.half; for (let k = 0; k < 21; k++) { const d = (k&1 ? 1 : -1)*Math.ceil(k/2)*.9; const mix = Math.max(9, v*Math.sqrt(6*Math.abs(d - this.real)/aL)); let cost = d*d*.05 + (d - this.cand)**2*.16, hit = 1e9; if (on[0] && Math.abs(d) > road*.55) cost += (Math.abs(d) - road*.55)*1.2;
      for (let a = 1; a <= m && hit > 1e8; a++) { const s = a*2, q = lerp(this.real, d, smooth(0, mix, s)), x = sx[a] + hx[a]*q, z = sz[a] + hz[a]*q; for (const b of near) { const t = b.car ? s/v : 0, dx = x - b.x - (b.wx || 0)*t, dz = z - b.z - (b.wz || 0)*t; let D; if (b.r) D = Math.hypot(dx, dz) - b.r; else { const C = Math.cos(b.a), Q = Math.sin(b.a); D = Math.hypot(Math.max(0, Math.abs(C*dx - Q*dz) - b.hx), Math.max(0, Math.abs(Q*dx + C*dz) - b.hz)); } if (D < 1.55) { hit = s; break; } if (D < 2.8) cost += (2.8-D)*.35; } }
      if (hit < 1e8) cost += 4000/(hit + 4); if (cost < bc) { bc = cost; best = d; bs = hit; } } this.block = bs; this.busy = near.length; return best; }
  drive(c, T, e = {}, dt = 1/240) {
    this.car = c; const st = STYLE[this.style] || STYLE.std, v = c.vx, rest = (msg, o) => { this.msg = msg; return idle(Object.assign({ brk: 1 }, o)); };
    if (this.T !== T) { this.P = null; this.C = null; this.T = T; } if (c.wall) { this.msg = 'Driving down'; return idle({ steer: clamp(wrapA(Math.PI*(c.wall.psi < 0 ? -1 : 1) - c.wall.psi)*1.5, -1, 1), thr: c.vx < 9 ? .3 : 0, brk: c.vx > 12 ? .5 : 0 }); }
    if (this.fly || (c.air && this.up && c.hgt > 1)) { if (c.p.lift > 0) { this.up = true; return this.pilot(c, T, e, dt); } this.fly = false; } else if (this.up && !c.air) { this.up = false; this.spot = null; this.P = null; }
    if (c.air) { this.msg = 'Landing'; return idle({ soft: true }); } if (c.ride) return idle({ thr: 1 });
    if (this.arrived) return rest('Parked'); if (!this.P) this.plan(c, T); const P = this.P;
    // Nearest point on the path, looking a little way ahead only
    let b = 1e18, bi = this.i; for (let a = -4; a < 14; a++) { let i = this.i + a; if (P.closed) i = (i + P.n) % P.n; else if (i < 0 || i >= P.n) continue; const d = (P.x[i]-c.x)**2 + (P.z[i]-c.z)**2; if (d < b) { b = d; bi = i; } } this.i = bi; const i = bi, end = this.left(), hx = Math.cos(P.yaw[i]), hz = -Math.sin(P.yaw[i]), lat = (c.x-P.x[i])*hx + (c.z-P.z[i])*hz;
    if (this.leg && end < Math.max(90, v*4) && this.tick - (this.t0 || 0) > 240) { this.t0 = this.tick; const g0 = this.last, d = g0 ? Math.hypot(c.x-g0[0], c.z-g0[1]) : 1e3; this.trap = d < 120 ? (this.trap || 0) + 1 : 0; this.last = [c.x, c.z]; if (this.trap >= 2 && v < 40 && this.leap(c)) return idle(); this.plan(c, T); return idle({ thr: .2 }); }
    if (!P.closed && (end < 3 || (end < 9 && Math.abs(v) < .4))) { if (this.goal) { if (Math.abs(v) < .3) this.arrived = true; return rest(this.arrived ? 'Parked' : 'Parking'); } this.P = null; if (this.head === null && Math.abs(c.surf.d) < T.def.half + 3) { this.plan(c, T); return this.drive(c, T, e, dt); } return idle(); }
    if (Math.sqrt(b) > 16) { this.P = null; if (++this.tries > 40) { this.stuck = true; return rest('No way through'); } return idle(); }
    if (this.tick++ % 12 === 0) { if (this.tick % 48 === 1 || (e.cars && e.cars.length > 1)) this.sense(c, T, e.cars); this.real = clamp(lerp(this.off, lat, .6), this.off - 3, this.off + 3); this.cand = this.steerRound(c, T);
      // Fastest speed now that still allows every bend, drop and stop ahead
      let u = 1e3; const m = Math.min(Math.ceil((20 + v*v/(2*st.dec)*1.25)/2), P.closed ? P.n - 1 : P.n - 1 - i), wet = e.grip ?? 1; for (let a = 0; a <= m; a++) { const j = (i+a) % P.n, s = Math.max(0, a*2 - 2), q = Math.max(1e-4, Math.abs(P.k[j])), jj = Math.min(P.n-1, j+3), kv = Math.max(0, (P.gr[Math.max(0, j-3)] - P.gr[jj])/12); const mu = st.flat ? c.p.muy*wet*Math.pow(1 + FAN*c.fan, -.22)*(P.on[j] ? .8 : .8*.52) : 0, fq = q - mu*.62/M; let w = Math.min(st.flat ? fq > 1e-4 ? Math.sqrt(mu*G*(1 + FAN*c.fan)*(P.on[j] ? 1 : .55)/fq) : 1e3 : Math.sqrt((P.on[j] ? st.lat : Math.min(st.lat, 6))*wet/q), P.on[j] ? (LIMIT[T.def.theme] || 25)*st.road : st.off*(1 - .45*Math.min(1, Math.abs(P.gr[j]))), kv > 1e-3 ? Math.sqrt((st.flat ? 11 : 6)/kv) : 1e3); u = Math.min(u, Math.sqrt(w*w + 2*(st.flat ? P.on[j] ? 13 : 7 : st.dec)*wet*s)); }
      if (st.flat && !P.on[Math.min(P.n-1, i + 20)]) u = Math.min(u, Math.sqrt(2*7*Math.max(this.R || 75, 75) + 200)); if (this.leg) u = Math.min(u, Math.sqrt(2*6*Math.max(4, end - 20)));
      if (!P.closed && this.goal) u = Math.min(u, Math.sqrt(2*st.dec*.8*Math.max(0, end - 2.5)) + .6); if (this.block < 1e8) u = Math.min(u, Math.sqrt(2*st.dec*Math.max(0, this.block - 4.5))); if (this.busy > 5 && !P.on[i]) u = Math.min(u, Math.max(st.flat ? 17 : 10, Math.min(st.off, 60)*(1 - this.busy*.025))); this.vlim = u; }
    this.off += clamp(this.cand - this.off, -dt*(1.2 + Math.abs(v)*.16), dt*(1.2 + Math.abs(v)*.16));
    const he = wrapA(c.yaw + (v > 3 ? Math.atan2(c.vy, v) : 0) - P.yaw[i]), err = lat - this.off;
    // Not moving although it should: back out, remember the spot, find another way
    if (this.rev > 0) { this.rev -= dt; this.msg = 'Backing up'; if (this.rev <= 0) { this.P = null; return idle({ brk: v < -.5 ? 0 : .3, thr: v < -.5 ? .5 : 0 }); } return idle({ brk: .8, noRev: false, steer: clamp((he + clamp(err*.12, -.6, .6))*1.6, -1, 1) }); }
    this.still = Math.abs(v) < .7 ? this.still + dt : Math.max(0, this.still - dt*2); if (this.still > 1.4) { this.still = 0; this.tries++; if (this.tries > 5 && this.leap(c)) return idle(); if (this.tries > 12) { this.stuck = true; return rest('No way through'); } const C = this.C, F = Math.sin(c.yaw), D = Math.cos(c.yaw); for (const s of [3, 8]) { const x = c.x + F*s, z = c.z + D*s, q = C.id(x, z), k = Math.floor(x/CELL) + '_' + Math.floor(z/CELL); if (C.road[q] < 0) this.avoid.set(k, [x, z, ((this.avoid.get(k) || [0,0,0])[2]) + 40]); } this.rev = 1.6 + Math.random()*1.2; }
    if (this.tries && Math.abs(v) > 8) this.tries = Math.max(0, this.tries - dt*.3);
    let vt = this.vlim; if (Math.abs(he) > .6 || Math.abs(err) > 5) vt = Math.min(vt, Math.abs(he) > 1.2 ? 4.5 : 9); if (this.block < 6) vt = Math.max(vt, 0); const j = P.closed ? (i + Math.round(Math.max(v, 0)*.12/2)) % P.n : Math.min(P.n-1, i + Math.round(Math.max(v, 0)*.12/2));
    this.dig = vt - v > .8 && v < 9 ? Math.min(7, (this.dig || 0) + dt*3.5) : Math.max(0, (this.dig || 0) - dt*8);
    let steer = Math.abs(he) > 1.3 ? -Math.sign(he) : hold(c, P.k[j], err, he, v > 25 ? 1.7 : 1.5), a = clamp((vt - v)*1.6, -st.dec*1.5, st.acc), grade = (c.g || G)*(Math.sin(c.yaw)*c.surf.gx + Math.cos(c.yaw)*c.surf.gz), need = a + grade + this.dig + (.3*v*v + (c.surf.surf ? c.surf.surf === 2 ? 420 : 95 : 7)*v)/M;
    let thr = 0, brk = 0; if (need > 0 && vt > .3) thr = clamp(need/Math.min(c.p.force/M, c.p.power/M/Math.max(v, 1)), .02, 1); else if (vt - v < -.3 || vt <= .3) { const am = Math.max(4, c.p.mux*(e.grip ?? 1)*(c.surf.surf ? .52 : 1)*G*1.1); brk = clamp((-need - (v > 4 ? 2.6 : 0))/am, 0, 1); if (vt <= .3 && v < 2) brk = Math.max(brk, .3); if (!brk) thr = need < -2.6 ? 0 : .03; } else thr = .03;
    if (e.gas) { thr = Math.max(thr, e.gas); if (e.gas > .5) brk = 0; } const s = c.surf.surf;
    this.msg = this.rev > 0 ? 'Backing up' : this.block < 1e8 ? 'Waiting for a gap' : this.jets ? 'Flat out' : Math.abs(this.cand) > .5 ? 'Going around' : !this.goal && !this.onLoop && this.head === null ? 'Finding the road' : s === 2 ? 'On the water' : s ? 'Off-road' : 'Driving'; this.speed = vt; const boost = !!(st.flat && c.p.thrust && vt - v > (this.jets ? 2 : 9) && v > 3 && !brk && Math.abs(steer) < .5 && Math.abs(he) < .2 && Math.abs(err) < 1.5 && this.block > 1e8 && c.tank > (this.jets ? .02 : .12)); this.jets = boost; return idle({ steer, thr, brk, boost, noRev: true });
  }
  // Flat ground or a roof to land on, closest to (x, z)
  site(T, x, z) { const o = { i: -1 }, H = (x, z) => { let h = T.at(x, z, Object.assign(o, { i: -1 })).h, wet = o.surf === 2, block = false; for (const b of T.solidsAt(x, z) || []) { if (b.r) { if (Math.hypot(b.x-x, b.z-z) < b.r + 3.5) block = true; continue; } const C = Math.cos(b.a), Q = Math.sin(b.a), u = Math.abs(C*(x-b.x) - Q*(z-b.z)) - b.hx, w = Math.abs(Q*(x-b.x) + C*(z-b.z)) - b.hz; if (u < -4 && w < -4) h = Math.max(h, b.top); else if (u < 4 && w < 4) block = true; } if (T.wildAt) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of T.wildAt(x + a*5, z + b*5) || []) if (Math.hypot(t.x-x, t.z-z) < t.r + 3) block = true; return block ? null : [h, wet ? 9 : 0]; };
    let best = null, bc = 1e9; for (let r = 0; r <= 120; r += 6) { for (let k = 0; k < Math.max(1, r/3); k++) { const a = k/Math.max(1, r/3)*6.283, X = x + Math.sin(a)*r, Z = z + Math.cos(a)*r, h = H(X, Z); if (!h) continue; let d = 0; for (const [u, w] of [[3,0],[-3,0],[0,3],[0,-3]]) { const m = H(X+u, Z+w); d = Math.max(d, m ? Math.abs(m[0] - h[0]) : 9); } const s = r*.05 + d*3 + h[1]; if (s < bc) { bc = s; best = { x: X, z: Z, h: h[0] }; } } if (bc < 1.2 + r*.05) break; } return best || { x, z, h: T.at(x, z, { i: -1 }).h }; }
  // Flying: hold a height above everything ahead, point at the target, tilt to speed up or slow down, come down on a clear spot
  pilot(c, T, e, dt) {
    const st = STYLE[this.style] || STYLE.std, v = c.vx, F = Math.sin(c.yaw), D = Math.cos(c.yaw), past = this.hop && Math.hypot(c.x - this.hop[0], c.z - this.hop[1]) > this.hop[2] && c.surf.surf !== 2 && Math.hypot(c.surf.gx, c.surf.gz) < .4, fly = o => idle(Object.assign({ hold: true, alt: this.alt, freeLift: true, soft: true }, o)), end = this.fly ? this.goal : (this.spot = this.spot || this.site(T, c.x + F*(20 + v*v/5), c.z + D*(20 + v*v/5)));
    if (past && this.fly) { this.fly = false; this.hop = null; this.spot = null; return this.pilot(c, T, e, dt); }
    if (this.arrived) { this.msg = 'Parked'; return idle({ brk: 1 }); } if (this.fly && end && !this.spot) { this.spot = this.site(T, end.x, end.z); this.fine = false; }
    const t = this.spot; let gx, gz, near = 1e9; if (t) { gx = t.x; gz = t.z; near = Math.hypot(gx - c.x, gz - c.z); if (!this.fine && near < 90) { const n = this.site(T, gx, gz); this.fine = true; Object.assign(t, n); } } else if (this.loop) { const dir = this.loop === 2 ? (this.loop = F*c.surf.tx + D*c.surf.tz >= 0 ? 1 : -1) : this.loop, k = ((T.near(c.x, c.z, -1) + dir*Math.round((35 + v*1.7)/T.ds)) % T.N + T.N) % T.N; gx = T.X[k]; gz = T.Z[k]; } else { gx = c.x + Math.sin(this.head ?? c.yaw)*500; gz = c.z + Math.cos(this.head ?? c.yaw)*500; }
    const ex = gx - c.x, ez = gz - c.z, f = ex*F + ez*D, he = near < 5 ? 0 : wrapA(Math.atan2(ex, ez) - c.yaw);
    if (this.tick++ % 12 === 0 || this.climb === undefined) { // tallest thing below the way ahead, and how soon it has to be cleared
      let need = -1e9, lim = 1e3; const o = this.ao = this.ao || { i: -1 }, yaw = c.yaw + clamp(he, -.6, .6)*.6, a = Math.sin(yaw), b = Math.cos(yaw), len = Math.min(near + 10, 50 + v*7); for (let s = -10; s <= len; s += 10) for (const w of [-7 - v*.12, 0, 7 + v*.12]) { const x = c.x + a*s + b*w, z = c.z + b*s - a*w; let h = T.at(x, z, Object.assign(o, { i: -1 })).h; for (const q of T.solidsAt(x, z) || []) if (q.r ? Math.hypot(q.x-x, q.z-z) < q.r + 8 : Math.hypot(q.x-x, q.z-z) < Math.hypot(q.hx, q.hz) + 9) h = Math.max(h, q.r ? T.land(x, z) + q.h : q.top); if (T.wildAt) for (const q of T.wildAt(x, z) || []) if (Math.hypot(q.x-x, q.z-z) < q.r + 8) h = Math.max(h, T.land(q.x, q.z) + q.h); const up = h + 7 - c.y; if (up > 0) lim = Math.min(lim, Math.max(0, s - 14)*20/up); need = Math.max(need, h); }
      this.need = need + st.over; this.climb = lim; this.see = []; if (this.tick % 48 < 13) this.sense(c, T, e.cars); }
    const landing = t && near < 16; let cap = Math.min(st.air, c.p.vmax*.97, this.climb); if (!landing && c.y < this.need - st.over*.75) cap = Math.min(cap, 6); cap *= clamp(1.25 - Math.abs(he)*1.3, 0, 1); if (t) cap = Math.min(cap, Math.sqrt(2*(1.7 + .12*Math.min(v, 30)*.1)*Math.max(0, near - 1.2)));
    if (landing) { cap = clamp(f*.55, -3, 6); const down = clamp((c.y - t.h)*.55, .7, 9); this.alt = near < 6 || c.y > t.h + 14 ? c.y - down/.9 : c.y; } else { const go = this.need; this.alt = go > c.y ? go : Math.max(go, c.y - (st.flat ? 9 : 5)); }
    if (landing && !c.air && Math.abs(v) < 1.5) { this.spot = null; this.up = false; if (this.fly && this.goal) this.arrived = true; this.P = null; this.msg = 'Parked'; return idle({ brk: 1 }); }
    if (!c.air && v > Math.max(25, this.climb*.8)) { this.msg = 'Braking to take off'; return idle({ brk: 1, steer: clamp(he, -.3, .3) }); }
    const a = (cap - v)*.9, k = clamp(a/4.2, -1, 1), boost = !!(st.flat && c.p.thrust && cap - v > (this.jets ? 3 : 14) && Math.abs(he) < .12 && c.hgt > 12 && near > 700 && c.tank > (this.jets ? .02 : .15)); this.jets = boost; this.vlim = this.speed = cap;
    this.msg = !c.air || (c.y < this.need - st.over*.75 && !landing && v < 9) ? 'Taking off' : landing ? 'Landing' : t && near < 200 ? 'On approach' : this.climb < 60 && this.need > c.y + 4 ? 'Climbing over' : boost ? 'Flat out' : 'Flying';
    return fly({ steer: clamp(he*2.4 - c.r*.5, -1, 1), thr: Math.max(k, 0), brk: Math.max(-k, 0), boost, down: !!(landing && c.hgt < .4) });
  }
  // Points of the way through the air, for drawing: [x, z, height]
  sky(n) { const c = this.car, out = []; if (!c) return out; const t = this.spot, yaw = t ? Math.atan2(t.x-c.x, t.z-c.z) : this.loop || this.head === null ? c.yaw : this.head, L = t ? Math.min(420, Math.hypot(t.x-c.x, t.z-c.z)) : 420; for (let k = 0; k < n; k++) { const s = k/(n-1)*L, w = smooth(0, 1, k/(n-1)), x = lerp(c.x + Math.sin(c.yaw)*s, c.x + Math.sin(yaw)*s, w), z = lerp(c.z + Math.cos(c.yaw)*s, c.z + Math.cos(yaw)*s, w); out.push([x, z, lerp(c.y, Math.max(this.need, c.y*.2 + this.need*.8), smooth(0, 160, s)) - .8]); } if (t && L < 419) out.push([t.x, t.z, t.h + .3]); return out; }
  // Next bend worth announcing: [metres, direction]
  turn() { const P = this.P; if (!P || this.fly) return null; for (let a = 4; a < 150; a++) { let i = this.i + a; if (P.closed) i %= P.n; else if (i >= P.n - 6) return null; let s = 0; for (let k = 0; k < 14; k++) s += wrapA(P.yaw[P.closed ? (i+k+1)%P.n : Math.min(P.n-1, i+k+1)] - P.yaw[P.closed ? (i+k)%P.n : Math.min(P.n-1, i+k)]); if (Math.abs(s) > .7) return [a*2, Math.sign(s)]; } return null; }
}
return { Racer, Fsd, STYLE, costMap, costWarm, areaMap, raceLine, CELL };
})();
if (typeof module !== 'undefined') module.exports = PILOT;
