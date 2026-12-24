// Toys: loose things to knock about, ramps and a launch pad on the shoulder, a horn, and a build menu.
// Free drive only. Race, trial, drag and challenge runs get a clean road: `live` is false there and nothing is drawn or stepped.
(() => {
const V = THREE.Vector3, Qt = THREE.Quaternion, UP = new V(0, 1, 0), IDQ = new Qt(), rnd = Math.random;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const SEA = -3.4; // sea level (sim.js)
const FAR = 400; // metres: sleeping pieces beyond this cost nothing
const MAX = 60, MENU = ['ramp', 'big', 'kicker', 'wall', 'ball', 'pins', 'dominoes', 'hydrant', 'launch'];
const HORN_IDS = ['car', 'duck', 'goat', 'awooga'], HORN_NAMES = { car: 'Car', duck: 'Duck', goat: 'Goat', awooga: 'Awooga' };
let api = null, T = null, cur = null, root = null, live = false, horn = 'car', barEl = null, barOpen = false, barShown = false, acc = 0, tidyT = 0;
let bodies = [], pieces = [], user = [], inst = [], emit = [], rampMesh = null, mat = null, rampMat = null;
const geoCache = {}, sfx = { last: {}, out: null, noise: null }, prevCars = new Map(), probe = () => ({ i: -1 });

// ---------- geometry: each body type is one merged, vertex-coloured mesh ----------
function merge(parts) {
  const P = [], N = [], C = [];
  for (const [g0, col, x = 0, y = 0, z = 0, rx = 0, rz = 0] of parts) {
    const g = g0.toNonIndexed(); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); g.translate(x, y, z);
    const c = new THREE.Color(col), p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) { P.push(p[i], p[i+1], p[i+2]); N.push(n[i], n[i+1], n[i+2]); C.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, s = 10) => new THREE.CylinderGeometry(a, b, h, s), sph = (r, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);
function ballGeo(R) {
  const g = sph(R, 24, 16).toNonIndexed(), p = g.attributes.position, c = [], cols = [0xe8202a, 0xf4f4f4, 0x1560d8, 0xf4f4f4, 0xffc400, 0xf4f4f4].map(h => new THREE.Color(h));
  for (let i = 0; i < p.count; i += 3) { const x = p.getX(i) + p.getX(i+1) + p.getX(i+2), z = p.getZ(i) + p.getZ(i+1) + p.getZ(i+2), k = cols[Math.floor((Math.atan2(z, x) + Math.PI) / (Math.PI*2) * 6) % 6]; for (let j = 0; j < 3; j++) c.push(k.r, k.g, k.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
}
// h = standing height, r = radius used by the physics, k = launch factor, light = pushed by thrusters and fans
// round bodies roll; upright ones stand back up when they stop; the rest lie down where they fall
const TYPES = {
  cone:    { h: .9,  r: .32, k: 1.1,  light: 1,   geo: () => merge([[box(.62, .07, .62), 0x222222, 0, -.415], [cyl(.05, .25, .84), 0xff5a10, 0, .02], [cyl(.12, .16, .16), 0xffffff, 0, .03]]) },
  box:     { h: .9,  r: .45, k: 1.05, light: .8,  geo: () => merge([[box(.9, .9, .9), 0xb58349], [box(.92, .16, .92), 0xe9d6a8], [box(.3, .22, .92), 0x8a6234, 0, -.2]]) },
  pin:     { h: 2.6, r: .55, k: 1.0,  light: .35, geo: () => merge([[cyl(.3, .42, .5), 0xf5f5f5, 0, -1.05], [cyl(.55, .3, .7), 0xf5f5f5, 0, -.45], [cyl(.22, .55, .7), 0xf5f5f5, 0, .25], [cyl(.24, .22, .18), 0xd81828, 0, .69], [cyl(.2, .24, .16), 0xf5f5f5, 0, .86], [sph(.3), 0xf5f5f5, 0, 1.04]]) },
  ball:    { h: 3,   r: 1.5, k: 1.15, light: 1.2, round: 1, bounce: .78, drag: .25, geo: () => ballGeo(1.5) },
  piano:   { h: 1.3, r: .85, k: .5, light: 0, geo: () => merge([[new THREE.BoxGeometry(1.5, 1.3, .9), 0x141414], [new THREE.BoxGeometry(1.2, .08, .2), 0xf5f5f5]]) },
  barrel:  { h: 1.2, r: .5,  k: .95,  light: .4,  geo: () => merge([[cyl(.46, .46, 1.2, 14), 0xc4141c], [cyl(.48, .48, .1, 14), 0xffc400, 0, .25], [cyl(.48, .48, .1, 14), 0xffc400, 0, -.25], [cyl(.1, .1, .16), 0x999999, 0, .66]]) },
  hydrant: { h: 1.0, r: .35, k: .55,  light: 0,   geo: () => merge([[cyl(.24, .26, .7), 0xd8251c, 0, -.12], [sph(.24), 0xd8251c, 0, .26], [cyl(.34, .34, .1), 0xffc400, 0, -.44], [cyl(.11, .11, .62), 0xffc400, 0, .02, 0, 0, Math.PI/2], [cyl(.07, .07, .14), 0xffc400, 0, .5]]) },
  snow:    { h: 2,   r: 1,   k: .9,   light: .7,  round: 1, geo: () => merge([[sph(1, 16, 12), 0xf2f6ff]]) },
  head:    { h: .84, r: .42, k: 1.25, light: 1,   geo: () => merge([[sph(.42, 14, 10), 0xf2f6ff], [sph(.06), 0x111111, -.14, .1, .38], [sph(.06), 0x111111, .14, .1, .38], [cyl(0, .08, .42), 0xff7a10, 0, -.03, .55, Math.PI/2], [cyl(.26, .26, .34), 0x15151a, 0, .5], [cyl(.4, .4, .05), 0x15151a, 0, .34]]) },
  table:   { h: .8,  r: .4,  k: 1.0,  light: .5,  geo: () => merge([[box(1.2, .07, 1.2), 0x9a6a3c, 0, .76], [box(.08, .74, .08), 0x5a3a20, -.5, .37, -.5], [box(.08, .74, .08), 0x5a3a20, .5, .37, -.5], [box(.08, .74, .08), 0x5a3a20, -.5, .37, .5], [box(.08, .74, .08), 0x5a3a20, .5, .37, .5]]) },
  hay:     { h: .9,  r: .45, k: 1.0,  light: .4,  geo: () => merge([[box(1.4, .9, .9), 0xe8c55a], [box(1.42, .08, .92), 0xb8912e, 0, .25], [box(1.42, .08, .92), 0xb8912e, 0, -.25]]) },
  log:     { h: .9,  r: .45, k: .9,   light: .3,  round: 1, geo: () => merge([[cyl(.42, .45, 2.8, 12), 0x7a4a24, 0, 0, 0, 0, Math.PI/2], [cyl(.3, .3, .02, 12), 0xc99a5c, 1.41, 0, 0, 0, Math.PI/2]]) },
  van:     { h: 2.2, r: 1.1, k: .5,   light: .5,  geo: () => merge([[box(1.9, 1.4, 4.6), 0xf4f4f4, 0, 1.1], [box(1.92, .25, 4.4), 0x2a5bd7, 0, .75], [box(1.9, .7, 1.4), 0xf4f4f4, 0, 1.85, 1.4], [box(1.94, .25, 1.2), 0x7fb6e8, 0, 1.85, 1.4], ...[[-.95, -1.5], [.95, -1.5], [-.95, 1.5], [.95, 1.5]].map(([x, z]) => [cyl(.36, .36, .3, 12), 0x111111, x, .36, z, 0, Math.PI/2])]) },
  domino:  { h: 1,   r: .5,  k: 1.0,  light: .6,  geo: () => merge([[box(.7, 1, .2), 0xf4f0e8], [box(.5, .2, .21), 0x111111, 0, .3]]) },
  scare:   { h: 1.9, r: .45, k: .9,   light: .6,  geo: () => merge([[cyl(.06, .07, 1.7, 6), 0x7a5230, 0, .85], [box(1.1, .08, .08), 0x7a5230, 0, 1.2], [sph(.2, 10, 8), 0xe4c35a, 0, 1.6], [box(.42, .05, .42), 0x2a1d10, 0, 1.8], [box(.3, .32, .02), 0x3a2a18, 0, 1.25]]) },
  cow:     { h: 1.3, r: .6,  k: .9,   light: .5,  moo: 1, geo: () => merge([[box(1.5, .75, .75), 0xf4f1ea, 0, .85], [box(.9, .07, .76), 0x1d1d1d, .1, .9], [box(.5, .45, .45), 0xf4f1ea, 0, 1.1, .85], [box(.25, .22, .05), 0xe8a6a0, 0, .98, 1.1], ...[[-.55, -.25], [.55, -.25], [-.55, .25], [.55, .25]].map(([x, z]) => [box(.12, .5, .12), 0xf4f1ea, x, .25, z])]) },
  tee:     { h: .3,  r: .15, k: 1,    light: 0,   geo: () => merge([[cyl(.05, .07, .3, 6), 0xf6f6f6, 0, .15]]) },
  pole:    { h: 3,   r: .1,  k: 1,    light: 0,   geo: () => merge([[cyl(.05, .05, 3, 6), 0xf6f6f6, 0, 1.5], [box(.9, .5, .02), 0xd81828, .45, 2.6]]) },
  coconut: { h: 1,   r: .5,  k: 1.1,  light: .8,  round: 1, bounce: .5, geo: () => merge([[sph(.5, 12, 9), 0x6b4423], [sph(.12, 6, 5), 0x3a2414, .3, .1, 0]]) },
  vend:    { h: 1.9, r: .6,  k: .6,   light: .3,  geo: () => merge([[box(1.1, 1.9, .9), 0xd6d6dc], [box(.8, 1.1, .02), 0x2a6fd6, 0, .2, .46], [box(.5, .15, .02), 0xe8111c, 0, -.7, .46]]) },
  can:     { h: .35, r: .18, k: 1.1,  light: .6,  round: 1, bounce: .4, geo: () => merge([[cyl(.16, .16, .34, 10), 0xc8c8d0], [cyl(.165, .165, .08, 10), 0xe8111c, 0, .13]]) },
  plate:   { h: .4,  r: .2,  k: 1,    light: 0,   geo: () => merge([[box(.55, .4, .05), 0xf2f2f2], [box(.5, .08, .06), 0x111111, 0, .1]]) },
  ring:    { h: 4,   r: .2,  k: 1,    light: 0,   round: 1, nohit: 1, geo: () => merge([[new THREE.TorusGeometry(2, .14, 6, 18), 0x3ee0ff]]) },
  tnt:     { h: .9,  r: .45, k: 1.2,  light: .8,  geo: () => merge([[box(.9, .9, .9), 0xb8201a], [box(.92, .14, .92), 0xf0d060, 0, .3], [box(.92, .14, .92), 0xf0d060, 0, -.3], [box(.3, .22, .92), 0x222222, 0, -.2]]) },
  tumble:  { h: 1.2, r: .6,  k: .9,   light: .3,  round: 1, drag: .25, wind: 4, geo: () => merge([[sph(.6, 12, 9), 0x9a6a3a], [sph(.3, 8, 6), 0xc9a06a, .25, .2, .15], [sph(.25, 8, 6), 0xc9a06a, -.2, -.25, .2]]) },
  balloon: { h: 1.8, r: .7,  k: 1.0,  light: .5,  round: 1, bounce: .4, float: 1, geo: () => merge([[sph(.7, 14, 10), 0xff4f8b], [sph(.2, 6, 5), 0x222222, 0, -.8]]) },
  duck:    { h: 1.1, r: .6,  k: 1.0,  light: .4,  round: 1, bounce: .4, float: 1, geo: () => merge([[sph(.55, 14, 10), 0xffd21a], [sph(.3, 10, 8), 0xffd21a, .15, .5, .35], [box(.22, .1, .2), 0xff8a1a, .15, .42, .7]]) },
};
const LABEL_EXTRA = { tnt: 'TNT', tumble: 'Tumbleweed', balloon: 'Balloon' };
const UPRIGHT = { piano: 1, box: 1, head: 1, table: 1, hay: 1, van: 1, scare: 1, cow: 1, vend: 1 };
const TYPE_LIST = Object.keys(TYPES);

// ---------- kinds: what the build menu and the track layout place ----------
const grid = (t, a, b, sa, sb) => { const o = []; for (let h = 0; h < b; h++) for (let i = 0; i < a; i++) o.push({ t, u: 0, v: (i - (a-1)/2) * sa, l: h * sb }); return o; };
const KIND = {
  ramp:     { name: 'Small ramp', ramp: { len: 10, w: 7, h: 1.8 } },
  big:      { name: 'Big ramp', ramp: { len: 22, w: 10, h: 3.6 } },
  kicker:   { name: 'Kicker', ramp: { len: 5, w: 6, h: 1.3 } },
  launch:   { name: 'Launch pad', pad: { len: 6, w: 5 } },
  wall:     { name: 'Box wall', chain: 1, list: grid('box', 14, 4, .92, .9) },
  ball:     { name: 'Giant ball', list: [{ t: 'ball' }] },
  pins:     { name: 'Giant pins', list: [0, 1, 2, 3].flatMap(r => Array.from({ length: r + 1 }, (_, i) => ({ t: 'pin', u: r * 1.8, v: (i - r/2) * 1.9 }))) },
  dominoes: { name: 'Dominoes', list: Array.from({ length: 20 }, (_, i) => ({ t: 'domino', u: i * .55, v: 0 })) },
  hydrant:  { name: 'Fire hydrant', list: [{ t: 'hydrant' }] },
  hydrants: { name: 'Hydrants', list: [-6, -2, 2, 6].map(u => ({ t: 'hydrant', u })) },
  table:    { name: 'Cafe tables', list: [-3, 0, 3].map(u => ({ t: 'table', u })) },
  boxes:    { name: 'Cardboard boxes', chain: 1, list: grid('box', 2, 3, 1, .9) },
  cones:    { name: 'Cones', list: Array.from({ length: 10 }, (_, i) => ({ t: 'cone', u: i * 1.4 - 6.3 })) },
  barrels:  { name: 'Barrels', list: [{ t: 'barrel', u: 0, v: -1 }, { t: 'barrel', u: 0, v: 1 }, { t: 'barrel', u: 1.4, v: -1 }, { t: 'barrel', u: 1.4, v: 1 }] },
  hay:      { name: 'Hay bales', list: [{ t: 'hay', u: 0, v: -1.2 }, { t: 'hay', u: 1.6, v: -1.2 }, { t: 'hay', u: 0, v: 1.2 }, { t: 'hay', u: 1.6, v: 1.2 }] },
  log:      { name: 'Logs', list: [-2.9, 0, 2.9].map(v => ({ t: 'log', v })) },
  snowman:  { name: 'Snowman with number plate', list: [{ t: 'snow', sc: 1.15 }, { t: 'snow', sc: .8, l: 2.3 }, { t: 'head', l: 3.9 }, { t: 'plate', u: .9, l: 1.3 }] },
  beach:    { name: 'Beach balls', list: [{ t: 'ball', sc: .45 }, { t: 'ball', sc: .45, u: -1.6, v: .8 }, { t: 'ball', sc: .45, u: 1.2, v: -1 }] },
  vans:     { name: 'Parked vans', list: [-4.6, 0, 4.6].map(v => ({ t: 'van', v, yaw: Math.PI/2 })) },
  crates:   { name: 'Crates', list: [{ t: 'box', u: 0, v: -1.1 }, { t: 'box', u: 0, v: 1.1 }, { t: 'box', u: 0, v: 0, l: .9 }] },
  golf:     { name: 'Golf ball and tee', list: [{ t: 'tee' }, { t: 'ball', sc: .12, l: .3 }] },
  flag:     { name: 'Flag', list: [{ t: 'pole' }] },
  coconuts: { name: 'Coconuts', list: [{ t: 'coconut', u: 0, v: -1 }, { t: 'coconut', u: .5, v: .8 }, { t: 'coconut', u: -.6, v: .2 }] },
  duck:     { name: 'Giant rubber duck', list: [{ t: 'duck' }] },
  scarecrow:{ name: 'Scarecrow', list: [{ t: 'scare' }] },
  cow:      { name: 'Cow', list: [{ t: 'cow' }] },
  tramp:    { name: 'Trampoline', pad: { len: 6, w: 6, v: 22 } },
  vending:  { name: 'Vending machine', list: [{ t: 'vend' }] },
  portal:   { name: 'Portal pair', list: [{ t: 'ring', u: 0, v: 0, l: 2.2 }, { t: 'ring', u: 30, v: 0, l: 2.2 }], portal: 30 },
  castle:   { name: 'Box castle', chain: 1, list: (() => { const o = [], g = 1.84, sc = 2; for (let h = 0; h < 3; h++) for (let i = 0; i < 5; i++) { const x = (i - 2)*g, l = h*g; o.push({ t: 'box', u: -2*g, v: x, l, sc }, { t: 'box', u: 2*g, v: x, l, sc }, { t: 'box', u: x, v: -2*g, l, sc }, { t: 'box', u: x, v: 2*g, l, sc }); } return o; })() },
  pinsball: { name: 'Giant pins and ball on a tee', list: [{ t: 'tee', u: -6, sc: 2.5 }, { t: 'ball', u: -6, l: 2.2, sc: 2.5 }, ...[0, 1, 2, 3].flatMap(r => Array.from({ length: r + 1 }, (_, i) => ({ t: 'pin', u: 9 + r*3, v: (i - r/2)*3.2, sc: 2.1 })))] },
  dominoes40:{ name: 'Domino line of 40', list: Array.from({ length: 40 }, (_, i) => ({ t: 'domino', u: i * .55, v: 0 })) },
  cannon:   { name: 'Cannon', cannon: { hold: 3, to: [770, 190] }, list: [{ t: 'barrel', u: 0, v: -1.1 }, { t: 'barrel', u: 0, v: 1.1 }, { t: 'barrel', u: 0, v: 0, l: 1.3 }, { t: 'ring', u: 3.2, v: 0, l: 1.2 }] },
  wash:     { name: 'Car wash', wash: { hw: 3.8, hl: 7 }, list: [] },
  floaters: { name: 'Duck and beach balls on the sea', water: 1, list: [{ t: 'duck', u: 0, v: 0 }, { t: 'ball', u: -4, v: 3, sc: .45 }, { t: 'ball', u: 4, v: -2.5, sc: .45 }, { t: 'ball', u: -1, v: -5, sc: .45 }] },
  seesaw:   { name: 'See-saw with a piano', seesaw: { len: 9 }, list: [] },
  fireworks:{ name: 'Fireworks battery', fireworks: true, list: [] },
  tnt:      { name: 'TNT crates', list: [{ t: 'tnt', u: 0, v: -1.3 }, { t: 'tnt', u: 0, v: 1.3 }] },
  tumble:   { name: 'Tumbleweeds', list: [{ t: 'tumble' }] },
  balloons: { name: 'Balloons', list: [{ t: 'balloon', u: 0, v: -1.6, l: 1.2 }, { t: 'balloon', u: 0, v: 0, l: 2.4 }, { t: 'balloon', u: 0, v: 1.6, l: 1.2 }] },
  cloud:    { name: 'Cloud trampoline', pad: { len: 7, w: 7, v: 16, cloud: 1 } },
};
const KEYS = Object.keys(KIND);
// Each theme's roadside, in order, one station about every 170 m
const THEME = {
  city: ['hydrants', 'vending', 'table', 'boxes', 'kicker', 'ramp'], forest: ['log', 'hay', 'ramp', 'scarecrow', 'cow', 'kicker'],
  desert: ['barrels', 'pins', 'big', 'barrels', 'ball'], alpine: ['snowman', 'kicker', 'snowman', 'ramp', 'snowman'],
  coast: ['beach', 'boxes', 'big', 'beach', 'kicker'], gold: ['cones', 'barrels', 'ramp', 'cones', 'kicker'],
  canyon: ['tnt', 'hay', 'tumble', 'tnt', 'tumble', 'hay'], sky: ['cloud', 'balloons', 'cloud', 'balloons', 'cloud'],
  moon: ['crates', 'golf', 'portal', 'flag', 'tramp', 'crates'], island: ['beach', 'coconuts', 'crates', 'pins', 'duck', 'tramp', 'kicker'],
};

// ---------- ramps: rotated, looked up by 40 m grid cell (a ramp is a height added to the ground) ----------
const RS = new WeakMap(), rs = Tx => { let s = RS.get(Tx); if (!s) RS.set(Tx, s = { list: [], cells: new Map() }); return s; };
const cellKeys = r => { const C = 40, R = Math.hypot(r.len, r.w/2), a = []; for (let i = Math.floor((r.x-R)/C); i <= Math.floor((r.x+R)/C); i++) for (let j = Math.floor((r.z-R)/C); j <= Math.floor((r.z+R)/C); j++) a.push(i*65536 + j); return a; };
function addRampTo(Tx, r) {
  const st = rs(Tx); r.s = Math.sin(r.yaw); r.c = Math.cos(r.yaw); st.list.push(r);
  if (!r.pad) for (const k of cellKeys(r)) { let l = st.cells.get(k); if (!l) st.cells.set(k, l = []); l.push(r); }
  return r;
}
// Along the ramp (q) and across it (p), in its own frame
const rampHit = (r, x, z) => { const dx = x - r.x, dz = z - r.z, q = dx*r.s + dz*r.c, p = dx*r.c - dz*r.s; return q > 0 && q < r.len && Math.abs(p) < r.w/2 ? q / r.len : -1; };
function rampGeo(list) {
  const P = [], C = [], RED = [.8, .02, .04], WHITE = [.85, .85, .88], DARK = [.05, .05, .06], YEL = [1, .78, .1], BLK = [.08, .08, .09];
  const tri = (a, b, c, col) => { P.push(...a, ...b, ...c); C.push(...col, ...col, ...col); }, quad = (a, b, c, d, col) => { tri(a, b, c, col); tri(a, c, d, col); };
  for (const r of list) {
    const hw = r.w/2, o = probe(), n = r.pad ? 4 : 12, at = (u, w) => [r.x + r.s*u + r.c*w, r.z + r.c*u - r.s*w];
    const top = (i, side) => { const u = r.len*i/n, [x, z] = at(u, side*hw); base(x, z, o); return [x, o.h + (r.pad ? .08 : r.h*(i/n)*(i/n)), z]; };
    if (r.pad) { for (let i = 0; i < n; i++) quad(top(i, -1), top(i, 1), top(i+1, 1), top(i+1, -1), i % 2 ? BLK : YEL); continue; }
    for (let i = 0; i < n; i++) { const col = (i >> 1) & 1 ? RED : WHITE; quad(top(i, -1), top(i, 1), top(i+1, 1), top(i+1, -1), col);
      for (const side of [-1, 1]) { const a = top(i, side), b = top(i+1, side), low = p => [p[0], p[1] - .3, p[2]]; quad(a, b, low(b), low(a), DARK); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); return g;
}
function refreshRamps() {
  if (!root || !cur) return;
  const list = rs(cur).list;
  if (rampMesh) { root.remove(rampMesh); rampMesh.geometry.dispose(); rampMesh = null; }
  if (!list.length) return;
  rampMesh = new THREE.Mesh(rampGeo(list), rampMat); rampMesh.castShadow = rampMesh.receiveShadow = true; root.add(rampMesh);
}
// Terrain lookup: the ramp heights sit on top of the ground, so the car drives on what it sees
let base = null;

// ---------- layout: a station every ~170 m along the road, the theme's pieces in turn ----------
const at = (Tx, s, d) => { const i = ((Math.round(s / Tx.ds) % Tx.N) + Tx.N) % Tx.N; return { x: Tx.X[i] + Tx.TZ[i]*d, z: Tx.Z[i] - Tx.TX[i]*d, yaw: Math.atan2(Tx.TX[i], Tx.TZ[i]) }; };
const seeded = seed => () => { seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
// Shoulder pieces must not land on buildings, stands, signs or other solids
const clearAt = (Tx, x, z, r) => { for (const q of Tx.solidsAt(x, z) || []) { const R = q.r || Math.hypot(q.hx || 0, q.hz || 0); if (Math.hypot(x - q.x, z - q.z) < R + r) return false; } return true; };
const fits = (Tx, k, p) => { const K = KIND[k], s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  if (K.wash || K.seesaw || K.fireworks) return clearAt(Tx, p.x, p.z, K.wash ? K.wash.hl : 5);
  if (K.ramp || K.pad) { const L = (K.ramp || K.pad).len; return clearAt(Tx, p.x, p.z, 2) && clearAt(Tx, p.x + s*L, p.z + c*L, 2); }
  return K.list.every(sp => clearAt(Tx, p.x + s*(sp.u || 0) + c*(sp.v || 0), p.z + c*(sp.u || 0) - s*(sp.v || 0), 2)); };
function layout(Tx) {
  let h = 2166136261; for (const ch of Tx.def.id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rng = seeded(h), out = [], s0 = 0, half = Tx.half, pal = THEME[Tx.def.theme] || THEME.desert;
  const put = (k, p) => { if (fits(Tx, k, p)) out.push({ k, x: p.x, z: p.z, yaw: p.yaw }); };
  for (let s = s0 + 40 + rng()*30, n = 0; s < s0 + Tx.L - 50; s += 165 + rng()*35, n++) {
    const k = pal[n % pal.length], side = n % 2 ? 1 : -1, K = KIND[k];
    const tilt = (rng() - .5) * .5;
    const p = K.ramp ? at(Tx, s - K.ramp.len/2, side*(half + 1.2 + K.ramp.w/2)) : at(Tx, s, side*(half + 2.4 + rng()*1.4));
    p.yaw += tilt; put(k, p);
  }
  if (Tx.def.id === 'island') { put('fireworks', { x: 60, z: 340, yaw: 0 }); // battery on the beach
    // toy zone on the flat strip, and beach balls on the sand
    put('castle', { x: -115, z: 250, yaw: 0 }); put('pinsball', { x: 105, z: 250, yaw: 0 }); put('dominoes40', { x: 232, z: 256, yaw: Math.PI/2 });
    for (const x of [-60, 0, 60, 120]) put('beach', { x, z: 326 + (x % 2 ? 4 : 0), yaw: 0 });
    put('floaters', { x: 30, z: 430, yaw: 0 }); // on the sea, bobbing
    put('cannon', { x: 300, z: 282, yaw: Math.atan2(770 - 300, 190 - 282) }); // aimed at the volcano crater
  }
  if (Tx.def.id === 'city') { // car wash: first clear spot on either shoulder, from 300 m on
    let done = false; for (let q = 300; q < Tx.L - 200 && !done; q += 20) for (const lat of [-(half + 6), half + 6]) { if (done) break; const p = at(Tx, q, lat); if (fits(Tx, 'wash', p)) { out.push({ k: 'wash', x: p.x, z: p.z, yaw: p.yaw }); done = true; } } }
  if (Tx.def.id === 'proving') { // see-saw: first clear spot on either shoulder, from 60 m on
    let done = false; for (let q = 60; q < Tx.L - 200 && !done; q += 15) for (const lat of [-(half + 4), half + 4]) { if (done) break; const p = at(Tx, q, lat); if (fits(Tx, 'seesaw', p)) { out.push({ k: 'seesaw', x: p.x, z: p.z, yaw: p.yaw }); done = true; } } }
  if (Tx.def.id === 'proving') { // showpieces near the spawn (free drive starts at index 0), on the shoulder
    // On the right shoulder, off the racing line, so the autopilot and laps are not slowed
    const sh = half + 3.5;
    put('boxes', at(Tx, s0 + 70, sh)); put('ball', at(Tx, s0 + 150, sh)); put('pins', at(Tx, s0 + 230, sh)); put('dominoes', at(Tx, s0 + 300, sh));
    put('big', at(Tx, s0 + 380, half + 1.2 + 5));
  }
  return out;
}

// ---------- physics: loose bodies, sphere contacts, car hits, thrusters and fans ----------
const M = new THREE.Matrix4(), sv = new V(), pv = new V(), dq = new Qt(), tmp = new V();
const ground = (x, z, q) => T.at(x, z, q).h;
function spawn(pc) {
  const K = KIND[pc.k], s = Math.sin(pc.yaw), c = Math.cos(pc.yaw);
  if (K.ramp || K.pad) { pc.ramp = addRampTo(T, { x: pc.x, z: pc.z, yaw: pc.yaw, len: (K.ramp || K.pad).len, w: (K.ramp || K.pad).w, h: K.ramp ? K.ramp.h : 0, pad: !!K.pad, v: K.pad ? K.pad.v : 0 }); pieces.push(pc); if (K.pad && K.pad.cloud) pc.group = buildCloud(pc); return; }
  pc.bodies = []; pieces.push(pc); if (K.portal) pc.portal = K.portal;
  if (K.wash) { pc.wash = { until: 0, next: 0, cool: 0 }; pc.spin = []; pc.group = buildWash(pc, K.wash); return; }
  if (K.seesaw) { pc.ss = { cool: 0, tilt: 0 }; pc.group = buildSeesaw(pc); return; }
  if (K.fireworks) { pc.fw = { t0: 0, on: false, cool: 0, pts: null, bursts: null }; pc.group = buildFireworks(pc); return; } if (K.cannon) pc.cannon = { ...K.cannon, fire: 0, flight: null };
  for (const sp of K.list) {
    const P = TYPES[sp.t], sc = sp.sc || 1, u = sp.u || 0, v = sp.v || 0, x = pc.x + s*u + c*v, z = pc.z + c*u - s*v, r = P.r*sc;
    const b = { type: sp.t, P, pc, q: probe(), x, y: K.water ? SEA + r*.5 : ground(x, z, probe()) + r + (sp.l || 0), z, vx: 0, vy: 0, vz: 0, rot: new Qt().setFromAxisAngle(UP, pc.yaw + (sp.yaw || 0)), w: new V(), sc, r, half: P.h*sc/2, asleep: true, stand: true, still: 0, cool: 0, water: !!K.water };
    if (sp.t === 'domino') { b.idx = pc.bodies.length; b.base = [x, ground(x, z, b.q), z]; b.yaw0 = pc.yaw + (sp.yaw || 0); }
    if (P.wind) { b.asleep = false; b.stand = false; } // tumbleweeds start rolling
    b.home = [b.x, b.y, b.z, b.rot.clone()]; bodies.push(b); pc.bodies.push(b);
  }
}
// Car wash tunnel: walls and roof, turning brushes on the sides and across the roof
function buildWash(pc, W) {
  const g = new THREE.Group(), mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: .6 }), box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x, y, z); g.add(m); return m; };
  const hw = W.hw, hl = W.hl;
  box(.5, 4.6, hl*2, 0x2b8fd6, -hw, 2.3, 0); box(.5, 4.6, hl*2, 0x2b8fd6, hw, 2.3, 0); box(hw*2 + .5, .5, hl*2, 0x2b8fd6, 0, 4.6, 0);
  const stripe = (c, x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(.22, 3.2, .14), mat(c)); m.position.set(x, 0, 0); return m; };
  const brush = (x, y, z, vertical) => { const outer = new THREE.Group(), pv = new THREE.Group(); outer.add(pv); pv.add(new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, 3.2, 10), mat(0xf3f3f3)));
    for (let k = 0; k < 6; k++) { const m = stripe(0xe8111c, .0); m.position.set(Math.cos(k*Math.PI/3)*.58, 0, Math.sin(k*Math.PI/3)*.58); m.rotation.y = -k*Math.PI/3; pv.add(m); }
    if (vertical) { outer.position.set(x, 1.7, z); } else { outer.rotation.z = Math.PI/2; outer.position.set(0, y, z); }
    g.add(outer); pc.spin.push(pv); return pv; };
  for (const z of [-hl*.5, hl*.5]) { brush(-hw + 1.1, 0, z, true); brush(hw - 1.1, 0, z, true); brush(0, 4.1, z, false); }
  const p = T.at(pc.x, pc.z, { i: -1 }).h; g.position.set(pc.x, p, pc.z); g.rotation.y = pc.yaw; root.add(g); return g;
}
// See-saw: a plank on a stand, tilting toward whoever is on it
function buildSeesaw(pc) {
  const g = new THREE.Group(), mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: .7 });
  const pv = new THREE.Group(); pv.position.set(0, .9, 0); g.add(pv); pc.plank = pv;
  const plank = new THREE.Mesh(new THREE.BoxGeometry(1.6, .2, 9), mat(0x9a6a33)); pv.add(plank);
  const stand = new THREE.Mesh(new THREE.BoxGeometry(.5, .9, .5), mat(0x555555)); stand.position.set(0, -.45, 0); g.add(stand);
  g.position.set(pc.x, T.at(pc.x, pc.z, { i: -1 }).h, pc.z); g.rotation.y = pc.yaw; root.add(g); return g;
}
// Cloud trampoline: a soft white puff sitting over the pad
function buildCloud(pc) {
  const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0xf6f9ff, roughness: 1 });
  for (let i = 0; i < 9; i++) { const u = (i % 3 - 1)*2.4, v = (Math.floor(i / 3) - 1)*2.4, m = new THREE.Mesh(new THREE.SphereGeometry(1.5 + (i % 2)*.4, 12, 9), mat); m.scale.set(1, .42, 1); m.position.set(u, .5, v); g.add(m); }
  const s = Math.sin(pc.yaw), c = Math.cos(pc.yaw), x = pc.x + s*3.5, z = pc.z + c*3.5; // centred on the pad
  g.position.set(x, T.at(x, z, { i: -1 }).h, z); g.rotation.y = pc.yaw; root.add(g); return g;
}
// Fireworks battery: a row of mortar tubes on a base
function buildFireworks(pc) {
  const g = new THREE.Group(), mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: .6 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(6, .3, 2), mat(0x333333)); base.position.set(0, .15, 0); g.add(base);
  for (let k = 0; k < 7; k++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(.25, .25, 1.4, 10), mat(k % 2 ? 0xc9c9c9 : 0xe8111c)); t.position.set((k - 3)*.8, .9, 0); g.add(t); }
  g.position.set(pc.x, T.at(pc.x, pc.z, { i: -1 }).h, pc.z); g.rotation.y = pc.yaw; root.add(g); return g;
}
// Six bursts over five seconds, one Points object. A rocket climbs, bursts, and the sparks fade out
const FW = { n: 6, gap: .75, rise: .6, life: 1.6, per: 150, span: 5.2 };
let FWTEX = null; // soft round spark, so sparks are dots rather than squares
function fwTex() { if (!FWTEX) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.3, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); FWTEX = new THREE.CanvasTexture(c); } return FWTEX; }
function fwStart(pc, now) {
  const fw = pc.fw, s = Math.sin(pc.yaw), c = Math.cos(pc.yaw), bu = [];
  for (let i = 0; i < FW.n; i++) { const ts = .2 + i*FW.gap, ax = pc.x + s*(14 + Math.random()*12) + c*(Math.random()-.5)*20, az = pc.z + c*(14 + Math.random()*12) - s*(Math.random()-.5)*20, ay = 12 + Math.random()*12, hue = new THREE.Color().setHSL(Math.random(), 1, .6); bu.push({ ts, A: [ax, ay, az], hue, base: [pc.x + s*(i-3)*.8, 1.6, pc.z + c*(i-3)*.8] }); }
  const N = FW.n*FW.per*2, geo = new THREE.BufferGeometry(), pos = new Float32Array(N*3), col = new Float32Array(N*3), dir = new Float32Array(N*3); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (let b = 0; b < FW.n; b++) for (let k = 0; k < FW.per; k++) { const i = b*FW.per*2 + k*2, u = Math.random()*2 - 1, th = Math.random()*6.283, r = Math.sqrt(1 - u*u), sp = 12 + Math.random()*10; dir[i*3] = r*Math.cos(th)*sp; dir[i*3+1] = u*sp; dir[i*3+2] = r*Math.sin(th)*sp; dir[(i+1)*3] = 0; dir[(i+1)*3+1] = 0; dir[(i+1)*3+2] = 0; }
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, map: fwTex(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  pts.frustumCulled = false; root.add(pts); fw.pts = pts; fw.bursts = bu; fw.dir = dir; fw.t0 = now; fw.on = true; fw.cool = now + 8;
}
function fwUpdate(pc, now) {
  const fw = pc.fw, e = now - fw.t0, geo = fw.pts.geometry, pos = geo.attributes.position.array, col = geo.attributes.color.array;
  if (e > FW.span) { root.remove(fw.pts); fw.pts.geometry.dispose(); fw.pts.material.dispose(); fw.pts = null; fw.on = false; return; }
  for (let b = 0; b < FW.n; b++) { const B = fw.bursts[b], t = e - B.ts;
    for (let k = 0; k < FW.per*2; k++) { const i = (b*FW.per*2 + k), j = i*3;
      if (k % 2 === 0) { // burst sparks
        const q = t - FW.rise; if (t < 0 || q > FW.life) { pos[j] = pos[j+1] = pos[j+2] = 0; col[j] = col[j+1] = col[j+2] = 0; continue; }
        const A = B.A, d = fw.dir, x = A[0] + d[j]*q, y = A[1] + d[j+1]*q - 4.9*q*q, z = A[2] + d[j+2]*q, f = Math.pow(1 - q/FW.life, .8);
        pos[j] = x; pos[j+1] = y; pos[j+2] = z; col[j] = B.hue.r*f; col[j+1] = B.hue.g*f; col[j+2] = B.hue.b*f;
      } else { // rocket trail: one point climbing to the burst
        const ri = i - 1; if (t < 0 || t > FW.rise) { pos[j] = pos[j+1] = pos[j+2] = 0; col[j] = col[j+1] = col[j+2] = 0; continue; }
        const f = t / FW.rise, bx = B.base[0], by = B.base[1], bz = B.base[2];
        pos[j] = bx + (B.A[0] - bx)*f; pos[j+1] = by + (B.A[1] - by)*f; pos[j+2] = bz + (B.A[2] - bz)*f; col[j] = col[j+1] = col[j+2] = .9; }
    } }
  geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
}
// Plays a short chord (C E G C) when the piano lands
function chord() {
  const c = AUDIO.ctx; if (!c || AUDIO.muted) return; const o = outNode(c), t0 = c.currentTime;
  [262, 330, 392, 523].forEach((f, i) => { const os = c.createOscillator(), g = c.createGain(); os.type = 'triangle'; os.frequency.value = f;
    g.gain.setValueAtTime(0, t0 + i*.03); g.gain.linearRampToValueAtTime(.16*(AUDIO.vol ?? 1), t0 + i*.03 + .01); g.gain.exponentialRampToValueAtTime(.001, t0 + 1.8);
    os.connect(g); g.connect(o); os.start(t0 + i*.03); os.stop(t0 + 1.9); });
}
// Spawns a loose body at run time (cans from the vending machine)
function addBody(pc, type, x, y, z, vx, vy, vz) { const P = TYPES[type], b = { type, P, pc, q: probe(), x, y, z, vx, vy, vz, rot: new Qt(), w: new V(), sc: 1, r: P.r, half: P.h/2, asleep: false, stand: false, still: 0, cool: .3 };
  b.home = [x, y, z, b.rot.clone()]; bodies.push(b); pc.bodies.push(b); return b; }
function despawn(pc) {
  if (pc.ramp) { const l = rs(T).list, i = l.indexOf(pc.ramp); if (i >= 0) l.splice(i, 1); for (const L of rs(T).cells.values()) { const j = L.indexOf(pc.ramp); if (j >= 0) L.splice(j, 1); } }
  bodies = bodies.filter(b => b.pc !== pc); pieces.splice(pieces.indexOf(pc), 1);
  if (pc.group && root) root.remove(pc.group);
}
function remesh() {
  for (const m of inst) { root.remove(m.m); m.m.dispose(); }
  inst = [];
  for (const type of TYPE_LIST) {
    const list = bodies.filter(b => b.type === type); if (!list.length) continue;
    const P = TYPES[type], m = new THREE.InstancedMesh(geoCache[type] || (geoCache[type] = P.geo()), mat, list.length);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = true; root.add(m); inst.push({ m, list });
  }
  draw(true);
}
function draw(all) {
  // Pieces that fly within 2.5 m of the camera are hidden, so a pin rack cannot fill the view
  const cp = api.cam ? api.cam.position : null, me = api.me;
  if (cp) for (const b of bodies) if (b.hid || (Math.abs(b.x - cp.x) < 4 && Math.abs(b.y - cp.y) < 4 && Math.abs(b.z - cp.z) < 4)) b.moved = true;
  // Asleep and more than 400 m from the car: hidden and left out of the collision grid, so it costs nothing
  if (me) for (const b of bodies) { const f = b.asleep && Math.hypot(b.x - me.x, b.z - me.z) > FAR; if (f !== !!b.farH) { b.farH = f; b.moved = true; } }
  for (const { m, list } of inst) { let ch = all; for (let i = 0; i < list.length; i++) { const b = list[i]; if (!all && !b.moved) continue; b.moved = false; ch = true;
    let dy = b.bob || 0; if (!b.P.round) { tmp.set(0, 1, 0).applyQuaternion(b.rot); dy = (b.half - b.r) * Math.max(0, tmp.y); }
    const hide = (!!cp && Math.hypot(b.x - cp.x, b.y - cp.y, b.z - cp.z) < 2.5) || !!b.farH || !!b.gone; b.hid = hide && !b.farH; const sc = hide ? 0 : b.sc;
    M.compose(pv.set(b.x, b.y + dy, b.z), b.rot, sv.set(sc, sc, sc)); m.setMatrixAt(i, M); }
    if (ch) m.instanceMatrix.needsUpdate = true; }
}
// TNT: a smoke ball, a shake, and the car thrown up if it is close
function boom(b) {
  for (let i = 0; i < 36; i++) { const a = i/36*6.283, u = Math.random()*2 - 1, r = Math.sqrt(1 - u*u);
    api.puff(b.x, b.y + .6, b.z, Math.cos(a)*r*5, 1 + Math.random()*3, Math.sin(a)*r*5, 2.4 + Math.random(), .85, 0, { life: 3.4, grow: 8, drag: 1.2, rise: 1.5 }); }
  api.shake = Math.max(api.shake, .8); sound('thud', 1);
  const m = api.me; if (m && Math.hypot(m.x - b.x, m.z - b.z) < 9 && !m.air) { m.vh = 16; m.air = true; }
}
// Balloon pop: puffs of confetti spiral out
function confetti(b) { for (let i = 0; i < 24; i++) { const a = i/24*6.283*2.2;
  api.puff(b.x, b.y, b.z, Math.cos(a)*3, 2 + Math.random()*3, Math.sin(a)*3, .25 + Math.random()*.2, .9, 0, { life: 1.6, grow: .6, drag: 1.4, rise: .6 }); }
  sound('thud', .3); }
// Gentle pushes (fans, thrusters, contacts) wake a body. A standing domino topples instead; a falling one keeps its chain
const wake = b => { if (b.fall) return; if (b.type === 'domino' && !b.done) { startTopple(b, 2); return; } b.asleep = false; b.still = 0; b.stand = false; b.pc.moved = true; };
// Debris keeps pace with the car (then air drag drops it back), otherwise above ~40 m/s it is behind the camera in 0.1 s
function fling(b, vx, vz, side, nx, nz, speed, part) { const P = b.P, carry = (P.k < .8 ? P.k : .9 + .35*P.k*rnd()) * part, out = side*(2 + rnd()*(4 + speed*.1));
  b.vx = vx*carry + nx*out; b.vz = vz*carry + nz*out; b.vy = (3 + Math.min(speed, 95)*.085*(.4 + rnd())) * (P.k < .8 ? .7 : 1); b.w.set(rnd()-.5, rnd()-.5, rnd()-.5).normalize().multiplyScalar(4 + Math.min(speed, 60)*.15); wake(b); }
const POP = { t: 0, shown: 0, win: [], el: null };
const CNT = { el: null, text: '' }; // cannon countdown
const LABEL = { ...LABEL_EXTRA, box: 'Box', pin: 'Pin', ball: 'Ball', barrel: 'Barrel', cone: 'Cone', hydrant: 'Hydrant', snow: 'Snow', head: 'Snowman', table: 'Table', hay: 'Bale', log: 'Log', van: 'Van', domino: 'Domino', pole: 'Pole', coconut: 'Coconut', duck: 'Duck', scare: 'Scarecrow', cow: 'Cow', tee: 'Tee' };
// Combo text top right, away from the car. Strike = three pins in a second
function pop(type) { const now = performance.now() / 1000; POP.win = POP.win.filter(h => now - h.at < 1.2); POP.win.push({ type, at: now });
  if (!POP.el || now - POP.t < .35) return; POP.t = now; const pins = POP.win.filter(h => h.type === 'pin').length;
  POP.el.textContent = pins >= 3 ? 'Strike' : (LABEL[type] || 'Hit') + (POP.win.length > 1 ? ' ' + POP.win.length : '');
  POP.el.classList.remove('hide'); POP.shown = now; }
function knock(b, vx, vz, side, nx, nz, speed) {
  if (b.type === 'tnt') boom(b);
  if (b.type === 'balloon' && !b.gone) { confetti(b); b.gone = true; b.asleep = true; b.y = -999; b.pc.moved = true; return; }
  if (b.fall) { b.fall = null; b.done = true; b.asleep = false; }
  fling(b, vx, vz, side, nx, nz, speed, 1); b.cool = .3; toys.hits++; pop(b.type);
  // dust off the impact, a small camera shake on big hits
  if (speed > 8) for (let i = 0; i < 3; i++) api.puff(b.x, b.y + .3, b.z, (rnd()-.5)*4, 1 + rnd()*2, (rnd()-.5)*4, .5, .8, 0, { grow: 2, life: 1.2, drag: 1.5, rise: .5 });
  if (speed > 15) api.shake = Math.max(api.shake, Math.min(.35, speed*.008));
  if (b.type === 'vend' && (!b.spit || performance.now()/1000 - b.spit > 2)) { b.spit = performance.now()/1000; // spits three cans, away from the car
    for (let i = 0; i < 3; i++) addBody(b.pc, 'can', b.x, b.y + .3, b.z, vx*.3 + (rnd()-.5)*6, 4 + rnd()*3, vz*.3 + (rnd()-.5)*6); remesh(); }
  for (const f of toys.onHit) try { f({ kind: b.pc.k, x: b.x, y: b.y, z: b.z, speed }); } catch (e) { console.error('toys onHit', e); }
  if (KIND[b.pc.k].chain) for (const o of b.pc.bodies) if (o !== b && o.asleep) { const d = (o.x-b.x)*nx + (o.z-b.z)*nz, near = Math.max(0, 1 - Math.hypot(o.x-b.x, o.y-b.y, o.z-b.z)/6); fling(o, vx, vz, Math.sign(d || 1)*(.3+rnd()*.7), nx, nz, speed*(.3+near*.7), .15 + .75*near*rnd() + .1); o.cool = .15; }
  sound(b.type, clamp(speed/50, 0, 1));
  if (b.type === 'barrel') emit.push({ b, t: 2.2, kind: 'gas' });
  if (b.type === 'hydrant') emit.push({ x: b.home[0], y: b.home[1]-.4, z: b.home[2], t: 5, kind: 'water' });
  b.pc.moved = true;
}
// Dominoes: each stands on its bottom edge and falls as an inverted pendulum (alpha = 1.5 g/h sin a, h = 1 m).
// Past about 27 degrees it reaches the next one and passes the push on.
const DOM = { g: 9.81, pass: .47 }, XAX = new THREE.Vector3(1, 0, 0);
function domPose(b) { const a = b.fall ? b.fall.a : (b.done ? Math.PI/2 : 0), s = Math.sin(b.yaw0), c = Math.cos(b.yaw0);
  b.x = b.base[0] + s*.5*Math.sin(a); b.z = b.base[2] + c*.5*Math.sin(a); b.y = b.base[1] + .5*Math.cos(a) + .1*Math.sin(a);
  b.rot.setFromAxisAngle(UP, b.yaw0).multiply(new Qt().setFromAxisAngle(XAX, a)); b.moved = true; }
function startTopple(b, speed) { b.fall = { a: 0, w: .9 + speed*.05 }; b.asleep = true; b.cool = .3; b.pc.moved = true; toys.hits++; pop(b.type); sound('thud', .3); domPose(b); }
function fallTick(dt) {
  let any = false;
  for (const b of bodies) { const f = b.fall; if (!f) continue; any = true;
    f.w += DOM.g*1.5*Math.sin(f.a)*dt; f.a += f.w*dt;
    const nb = b.pc.bodies[b.idx + 1];
    if (nb && nb.type === 'domino' && !nb.fall && !nb.done && f.a > DOM.pass) { nb.fall = { a: 0, w: .9 + .25*f.w }; nb.asleep = true; nb.cool = .2; nb.pc.moved = true; domPose(nb); }
    if (f.a >= 1.5) { b.fall = null; b.done = true; }
    domPose(b); }
  return any;
}
function cars(list, dt) {
  if (!dt) return;
  for (const c of list) { const prev = prevCars.get(c) || [c.x, c.z]; prevCars.set(c, [c.x, c.z]); const dx = c.x-prev[0], dz = c.z-prev[1], dist = Math.hypot(dx, dz); if (dist > 12) continue;
    const vx = dx/dt, vz = dz/dt, speed = dist/dt, F = Math.sin(c.yaw), C = Math.cos(c.yaw);
    if (speed > 1) { const n = Math.max(1, Math.ceil(dist/1.2));
      for (const b of bodies) { if (b.cool > 0 || b.P.nohit || b.gone) continue; const rx = b.x-c.x, rz = b.z-c.z; if (Math.abs(rx) > 20 || Math.abs(rz) > 20) continue;
        if (b.y - (b.stand ? b.half : b.r) > c.y + 1.35 || b.y + (b.stand ? b.half : b.r) < c.y - .3) continue;
        for (let k = 1; k <= n; k++) { const f = k/n - 1, ex = b.x - (c.x + dx*f), ez = b.z - (c.z + dz*f), u = ex*F + ez*C, w = ex*C - ez*F; if (Math.abs(u) < 2.4 + b.r && Math.abs(w) < 1.05 + b.r) { if (b.type === 'domino' && !b.fall && !b.done && speed < 12) startTopple(b, speed); else knock(b, vx, vz, w >= 0 ? 1 : -1, C, -F, speed); break; } } } }
    // fans: light things near the car get pulled in
    if (c.fan > .5) for (const b of bodies) { if (!b.P.light || b.type === 'domino') continue; const rx = c.x-b.x, rz = c.z-b.z; if (Math.abs(rx) > 6 || Math.abs(rz) > 6) continue; const d = Math.hypot(rx, rz); if (d < 1.2 || d > 6 || Math.abs(c.y - b.y) > 3) continue; const a = 34*c.fan*(1-d/6)*b.P.light; wake(b); b.vx += rx/d*a*dt; b.vz += rz/d*a*dt; b.vy += (b.y - b.half < ground(b.x, b.z, b.q) + .1 ? 9.81 + a*.06 : 0)*dt; }
    // thruster gas: a cone behind (or ahead when braking on thrusters), a ring while hovering
    if (c.boosting || c.hovering) for (const b of bodies) { if (!b.P.light || b.type === 'domino') continue; const rx = b.x-c.x, rz = b.z-c.z; if (Math.abs(rx) > 20 || Math.abs(rz) > 20) continue; let ax = 0, az = 0, ay = 0;
      if (c.boosting) { const s = c.boosting > 0 ? -1 : 1, al = (rx*F + rz*C)*s, lat = Math.abs(rx*C - rz*F); if (al > 2 && al < 18 && lat < 1.2 + al*.28 && b.y < c.y + 3) { const a = 75*(1-al/18)*b.P.light; ax += F*s*a; az += C*s*a; ay += a*.35; } }
      if (c.hovering) { const d = Math.hypot(rx, rz); if (d < 7 && c.y - b.y < 6 && d > .1) { const a = 45*(1-d/7)*b.P.light; ax += rx/d*a; az += rz/d*a; ay += a*.3; } }
      if (ax || az) { wake(b); b.vx += ax*dt; b.vz += az*dt; b.vy += (ay + (b.y - b.half < ground(b.x, b.z, b.q) + .1 ? 9.81 : 0))*dt; b.w.x += az*dt*.15; b.w.z -= ax*dt*.15; } }
  }
}
const HS = 1024, head = new Int32Array(HS), next = new Int32Array(8192), CELL = 2, H = (i, j, k) => ((Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) >>> 0) & (HS-1);
function step(dt) {
  let any = false, fell = fallTick(dt);
  for (const b of bodies) { if (b.cool > 0) b.cool -= dt; if (b.asleep) continue; any = true;
    const P = b.P; b.vy -= 9.81*dt; if (P.wind) b.vx += P.wind*dt; { const hv = Math.hypot(b.vx, b.vz), f = 1 - (P.drag || (hv > 15 ? .011*(hv-15) : 0))*dt; b.vx *= f; b.vz *= f; }
    b.x += b.vx*dt; b.y += b.vy*dt; b.z += b.vz*dt; b.moved = true;
    const o = T.at(b.x, b.z, b.q), gy = o.h;
    if (b.y < gy + b.r) { b.y = gy + b.r; if (b.vy < -2) { if (b.vy < -5 && rnd() < .3) sound('thud', .3); b.vy = -b.vy*(P.bounce || .32); } else b.vy = 0; const f = 1 - (P.round ? .5 : 5)*dt; b.vx *= f; b.vz *= f; if (P.round) b.w.set(b.vz/b.r, 0, -b.vx/b.r); else b.w.multiplyScalar(1 - 6*dt); }
    const wl = b.w.length(); if (wl > .05) { dq.setFromAxisAngle(tmp.copy(b.w).divideScalar(wl), wl*dt); b.rot.premultiply(dq).normalize(); }
    const v2 = b.vx*b.vx + b.vy*b.vy + b.vz*b.vz, low = b.y < gy + b.r + .06;
    if (low && v2 < 9 && !P.round) { tmp.set(0, 1, 0).applyQuaternion(b.rot); if (UPRIGHT[b.type]) dq.setFromUnitVectors(tmp, UP); else { pv.set(tmp.x, 0, tmp.z); if (pv.lengthSq() < 1e-4) pv.set(1, 0, 0); dq.setFromUnitVectors(tmp, pv.normalize()); } b.rot.premultiply(dq.slerp(IDQ, 1 - Math.min(1, 8*dt))).normalize(); }
    if (v2 < .2 && b.y < gy + b.r + .4) { b.still += dt; if (b.still > .5) { b.asleep = true; b.vx = b.vy = b.vz = 0; b.w.set(0, 0, 0); } } else b.still = 0; }
  if (!any && !fell) return;
  const me = api.me; head.fill(-1); for (let i = 0; i < bodies.length; i++) { const b = bodies[i]; if (b.asleep && me && Math.hypot(b.x - me.x, b.z - me.z) > FAR) continue; const k = H(Math.floor(b.x/CELL), Math.floor(b.y/CELL), Math.floor(b.z/CELL)); next[i] = head[k]; head[k] = i; }
  for (let i = 0; i < bodies.length; i++) { const a = bodies[i]; if (a.asleep) continue; const reach = Math.ceil((a.r + 1.6)/CELL), ci = Math.floor(a.x/CELL), cj = Math.floor(a.y/CELL), ck = Math.floor(a.z/CELL);
    for (let x = -reach; x <= reach; x++) for (let y = -reach; y <= reach; y++) for (let z = -reach; z <= reach; z++) for (let j = head[H(ci+x, cj+y, ck+z)]; j >= 0; j = next[j]) { const b = bodies[j]; if (b === a || (!b.asleep && j < i)) continue; const dx = b.x-a.x, dy = b.y-a.y, dz = b.z-a.z, d2 = dx*dx+dy*dy+dz*dz, rr = a.r + b.r; if (d2 >= rr*rr || d2 < 1e-9) continue;
      const d = Math.sqrt(d2), nx = dx/d, ny = dy/d, nz = dz/d, rv = (b.vx-a.vx)*nx + (b.vy-a.vy)*ny + (b.vz-a.vz)*nz;
      if (b.asleep) { if (rv > -1.2) { a.x -= nx*(rr-d)*.5; a.z -= nz*(rr-d)*.5; continue; } wake(b); sound(b.type, .25); }
      const ma = a.r*a.r*a.r, mb = b.r*b.r*b.r, wa = mb/(ma+mb), wb = ma/(ma+mb), push = (rr-d)*.5; a.x -= nx*push*wa*2; a.y -= ny*push*wa*2; a.z -= nz*push*wa*2; b.x += nx*push*wb*2; b.y += ny*push*wb*2; b.z += nz*push*wb*2; a.moved = b.moved = true;
      if (rv < 0) { const J = -1.4*rv; a.vx -= nx*J*wa; a.vy -= ny*J*wa; a.vz -= nz*J*wa; b.vx += nx*J*wb; b.vy += ny*J*wb; b.vz += nz*J*wb; } } }
}
// Pieces that have been knocked about and are far from the car go back to where they were placed
function tidy(me) {
  for (const pc of pieces) { if (!pc.moved || !pc.bodies) continue; if (Math.hypot(me.x - pc.x, me.z - pc.z) < 220) continue;
    for (const b of pc.bodies) { b.fall = null; b.done = false; b.gone = false; [b.x, b.y, b.z] = b.home; b.rot.copy(b.home[3]); b.vx = b.vy = b.vz = 0; b.w.set(0, 0, 0); b.asleep = b.stand = true; b.moved = true; }
    pc.moved = false; }
}

// ---------- sound: thuds, clacks, and four horns (the car horn is the default) ----------
function outNode(c) { if (!sfx.out || sfx.out.ctx !== c) { const o = c.createGain(); o.connect(c.destination); o.ctx = c; sfx.out = o; } sfx.out.gain.value = AUDIO.vol; return sfx.out; }
function sound(kind, k) {
  const c = AUDIO.ctx, now = performance.now() / 1000;
  if (!c || AUDIO.muted || k < .05 || now - (sfx.last[kind] || 0) < .06) return; sfx.last[kind] = now;
  const o = outNode(c), t0 = c.currentTime;
  if (kind === 'thud' || kind === 'ball' || kind === 'barrel' || kind === 'van' || kind === 'log' || kind === 'hydrant' || kind === 'table') {
    const os = c.createOscillator(), g = c.createGain(); os.frequency.setValueAtTime(120, t0); os.frequency.exponentialRampToValueAtTime(45, t0 + .15);
    g.gain.setValueAtTime(.35*k, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + .2); os.connect(g); g.connect(o); os.start(t0); os.stop(t0 + .22);
  } else {
    if (!sfx.noise || sfx.noise.ctx !== c) { const n = Math.ceil(c.sampleRate*.1), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = rnd()*2 - 1; sfx.noise = b; sfx.noise.ctx = c; }
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); src.buffer = sfx.noise; f.type = 'bandpass'; f.frequency.value = 1800 + rnd()*1200; f.Q.value = 1;
    g.gain.setValueAtTime(.25*k, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + .09); src.connect(f); f.connect(g); g.connect(o); src.start(t0); src.stop(t0 + .1);
  }
}
// Horn synths, from the horn prototype
const hEnv = (c, out, t, d, g, a = .012) => { const v = c.createGain(); v.gain.setValueAtTime(.0001, t); v.gain.exponentialRampToValueAtTime(g, t + a); v.gain.setValueAtTime(g, t + d - .05); v.gain.exponentialRampToValueAtTime(.0001, t + d); v.connect(out); return v; };
const hFilt = (c, type, f, q, out) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(out); return b; };
const hOsc = (c, type, t, end, f) => { const o = c.createOscillator(); o.type = type; f(o.frequency); o.start(t); o.stop(end); return o; };
const HORN_FX = {
  car(c, out, t) { const v = hEnv(c, out, t, .8, .3, .01), F = hFilt(c, 'lowpass', 1700, 1.5, v); for (const f of [392, 494]) hOsc(c, 'sawtooth', t, t + .8, p => { p.value = f; }).connect(F); },
  duck(c, out, t) { for (const [s, f] of [[0, 1], [.2, .9]]) { const v = hEnv(c, out, t+s, .17, .32), F = hFilt(c, 'bandpass', 1900, 4, v); hOsc(c, 'square', t+s, t+s+.17, p => { p.setValueAtTime(620*f, t+s); p.exponentialRampToValueAtTime(1150*f, t+s+.05); p.exponentialRampToValueAtTime(480*f, t+s+.17); }).connect(F); } },
  goat(c, out, t) { const v = hEnv(c, out, t, .9, .85, .04), a = hFilt(c, 'bandpass', 900, 5, v), b = hFilt(c, 'bandpass', 2300, 6, v), am = c.createGain(); am.gain.value = .6; am.connect(a); am.connect(b);
    const l = hOsc(c, 'sine', t, t+.9, p => { p.value = 11; }), lg = c.createGain(); lg.gain.value = .4; l.connect(lg); lg.connect(am.gain);
    const o = hOsc(c, 'sawtooth', t, t+.9, p => { p.setValueAtTime(330, t); p.linearRampToValueAtTime(365, t+.15); p.linearRampToValueAtTime(290, t+.9); }); const w = hOsc(c, 'sine', t, t+.9, p => { p.value = 8; }), wg = c.createGain(); wg.gain.value = 14; w.connect(wg); wg.connect(o.frequency); o.connect(am); },
  awooga(c, out, t) { for (const [s, d] of [[0, .55], [.62, .75]]) { const v = hEnv(c, out, t+s, d, .28), F = hFilt(c, 'bandpass', 1100, 1.2, v); for (const k of [1, 1.013]) hOsc(c, 'sawtooth', t+s, t+s+d, p => { p.setValueAtTime(180*k, t+s); p.exponentialRampToValueAtTime(520*k, t+s+d*.35); p.setValueAtTime(520*k, t+s+d*.7); p.exponentialRampToValueAtTime(300*k, t+s+d); }).connect(F); } },
};
const HORN = () => HORN_IDS.includes(api.cfg.horn) ? api.cfg.horn : 'car'; // the Settings page and the build strip share one choice
function honkSound() { horn = HORN(); const c = AUDIO.ctx; if (!c || AUDIO.muted) return; HORN_FX[horn](c, outNode(c), c.currentTime + .01); }

// ---------- build: place, undo, copy and paste codes ----------
function place(k, x, z, yaw, quiet) {
  if (!cur || !root || !Object.hasOwn(KIND, k) || user.length >= MAX) return null;
  const pc = { k, x, z, yaw, user: true, bodies: [] };
  user.push(pc); spawn(pc); remesh(); refreshRamps(); save();
  const out = { k, x, z, yaw }; if (!quiet) for (const f of toys.onPlace) try { f(out); } catch (e) { console.error('toys onPlace', e); }
  return out;
}
function removePiece(pc) { despawn(pc); user.splice(user.indexOf(pc), 1); }
function rebuild() { // drops every user piece and spawns the saved list again
  for (const pc of user.slice()) removePiece(pc);
  remesh(); refreshRamps();
}
function undo() { if (!user.length) return say('Nothing to undo'); removePiece(user[user.length - 1]); remesh(); refreshRamps(); save(); }
function save() { if (cur) api.store.set('toys.' + T.def.id, user.map(p => ({ k: p.k, x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +p.yaw.toFixed(3) }))); refreshBar(); }
const toCode = list => { const b = new Uint8Array(list.length * 6), v = new DataView(b.buffer); list.forEach((p, i) => { const o = i * 6; b[o] = KEYS.indexOf(p.k); v.setInt16(o+1, Math.round(p.x*4), true); v.setInt16(o+3, Math.round(p.z*4), true); b[o+5] = Math.round(((p.yaw % (2*Math.PI) + 2*Math.PI) % (2*Math.PI)) / (2*Math.PI) * 256) & 255; });
  let s = ''; for (const x of b) s += String.fromCharCode(x); return T.def.id + '.' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
function fromCode(code) {
  const m = /^([a-z]+)\.([A-Za-z0-9_-]+)$/.exec(code.trim()); if (!m) return null; if (m[1] !== T.def.id) return { wrong: m[1] };
  let s; try { s = atob(m[2].replace(/-/g, '+').replace(/_/g, '/')); } catch { return null; } const b = Uint8Array.from(s, ch => ch.charCodeAt(0)), v = new DataView(b.buffer), out = [];
  for (let o = 0; o + 6 <= b.length && out.length < MAX; o += 6) { const k = KEYS[b[o]]; if (!k) continue; out.push({ k, x: v.getInt16(o+1, true) / 4, z: v.getInt16(o+3, true) / 4, yaw: b[o+5] / 256 * 2 * Math.PI }); }
  return out;
}
async function copyCode() { const s = toCode(user); try { await navigator.clipboard.writeText(s); api.say('Code copied: ' + user.length + ' pieces'); } catch { prompt('Copy this code', s); } }
function pasteCode() {
  const s = prompt('Paste a toys code'); if (!s) return; const list = fromCode(s);
  if (!list) return api.say('That is not a toys code'); if (list.wrong) return api.say('That code is for ' + list.wrong);
  while (user.length) removePiece(user[0]); for (const p of list) { user.push(p); spawn(p); } remesh(); refreshRamps(); save(); api.say('Pasted ' + list.length + ' pieces');
}
function aheadOf(m, d) { return { x: m.x + Math.sin(m.yaw)*d, z: m.z + Math.cos(m.yaw)*d, yaw: m.yaw }; }
function placeAhead(k) { const m = api.me; if (!m) return; if (user.length >= MAX) return api.say('Full: ' + MAX + ' pieces. Undo or clear first'); const p = aheadOf(m, 25); place(k, p.x, p.z, p.yaw); }
// Build strip: 9 pieces, then undo, clear, code, horn and close
function buildBar() {
  barEl = document.createElement('div'); barEl.id = 'toyBar'; barEl.className = 'hide';
  barEl.innerHTML = '<div class="tb-row">' + MENU.map((k, i) => `<button data-p="${k}">${i+1} ${KIND[k].name}</button>`).join('') + '</div>' +
    '<div class="tb-row"><span class="tb-n" id="tbN"></span><button data-a="undo">Undo</button><button data-a="clear">Clear all</button><button data-a="copy">Copy code</button><button data-a="paste">Paste code</button><button data-a="horn" id="tbH"></button><button data-a="close">Close</button></div>';
  barEl.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.p) return placeAhead(b.dataset.p);
    switch (b.dataset.a) { case 'undo': undo(); break; case 'clear': { const n = user.length; rebuild(); save(); api.say('Cleared ' + n + ' pieces'); break; } case 'copy': copyCode(); break; case 'paste': pasteCode(); break; case 'horn': cycleHorn(); break; case 'close': toggleBar(false); } });
  document.body.append(barEl); refreshBar();
}
function refreshBar() { if (!barEl) return; barEl.querySelector('#tbN').textContent = user.length + '/' + MAX + ' pieces. Press 1 to 9, or tap'; barEl.querySelector('#tbH').textContent = 'Horn: ' + HORN_NAMES[horn]; }
function cycleHorn() { horn = HORN_IDS[(HORN_IDS.indexOf(horn) + 1) % HORN_IDS.length]; api.cfg.horn = horn; api.save(); refreshBar(); honkSound(); }
function cannonOff() { for (const pc of pieces) if (pc.cannon) { pc.cannon.fire = 0; pc.cannon.flight = null; pc.cannon.cool = performance.now()/1000 + 3; } CNT.text = ''; if (CNT.el) CNT.el.classList.add('hide'); }
function toggleBar(on = !barOpen) { if (on && !live) return api.say('Build works in free drive'); barOpen = on; }
function moo() { const c = AUDIO.ctx; if (!c || AUDIO.muted) return; const t = c.currentTime + .01, v = hEnv(c, outNode(c), t, 1.1, .25, .15), F = hFilt(c, 'lowpass', 700, 2, v); hOsc(c, 'sawtooth', t, t + 1.1, p => { p.setValueAtTime(200, t); p.linearRampToValueAtTime(150, t + 1.1); }).connect(F); }
function honk() {
  honkSound(); if (!live || !api.me) return; let mooed = false; const m = api.me, F = Math.sin(m.yaw), C = Math.cos(m.yaw);
  for (const b of bodies) { if (b.P.nohit) continue; const rx = b.x - m.x, rz = b.z - m.z, d = Math.hypot(rx, rz); if (d > 14 || d < .5 || Math.abs(b.y - m.y) > 3) continue; if ((rx*F + rz*C)/d < -.2) continue;
    const a = 1 - d/14; wake(b); b.vy += (2.5 + rnd()*3)*a; b.vx += rx/d*3*a; b.vz += rz/d*3*a;
    if (b.P.moo) { const sg = Math.sign((rx*C - rz*F) || 1); b.vx += C*sg*5; b.vz -= F*sg*5; if (!mooed) { mooed = true; moo(); } }
    if (b.type === 'scare') b.vy += 6*a; }
}

// ---------- the plug-in ----------
const toys = MOD.add({
  name: 'toys', hits: 0, onHit: [], onPlace: [], enabled: true,
  init() {
    api = this.g; horn = HORN();
    POP.el = document.createElement('div'); POP.el.id = 'toyPop'; POP.el.className = 'hide'; document.body.append(POP.el);
    CNT.el = document.createElement('div'); CNT.el.id = 'toyCount'; CNT.el.className = 'hide'; document.body.append(CNT.el);
    api.touch.add('build', 'Build', 'KeyU'); api.touch.add('horn', 'Horn', 'KeyQ');
    mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .05 });
    mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = diffuseColor.rgb * .22;'); };
    rampMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    buildBar();
  },
  track(Tx) {
    if (Tx.toyBase) return; const st = rs(Tx); Tx.toyBase = base = Tx.at;
    const baseAt = Tx.at; Tx.at = (x, z, o) => { baseAt(x, z, o); if (live) { const L = st.cells.get(Math.floor(x/40)*65536 + Math.floor(z/40)); if (L) for (const r of L) { const q = rampHit(r, x, z); if (q >= 0) { o.h += r.h*q*q; const g = 2*r.h*q/r.len; o.gx += g*r.s; o.gz += g*r.c; } } } return o; };
  },
  load() {
    const id = api.G.track, W = api.W; T = api.T; cur = T; root = new THREE.Group(); W.scene.add(root); root.visible = live;
    base = T.toyBase; const st = rs(T); st.list.length = 0; st.cells.clear(); bodies = []; pieces = []; inst = []; emit = []; rampMesh = null;
    user = [];
    if (id === 'hub') { root = null; return; }
    const stored = (api.store.get('toys.' + id, []) || []).filter(p => KIND[p.k] && Number.isFinite(p.x) && Number.isFinite(p.z)).slice(0, MAX);
    user = stored.map(p => ({ k: p.k, x: p.x, z: p.z, yaw: p.yaw, user: true, bodies: [] }));
    for (const pc of layout(T).concat(user)) spawn(pc);
    remesh(); refreshRamps(); refreshBar();
  },
  unload() { cur = null; root = null; bodies = []; pieces = []; inst = []; rampMesh = null; live = false; toggleBar(false); },
  start() { cannonOff(); live = this.enabled && api.G.mode === 'free'; if (root) root.visible = live; if (!live) toggleBar(false); },
  stop() { cannonOff(); live = false; if (root) root.visible = false; toggleBar(false); },
  act(code) {
    if (code === 'KeyQ') { honk(); return true; }
    if (code === 'KeyR') cannonOff(); // reset also climbs out of the cannon
    if (!live) return false;
    if (code === 'KeyU') { toggleBar(); return true; }
    if (!barOpen) return false;
    if (code === 'Backspace') { undo(); return true; }
    const d = /^Digit([1-9])$/.exec(code); if (d) { placeAhead(MENU[+d[1] - 1]); return true; }
    return false;
  },
  tick() { // launch pads throw the car up when it rolls across them
    if (!live || !root || !api.me || api.G.state !== 'drive') return; const m = api.me, now = performance.now() / 1000;
    for (const pc of pieces) { if (!pc.portal || now < (pc.cool || 0) || Math.hypot(m.x - pc.x, m.z - pc.z) > 3.5) continue; // portal: drive in here, come out there, speed kept
      const ex = pc.x + Math.sin(pc.yaw)*pc.portal, ez = pc.z + Math.cos(pc.yaw)*pc.portal, vx = m.vx, vh = m.vh; api.setCar(m, ex, ez, pc.yaw); m.vx = vx; m.vh = vh; pc.cool = now + 2; }
    for (const pc of pieces) { const w = pc.wash; if (!w) continue; // car wash: drive in, get 20 s of bubbles
      if (now >= w.until && now > w.cool && Math.hypot(m.x - pc.x, m.z - pc.z) < 8) { w.until = now + 20; w.cool = now + 22; api.say('Car wash', 'Bubbles for 20 seconds', 2.5); }
      if (now < w.until && now >= w.next) { w.next = now + .06; for (let i = 0; i < 2; i++) { const a = Math.random()*6.283, r = 1.4 + Math.random()*1.2, bx = m.x + Math.cos(a)*r, bz = m.z + Math.sin(a)*r, by = m.y + .3 + Math.random()*2.2;
        api.puff(bx, by, bz, (Math.random()-.5)*2, 1 + Math.random(), (Math.random()-.5)*2, .42 + Math.random()*.25, .75, 0, { life: 1.1, grow: .9, drag: 1.1 }); } } }
    for (const pc of pieces) { const ss = pc.ss; if (!ss) continue; // see-saw: weight on one end throws the piano off the other
      const s = Math.sin(pc.yaw), c = Math.cos(pc.yaw), ax = pc.x + s*3.6, az = pc.z + c*3.6, bx = pc.x - s*3.6, bz = pc.z - c*3.6;
      const onA = Math.hypot(m.x - ax, m.z - az) < 2.4 && !m.air, onB = Math.hypot(m.x - bx, m.z - bz) < 2.4 && !m.air;
      ss.tilt += ((onA ? .22 : onB ? -.22 : 0) - ss.tilt) * .15; if (pc.plank) pc.plank.rotation.x = ss.tilt;
      if (onA && now >= ss.cool) { ss.cool = now + 5; addBody(pc, 'piano', bx, T.at(bx, bz, { i: -1 }).h + 1.5, bz, s*3.5, 11, c*3.5); remesh(); }
    }
    for (const b of bodies) if (b.water) { b.y = SEA + b.r*.5 + Math.sin(now*2 + b.x)*.12; b.vy = 0; b.vx *= .98; b.vz *= .98; } // floaters ride the sea
    for (const b of bodies) if (b.type === 'piano' && !b.landed && b.vy < 0 && b.y < ground(b.x, b.z, probe()) + b.r + .3) { b.landed = true; chord(); }
    for (const pc of pieces) { const fw = pc.fw; if (!fw) continue; // drive over the battery: five seconds of fireworks
      if (!fw.on && now >= fw.cool && Math.hypot(m.x - pc.x, m.z - pc.z) < 3.5 && !m.air) fwStart(pc, now); }
    for (const pc of pieces) { const cn = pc.cannon; if (!cn) continue; // cannon: drive into the barrel, count down, fire, fly to the crater
      if (cn.flight) { const f = cn.flight, p = Math.min(1, (now - f.t0) / f.dur), y = f.sy + (f.ty - f.sy)*p + 120*4*p*(1 - p);
        api.setCar(m, f.sx + (f.tx - f.sx)*p, f.sz + (f.tz - f.sz)*p, f.yaw); m.y = y; m.vx = 0; m.vh = 0; m.air = true;
        if (p >= 1) { api.setCar(m, f.tx, f.tz, f.yaw); m.vx = 0; m.vh = 0; m.air = false; cn.flight = null; cn.cool = now + 6; api.say('Crater', 'Cannon landed', 2.5); }
        continue; }
      if (cn.fire) { const e = now - cn.fire, n = Math.ceil(cn.hold - e), txt = n > 0 ? String(n) : 'BOOM';
        api.setCar(m, pc.x, pc.z, pc.yaw); m.vx = 0; m.vh = 0; // hold the car in the barrel
        if (CNT.text !== txt) { CNT.text = txt; CNT.el.textContent = txt; CNT.el.classList.remove('hide'); }
        if (e < cn.hold) continue;
        cn.fire = 0; CNT.text = ''; CNT.el.classList.add('hide'); sound('barrel', 1);
        const s = Math.sin(pc.yaw), c = Math.cos(pc.yaw), mx = pc.x + s*1.3, mz = pc.z + c*1.3;
        for (let i = 0; i < 24; i++) { const a = i/24*6.283, lx = Math.cos(a), ly = Math.sin(a), px = mx + c*lx*2.4, pz = mz - s*lx*2.4, py = 1.3 + ly*2.4; // ring across the barrel mouth, pushed out and forward
          api.puff(px, py, pz, c*lx*6 + s*10, ly*3, -s*lx*6 + c*10, 2.4, .8, 0, { life: 2.2, drag: 1.2 }); api.puff(px, py, pz, c*lx*3 + s*4, ly*1.5, -s*lx*3 + c*4, 1.8, .6, 0, { life: 1.6, drag: 1.5 }); }
        api.shake = Math.max(api.shake, .5);
        const to = cn.to, tg = T.at(to[0], to[1], { i: -1 }).h + 1.5, yaw = Math.atan2(to[0] - pc.x, to[1] - pc.z);
        cn.flight = { t0: now, dur: 4.2, sx: mx, sz: mz, sy: 1.3, tx: to[0], tz: to[1], ty: tg, yaw }; continue; }
      if (now < (cn.cool || 0) || Math.hypot(m.x - pc.x, m.z - pc.z) > 4 || m.air) continue;
      cn.fire = now; cn.hold = cn.hold || 3; }
    for (const pc of pieces) { const r = pc.ramp; if (!r || !r.pad || m.air || m.vx < 4 || now < (pc.cool || 0)) continue;
      if (rampHit(r, m.x, m.z) < 0) continue;
      m.vh = r.v || 13 + clamp(m.vx, 0, 40)*.2; m.air = true; pc.cool = now + 1; }
  },
  frame(dt) {
    if (POP.el && !POP.el.classList.contains('hide') && performance.now()/1000 - POP.shown > 1.2) POP.el.classList.add('hide');
    if (barEl) { const show = barOpen && live && api.G.state === 'drive'; if (show !== barShown) { barEl.classList.toggle('hide', !show); document.body.classList.toggle('building', show); barShown = show; } }
    if (!live || !cur || !root || api.G.state !== 'drive' || !api.me) return;
    dt = Math.min(dt, .05); cars(api.G.cars, dt);
    for (const pc of pieces) if (pc.spin) for (const q of pc.spin) q.rotation.y += dt*3.2;
    for (const pc of pieces) if (pc.fw && pc.fw.on) fwUpdate(pc, performance.now() / 1000);
    acc += dt; let n = 0; while (acc >= 1/60 && n++ < 3) { acc -= 1/60; step(1/60); } if (n >= 3) acc = 0;
    for (const e of emit) { e.t -= dt; e.n = (e.n || 0) + dt*(e.kind === 'gas' ? 22 : 45); while (e.n > 1) { e.n--; if (e.kind === 'gas') api.puff(e.b.x, e.b.y + .5, e.b.z, (rnd()-.5)*5, 1.5 + rnd()*4, (rnd()-.5)*5, .5, .7, 0, { grow: 3, life: 2.2, drag: 2, rise: 1, gas: 1 }); else api.puff(e.x + (rnd()-.5)*.2, e.y + .5 + rnd()*.4, e.z + (rnd()-.5)*.2, (rnd()-.5)*1.4, 9 + rnd()*4, (rnd()-.5)*1.4, .3, .55, 0, { grow: 1.6, life: 1.1, drag: .6, rise: -7 }); } }
    emit = emit.filter(e => e.t > 0);
    if ((tidyT += dt) > 2) { tidyT = 0; tidy(api.me); }
    const bob = performance.now() / 1000; for (const b of bodies) if (b.P.float) { b.moved = true; b.bob = Math.sin(bob*2 + b.x) * .08; }
    draw(false);
  },
  // Public API for missions and multiplayer
  addRamp(Tx, r) { addRampTo(Tx, r); if (Tx === cur) refreshRamps(); return r; },
  place(kind, x, z, yaw, quiet) { return place(kind, x, z, yaw, quiet); },
  // Walker's push: loose bodies in a short cone ahead of (x, z) get a shove along (fx, fz); returns true when something moved
  shove(x, z, fx, fz, power = 9) {
    if (!live || !api.me) return false; let hit = false;
    for (const b of bodies) { const rx = b.x - x, rz = b.z - z, d = Math.hypot(rx, rz); if (d > 2 || d < .05 || Math.abs(b.y - api.me.y) > 2.5) continue; const f = (rx*fx + rz*fz)/d; if (f < .35) continue;
      const k = (1 - d/2.2)*power*.5; wake(b); b.vx += fx*k; b.vz += fz*k; b.vy += 1.2 + k*.15; hit = true; }
    return hit;
  },
  getState() { return user.map(p => ({ k: p.k, x: p.x, z: p.z, yaw: p.yaw })); },
  apply(list) { while (user.length) removePiece(user[0]); for (const p of list || []) if (KIND[p.k] && user.length < MAX) { const pc = { k: p.k, x: p.x, z: p.z, yaw: p.yaw, user: true, bodies: [] }; user.push(pc); spawn(pc); } remesh(); refreshRamps(); save(); },
});
})();
