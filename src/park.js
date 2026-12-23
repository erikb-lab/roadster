// THROWAWAY prototype: stunt park beside the proving-ground spawn, and two landmarks past the edge of every map.
const PARK = (() => {
const S = typeof SIM !== 'undefined' ? SIM : require('./sim.js');

/* Park data. All inside the oval (flat ground, h = 0), x 130..640, z 14..100. Spawn is (494, 0) heading -x. */
// Ramp lip is at r.x. dir -1: climbed heading -x. dir +1: climbed heading +x (the stock kind).
const RAMPS = [
  { x: 430, z: 22, len: 14, w: 10, h: 1.4, dir: -1 },                                            // kicker
  { x: 418, z: 40, len: 24, w: 12, h: 4, dir: -1 }, { x: 388, z: 40, len: 24, w: 12, h: 3, dir: 1 },   // 30 m table
  { x: 290, z: 40, len: 18, w: 10, h: 2.5, dir: -1 }, { x: 272, z: 40, len: 18, w: 10, h: 2.5, dir: 1 }, // 18 m gap
  { x: 215, z: 24, len: 30, w: 14, h: 6, dir: -1 } ];                                            // big air
const PADS = [{ t: 'r', x0: 130, x1: 640, z0: 14, z1: 100 }];
const RIDES = [{ kind: 'loop', x: 300, z: 88, r: 10 }];
// Roof jump set, run heading -x: 80 m roof, 25 m gap, 35 m gap, 45 m gap, each roof 5 m lower
const ROOFS = [ { x: 440, hx: 40, top: 20 }, { x: 355, hx: 20, top: 15 }, { x: 275, hx: 25, top: 10 }, { x: 175, hx: 30, top: 5 } ].map(r => ({ ...r, z: 66, hz: 8 }));
const WALLS = [ { x: 525, z: 36, hx: 18, hz: 3, top: 24 }, { x: 575, z: 70, hx: 9, hz: 9, top: 16 }, { x: 560, z: 28, hx: 4, hz: 4, top: 36 } ];
// Outside the oval (right of the spawn): towers standing on the banked land
const PYLONS = [ { x: 440, z: -70, hx: 5, hz: 5, top: 30 }, { x: 370, z: -85, hx: 7, hz: 7, top: 18 }, { x: 560, z: -75, hx: 4, hz: 4, top: 22 } ];
// Ring lines: [x, y, z, radius], all flown along x
const RINGS = [];
for (let i = 0; i < 6; i++) RINGS.push([440 - i*34, 9 + i*4.5, Math.sin(i*1.9)*7, 5]);                            // climbing line above the road ahead
for (const [a, ya, b, yb] of [[400, 20, 375, 15], [335, 15, 300, 10], [250, 10, 205, 5]]) RINGS.push([(a+b)/2, (ya+yb)/2 + 2.2, 66, 5.5]); // over each roof gap
for (let i = 0; i < 4; i++) RINGS.push([525 + i*30, 12 + 7*Math.sin(i*1.1), 16, 5]);             // behind the spawn

const def = S.TRACKS.find(t => t.id === 'proving');
if (!def.parked) { def.parked = true; def.ramps.push(...RAMPS); def.pads.push(...PADS); def.rides.push(...RIDES); }

/* Landmarks: parts in local metres [shape, x, y(centre), z, sx, sy, sz, colour, extra]. 'b' box, 'c' cylinder (sx = diameter), 'k' cone */
const W = 0xf1f2f4, R = 0xd8342c, K = 0x23262b, Y = 0xf2b33a, BL = 0x2f6fd6, BR = 0x7a5236, G = 0x3f7d4a, ST = 0x9aa0a6, O = 0xf26a1b;
const ringOf = (y, r, n, t, col, plane = 'xz') => Array.from({ length: n }, (_, i) => { const a = i/n*Math.PI*2, c = Math.cos(a), s = Math.sin(a), len = 2*Math.PI*r/n*1.08; return plane === 'xz' ? ['b', c*r, y, s*r, t, t, len, col, { ry: -a }] : ['b', c*r, y + s*r, 0, len, t, t, col, { rz: a + Math.PI/2 }]; });
const KINDS = {
  rocket: () => [['c',0,62,0,24,100,24,W],['k',0,127,0,24,30,24,R],['c',0,95,0,25,8,25,R],['c',0,45,0,25,8,25,K], ...[[1,0],[-1,0],[0,1],[0,-1]].map(([a,b]) => ['b', a*17, 26, b*17, a ? 14 : 4, 44, b ? 14 : 4, R]), ['c',0,8,0,16,16,16,K]],
  anvil: () => [['c',0,35,0,16,70,16,BR],['b',0,82,0,70,26,34,O],['b',0,101,0,86,12,40,K]],
  windmill: () => [['c',0,20,0,30,40,30,W],['c',0,55,0,24,30,24,W],['c',0,82,0,18,26,18,W],['k',0,104,0,24,20,24,R], ...[0,1,2,3].map(i => { const a = i*Math.PI/2 + .4; return ['b', Math.cos(a)*36, 88 + Math.sin(a)*36, 14, 66, 9, 2, i % 2 ? Y : W, { rz: a }]; }), ['c',0,88,13,9,6,9,K,{ rx: Math.PI/2 }]],
  silos: () => [-3,-2,-1,0,1,2,3].flatMap(i => { const h = 110 - Math.abs(i)*19; return [['c', i*19, h/2, 0, 18, h, 18, i % 2 ? ST : W], ['k', i*19, h + 7, 0, 19, 14, 19, R]]; }),
  firewatch: () => [...[[1,1],[-1,1],[1,-1],[-1,-1]].map(([a,b]) => ['b', a*11, 42, b*11, 4, 84, 4, BR]), ['b',0,45,0,26,3,26,BR],['b',0,86,0,36,4,36,K],['b',0,97,0,28,18,28,Y,{ glow: 1 }],['k',0,115,0,44,18,44,R]],
  stump: () => [['c',0,34,0,56,68,56,BR],['c',0,69,0,52,3,52,Y], ...[0,1,2,3,4].map(i => { const a = i*1.257; return ['b', Math.cos(a)*34, 8, Math.sin(a)*34, 34, 16, 12, BR, { ry: -a }]; }), ['c',6,85,4,4,30,4,BR],['k',6,108,4,28,30,28,G]],
  needle: () => [0,1,2,3,4,5].map(i => ['b',0, 14 + i*26, 0, 40 - i*6, 28, 40 - i*6, i % 2 ? ST : W, { ry: i*.5 }]).concat([['k',0,184,0,14,36,14,O]]),
  bell: () => [['b',-34,55,0,16,110,18,ST],['b',34,55,0,16,110,18,ST],['b',0,115,0,92,12,22,K],['c',0,88,0,30,34,30,Y],['c',0,69,0,42,8,42,Y],['k',0,131,0,30,20,30,R]],
  halo: () => [['c',0,115,0,26,230,26,W],['c',0,238,0,8,26,8,K], ...ringOf(232, 48, 20, 9, 0x35e6ff).map(p => (p[8].glow = 1, p))],
  arch: () => [['b',-48,115,0,28,230,28,0x3a4250],['b',48,115,0,28,230,28,0x3a4250],['b',0,226,0,124,26,28,0xff4fa0,{ glow: 1 }],['b',-48,238,0,30,6,30,W],['b',48,238,0,30,6,30,W]],
  lander: () => [...[[1,1],[-1,1],[1,-1],[-1,-1]].map(([a,b]) => ['c', a*24, 18, b*24, 5, 36, 5, ST]), ['b',0,44,0,44,22,44,Y],['c',0,68,0,30,26,30,W],['k',0,90,0,22,18,22,ST],['c',0,112,0,3,30,3,K],['b',12,120,0,24,14,1,R,{ glow: 1 }]],
  dish: () => [['c',0,40,0,14,80,14,ST], ['c',0,92,8,90,8,90,W,{ rx: 1.05 }], ['c',0,108,34,4,44,4,K,{ rx: 1.05 }], ['b',0,123,60,8,8,8,R,{ glow: 1 }]],
  light: () => [0,1,2,3,4,5].map(i => ['c',0, 8 + i*16, 0, 30 - i*2.4, 16, 30 - i*2.4, i % 2 ? R : W]).concat([['c',0,100,0,20,10,20,Y,{ glow: 1 }],['k',0,112,0,26,14,26,K],['b',34,100,0,52,3,6,Y,{ glow: 1 }]]),
  rig: () => [...[[1,1],[-1,1],[1,-1],[-1,-1]].map(([a,b]) => ['c', a*26, 26, b*20, 12, 52, 12, Y]), ['b',0,56,0,78,10,60,K],['b',-16,70,0,30,18,34,W],['b',20,92,0,8,64,8,R],['b',34,74,0,44,4,4,R,{ rz: .5 }],['k',52,92,0,10,18,10,O,{ glow: 1 }]],
  arrow: () => [['b',0,42,0,16,84,16,ST],['b',-14,100,0,100,22,14,O],['b',47,115,0,56,20,14,O,{ rz: -.72 }],['b',47,85,0,56,20,14,O,{ rz: .72 }]],
  loopm: () => [['b',0,9,0,44,18,20,ST], ...ringOf(72, 54, 28, 10, R, 'xy').map((p, i) => (p[7] = i % 2 ? R : W, p))] };
const PICK = { proving: ['rocket','anvil'], laguna: ['windmill','silos'], spa: ['firewatch','stump'], pass: ['needle','bell'], city: ['halo','arch'], coast: ['light','rig'], hub: ['arrow','loopm'], moon: ['lander','dish'] };
const NAMES = { rocket: 'Salt Rocket', anvil: 'Scorpion Anvil', windmill: 'Amber Mill', silos: 'Tall Silo', firewatch: 'Owl Watch', stump: 'Badger Stump', needle: 'Frost Horn', bell: 'High Bell', halo: 'Neon Halo', arch: 'Union Gate', lander: 'Eagle Point', dish: 'Big Ear', light: 'Gull Light', rig: 'Whale Rig', arrow: 'Big Arrow', loopm: 'Lucky Loop' };

const spawn = T => T.def.id === 'hub' ? { x: 0, z: -30, yaw: Math.PI } : { x: T.X[0], z: T.Z[0], yaw: Math.atan2(T.TX[0], T.TZ[0]) };
// Where the two landmarks go: beyond the map edge, ahead-left and ahead-right of the spawn, top not hidden by hills
function place(T) {
  if (T.marks) return T.marks;
  if (!PICK[T.def.id]) return T.marks = [];
  const s = spawn(T), eye = T.land(s.x, s.z) + 2.5;
  return T.marks = PICK[T.def.id].map((kind, k) => {
    const parts = KINDS[kind](), H = Math.max(...parts.map(p => p[2] + p[5]/2)), rad = Math.max(...parts.map(p => Math.hypot(p[1], p[3]) + Math.max(p[4], p[6])/2));
    let best = null;
    for (const off of [.34, .46, .22, .6, .8, 1.1, 1.6, 2.4, 3.14]) for (const sgn of [k ? -1 : 1, k ? 1 : -1]) for (let D = 500; D <= 2600; D += 100) {
      const a = s.yaw + sgn*off, x = s.x + Math.sin(a)*D, z = s.z + Math.cos(a)*D; if (T.inside(x, z, rad + 60)) continue;
      const base = T.land(x, z), lo = Math.min(base, ...[[1,0],[-1,0],[0,1],[0,-1]].map(([i,j]) => T.land(x + i*rad*.7, z + j*rad*.7)));
      let hidden = 0; const need = base + H*.45; for (let t = .08; t < .95; t += .03) hidden = Math.max(hidden, T.land(s.x + (x-s.x)*t, s.z + (z-s.z)*t) - (eye + (need - eye)*t));
      const score = Math.abs(off - .34)*2500 + Math.abs(D - 1100)*.3 + hidden*40 + (sgn === (k ? -1 : 1) ? 0 : 1500) + (kind === 'rig' && base > -3 ? 9000 : 0);
      if (!best || score < best.score) best = { score, x, z, base: Math.max(lo, T.def.theme === 'coast' ? -3.4 : lo), sink: Math.max(0, base - lo), D, off: sgn*off, hidden };
    }
    return { kind, name: NAMES[kind], parts, H, rad, ...best, yaw: Math.atan2(s.x - best.x, s.z - best.z) }; // front (+z) faces the spawn
  });
}
// Solid boxes: cars land on tops and drive up sides with the fans on. Solids reach the ground, so only grounded parts count.
function solids(T) {
  const out = [];
  if (T.def.id === 'proving') {
    for (const b of [...ROOFS, ...WALLS]) out.push({ x: b.x, z: b.z, hx: b.hx, hz: b.hz, top: b.top, a: 0 });
    for (const b of PYLONS) out.push({ x: b.x, z: b.z, hx: b.hx, hz: b.hz, top: T.land(b.x, b.z) + b.top, a: 0, base: T.land(b.x, b.z) - 8 });
  }
  for (const m of place(T)) { const c = Math.cos(m.yaw), q = Math.sin(m.yaw);
    for (const p of m.parts) { const [sh, x, y, z, sx, sy, sz, , e] = p, bottom = y - sy/2; if (sh === 'k' || bottom > 1 || (e && (e.rz || e.rx))) continue;
      const f = sh === 'c' ? .89 : 1; out.push({ x: m.x + c*x + q*z, z: m.z - q*x + c*z, hx: sx/2*f, hz: (sh === 'c' ? sx : sz)/2*f, top: m.base + y + sy/2, a: m.yaw + (e && e.ry || 0), mark: m.kind }); } }
  return out;
}
function add(T) {
  for (const b of solids(T)) T.addSolid(b);
  // The city past the edge must not put a tower through a landmark
  if (T.farSolids && !T.farCut) { T.farCut = true; const far = T.farSolids, ms = place(T); T.farSolids = (x, z) => { const l = far(x, z); return l && ms.some(m => Math.hypot(l[0].x - m.x, l[0].z - m.z) < m.rad + 50) ? undefined : l; }; }
}

/* Drawing: everything merged into two meshes per map (lit and glowing), with its own capped fog */
function draw(T, scene, night) {
  const bins = [{ P: [], N: [], C: [] }, { P: [], N: [], C: [] }], col = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), Sc = new THREE.Vector3();
  const geo = { b: new THREE.BoxGeometry(1, 1, 1), c: new THREE.CylinderGeometry(.5, .5, 1, 12), k: new THREE.ConeGeometry(.5, 1, 12), t: new THREE.TorusGeometry(1, .09, 6, 24) };
  for (const k in geo) geo[k] = geo[k].toNonIndexed();
  const put = (g, mat, colour, glow) => { const h = g.clone().applyMatrix4(mat), b = bins[glow ? 1 : 0]; col.set(colour); const p = h.attributes.position.array, n = h.attributes.normal.array; for (let i = 0; i < p.length; i += 3) { b.P.push(p[i], p[i+1], p[i+2]); b.N.push(n[i], n[i+1], n[i+2]); b.C.push(col.r, col.g, col.b); } };
  const mk = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), Sc.set(sx, sy, sz));
  for (const m of place(T)) { const base = new THREE.Matrix4().makeRotationY(m.yaw).setPosition(m.x, m.base, m.z), deep = m.sink + 12;
    for (const [sh, x, y, z, sx, sy, sz, colour, e = {}] of m.parts) {
      let cy = y, h = sy; if (y - sy/2 <= 1 && sh !== 'k') { h = sy + deep; cy = y - deep/2; } // grounded parts run down into the slope
      put(geo[sh], new THREE.Matrix4().multiplyMatrices(base, mk(x, cy, z, sx, h, sh === 'b' ? sz : sx, e.rx || 0, e.ry || 0, e.rz || 0)), colour, e.glow); } }
  if (T.def.id === 'proving') {
    const box = (b, y0, y1, colour, glow) => put(geo.b, mk(b.x, (y0+y1)/2, b.z, b.hx*2, y1-y0, b.hz*2), colour, glow);
    ROOFS.forEach((b, i) => { box(b, -.2, b.top - .5, [0x4a6079, 0x53708c, 0x5c809f, 0x6590b2][i]); box(b, b.top - .5, b.top, 0x2b2f36); for (let y = 2; y < b.top - 2; y += 3.5) box({ x: b.x, z: b.z, hx: b.hx + .1, hz: b.hz + .1 }, y, y + 1, 0xbfe3ff, 1);
      for (const s of [-1, 1]) { box({ x: b.x, z: b.z + s*(b.hz - .4), hx: b.hx, hz: .4 }, b.top, b.top + .12, Y, 1); box({ x: b.x + s*(b.hx - .4), z: b.z, hx: .4, hz: b.hz }, b.top, b.top + .12, O, 1); } });
    WALLS.forEach((b, i) => { box(b, -.2, b.top, [0xb8433a, 0x3f7d4a, 0xd9dde1][i]); box({ x: b.x, z: b.z, hx: b.hx + .2, hz: b.hz + .2 }, b.top - 1.2, b.top + .1, Y, 1); });
    PYLONS.forEach((b, i) => { const g = T.land(b.x, b.z); box(b, g - 8, g + b.top, [0x2f6fd6, O, W][i]); for (let y = 3; y < b.top - 3; y += 6) box({ x: b.x, z: b.z, hx: b.hx + .15, hz: b.hz + .15 }, g + y, g + y + 2, i === 2 ? 0xd8342c : W); box({ x: b.x, z: b.z, hx: b.hx + .2, hz: b.hz + .2 }, g + b.top - 1.5, g + b.top + .1, K); });
    RINGS.forEach(([x, y, z, r], i) => put(geo.t, mk(x, y, z, r, r, r, 0, Math.PI/2, 0), i % 2 ? 0xff4fa0 : 0x35e6ff, 1));
  }
  bins.forEach((b, i) => { if (!b.P.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.C, 3));
    const mat = i ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true, emissive: night ? 0x1c1c22 : 0x000000 });
    mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', '#ifdef USE_FOG\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, .42*smoothstep(fogNear, 2600.0, vFogDepth));\n#endif'); };
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; scene.add(mesh); });
}
return { add, draw, place, solids, spawn, RAMPS, ROOFS, WALLS, RINGS, RIDES };
})();
if (typeof module !== 'undefined') module.exports = PARK;
