// Vehicle physics and track geometry. No rendering code in here, so it also runs under Node.
const SIM = (() => {
if (typeof ISLAND === 'undefined' && typeof require !== 'undefined') globalThis.ISLAND = require('./island.js');
const G0 = 9.81; let G = G0, RHO = 1; const world_ = d => { G = d.g || G0; RHO = d.air ?? 1; }, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));

/* Track definitions. Each point is [x, z, height, corner radius]. The layout is straights joined by arcs. */
const TRACKS = [
 { id:'island', name:'Playground Island', note:'Volcano jump, big wheel, loop, half pipe, pirate ship and a village by the sea', theme:'island', half:8, wall:11, cell:26, start:44, volcano:{ x:770, z:190, r:340, h:235 },
   pts:[[-620,300,0,110],[425,300,0,120],[470,-70,9,100],[250,-330,20,110],[-160,-250,14,120],[-330,-420,11,90],[-650,-330,5,110],[-560,0,2,120]],
   rides:[{kind:'loop',x:-40,z:252,r:13},{kind:'cork',x:20,z:276,r:4.6,len:120}], obs:[] },
 { id:'proving', name:'Proving Ground', note:'Original. Banked oval, drag strip, skidpad, slalom, jump ramp', theme:'desert', half:9, wall:11, cell:40, start:300, open:true, bankTop:.58,
   pts:[[1200,0,0,400],[-1200,0,0,400],[-1200,800,0,400],[1200,800,0,400]],
   pads:[{t:'r',x0:-720,x1:760,z0:104,z1:136},{t:'c',x:-560,z:400,r:95},{t:'r',x0:-380,x1:330,z0:330,z1:380},{t:'r',x0:-300,x1:400,z0:470,z1:640},{t:'r',x0:460,x1:1060,z0:320,z1:360},
     {t:'r',x0:-740,x1:-700,z0:0,z1:420},{t:'r',x0:-700,x1:900,z0:225,z1:245},{t:'r',x0:360,x1:400,z0:235,z1:640},{t:'r',x0:460,x1:490,z0:225,z1:360},{t:'r',x0:-330,x1:-300,z0:225,z1:640},{t:'r',x0:20,x1:330,z0:668,z1:722},{t:'r',x0:360,x1:400,z0:630,z1:700}],
   ramps:[{x:700,z:340,len:26,w:12,h:2.6}],
   rides:[{kind:'loop',x:-60,z:352,r:12},{kind:'cork',x:-140,z:510,r:4.6,len:170},{kind:'demo',x:260,z:690,r:8,shift:9}],
   obs:[...[0,1,2,3,4,5,6,7].map(i => ({x:120+i*2.6,z:600,r:1.1,h:1.35,car:1})), ...[0,1,2,3,4,5].map(i => ({x:229+i*3,z:699,r:1.3,h:4.1,semi:i === 0}))] },
 { id:'laguna', name:'Corkscrew Hills', note:'Inspired by Laguna Seca', theme:'gold', half:6.5, wall:15, cell:20, start:60, north:true,
   pts:[[-215,-10,4,28],[330,0,12,300],[650,70,2,48],[610,275,0,50],[300,215,4,55],[255,500,8,60],[690,560,14,55],[720,800,24,90],[430,930,34,120],[60,850,58,150],[-85,855,60,24],[-95,735,46,26],[-215,690,36,70],[-250,420,22,130],[-120,270,14,60],[-215,140,8,60]] },
 { id:'spa', name:'Ardennes Forest', note:'Inspired by Spa-Francorchamps', theme:'forest', half:7, wall:16, cell:28, start:60, north:true,
   pts:[[-60,-420,30,200],[-10,20,32,20],[95,10,30,24],[265,-400,4,60],[345,-440,2,55],[430,-600,34,110],[1000,-880,60,900],[1420,-1090,72,55],[1430,-1210,70,45],[1540,-1300,66,60],[1470,-1450,58,70],[1130,-1500,44,60],[1050,-1340,38,30],[880,-1360,32,45],[830,-1720,18,150],[1100,-1880,10,90],[1130,-2030,8,60],[1010,-2230,4,80],[760,-2190,2,110],[330,-1600,10,500],[-60,-1000,22,260],[-140,-640,28,24],[-70,-590,28,22]] },
 { id:'pass', name:'Stelvio Climb', note:'Inspired by the Stelvio Pass. Hairpins and drops', theme:'alpine', half:5, wall:7.2, cell:13, start:60,
   pts:[[-260,0,0,80],[395,0,10,33],[395,68,16,33],[50,68,40,33],[50,136,46,33],[420,136,70,33],[420,204,76,33],[40,204,102,33],[40,272,108,33],[400,272,130,60],[430,470,140,90],[180,540,138,90],[60,680,130,80],[-200,600,112,90],[-330,680,100,60],[-480,520,78,90],[-360,350,56,80],[-500,200,34,80],[-440,20,8,70]] },
 { id:'city', name:'Neon District', note:'Original street circuit between towers', theme:'city', half:7, wall:9, cell:40, start:80,
   pts:[[-420,0,0,30],[540,0,0,28],[540,240,0,28],[300,240,0,24],[300,480,0,28],[660,480,0,60],[660,840,0,32],[180,840,6,32],[180,600,6,24],[-60,600,0,24],[-60,840,0,28],[-420,840,0,60],[-420,480,0,28],[-180,480,0,24],[-180,240,0,24],[-420,240,0,28]] },
 { id:'coast', name:'Pacific Highway', note:'Original. Fast coast road with tunnel and 250 mph straight', theme:'coast', half:8, wall:11, cell:45, start:200,
   pts:[[-1700,0,8,350],[1500,0,8,300],[1950,420,16,280],[1750,950,30,260],[1200,900,42,240],[800,1250,55,260],[250,1050,48,300],[-350,1300,40,280],[-950,1000,34,240],[-1450,1200,26,260],[-2050,800,18,300],[-2100,200,10,260]], tunnel:[.62,.68] },
 { id:'hub', name:'Hub', note:'Drive through a gate to enter a track', theme:'hub', half:7, wall:10, cell:30, start:20, open:true, bankTop:0,
   pts:[[150,-150,0,110],[-150,-150,0,110],[-150,150,0,110],[150,150,0,110]], pads:[{t:'c',x:0,z:0,r:150}], ramps:[] },
];

// Value noise shared by the hills you see and the hills you drive on
const noise = (x, z) => { const h = (a, b) => { const s = Math.sin(a*127.1 + b*311.7)*43758.5453; return s - Math.floor(s); }, i = Math.floor(x), j = Math.floor(z), u = x-i, v = z-j, a = u*u*(3-2*u), b = v*v*(3-2*v); return lerp(lerp(h(i,j), h(i+1,j), a), lerp(h(i,j+1), h(i+1,j+1), a), b); };
const HILLS = { island: 30, desert: 60, gold: 70, forest: 85, alpine: 210, city: 0, coast: 95, hub: 45, moon: 40, canyon: 0, sky: 0 }, SEA = -3.4;

function makeRide(d) {
  if (d.kind === 'loop') { const len = 2*Math.PI*d.r; return Object.assign({}, d, { len, at: s => { const a = clamp(s/d.r, 0, 2*Math.PI); return { x: d.x + d.r*Math.sin(a), y: d.r*(1-Math.cos(a)), z: d.z + 11*smooth(0, 1, a/(2*Math.PI)), pitch: a, roll: 0, up: Math.cos(a), slope: Math.sin(a), k: 1/d.r }; } }); }
  // The launch demo: a half loop that ends upside down at the top, pointing back the way the car came
  if (d.kind === 'demo') return Object.assign({}, d, { len: Math.PI*d.r, at: s => { const a = clamp(s/d.r, 0, Math.PI); return { x: d.x + d.r*Math.sin(a), y: d.r*(1-Math.cos(a)), z: d.z + d.shift*smooth(0, 1, a/Math.PI), pitch: a, roll: 0, up: Math.cos(a), slope: Math.sin(a), k: 1/d.r }; } });
  return Object.assign({}, d, { at: s => { const u = s/d.len, a = Math.PI*(smooth(0, .34, u) + smooth(.66, 1, u)); return { x: d.x + s, y: d.r*(1-Math.cos(a)), z: d.z - d.r*Math.sin(a)*1, pitch: 0, roll: a, up: Math.cos(a), slope: 0, k: 0 }; } });
}
function buildTrack(def) {
  // Fillet the polygon, then resample evenly
  const P = def.north ? def.pts.map(p => [p[0], -p[1], p[2], p[3]]) : def.pts, n = P.length, raw = [];
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n];
    let ux = a[0]-b[0], uz = a[1]-b[1], vx = c[0]-b[0], vz = c[1]-b[1];
    const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz); ux/=lu; uz/=lu; vx/=lv; vz/=lv;
    const ang = Math.acos(clamp(ux*vx + uz*vz, -1, 1)), tn = Math.tan(ang / 2);
    const cut = Math.min(b[3] / tn, lu * .499, lv * .499), r = cut * tn, turn = Math.PI - ang;
    const bx = ux+vx, bz = uz+vz, bl = Math.hypot(bx, bz) || 1, cd = Math.hypot(r, cut);
    const cx = b[0]+bx/bl*cd, cz = b[1]+bz/bl*cd, sx = b[0]+ux*cut, sz = b[1]+uz*cut, ex = b[0]+vx*cut, ez = b[1]+vz*cut;
    const a0 = Math.atan2(sz-cz, sx-cx), da = wrapA(Math.atan2(ez-cz, ex-cx) - a0), m = Math.max(2, Math.ceil(turn * r / 1.5));
    for (let k = 0; k <= m; k++) raw.push([cx + Math.cos(a0+da*k/m)*r, cz + Math.sin(a0+da*k/m)*r, k === m >> 1 ? b[2] : null]);
  }
  const cum = [0]; for (let i = 1; i <= raw.length; i++) { const p = raw[i-1], q = raw[i % raw.length]; cum.push(cum[i-1] + Math.hypot(q[0]-p[0], q[1]-p[1])); }
  const len0 = cum[raw.length], N = Math.round(len0 / 2);
  let X = new Float64Array(N), Z = new Float64Array(N), H = new Float64Array(N);
  for (let i = 0, j = 0; i < N; i++) { const s = i * len0 / N; while (cum[j+1] < s) j++; const f = (s-cum[j]) / (cum[j+1]-cum[j] || 1), p = raw[j], q = raw[(j+1) % raw.length]; X[i]=lerp(p[0],q[0],f); Z[i]=lerp(p[1],q[1],f); }
  const hk = []; raw.forEach((p, i) => { if (p[2] !== null) hk.push([cum[i], p[2]]); });
  for (let i = 0; i < N; i++) { const s = i*len0/N; let j = hk.findIndex(k => k[0] > s); const b = j < 0 ? [hk[0][0]+len0, hk[0][1]] : hk[j], a = j < 0 ? hk[hk.length-1] : j === 0 ? [hk[hk.length-1][0]-len0, hk[hk.length-1][1]] : hk[j-1]; H[i] = lerp(a[1], b[1], (s-a[0])/(b[0]-a[0])); }
  const blur = (A, w) => { const o = new Float64Array(N); let sum = 0; for (let k = -w; k <= w; k++) sum += A[(k+N) % N]; for (let i = 0; i < N; i++) { o[i] = sum/(2*w+1); sum += A[(i+w+1) % N] - A[(i-w+N) % N]; } return o; };
  X = blur(blur(X, 3), 3); Z = blur(blur(Z, 3), 3); H = blur(blur(H, 14), 14);
  // Rotate so that sample 0 is the start line
  const off = Math.round(def.start / 2), rot = A => Float64Array.from(A, (_, i) => A[(i + off) % N]); 
  // def.start counts from the first corner exit
  let first = 0; { const m0 = raw.findIndex((p, i) => i > 0 && p[2] !== null); first = 0; for (let i = 0; i < N; i++) { const a = (i+N-2)%N, b=(i+2)%N, h0=Math.atan2(X[i]-X[a],Z[i]-Z[a]), h1=Math.atan2(X[b]-X[i],Z[b]-Z[i]); if (i*2 > hk[0][0] && Math.abs(wrapA(h1-h0)) < .002) { first = i; break; } } }
  const sh = A => Float64Array.from(A, (_, i) => A[(i + first + off) % N]);
  X = sh(X); Z = sh(Z); H = sh(H);
  const TX = new Float64Array(N), TZ = new Float64Array(N), K = new Float64Array(N), DH = new Float64Array(N); let L = 0; const S = new Float64Array(N+1);
  for (let i = 0; i < N; i++) { const j = (i+1)%N; S[i] = L; L += Math.hypot(X[j]-X[i], Z[j]-Z[i]); } S[N] = L;
  const ds = L / N;
  for (let i = 0; i < N; i++) { const a = (i+N-1)%N, b = (i+1)%N; let tx = X[b]-X[a], tz = Z[b]-Z[a], l = Math.hypot(tx, tz); TX[i] = tx/l; TZ[i] = tz/l; DH[i] = (H[b]-H[a])/l; }
  for (let i = 0; i < N; i++) { const a = (i+N-3)%N, b = (i+3)%N; K[i] = wrapA(Math.atan2(TX[b],TZ[b]) - Math.atan2(TX[a],TZ[a])) / (6*ds); }
  const KS = blur(K, 5);
  let B; // tan of bank angle; positive leans into a left turn
  if (def.open) B = blur(blur(Float64Array.from(KS, k => Math.abs(k) > .001 ? def.bankTop : 0), 40), 40);
  else B = blur(Float64Array.from(KS, k => clamp(k * 6, -.08, .08)), 10);
  const T = { def, N, L, ds, X, Z, H, TX, TZ, K: KS, DH, B, half: def.half, wall: def.wall, wallL: def.open ? 1e9 : def.wall, pads: def.pads || [], ramps: def.ramps || [], rides: (def.rides || []).map(makeRide), obs: (def.obs || []).slice(), prof: null, solid: new Map(), tun: def.tunnel ? def.tunnel.map(f => Math.floor(f*N)) : null };

  T.near = (x, z, hint) => {
    let i = hint, best = 1e18;
    if (!(i >= 0 && i < N)) { for (let j = 0; j < N; j += 4) { const d = (X[j]-x)**2 + (Z[j]-z)**2; if (d < best) { best = d; i = j; } } } // no hint, or a hint from another track (a stale index past the end gives NaN)
    best = (X[i]-x)**2 + (Z[i]-z)**2;
    for (let dir = -1; dir <= 1; dir += 2) for (let k = 1, j = i; k < 24; k++) { j = (j + dir + N) % N; const d = (X[j]-x)**2 + (Z[j]-z)**2; if (d < best) { best = d; i = j; } else if (k > 3) break; }
    return i;
  };
  /* Land. One height grid for the whole map. The renderer draws exactly these triangles, so the car drives on what you see.
     Past the edge of the grid the edge heights simply carry on, so the world has no end. */
  T.edge = (i, d) => def.open ? B[i]*clamp(def.half - d, 0, 2*def.half + 3)**2/(4*def.half) : H[i] - B[i]*d;
  const crater = (x, z) => { if (def.theme !== 'moon') return 0; const h = (a, b, c) => { const s = Math.sin(a*127.1 + b*311.7 + c*74.7)*43758.5453; return s - Math.floor(s); }; let y = 0; const A = Math.floor(x/170), B = Math.floor(z/170); for (let a = A-1; a <= A+1; a++) for (let b = B-1; b <= B+1; b++) { if (h(a,b,9) > .7) continue; const r = 25 + h(a,b,1)*60, d = Math.hypot(x - (a + .2 + h(a,b,2)*.6)*170, z - (b + .2 + h(a,b,3)*.6)*170)/r; if (d < 1) y -= r*.24*(1 - d*d); y += r*.09*Math.max(0, 1 - Math.abs(d-1)*2.5); } return y; };
  const island = def.theme === 'island';
  const makeLand = () => {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < N; i += 4) { x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); z0 = Math.min(z0, Z[i]); z1 = Math.max(z1, Z[i]); }
    const mg = def.theme === 'city' ? 380 : 620, cs = Math.max(13, def.cell*.5), hills = HILLS[def.theme], coast = def.theme === 'coast', st = Math.max(3, Math.round(16/ds)); x0 -= mg; x1 += mg; z0 -= mg; z1 += mg; const nx = Math.ceil((x1-x0)/cs), nz = Math.ceil((z1-z0)/cs), h = new Float32Array((nx+1)*(nz+1));
    const inside = (x, z) => { let c = false; for (let i = 0, j = N - st; i < N; j = i, i += st) if ((Z[i] > z) !== (Z[j] > z) && x < (X[j]-X[i])*(z-Z[i])/(Z[j]-Z[i]) + X[i]) c = !c; return c; };
    const height = (x, z) => { let sw = 0, sh = 0, b = 1e18; for (let i = 0; i < N; i += st) { const d = (X[i]-x)**2 + (Z[i]-z)**2, w = 1/(d*d + 1); sw += w; sh += w*H[i]; if (d < b) b = d; } b = Math.sqrt(b); if (def.land) return def.land(x, z, b); // a track may set its own land, even inside an open loop
      if (def.open && inside(x, z)) return -.10;
      const near = def.wall + cs*1.45 + 4, k = smooth(near, near + 190, b), f = noise(x*.0042+9, z*.0042+4)*.62 + noise(x*.013, z*.013)*.28 + noise(x*.04, z*.04)*.1; let y = sh/sw - .5 - Math.min(near, b)*.012 + k*(f*f*2.1*hills - hills*.12); if (coast) y = lerp(y, -14, smooth(-16, -70, z)); if (island) y = ISLAND.land(x, z, y);
      return y + crater(x, z)*smooth(near, near + 40, b); };
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) h[j*(nx+1)+i] = height(x0+i*cs, z0+j*cs);
    const D = T.grid = { x0, z0, cs, nx, nz, h, inside, skL: new Float32Array(N), skR: new Float32Array(N) };
    // Keep the land under the road, whatever the hills do
    for (let r = 0; r < 4; r++) for (let i = 0; i < N; i += 2) for (let d = -def.wall; d <= def.wall; d += def.wall/3) { if (def.open && d > def.half) continue; const x = X[i]+TZ[i]*d, z = Z[i]-TX[i]*d, over = T.land(x, z) - (T.edge(i, d) - .22); if (over > 0) { const a = Math.floor((x-x0)/cs), b = Math.floor((z-z0)/cs), q = b*(nx+1)+a; for (const k of [q, q+1, q+nx+1, q+nx+2]) h[k] -= over*1.02; } }
    // How far the bank beside the road may reach before it meets a bend or another stretch of road
    for (const [A, sd] of [[D.skL, 1], [D.skR, -1]]) { for (let i = 0; i < N; i += 4) { let w = 18; for (; w > 3; w -= 2.5) { const d = sd*(def.wall + w), x = X[i]+TZ[i]*d, z = Z[i]-TX[i]*d, j = T.near(x, z, -1); if (Math.hypot(X[j]-x, Z[j]-z) > (def.wall + w)*.96) break; } A[i] = Math.max(3, w); } for (let i = 0; i < N; i++) if (i%4) { const a = i - i%4, b = (a+4) % N; A[i] = lerp(A[a], A[b - b%4], (i%4)/4); } }
  };
  // Past the map the same hills go on for ever. Heights at grid corners, so what is drawn and what is driven on match
  let Hm = 0; for (let i = 0; i < N; i++) Hm += H[i]/N; if (def.farH !== undefined) Hm = def.farH + 1.4; const memo = new Float64Array(8192).fill(NaN), mi = new Int32Array(8192), mj = new Int32Array(8192);
  T.node = (i, j) => { const g = T.grid; if (i >= 0 && j >= 0 && i <= g.nx && j <= g.nz) return g.h[j*(g.nx+1)+i]; const q = ((i*73) ^ (j*151)) & 8191; if (mi[q] === i && mj[q] === j && memo[q] === memo[q]) return memo[q]; const x = g.x0 + i*g.cs, z = g.z0 + j*g.cs, a = clamp(i, 0, g.nx), b = clamp(j, 0, g.nz), out = Math.hypot(i-a, j-b)*g.cs, hills = HILLS[def.theme], big = (.45 + 1.5*noise(x*.0011+3, z*.0011+8))*(def.theme === 'alpine' ? .55 : 1), f = noise(x*.0042+9, z*.0042+4)*.62 + noise(x*.013, z*.013)*.28 + noise(x*.04, z*.04)*.1; let y = Hm - 1.4 + (f*f*2.1 - .12)*hills*big; if (def.theme === 'coast') y = lerp(y, -14, smooth(-16, -70, z)); if (island) y = -11; y += crater(x, z); y = lerp(g.h[b*(g.nx+1)+a], y, smooth(0, 300, out)); mi[q] = i; mj[q] = j; return memo[q] = y; };
  const wild_ = (x, z) => { const g = T.grid, u0 = (x-g.x0)/g.cs, v0 = (z-g.z0)/g.cs, i = Math.floor(u0), j = Math.floor(v0), u = u0-i, v = v0-j, a = T.node(i, j), b = T.node(i+1, j), c = T.node(i, j+1), d = T.node(i+1, j+1); return (i+j)&1 ? u+v <= 1 ? a + (b-a)*u + (c-a)*v : d + (c-d)*(1-u) + (b-d)*(1-v) : v >= u ? a + (c-a)*v + (d-c)*u : a + (b-a)*u + (d-b)*v; };
  T.inside = (x, z, m = 0) => { const g = T.grid || (makeLand(), T.grid); return x > g.x0 + m && z > g.z0 + m && x < g.x0 + g.nx*g.cs - m && z < g.z0 + g.nz*g.cs - m; };
  T.land = (x, z) => { if (!T.grid) makeLand(); const g = T.grid; if (x < g.x0 || z < g.z0 || x > g.x0 + g.nx*g.cs || z > g.z0 + g.nz*g.cs) return wild_(x, z); const u0 = clamp((x-g.x0)/g.cs, 0, g.nx - 1e-6), v0 = clamp((z-g.z0)/g.cs, 0, g.nz - 1e-6), i = Math.floor(u0), j = Math.floor(v0), u = u0-i, v = v0-j, q = j*(g.nx+1)+i, a = g.h[q], b = g.h[q+1], c = g.h[q+g.nx+1], d = g.h[q+g.nx+2];
    return (i+j)&1 ? u+v <= 1 ? a + (b-a)*u + (c-a)*v : d + (c-d)*(1-u) + (b-d)*(1-v) : v >= u ? a + (c-a)*v + (d-c)*u : a + (b-a)*u + (d-b)*v; };
  // Height of the bank at t from 0 (road verge) to 1 (open land)
  T.bank = (e, land, t) => lerp(e, land - .12, smooth(0, 1, t));
  // Things to bump into away from the road, kept in a coarse grid so only the closest are checked
  T.addSolid = b => { const r = 3 + (b.r || Math.hypot(b.hx, b.hz)); for (let i = Math.floor((b.x-r)/48); i <= Math.floor((b.x+r)/48); i++) for (let j = Math.floor((b.z-r)/48); j <= Math.floor((b.z+r)/48); j++) { const k = i*65536 + j; let l = T.solid.get(k); if (!l) T.solid.set(k, l = []); l.push(b); } };
  T.solidsAt = (x, z) => T.solid.get(Math.floor(x/48)*65536 + Math.floor(z/48)) || (T.farSolids ? T.farSolids(x, z) : undefined);
  // The city goes on past the map: one tower to a block, streets between them every 96 m
  if (def.theme === 'city') { const blocks = new Map(), rnd = (a, b, c) => { const s = Math.sin(a*127.1 + b*311.7 + c*74.7)*43758.5453; return s - Math.floor(s); }; T.farSolids = (x, z) => { const a = Math.floor(x/96), b = Math.floor(z/96), k = a*65536 + b; let l = blocks.get(k); if (l === undefined) { const X = a*96 + 48, Z = b*96 + 48, r = c => rnd(a, b, c), hx = 17 + r(1)*14, hz = 17 + r(2)*14; l = T.inside(X, Z, -52) || r(3) < .1 ? null : [{ x: X, z: Z, hx, hz, top: 12 + Math.pow(r(4), 2.4)*150 + (r(5) > .985 ? 130 : 0), a: 0, tone: Math.floor(r(6)*6) }]; if (blocks.size > 9000) blocks.clear(); blocks.set(k, l); } return l || undefined; }; }
  // Fills o with surface data at (x, z). d is the offset to the left of the centre line.
  T.at = (x, z, o) => {
    const i = o.i = T.near(x, z, o.i), dx = x-X[i], dz = z-Z[i], tx = TX[i], tz = TZ[i], along = dx*tx + dz*tz, j = (i + (along >= 0 ? 1 : N-1)) % N, f = clamp(Math.abs(along)/ds, 0, 1);
    const TXi = lerp(tx, TX[j], f), TZi = lerp(tz, TZ[j], f), px = lerp(X[i], X[j], f), pz = lerp(Z[i], Z[j], f);
    o.tx = TXi; o.tz = TZi; o.d = (x-px)*TZi - (z-pz)*TXi; o.s = i*ds + along;
    const b = lerp(B[i], B[j], f); let gx, gz;
    if (def.open) {
      const w = def.half, u = clamp(w - o.d, 0, 2*w + 3); o.h = b*u*u/(4*w); const sl = u > 0 ? -b*u/(2*w) : 0; gx = TZi*sl; gz = -TXi*sl;
      let on = Math.abs(o.d) < w; if (!on) for (const p of T.pads) if (p.t === 'r' ? x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1 : (x-p.x)**2 + (z-p.z)**2 < p.r*p.r) { on = true; break; }
      o.surf = on ? 0 : 1;
      for (const r of T.ramps) { const d = r.dir || 1, q = r.len - (r.x - x)*d; if (q > 0 && q < r.len && Math.abs(z-r.z) < r.w/2) { const t = q/r.len; o.h += r.h*t*t; gx += d*2*r.h*t/r.len; } }
    } else { const dh = lerp(DH[i], DH[j], f); o.h = lerp(H[i], H[j], f) - b*o.d; gx = TXi*dh - TZi*b; gz = TZi*dh + TXi*b; const a = Math.abs(o.d); o.surf = a < def.half + 1 ? 0 : 1; }
    const w = def.wall, a = Math.abs(o.d); if (a > w && !(def.open && o.d > 0)) { // off the verge: a bank, then open land
      if (!T.grid) makeLand(); const sd = o.d > 0 ? 1 : -1, A = sd > 0 ? T.grid.skL : T.grid.skR, W = lerp(A[i], A[j], f), t = (a-w)/W, e = lerp(T.edge(i, sd*w), T.edge(j, sd*w), f), l = T.land(x, z), q = T.grid.cs*.4, lx = (T.land(x+q, z) - T.land(x-q, z))/(2*q), lz = (T.land(x, z+q) - T.land(x, z-q))/(2*q), y = t < 1 ? T.bank(e, l, t) : -1e9; o.surf = 1;
      if (y > l) { const nx = TZi*sd, nz = -TXi*sd, k = smooth(0, 1, t), P = c => T.bank(e, T.land(x + nx*c, z + nz*c), clamp(t + c/W, 0, 1)), lat = (P(1) - P(-1))/2, lon = lerp(def.open ? 0 : lerp(DH[i], DH[j], f), lx*TXi + lz*TZi, k); o.h = y; gx = nx*lat + TXi*lon; gz = nz*lat + TZi*lon; } else { o.h = l; gx = lx; gz = lz; }
      if ((def.theme === 'coast' && z < -30 || island) && o.h < SEA - .15) { o.h = SEA - .15; o.surf = 2; gx = gz = 0; } } // the car floats
    o.gx = gx; o.gz = gz; return o;
  };
  // Kicker ramps that belong to a map: any place, any direction
  T.at0 = T.at; if (island) { const at = T.at; T.at = (x, z, o) => { at(x, z, o); for (const r of ISLAND.KICKS) { const dx = x - r.x, dz = z - r.z, s = Math.sin(r.yaw), c = Math.cos(r.yaw), q = dx*s + dz*c; if (q > 0 && q < r.len && Math.abs(dx*c - dz*s) < r.w/2) { const t = q/r.len, g = 2*r.h*t/r.len; o.h += r.h*t*t; o.gx += g*s; o.gz += g*c; } } return o; }; }
  if (def.theme === 'city') { const at = T.at; T.at = (x, z, o) => { at(x, z, o); if (o.surf === 1 && !T.inside(x, z)) o.surf = 0; return o; }; }
  // Speed the driver AI may carry at each sample
  T.profile = (mu, brake) => { world_(def); const v = new Float64Array(N); for (let i = 0; i < N; i++) { const bank = Math.abs(B[i])*(def.open ? .55 : 1); let a = mu*G + bank*G; const k = Math.abs(KS[i]); let vv = Math.sqrt(a / Math.max(k, 1e-5)); vv = Math.sqrt(a*(1 + Math.min(.6, vv*vv*2.2e-5)) / Math.max(k, 1e-5)); v[i] = Math.min(vv, 180); }
    for (let r = 0; r < 2; r++) for (let i = N-1; i >= 0; i--) { const n = v[(i+1)%N]; v[i] = Math.min(v[i], Math.sqrt(n*n + 2*brake*ds)); } T.prof = v; };
  return T;
}

/* Published or reported figures (October 2026) used as given:
   - 0-60 mph under 1.6 / 0.9 / 0.59 s; top speed 210 mph (Performance), 230 (Thrust), 230+ (Rocket). Demo car: 0.81 s.
   - Mass about 1,700 kg. Occupants feel up to 5 g.
   - Rear cold-gas thrusters: over 80 kN together. Nitrogen at about 10,000 psi.
   - Thrust carries one 200 L tank, "roughly five seconds of thrust". Rocket adds a 400 L tank and six more thrusters.
   - Four 20 kW floor fans with skirts. One report gives about 2 g of downforce; Tesla says it holds upside down when parked.
   Fitted, because nobody has published them: motor power and force, tyre grip, valve opening rate, lift and side thrust. */
const PERF = {
  performance: { name: 'Performance', power: 1050e3, force: 30.5e3, vmax: 95, mux: 1.30, muy: 1.25, thrust: 0, valve: 0, lift: 0, side: 0, tank: 0, gmax: 5 },
  thrust:      { name: 'Thrust', power: 1050e3, force: 30.5e3, vmax: 104, mux: 1.30, muy: 1.25, thrust: 80e3, valve: .85, lift: 0, side: 0, tank: 200, gmax: 5 },
  rocket:      { name: 'Rocket', power: 1050e3, force: 30.5e3, vmax: 106, mux: 1.30, muy: 1.25, thrust: 80e3, valve: 9, lift: 38e3, side: 12e3, tank: 600, gmax: 5 },
  unlimited:   { name: 'Unlimited', power: 2600e3, force: 70e3, vmax: 190, mux: 1.9, muy: 1.6, thrust: 130e3, valve: 12, lift: 42e3, side: 16e3, tank: 1200, gmax: 9 },
};
const GAS = 200/(80e3*5); // litres per newton-second: 200 L gives five seconds at 80 kN
const FAN = 2, FAN_W = 80e3; // fan downforce in car weights, and electrical power in watts
const M = 1700, IZ = 2400, LF = 1.36, LR = 1.36, WB = LF + LR, HC = .40, CDA = .50;
const fanGrip = f => (1 + f*FAN)*Math.pow(1 + f*FAN, -.22); // cornering grip gained from the fans, after tyre load sensitivity

const NONE = [];
const SPACE = 100e3, thin = y => Math.max(.03, Math.exp(-Math.max(0, y - 300)/800)); // thin air: each litre goes further
class Car {
  constructor(perf) { this.p = PERF[perf] || PERF.rocket; this.surf = { i: -1 }; this.reset(0, 0, 0); }
  reset(x, z, yaw, T) { Object.assign(this, { x, z, yaw, vx: 0, vy: 0, r: 0, y: 0, vh: 0, air: false, steer: 0, delta: 0, ax: 0, ay: 0, fax: 0, fay: 0, slipF: 0, slipR: 0, tank: 1, valve: 0, push_: 0, muE: this.p.muy, soc: this.soc ?? 1, power: 0, boosting: 0, hovering: 0, pitch: 0, roll: 0, wheel: 0, hit: 0, prog: 0, spin: 0, rev: false, launch: false, launchT: 0, fan: 0, wp: 0, wr: 0, crash: 0, ride: null, trick: null, rolls: 0, flips: 0, airT: 0, land: 0, liftN: 0, liftF: 0, upN: 0, hy: 0, hgt: 0, holding: false, climbT: 0, wall: null, roof: null, lowGas: false, tR: null, tP: null, busy: false }); this.surf.i = -1; this.okx = undefined; this.lost = false; if (T) { T.at(x, z, this.surf); this.y = this.surf.h; this.lastS = this.surf.s; this.gnd = this.surf.h; } }
  maxSteer(mu) { const v = Math.max(Math.abs(this.vx), 1); return clamp(Math.atan(WB*mu*G*1.05/(v*v)) + .085, .06, .62); }
  burn(N, dt) { this.tank = Math.max(0, this.tank - N*dt*GAS/this.p.tank); }
  // Rear thrust: the valves take time to open, and total acceleration is held to the trim's g limit
  jet(I, base, dt, rev) {
    const p = this.p, on = I.boost && p.thrust > 0 && this.tank > 0 && !(rev && !p.side); this.valve = on ? Math.min(1, this.valve + p.valve*dt) : 0; if (!on) { this.push_ = 0; return 0; }
    const room = p.gmax*G*M - (rev ? -base : base), t = Math.max(0, Math.min(p.thrust*this.valve, room))*(rev ? 1 : smooth(p.vmax, p.vmax - 7, this.vx)); this.burn(t, dt); this.push_ = t; return rev ? -t : t;
  }
  step(dt, I, T, grip) {
    world_(T.def); this.g = G;
    const p = this.p, o = this.surf; this.tick = (this.tick|0)+1; if (T.def.open ? (this.tick & 15) === 0 : (this.tick & 7) === 0 && Math.abs(o.d) > T.wall) o.i = -1;
    this.fan += clamp((I.fan ? 1 : 0) - this.fan, -dt*1.6, dt*1.3);
    if (this.ride) return this.rideStep(dt, I, T); if (this.wall) return this.wallStep(dt, I, T, grip);
    if (this.crash > 0) { this.crash -= dt; I = Object.assign({}, I, { thr: 0, brk: .4, boost: false, hover: false, steer: 0, noRev: true }); }
    T.at(this.x, this.z, o); const near_ = T.solidsAt(this.x, this.z); this.nw = I.noWall; this.over(T, o, near_); if (this.wall) return;
    if (this.y < o.h - 2.5 && this.okx !== undefined) { const F = Math.sin(this.yaw), C = Math.cos(this.yaw), wx = F*this.vx + C*this.vy, wz = C*this.vx - F*this.vy, q = Math.hypot(wx, wz) || 1; this.x = this.okx; this.z = this.okz; this.push(0, 0, -wx/q, -wz/q); o.i = -1; T.at(this.x, this.z, o); this.nw = I.noWall; this.over(T, o, near_); if (this.wall) return; } else { this.okx = this.x; this.okz = this.z; } // ran into a sheer face
    const ox = this.x;
    const v = Math.hypot(this.vx, this.vy), sf = o.surf ? .52 : 1, ls = Math.pow(1 + this.fan*FAN, -.22), mux = p.mux*grip*sf*ls, muy = p.muy*grip*sf*ls;
    // Vertical motion: follow the ground, or fly when it falls away
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), wx = fx*this.vx + fz*this.vy, wz = fz*this.vx - fx*this.vy;
    const gvh = Math.min(wx*o.gx + wz*o.gz, 16); let lift = 0;
    // Flight. Space climbs, X descends, hold keeps the height. Six perimeter thrusters give lift and turning; tilting the car aims the lift.
    const hgt = this.hgt = Math.max(0, this.y - o.h), sip = N => { if (!I.freeLift) this.burn(N, dt); }, fly = p.lift > 0 && (this.tank > 0 || !!I.freeLift), att = Math.max(0, Math.cos(this.roll)*Math.cos(this.pitch)), hold = fly && I.hold; let raw = 0;
    if (hold && !this.holding) this.hy = Math.max(this.y, o.h + 2.6); this.holding = hold;
    const soft = I.soft && this.air && !I.down && !hold && !this.busy && this.vh < -4 && att > .8 && hgt < this.vh*this.vh/(1.5*(p.lift/M - G)) + .4; // catches a fall just above the ground
    if (fly && (I.hover || hold || soft) && !(hold && I.down && hgt < .25)) {
      const sp = I.hover ? Math.max(smooth(8, 12, this.climbT)*smooth(120, 300, hgt), smooth(1000, 3000, this.y)) : 0; let vt; if (I.hover) vt = Math.min(7.5 + 42*smooth(1, 6, this.climbT) + sp*Math.max(0, 60*(this.climbT - 8)), 49.5 + sp*Math.min(2500, Math.sqrt(2*40*Math.max(0, SPACE - this.y)))); else if (I.alt !== undefined) { vt = clamp((I.alt - this.y)*.9, -11, 26); this.hy = this.y; } else if (soft) vt = -1.5; else if (I.down) vt = -Math.min(7, .8 + hgt*.9); else { this.hy = Math.max(this.hy, o.h + 1.6); vt = clamp((this.hy - this.y)*1.6, -5, 5); }
      if (I.hover || I.down) this.hy = this.y + this.vh*.35;
      const up = M*(G + clamp((vt - this.vh)*5, -G - (typeof sp === 'number' ? sp*40 : 0), 14 + sp*56)) - this.upN; raw = att > .25 ? clamp(up/att, -sp*p.lift, p.lift*(1 + 3*sp)) : 0; lift = raw*att; sip(Math.abs(raw)*thin(this.y)); } // nozzles point along the car's own up axis
    this.climbT = I.hover && raw ? this.climbT + dt : 0; this.liftN = raw; this.liftF = p.lift ? raw/p.lift : 0; this.hovering = raw > 0 ? 1 : 0;
    this.vh += (-G + (lift + this.upN)/M)*dt; if (hgt > 150 && this.vh < 0) { const k = G/(150*150)*Math.exp(-this.y/8000); this.vh += Math.min(-this.vh, k*this.vh*this.vh*dt); } this.y += this.vh*dt;
    if ((this.y <= o.h + .002 && !(lift + this.upN > M*G && this.vh >= gvh)) || (!this.air && lift === 0 && this.y - o.h < (o.surf ? .35 : .05) && this.vh - gvh < (o.surf ? 3.5 : .9))) { if (this.air && this.vh - gvh < -2) this.land = -(this.vh - gvh); this.y = o.h; this.vh = gvh; if (this.air) this.touch(); this.air = false; }
    else if (this.y - o.h > .03) this.air = true;
    const down = .62*RHO*v*v, load = this.air ? 0 : Math.max(0, M*G - lift + down + this.fan*FAN*M*G0);
    const dFz = this.fax*M*HC/WB; let Nf = clamp(load*LR/WB - dFz, 0, load), Nr = load - Nf;
    // Steering is smoothed because a keyboard only gives left, right or nothing
    const rate = Math.abs(I.steer) > Math.abs(this.steer) || I.steer*this.steer < 0 ? 4.2 : 6.5; this.steer += clamp(I.steer - this.steer, -rate*dt, rate*dt)*(I.analog ? 2 : 1); this.steer = clamp(this.steer, -1, 1);
    const drift = I.drift, assist = I.tc && !drift, sgn = this.vx < 0 ? -1 : 1;
    const muE = this.muE = Math.max(.3, this.air ? muy : muy*load/(M*G)); let dm = this.maxSteer(muE); if (drift) dm = Math.min(.68, dm*1.9 + .1);
    this.delta = this.steer*dm;
    // Driver demand
    let thr = I.thr, brk = I.brk, rev = false;
    if (I.launch && thr > .5 && brk > .5 && Math.abs(this.vx) < 1) { this.launch = true; this.launchT = 1.2; }
    else if (this.launch && brk < .5) this.launch = false;
    if (!this.launch && this.launchT > 0) this.launchT -= dt;
    if (this.vx < .6 && brk > .1 && thr < .1 && !I.noRev) rev = true;
    let drive = 0, brake = 0; const av = Math.max(Math.abs(this.vx), .1);
    const boostLaunch = this.launchT > 0 && !this.launch ? 1.06 : 1;
    if (this.launch) brake = 40e3;
    else if (rev) { if (this.vx < -12.5) brake = 24e3*brk; else drive = this.vx > -11 ? -9e3*brk : 0; } // rolling back faster than reverse gear goes: S brakes
    else { if (thr > 0) { if (this.vx < -.5) brake = 25e3*thr; else drive = thr*Math.min(p.force*boostLaunch, p.power/av)*smooth(p.vmax, p.vmax - 5, this.vx); }
      brake += brk*mux*load*1.15; if (thr < .02 && Math.abs(this.vx) > .4) brake += Math.min(M*(this.vx < 0 ? 6 : 3.6), 450e3/av)*smooth(0, 4, Math.abs(this.vx)); /* lifting off slows the car, forwards and backwards */ if (thr < .02 && brk < .02 && Math.abs(this.vx) < .5) brake += 9e3; }
    const split = drift ? .12 : assist && load > 0 ? Nf/load : .42, bs = assist && load > 0 ? Nf/load : .6;
    let rf = drive*split - sgn*brake*bs, rr = drive*(1-split) - sgn*brake*(1-bs); if (I.hand) rr = -sgn*Nr*mux*.95;
    // Lateral tyre force from slip angle
    const den = Math.max(Math.abs(this.vx), 3), af = Math.atan((this.vy + LF*this.r)/den) - this.delta*sgn, ar = Math.atan((this.vy - LR*this.r)/den);
    const cv = (a, N, m, B) => -m*N*Math.sin(1.45*Math.atan(B*a));
    let Ff = cv(af, Nf, muy, 11), Fr = cv(ar, Nr, muy*1.06, 13);
    const lim = (req, N, fy) => { const mx = mux*N; if (mx < 1) return 0; const room = assist ? mx*Math.sqrt(Math.max(.06, 1 - (fy/(muy*1.06*N))**2*.9)) : mx*.985; return clamp(req, -room, room); };
    let Xf = lim(rf, Nf, Ff), Xr = lim(rr, Nr, Fr);
    if (!assist || I.hand) { const e = (X, N) => Math.sqrt(Math.max(.05, 1 - (X/(mux*N+1))**2)); Ff *= e(Xf, Nf); Fr *= I.hand ? .42 : e(Xr, Nr); }
    this.spin = !assist && Math.abs(rr) > mux*Nr*.98 && Nr > 0 ? 1 : 0;
    this.slipF = this.air ? 0 : clamp((Math.abs(af) - .1)*6, 0, 1); this.slipR = this.air ? 0 : clamp((Math.abs(ar) - .09)*6 + this.spin*.5 + (I.hand && v > 3 ? .7 : 0), 0, 1);
    // Cold-gas thrusters push without needing grip
    const rev_ = brk > .1 && this.vx > 1; let Tx = this.jet(I, Xf + Xr, dt, rev_), Ty = 0; this.boosting = Math.sign(Tx); this.upN = this.air ? Tx*Math.sin(this.pitch) : 0; if (this.air) Tx *= Math.cos(this.pitch); // nose up plus boost climbs
    if (Tx && p.side) { Ty = this.steer*p.side*smooth(8, 25, v); this.burn(Math.abs(Ty), dt); }
    if (I.refill && !I.boost) this.tank = Math.min(1, this.tank + dt/16);
    const cd = Math.cos(this.delta), sd = Math.sin(this.delta), drag = (.5*1.2*RHO*CDA*v + (this.air ? 0 : 7 + (o.surf === 2 ? 420 : o.surf ? 95 : 0)) )*this.vx + (this.air ? 0 : Math.sign(this.vx)*Math.min(Math.abs(this.vx)*400, 230));
    const gf = this.air ? 0 : -M*G*(fx*o.gx + fz*o.gz), gl = this.air ? 0 : -M*G*(fz*o.gx - fx*o.gz);
    let FX = Xf*cd - Ff*sd + Xr + Tx - drag + gf, FY = Ff*cd + Xf*sd + Fr + Ty + gl;
    if (this.air && fly && (raw || hold)) { FX -= raw*Math.sin(this.pitch); FY -= raw*Math.sin(this.roll)*Math.cos(this.pitch); // side jets keep the car flying where it points
      if (!this.busy) { const sj = clamp(-this.vy*M*2.2, -p.side, p.side); FY += sj; sip(Math.abs(sj)*.5); } }
    const ax = FX/M, ay = FY/M;
    let dvx = (ax + this.vy*this.r)*dt; const nv = this.vx + dvx;
    if ((brake > 0 && drive === 0 && Tx === 0 && !this.air) && nv*this.vx <= 0 && Math.abs(gf) < mux*load) this.vx = 0; else this.vx = nv;
    this.vy += (ay - this.vx*this.r)*dt;
    let Mz = LF*(Ff*cd + Xf*sd) - LR*Fr;
    const rk = this.vx*Math.tan(this.delta)/(WB*(1 + this.vx*this.vx/2600));
    if (this.air) Mz = fly && !this.busy ? IZ*5*(this.steer*Math.min(1.5, 11.5/Math.max(v, 1)) - this.r) : IZ*2.2*((this.busy ? 0 : this.steer*.5) - this.r);
    else if (assist) { const lr = muE*G*1.05/Math.max(v, 4); Mz += IZ*5.5*(clamp(rk, -lr, lr) - this.r); this.vy *= 1 - clamp(Math.abs(ar) - .07, 0, .3)*6*dt; }
    else if (drift) Mz += IZ*(-1.5*this.r + 2.2*this.steer*smooth(4, 14, v)) + IZ*clamp((Math.abs(Math.atan2(this.vy, den)) - .75)*30, 0, 14)*Math.sign(this.vy);
    this.r += Mz/IZ*dt;
    const bl = 1 - smooth(1.5, 5, Math.abs(this.vx)); if (bl > 0 && !this.air) { const k = Math.min(1, bl*dt*14), rl = this.vx*Math.tan(this.delta)/WB; this.r += (rl - this.r)*k; this.vy += (LR*rl - this.vy)*k; }
    this.yaw += this.r*dt; const F = Math.sin(this.yaw), C = Math.cos(this.yaw); this.x += (F*this.vx + C*this.vy)*dt; this.z += (C*this.vx - F*this.vy)*dt;
    this.ax = ax; this.ay = ay; const q = Math.min(1, dt*9); this.fax += (ax - this.fax)*q; this.fay += (ay - this.fay)*q; this.wheel += this.vx/.325*dt;
    if (this.air) { // In flight the stick tilts and banks the car. With I.spin a push starts one whole roll or flip, which finishes by itself; keep pushing for another
      this.airT += dt; const near = a => p.lift > 0 || Math.abs(wrapA(a)) < 1 ? Math.round(a/(2*Math.PI))*2*Math.PI : a; // only perimeter thrusters can right the car
      const can = fly && hgt > .8, dir = x => Math.abs(x) > .5 ? Math.sign(x) : 0, tn = 2*Math.PI, left = (this.vh + Math.sqrt(this.vh*this.vh + 2*G*Math.max(0, hgt)))/G; // seconds until the ground without lift
      const sr = I.spin ? dir(I.sr ?? -I.steer) : 0, sp = I.spin ? dir(I.sp ?? (I.ty ? -I.ty : I.brk - I.thr)) : 0;
      const trick = (goal, ang, d) => { if (!fly) return null; if (goal === null) return can && d && left > 1.3 ? (Math.round(ang/tn) + d)*tn : null; const g = Math.sign(goal - ang); if (Math.abs(goal - ang) > 1.1) return goal; return d === g && left > 1.3 ? goal + d*tn : null; };
      this.tR = trick(this.tR, this.roll, sr); this.tP = trick(this.tP, this.pitch, sp); this.busy = !!(sr || sp || this.tR !== null || this.tP !== null || I.rx || I.ry);
      const cr = this.tR !== null ? Math.sign(this.tR - this.roll) : can ? -(I.rx || 0) : 0, cp = this.tP !== null ? Math.sign(this.tP - this.pitch) : can ? (I.ry || 0) : 0;
      const eta = this.vh < -1 ? hgt/-this.vh : 9, calm = smooth(.25, .9, eta)*smooth(.8, 3, hgt), on = can && (raw > 0 || hold || I.boost) ? calm : 0; // level out before touching down
      let tp = (I.ty !== undefined && I.ty ? -I.ty : I.brk - I.thr)*(I.boost ? .62 : .48)*(I.boost ? 1 : 1 - .6*smooth(20, 50, v)); if (hold && !I.thr && !I.brk && !I.ty && !I.boost) tp = clamp(this.vx*.045, -.3, .3); // hands off: come to a stop
      if (sp) tp = 0; const tr = sr ? 0 : -this.steer*lerp(.22, .62, smooth(4, 26, v));
      if (cr || cp) { sip(4e3); if (!raw) this.hovering = 1; }
      this.wr += (cr ? (cr*7.2 - this.wr)*7 : (near(this.roll) + tr*on - this.roll)*30 - this.wr*9)*dt; this.wp += (cp ? (cp*6.4 - this.wp)*7 : (near(this.pitch) + tp*on - this.pitch)*30 - this.wp*9)*dt; this.roll += this.wr*dt; this.pitch += this.wp*dt;
    } else { this.airT = 0; this.tR = this.tP = null; this.busy = false; const target = Math.atan(fx*o.gx + fz*o.gz), tr = Math.atan(fz*o.gx - fx*o.gz), kq = Math.min(1, dt*16); this.wp = this.wr = 0; this.pitch += (target - this.pitch)*kq; this.roll += (tr - this.roll)*kq; }
    if (T.rides && !this.air) for (const R of T.rides) if (ox < R.x && this.x >= R.x && this.vx > 9 && Math.abs(this.z - R.z) < 5 && Math.abs(wrapA(this.yaw - Math.PI/2)) < .5) { this.ride = { R, s: 0, v: this.vx, off: this.z - R.z, inv: 0 }; this.yaw = Math.PI/2; this.r = this.vy = 0; }
    if (this.air) drive = brake = 0; // wheels do no work in the air
    this.power = (drive*this.vx - Math.min(brake, 300e3/av)*Math.abs(this.vx)*(this.vx > 0 ? 1 : 0))/p.power; this.soc = clamp(this.soc - (drive*this.vx/.9 - Math.min(brake, 300e3/av)*av*.6 + this.fan*FAN_W)*dt/720e6, 0, 1); this.gnd = o.h;
    // Solid things. There are no barriers: only slopes too steep to climb, tunnel walls, trees and buildings stop the car
    const gr = Math.hypot(o.gx, o.gz); this.slip = o.surf === 1 && !this.air && gr > (this.slip ? .6 : 1.15); if (o.surf === 1 && (gr > 1.15 || this.slip) && this.y < o.h + .3) { const nx = -o.gx/gr, nz = -o.gz/gr; this.push(0, 0, nx, nz); // too steep to hold: the car slides back down, even with the power on
      const F = Math.sin(this.yaw), C = Math.cos(this.yaw); if ((F*this.vx + C*this.vy)*nx + (C*this.vx - F*this.vy)*nz < 14) { const a = 16*dt; this.vx += (F*nx + C*nz)*a; this.vy += (C*nx - F*nz)*a; } }
    if (this.tun) { const mg = 1.0 + 1.25*Math.abs(F*o.tz - C*o.tx), pen = o.d > T.wall - mg ? o.d - T.wall + mg : o.d < mg - T.wall ? o.d + T.wall - mg : 0; if (pen) this.push(-pen*o.tz, pen*o.tx, pen > 0 ? -o.tz : o.tz, pen > 0 ? o.tx : -o.tx, o); if (this.y > o.h + 5) { this.y = o.h + 5; this.vh = Math.min(this.vh, 0); } }
    const wild = T.wildAt && T.wildAt(this.x, this.z); for (let n = 0; n < 2; n++) for (const b of (n ? wild : near_) || NONE) { if (b.r) { if (this.y - o.h > b.h) continue; const dx = this.x-b.x, dz = this.z-b.z, D = Math.hypot(dx, dz), R = b.r + 1.2; if (D < R && D > 0) this.push(dx/D*(R-D), dz/D*(R-D), dx/D, dz/D); continue; }
      if (this.y > b.top - .6 || (b.base != null && this.y + 1.3 < b.base)) continue; const dx = this.x-b.x, dz = this.z-b.z, c = Math.cos(b.a), q = Math.sin(b.a), lx = c*dx - q*dz, lz = q*dx + c*dz, ex = Math.abs(lx) - b.hx, ez = Math.abs(lz) - b.hz; if (ex > 1.3 || ez > 1.3) continue; let nx = 0, nz = 0, pen = 0; if (ex > 0 && ez > 0) { const D = Math.hypot(ex, ez); if (D > 1.3) continue; nx = ex/D*Math.sign(lx); nz = ez/D*Math.sign(lz); pen = 1.3 - D; } else if (ex > ez) { nx = Math.sign(lx); pen = 1.3 - ex; } else { nz = Math.sign(lz); pen = 1.3 - ez; }
      const wx = c*nx + q*nz, wz = c*nz - q*nx, F = Math.sin(this.yaw), D = Math.cos(this.yaw); if (this.fan > .5 && !I.noWall && !this.tun && Math.min(b.hx, b.hz) > 2.5 && b.top - this.y > 2.5 && this.vx > 2 && -(F*wx + D*wz) > .45 && (nx === 0 || nz === 0)) { this.stick(b, nx, nz, this.y + (this.air ? .3 : 1), this.vx); return; } this.push(wx*pen, wz*pen, wx, wz); }
    for (const b of T.obs) { if (b.h && this.y - o.h > b.h) continue; const dx = this.x-b.x, dz = this.z-b.z, D = Math.hypot(dx, dz), R = b.r + 1.2; if (D < R && D > 0) this.push(dx/D*(R-D), dz/D*(R-D), dx/D, dz/D); }
    // Distance covered around the lap
    let dS = o.s - (this.lastS ?? o.s); if (dS > T.L/2) dS -= T.L; if (dS < -T.L/2) dS += T.L; if (Math.abs(dS) < 60 && !(this.strict && Math.abs(o.d) > 60)) { this.prog += dS; this.lastS = o.s; this.lost = false; } else if (this.strict) this.lost = true; else this.lastS = o.s; // in timed modes a shortcut does not count until the car goes back
  }
  // Roofs, and the hill over the tunnel, replace the ground when the car is above them
  over(T, o, near) {
    if (near) for (const b of near) if (!b.r && this.y > b.top - .6) { const dx = this.x-b.x, dz = this.z-b.z, c = Math.cos(b.a), q = Math.sin(b.a); if (Math.abs(c*dx - q*dz) < b.hx && Math.abs(q*dx + c*dz) < b.hz) { o.h = b.top; o.gx = o.gz = 0; o.surf = 0; } }
    // Rolling off a roof with the fans on follows the wall down. Faster than that, it flies
    const was = this.roof; this.roof = null; if (near) for (const b of near) if (!b.r && o.h === b.top) this.roof = b; if (was && !this.roof && !this.air && this.fan > .5 && !this.nw) { const c = Math.cos(was.a), q = Math.sin(was.a), dx = this.x-was.x, dz = this.z-was.z, lx = c*dx - q*dz, lz = q*dx + c*dz, nx = Math.abs(lx) - was.hx > Math.abs(lz) - was.hz ? Math.sign(lx) : 0, nz = nx ? 0 : Math.sign(lz), F = Math.sin(this.yaw), C = Math.cos(this.yaw), out = (F*(c*nx + q*nz) + C*(c*nz - q*nx))*this.vx; if (out > 0 && out < 15 && was.top - T.land(this.x, this.z) > 3) this.stick(was, nx, nz, was.top - .8, this.vx); }
    this.tun = false; if (T.tun && o.i >= T.tun[0] && o.i < T.tun[1]) { const w = T.wall + 8.2, H = T.H[o.i], a = Math.abs(o.d); if (a < T.wall + .6 && this.y < H + 6.5) this.tun = true; else if (a < w) { const f = d => H - 4 + Math.pow(Math.sin(Math.acos(clamp(d/w, -1, 1))), .8)*15, y = f(o.d); if (y > o.h) { const g = (f(o.d + .5) - f(o.d - .5)); o.h = y; o.surf = 1; o.gx = o.tz*g + o.tx*T.DH[o.i]; o.gz = -o.tx*g + o.tz*T.DH[o.i]; } } }
  }
  // Side of a building. n is the wall's outward normal; psi is the heading on the wall: 0 straight up, positive to the left. The floor fans hold the car on
  stick(b, nx, nz, h, v) {
    const c = Math.cos(b.a), q = Math.sin(b.a), n = [c*nx + q*nz, 0, c*nz - q*nx], t = [-n[2], 0, n[0]], F = Math.sin(this.yaw), C = Math.cos(this.yaw), dx = this.x-b.x, dz = this.z-b.z, up = -(F*n[0] + C*n[2]), side = F*t[0] + C*t[2];
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), u0 = this.wall ? this.up3 : [-sp*F, cp, -sp*C], half = nx ? b.hz : b.hx, dep = nx ? b.hx : b.hz;
    this.wall = { b, n, t, half, dep, s: clamp(dx*t[0] + dz*t[2], -half + .3, half - .3), h, psi: Math.atan2(side, up), k: 0, u0, ox: 0, oy: 0, oz: 0 }; const W = this.wall; W.ox = this.x - (b.x + n[0]*dep + t[0]*W.s); W.oy = this.y - h; W.oz = this.z - (b.z + n[2]*dep + t[2]*W.s); this.vx = v; this.vy = this.r = 0; this.vh = 0; this.air = false; this.hit = 0; this.tR = this.tP = null; this.busy = false; this.roof = null;
  }
  wallStep(dt, I, T, grip) {
    const W = this.wall, b = W.b, p = this.p, o = this.surf, av = Math.max(Math.abs(this.vx), 1), aN = this.fan*FAN*G0 + .62*RHO*this.vx*this.vx/M, mu = p.muy*grip*Math.pow(1 + this.fan*FAN, -.22), hold = mu*aN; // hold: g the tyres can take along the wall
    this.steer += clamp(I.steer - this.steer, -5*dt, 5*dt)*(I.analog ? 2 : 1); this.steer = clamp(this.steer, -1, 1); const rm = Math.max(3, hold - G*.35); this.delta = this.steer*clamp(Math.atan(WB*rm/(av*av)) + .04, .05, .6);
    const cp = Math.cos(W.psi), sp = Math.sin(W.psi), g = -G*cp; let a = 0; const top = Math.min(hold*1.05, 26), jt = this.jet(I, 0, dt, I.brk > .1 && this.vx > 1); this.boosting = Math.sign(jt);
    const want = I.thr > .02 ? I.thr*Math.min(p.force, p.power/av)/M*smooth(p.vmax, p.vmax - 5, this.vx) : I.brk > .1 && this.vx < .6 ? -5*I.brk*(this.vx > -8 ? 1 : 0) : null;
    if (want !== null) a = clamp(want, -top, top) + g; else { const br = Math.min(top, I.brk > .1 ? top*I.brk : 6 + Math.abs(g)), s = Math.sign(this.vx); a = Math.abs(this.vx) < .4 ? -this.vx/dt*.5 : g - s*br; } // brakes also stop it rolling back down
    this.vx += (a + jt/M - .3*RHO*this.vx*Math.abs(this.vx)/M)*dt; const w = clamp(this.vx*Math.tan(this.delta)/WB, -rm/av, rm/av); this.r = w; W.psi = wrapA(W.psi + w*dt); W.h += this.vx*Math.cos(W.psi)*dt; W.s += this.vx*Math.sin(W.psi)*dt; this.slipF = this.slipR = 0;
    W.k = Math.min(1, W.k + dt*4.5); const k = smooth(0, 1, W.k), gx = b.x + W.n[0]*W.dep + W.t[0]*W.s, gz = b.z + W.n[2]*W.dep + W.t[2]*W.s; o.i = -1; T.at(gx + W.n[0]*1.5, gz + W.n[2]*1.5, o); const base = o.h; o.surf = 0; this.gnd = base; this.hgt = 0;
    this.x = gx + W.ox*(1-k); this.y = W.h + W.oy*(1-k); this.z = gz + W.oz*(1-k); this.wheel += this.vx/.325*dt; this.fax += ((a - g)*.6 - this.fax)*Math.min(1, dt*9); this.fay = 0; this.ax = a; this.ay = 0; this.air = false; this.hovering = this.liftN = this.liftF = this.upN = 0; this.power = want > 0 ? I.thr*Math.min(1, av/30) : 0; this.soc = clamp(this.soc - (Math.max(0, this.power)*p.power + this.fan*FAN_W)*dt/720e6, 0, 1); if (I.refill && !I.boost) this.tank = Math.min(1, this.tank + dt/16);
    let u = [0,1,2].map(i => lerp(W.u0[i], W.n[i], k)), f = [W.t[0]*Math.sin(W.psi), Math.cos(W.psi), W.t[2]*Math.sin(W.psi)]; this.pose3(u, f);
    const flat = () => { const c = Math.cos(W.psi), q = Math.sin(W.psi); this.yaw = Math.atan2(-W.n[0]*c + W.t[0]*q, -W.n[2]*c + W.t[2]*q); this.wall = null; this.surf.i = -1; this.okx = undefined; this.vy = 0; this.roll = 0; };
    if (hold < G*1.04) { const v = this.vx, c = Math.cos(W.psi), q = Math.sin(W.psi); flat(); this.x += W.n[0]*2; this.z += W.n[2]*2; this.y -= .5; this.vh = v*c; this.yaw = Math.atan2(W.n[0], W.n[2]); this.vx = 2.5; this.vy = 0; this.pitch = c > 0 ? 1.2 : -1.2; this.air = true; this.airT = 0; return; } // not enough suction: it falls off
    if (W.h > b.top - .2) { const v = this.vx, c = Math.cos(W.psi); flat(); if (v*c > 24) { this.x += W.n[0]*.6; this.z += W.n[2]*.6; this.y = b.top + .5; this.vh = v*c; this.vx = 5; this.air = true; this.airT = 0; this.pitch = 1.3; } else { this.x -= W.n[0]*1.5; this.z -= W.n[2]*1.5; this.y = b.top; this.vh = 0; this.pitch = .7*Math.sign(c); this.roof = b; } return; }
    if (W.h < base + .4 && this.vx*Math.cos(W.psi) < 0) { const c = Math.cos(W.psi); flat(); this.x += W.n[0]*1.8; this.z += W.n[2]*1.8; this.y = base; this.vh = 0; this.pitch = .7*Math.sign(c); return; }
    if (Math.abs(W.s) > W.half) { const d = Math.sign(W.s), n = W.n, h = W.half; W.u0 = this.up3; W.n = [W.t[0]*d, 0, W.t[2]*d]; W.t = [-W.n[2], 0, W.n[0]]; W.half = W.dep; W.dep = h; W.s = -d*W.half; W.k = 0; W.ox = W.oy = W.oz = 0; } // round the corner
  }
  // Turns an up vector and a forward vector into yaw, pitch and roll
  pose3(u, f) {
    let l = Math.hypot(...u) || 1; u = u.map(x => x/l); const d = f[0]*u[0] + f[1]*u[1] + f[2]*u[2]; f = f.map((x, i) => x - d*u[i]); l = Math.hypot(...f) || 1; f = f.map(x => x/l); this.up3 = u; this.fw3 = f; const ly = u[2]*f[0] - u[0]*f[2]; this.pitch = Math.asin(clamp(f[1], -1, 1));
    if (Math.abs(f[1]) > .9995) { const s = Math.sign(f[1]); this.yaw = Math.atan2(-u[0]*s, -u[2]*s); this.roll = 0; } else { this.yaw = Math.atan2(f[0], f[2]); this.roll = Math.atan2(ly, u[1]); }
  }
  touch() {
    const r = wrapA(this.roll), q = wrapA(this.pitch), nr = Math.round(Math.abs(this.roll)/(2*Math.PI)), nf = Math.round(Math.abs(this.pitch)/(2*Math.PI));
    if (Math.abs(r) > 1 || Math.abs(q) > 1) { this.crash = 1.3; this.vx *= .4; this.vy *= .4; this.hit = Math.max(this.hit, 14); this.trick = { crash: true }; }
    else { this.rolls += nr; this.flips += nf; if (nr || nf || this.airT > 1) this.trick = { roll: nr, flip: nf, air: this.airT }; }
    this.roll = r; this.pitch = q;
  }
  // Loop and corkscrew: the car follows the track surface while speed or fan suction holds it on
  rideStep(dt, I, T) {
    const q = this.ride, R = q.R, p = this.p, a = R.at(q.s), av = Math.max(q.v, 3); let F = I.thr*Math.min(p.force, p.power/av)*smooth(p.vmax, p.vmax-5, q.v) - I.brk*30e3 - .3*q.v*q.v;
    const jt = this.jet(I, F, dt, false); F += jt; this.boosting = jt ? 1 : 0; this.hovering = this.liftN = this.upN = this.hgt = 0;
    q.v = Math.max(0, q.v + (F/M - G*a.slope)*dt); q.s += q.v*dt; this.air = false; this.fax = F/M*.5; this.fay = 0; this.power = I.thr*.6; this.wheel += q.v/.325*dt; if (a.up < -.7) q.inv += dt;
    this.x = a.x; this.z = a.z + q.off*(R.kind === 'cork' ? a.up : 1); this.y = a.y; this.pitch = a.pitch; this.roll = a.roll; this.yaw = Math.PI/2; this.vx = q.v; this.vy = this.r = this.delta = 0; this.vh = 0;
    const hold = G*a.up + q.v*q.v*a.k + this.fan*FAN*G0; this.surf.i = -1;
    if (hold < 0 || (q.v < 1.5 && this.fan < .55)) { this.ride = null; this.air = true; this.airT = .3; this.vh = q.v*a.slope; this.vx = q.v*Math.cos(a.pitch); this.fell = true; }
    else if (q.s >= R.len && R.kind === 'demo') { this.ride = null; this.air = true; this.airT = 0; this.vh = 0; this.y -= .9; this.pitch = 0; this.roll = Math.PI + .02; this.wr = this.wp = 0; this.yaw = -Math.PI/2; this.done = { kind: 'demo', inv: q.inv, fan: true }; }
    else if (q.s >= R.len) { this.ride = null; this.pitch = this.roll = 0; this.y = 0; this.done = { kind: R.kind, inv: q.inv, fan: this.fan > .5 }; }
  }
  push(px, pz, nx, nz, o) {
    this.x += px; this.z += pz; const F = Math.sin(this.yaw), C = Math.cos(this.yaw); let wx = F*this.vx + C*this.vy, wz = C*this.vx - F*this.vy; const vn = wx*nx + wz*nz; if (vn >= 0) return;
    const tx = -nz, tz = nx, vt = (wx*tx + wz*tz)*(1 - Math.min(.35, -vn*.012)), out = Math.min(-vn*.28, 2.4); /* a crash stops the car, it does not throw it back */ wx = nx*out + tx*vt; wz = nz*out + tz*vt;
    this.vx = F*wx + C*wz; this.vy = C*wx - F*wz; this.hit = Math.max(this.hit, -vn);
    if (o) { const s = vt >= 0 ? 1 : -1, want = Math.atan2(tx*s, tz*s); let e = wrapA(want - this.yaw); if (Math.abs(e) < 1.4) this.r += clamp(e*2.2, -1.6, 1.6)*Math.min(1, -vn*.12 + .05); }
  }
}

// Drives a car round the lap. Also the player's Autopilot.
function autopilot(c, T, k, lane, drift) {
  const o = c.surf, N = T.N, v = Math.max(c.vx, 0), look = 7 + v*.42, j = (Math.max(o.i, 0) + Math.round(look/T.ds)) % N;
  const tx = T.X[j] + T.TZ[j]*lane, tz = T.Z[j] - T.TX[j]*lane, dx = tx-c.x, dz = tz-c.z, D = Math.hypot(dx, dz), e = wrapA(Math.atan2(dx, dz) - c.yaw);
  const want = Math.atan(2*WB*Math.sin(e)/D)*(1 + v*v/2600) , mx = c.maxSteer(c.muE); k *= Math.sqrt(fanGrip(c.fan)/fanGrip(1)); // profile assumes fans on
  const vt = T.prof[(Math.max(o.i,0) + Math.round(v*.12/T.ds)) % N]*k, dv = vt - v;
  return { steer: clamp((want - c.r*.02)/mx*1.15, -1, 1), thr: dv > 0 ? clamp(dv*.5 + .1, 0, 1) : 0, brk: dv < -1.2 ? clamp(-dv*.25, 0, 1) : 0, boost: false, hover: false, hand: false, fan: true, tc: true, drift: false, analog: true, noRev: true };
}
function collide(a, b) {
  if (Math.abs(a.y - b.y) > 1.2) return 0; const dx = b.x-a.x, dz = b.z-a.z; if (dx*dx + dz*dz > 26) return 0; let hit = 0;
  for (const ia of [-1.25, 0, 1.25]) for (const ib of [-1.25, 0, 1.25]) { const ax = a.x+Math.sin(a.yaw)*ia, az = a.z+Math.cos(a.yaw)*ia, bx = b.x+Math.sin(b.yaw)*ib, bz = b.z+Math.cos(b.yaw)*ib, ex = bx-ax, ez = bz-az, D = Math.hypot(ex, ez), R = 1.95; if (D < R && D > .01) {
    const nx = ex/D, nz = ez/D, pn = (R-D)/2; a.x -= nx*pn; a.z -= nz*pn; b.x += nx*pn; b.z += nz*pn;
    const w = c => { const F = Math.sin(c.yaw), C = Math.cos(c.yaw); return [F*c.vx + C*c.vy, C*c.vx - F*c.vy]; }, set = (c, x, z) => { const F = Math.sin(c.yaw), C = Math.cos(c.yaw); c.vx = F*x + C*z; c.vy = C*x - F*z; };
    const A = w(a), B = w(b), rv = (B[0]-A[0])*nx + (B[1]-A[1])*nz; if (rv < 0) { const J = -rv*.62; set(a, A[0]-nx*J, A[1]-nz*J); set(b, B[0]+nx*J, B[1]+nz*J); hit = Math.max(hit, -rv); } } }
  return hit;
}
return { GAS, FAN, fanGrip, M, TRACKS, buildTrack, Car, PERF, autopilot, collide, clamp, lerp, smooth, wrapA, G };
})();
if (typeof module !== 'undefined') module.exports = SIM;
