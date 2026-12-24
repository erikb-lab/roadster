// Moon Base: the Moon map's scenery. A glass base beside the start with a landed rocket, a 200 m glass tunnel, craters
// with rims, a huge crater with a kicker to jump, a stadium half-pipe, sharp mountains, boulder fields, rovers, dishes and
// an Earth-lit sky. Everything is merged into a few meshes that share their materials.
// Value noise for the Earth and the Milky Way (the same GLSL as the space sky's NOISE, copied so this file stands alone)
const MNOISE = `float h3(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p, int n){ float a = .5, s = 0., w = 0.; for (int i = 0; i < 6; i++) { if (i >= n) break; s += a*n3(p); w += a; a *= .52; p = p.yzx*2.03 + 17.1; } return s/w; }
`;
const MOONBASE = (() => {
const S = typeof SIM !== 'undefined' ? SIM : require('./sim.js');
const { clamp, lerp, smooth } = S;

const KICK = { x0: -150, x1: -112, x2: 112, x3: 180, floor: -18, lip: 9.5, z: 560, dw: 11 }; // kicker, chasm floor and landing on the north straight
const BOWL = { x: 10, z: 560, R: 170 };                                   // the huge crater, centred on the kicker
const PIPE = { x: -300, z: 330, lx: 150, wz: 48, depth: 24 };            // stadium half-pipe, long axis along x
const TUBE = { x0: -260, x1: -60, z: 0, r: 12 };                          // 200 m glass tunnel on the south straight
const BASE = [{ x: 260, z: -110, r: 26 }, { x: 345, z: -168, r: 20 }, { x: 205, z: -175, r: 17 }];
const PADS = [[60, -110], [60, -190], [120, -250]];
const FIELDS = [[-120, 420, 70], [330, 400, 60], [-430, -100, 45], [-480, 380, 50]];
const RECTS = [{ x0: 160, x1: 540, z0: -270, z1: -40 }, { x0: -320, x1: -120, z0: -280, z1: -130 }, { x0: -500, x1: -300, z0: -225, z1: -175 }, { x0: 200, x1: 400, z0: -360, z1: -280 }, { x0: -270, x1: -50, z0: -22, z1: 22 }];
const DISCS = [[60, -110, 16], [60, -190, 16], [120, -250, 16], [150, 45, 40], [-60, 45, 40], [190, 90, 34], [-200, 130, 38], [40, 140, 34], [60, 200, 30]];
const RAMPS = [ { x: 150, z: 45, len: 30, w: 16, h: 1.5, dir: -1 }, { x: -60, z: 45, len: 40, w: 20, h: 2.6, dir: -1 }, { x: 190, z: 90, len: 22, w: 12, h: 1, dir: -1 }, { x: -200, z: 130, len: 30, w: 16, h: 2, dir: 1 }, { x: 40, z: 140, len: 24, w: 14, h: 1.2, dir: 1 } ];

const DEF = { id: 'moon', name: 'Moon Base', note: 'Low gravity, no air: jumps five times as long', theme: 'moon', half: 9, wall: 11, cell: 24, start: 0, open: true, bankTop: .5, g: 1.62, air: 1e-9,
  pts: [[550,0,0,260],[-550,0,0,260],[-550,560,0,260],[550,560,0,260]], pads: [{ t: 'r', x0: -420, x1: 380, z0: 14, z1: 240 }],
  ramps: RAMPS, rides: [{ kind: 'loop', x: 60, z: 200, r: 16 }], land };
if (!S.TRACKS.some(t => t.id === 'moon')) S.TRACKS.splice(S.TRACKS.findIndex(t => t.id === 'hub'), 0, Object.assign({}, DEF));

const hash = (a, b, c) => { const s = Math.sin(a*127.1 + b*311.7 + c*74.7)*43758.5453; return s - Math.floor(s); };
const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u*u*(3 - 2*u), b = v*v*(3 - 2*v); return lerp(lerp(hash(i, j, 0), hash(i + 1, j, 0), a), lerp(hash(i, j + 1, 0), hash(i + 1, j + 1, 0), a), b); };
const rectD = (x, z, r) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

// Craters on a 150 m lattice: a bowl with a raised rim, about 40% of cells
function craters(x, z) {
  let y = 0; const A = Math.floor(x/150), B = Math.floor(z/150);
  for (let a = A - 1; a <= A + 1; a++) for (let c = B - 1; c <= B + 1; c++) {
    if (hash(a, c, 9) > .6) continue;
    const r = 16 + hash(a, c, 1)*52, cx = (a + .15 + hash(a, c, 2)*.7)*150, cz = (c + .15 + hash(a, c, 3)*.7)*150, d = Math.hypot(x - cx, z - cz)/r;
    if (d < 1) y -= r*.22*(1 - d*d);
    y += r*.08*Math.max(0, 1 - Math.abs(d - 1)*2.5);
  }
  return y;
}
// Road profile over the kicker: a 9.5 m ramp (about 14 deg), the chasm floor, then a landing slope back up to zero
function profile(x) {
  const K = KICK;
  if (x < K.x0 || x >= K.x3) return 0;
  if (x < K.x1) return K.lip*(x - K.x0)/(K.x1 - K.x0);
  if (x < K.x2) return K.floor;
  return K.floor*(1 - (x - K.x2)/(K.x3 - K.x2));
}
function slope(x) {
  const K = KICK;
  if (x >= K.x0 && x < K.x1) return K.lip/(K.x1 - K.x0);
  if (x >= K.x2 && x < K.x3) return -K.floor/(K.x3 - K.x2);
  return 0;
}
// Height of the Moon at (x, z). Called once per grid corner; b is the distance to the road centreline.
function land(x, z, b) {
  const K = KICK;
  const ro = Math.hypot(Math.max(Math.abs(x) - 560, 0), Math.max(Math.abs(z - 280) - 300, 0));
  const ridge = 1 - Math.abs(2*vn(x*.0028 + 4, z*.0028 + 9) - 1);
  let h = 165*Math.pow(ridge, 3)*smooth(120, 420, ro) + 4*(vn(x*.02, z*.02) - .5) + craters(x, z); // sharp mountains beyond the loop
  const rc = Math.hypot(x - BOWL.x, z - BOWL.z);
  if (rc < BOWL.R + 40) { const bowl = rc < BOWL.R ? -18*(1 - Math.pow(rc/BOWL.R, 2)) : 6*Math.exp(-Math.pow((rc - BOWL.R)/12, 2)); h = lerp(h, bowl, 1 - smooth(BOWL.R + 24, BOWL.R + 40, rc)); }
  const dzp = z - PIPE.z, xs = 1 - smooth(PIPE.lx/2 - 12, PIPE.lx/2, Math.abs(x - PIPE.x));
  h += -PIPE.depth*Math.max(0, 1 - Math.pow(dzp/PIPE.wz, 2))*xs;                 // half-pipe: a U trough
  h = lerp(h, 0, 1 - smooth(14, 30, b));                                          // the road is smooth
  const kw = 1 - smooth(K.dw, K.dw + 8, Math.abs(z - K.z));
  h = lerp(h, profile(x), kw);                                                    // the kicker band follows the profile
  for (const r of RECTS) h = lerp(h, 0, 1 - smooth(0, 18, rectD(x, z, r)));       // base, solar field, rig, tunnel and rover pad are flat
  for (const [px, pz, r] of DISCS) h = lerp(h, 0, 1 - smooth(r, r + 16, Math.hypot(x - px, z - pz))); // pads, ramps and the loop are flat
  return h;
}

function add(T) {
  // The kicker is exact on the road, not a 13 m grid cell, so the lip stays at the top of the ramp
  // Off the road an open track reads the road bank only, so the car would drive over craters and the half-pipe as if flat.
  // Here the car gets the land's own height and slope; the sim's ramp terms are already in o.h and o.gx and stay.
  const at = T.at; T.at = (x, z, o) => { at(x, z, o);
    if (Math.abs(o.d) >= T.def.half && Math.abs(o.h - T.land(x, z)) > .02) { o.h += T.land(x, z); o.gx += (T.land(x + 1, z) - T.land(x - 1, z))/2; o.gz += (T.land(x, z + 1) - T.land(x, z - 1))/2; }
    if (Math.abs(z - KICK.z) < KICK.dw && x >= KICK.x0 && x < KICK.x3) { o.h = profile(x); o.gx = slope(x); o.gz = 0; o.surf = 0; }
    return o; };
  for (const d of BASE) T.addSolid({ x: d.x, z: d.z, r: d.r*.98, h: d.r*.8 });   // domes
  T.addSolid({ x: 400, z: -95, hx: 20, hz: 13, top: 12, a: 0 });                                        // rover garage
}

/* Drawing. Every part is merged into shared bins: 'lit' (lit), 'glow' (unlit light), 'glass' (transparent).
   Shapes: 'b' box, 'c' cylinder (sx = diameter, sy = height), 'k' cone, 'h' dome half, 'r' flat ring, 's' rock. */
function draw(T, scene, night) {
  const mkBin = () => ({ P: [], N: [], C: [] }), B = { lit: mkBin(), glow: mkBin(), glass: mkBin() }, col = new THREE.Color();
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), Sc = new THREE.Vector3();
  const geo = { b: new THREE.BoxGeometry(1, 1, 1), c: new THREE.CylinderGeometry(.5, .5, 1, 12), k: new THREE.ConeGeometry(.5, 1, 10), h: new THREE.SphereGeometry(1, 20, 10, 0, Math.PI*2, 0, Math.PI/2), r: new THREE.TorusGeometry(1, .05, 5, 40), s: new THREE.IcosahedronGeometry(1, 0) };
  const put = (g, mat, colour, bin) => { const h = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(mat), b = B[bin]; col.set(colour); const p = h.attributes.position.array, n = h.attributes.normal.array; for (let i = 0; i < p.length; i += 3) { b.P.push(p[i], p[i+1], p[i+2]); b.N.push(n[i], n[i+1], n[i+2]); b.C.push(col.r, col.g, col.b); } };
  const mk = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), Sc.set(sx, sy, sz));
  const P = (sh, x, y, z, sx, sy, sz, colour, bin = 'lit', rx = 0, ry = 0, rz = 0) => put(geo[sh], mk(x, y, z, sx, sy, (sh === 'b' || sh === 's') ? sz : sx, rx, ry, rz), colour, bin);
  const tube = (ax, az, bx, bz, y, d, colour) => { const L = Math.hypot(bx - ax, bz - az); P('c', (ax + bx)/2, y, (az + bz)/2, d, L, 0, colour, 'lit', Math.PI/2, Math.atan2(bx - ax, bz - az), 0); return Math.atan2(bx - ax, bz - az); };
  const WALL = 0xe9e6df, MET = 0x9aa3ad, STEEL = 0x7d848c, DARK = 0x2a2e36, RED = 0xd8342c, PLANT = 0x4f9a4a, WARM = 0xffb468, BLUE = 0x3fb4ff;

  /* Base: three glass domes with plants and warm light, connecting tubes with windows */
  for (const [i, d] of BASE.entries()) {
    P('c', d.x, .4, d.z, d.r*2.1, .8, 0, MET);
    P('h', d.x, .8, d.z, d.r, d.r, d.r, 0xcfeaff, 'glass');
    for (let k = 0; k < 8; k++) { const a = hash(i, k, 4)*Math.PI*2, rr = d.r*(.2 + .5*hash(i, k, 5)); P('k', d.x + Math.cos(a)*rr, 3.2, d.z + Math.sin(a)*rr, 1.8, 4.8, 1.8, PLANT); }
    P('b', d.x, 3.2, d.z, 2.2, 2.2, 2.2, WARM, 'glow');
  }
  for (const d of [BASE[1], BASE[2]]) { const A = BASE[0], dx = d.x - A.x, dz = d.z - A.z, L = Math.hypot(dx, dz), ux = dx/L, uz = dz/L;
    const ax = A.x + ux*A.r*.9, az = A.z + uz*A.r*.9, bx = d.x - ux*d.r*.9, bz = d.z - uz*d.r*.9, ang = tube(ax, az, bx, bz, 5.5, 3.2, MET);
    for (let t = .2; t < .85; t += .14) P('b', lerp(ax, bx, t), 8.9, lerp(az, bz, t), 1.2, .3, 2.4, 0xffe6a0, 'glow', 0, ang, 0); }
  P('b', 400, 6, -95, 40, 12, 26, WALL);                                          // rover garage
  P('b', 400, 5, -95 + 13.2, 30, 8, .4, WARM, 'glow');                            // garage door light
  /* Landed rocket on legs, with a gantry tower */
  for (let k = 0; k < 4; k++) { const a = Math.PI/4 + k*Math.PI/2, lx = 470 + Math.cos(a)*6.5, lz = -205 + Math.sin(a)*6.5; P('c', lx, 4.5, lz, .9, 9, 0, MET); P('c', lx, .2, lz, 3.2, .4, 0, MET); }
  P('c', 470, 7.6, -205, 14.4, 1.1, 0, MET); P('c', 470, 4.2, -205, 4.4, 5.6, 0, DARK); T.addSolid({ x: 470, z: -205, r: 6.6, h: 44 }); // the legs hold a deck, the engine hangs below it
  P('c', 470, 25, -205, 6, 38, 0, WALL); P('k', 470, 48.5, -205, 6, 9, 0, WALL); P('c', 470, 26, -205, 6.2, 2, 0, RED);
  P('b', 444, 23, -205, 3, 46, 3, STEEL); P('b', 458, 38, -205, 26, 1.6, 1.6, STEEL);
  /* Landing pads with light rings */
  for (const [px, pz] of PADS) { P('c', px, .25, pz, 24, .5, 0, 0x6e7079); P('r', px, .9, pz, 12.5, 12.5, 12.5, BLUE, 'glow', Math.PI/2, 0, 0); }
  /* Solar field: 6 by 5 tilted panels on posts */
  for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) { const x = -290 + c*28, z = -255 + r*26; P('c', x, .75, z, .5, 1.5, 0, MET); P('b', x, 2.6, z, 15, .35, 9, 0x2b3a66, 'lit', .5, 0, 0); }
  /* Mining rig with a conveyor to a hopper */
  P('b', -470, 15, -200, 9, 30, 9, STEEL); P('b', -470, 31, -200, 12, 2, 12, RED); P('c', -476, 14, -200, 1.2, 28, 0, DARK);
  P('b', -380, 3.8, -200, 124, 1.2, 4, DARK); for (let k = 0; k < 7; k++) P('b', -440 + k*20, 1.9, -200, .6, 3.8, .6, STEEL);
  P('b', -312, 6, -200, 8, 6, 8, RED); for (const sx of [-1, 1]) for (const sz of [-1, 1]) P('b', -312 + sx*3.4, 1.5, -200 + sz*3.4, .7, 3.2, .7, STEEL); T.addSolid({ x: -312, z: -200, hx: 4, hz: 4, top: 9, a: 0 });
  /* Antenna masts with red beacons, and three radio dishes (animated below) */
  for (const [mx, mz] of [[455, -265], [480, -265], [500, -250]]) { P('c', mx, 14, mz, .7, 28, 0, WALL); P('b', mx, 22, mz, 4, .4, .4, WALL); P('b', mx, 28.6, mz, 1, 1, 1, 0xff3030, 'glow'); }
  const DISHES = [[495, -95], [500, -135], [495, -175]];
  for (const [dx, dz] of DISHES) P('c', dx, 6, dz, 1.2, 12, 0, WALL);

  /* Road: blue edge lights every 14 m and light poles every 60 m on both sides */
  const s1 = Math.max(1, Math.round(14/T.ds)), s2 = Math.max(1, Math.round(60/T.ds));
  for (let i = 0; i < T.N; i += s1) for (const s of [-1, 1]) { const px = T.X[i] - T.TZ[i]*s*10, pz = T.Z[i] + T.TX[i]*s*10; P('b', px, T.land(px, pz) + .15, pz, .8, .25, .8, BLUE, 'glow'); }
  for (let i = 0; i < T.N; i += s2) for (const s of [-1, 1]) { const px = T.X[i] - T.TZ[i]*s*12, pz = T.Z[i] + T.TX[i]*s*12, g = T.land(px, pz); P('c', px, g + 4, pz, .3, 8, 0, MET); P('b', px, g + 8.2, pz, .9, .5, .9, 0xe8f6ff, 'glow'); }

  /* 200 m glass tunnel tube, with ribs of blue light */
  const TL = TUBE.x1 - TUBE.x0, TX = (TUBE.x0 + TUBE.x1)/2;
  P('c', TX, TUBE.r, TUBE.z, TUBE.r*2, TL, 0, 0xcfeaff, 'glass', 0, 0, Math.PI/2);
  for (let k = 0; k <= 9; k++) P('r', TUBE.x0 + k*TL/9, TUBE.r, 0, TUBE.r, TUBE.r, TUBE.r, BLUE, 'glow', 0, Math.PI/2, 0);

  /* Half-pipe and kicker edges: a light post at each rim corner of the stadium pipe */
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = PIPE.x + sx*PIPE.lx/2, z = PIPE.z + sz*PIPE.wz; P('c', x, 4, z, .3, 8, 0, MET); P('b', x, 8.2, z, .9, .5, .9, 0xe8f6ff, 'glow'); }

  /* Boulder fields */
  for (const [fx, fz, R] of FIELDS) for (let k = 0; k < 60; k++) { const a = hash(fx, fz, k)*Math.PI*2, rr = R*Math.sqrt(hash(fz, fx, k)), x = fx + Math.cos(a)*rr, z = fz + Math.sin(a)*rr, r = .8 + Math.pow(hash(k, fx, fz), 2)*3.2; if (r > 1.5) T.addSolid({ x, z, r: r*.85, h: T.land(x, z) + r*.9 });
    P('s', x, T.land(x, z) + r*.25, z, r, r*.7, r*1.1, hash(k, 5, fz) > .5 ? 0xa9a9ad : 0x8c8c92, 'lit', 0, hash(k, fz, 7)*3, 0); }

  /* Merged meshes: one lit, one glow, one glass, each with its own fog cap */
  const fogPatch = mat => { mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', '#ifdef USE_FOG\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, .42*smoothstep(fogNear, 2600.0, vFogDepth));\n#endif'); }; return mat; };
  const mats = {
    lit: fogPatch(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: night ? 0x14141a : 0x000000 })),
    glow: fogPatch(new THREE.MeshBasicMaterial({ vertexColors: true })),
    glass: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide }) };
  for (const k of ['lit', 'glow', 'glass']) { const b = B[k]; if (!b.P.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.C, 3));
    const mesh = new THREE.Mesh(g, mats[k]); mesh.frustumCulled = false; scene.add(mesh); }

  /* Animated: three turning dishes and two driving rovers on an oval in the south-east */
  const dishMat = new THREE.MeshLambertMaterial({ color: 0xe6e8ec, side: THREE.DoubleSide }), dishGeo = new THREE.SphereGeometry(7, 18, 8, 0, Math.PI*2, 0, 1.0).rotateX(-.7);
  DISHES.forEach(([dx, dz], k) => { const m = new THREE.Mesh(dishGeo, dishMat); m.position.set(dx, 13, dz); m.frustumCulled = false; scene.add(m);
    m.onBeforeRender = () => { m.rotation.y = performance.now()*.00025 + k*2; }; });
  // One rover, built around the origin in its own bin, then shared by both rover meshes
  const rover = mkBin(), keep = B.lit; B.lit = rover;
  P('b', 0, 1.2, 0, 2.6, 1.2, 4, 0xd8d8dc, 'lit'); P('b', 0, 2.2, -.6, 1.8, .8, 1.6, 0x3fb4ff, 'lit'); P('c', 0, .9, 0, 2.5, .3, 0, DARK);
  for (const [wx, wz] of [[-1.4, -1.5], [1.4, -1.5], [-1.4, 1.5], [1.4, 1.5]]) P('c', wx, .9, wz, 1.4, .6, 0, DARK, 'lit', 0, 0, Math.PI/2);
  B.lit = keep;
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rover.P, 3)); rg.setAttribute('normal', new THREE.Float32BufferAttribute(rover.N, 3)); rg.setAttribute('color', new THREE.Float32BufferAttribute(rover.C, 3));
  for (let k = 0; k < 2; k++) { const rv = new THREE.Mesh(rg, mats.lit), cx = 300, cz = -320, ax = 90, az = 25, off = k*Math.PI; rv.frustumCulled = false; scene.add(rv);
    rv.onBeforeRender = () => { const a = performance.now()*.00007 + off; rv.position.set(cx + Math.cos(a)*ax, 0, cz + Math.sin(a)*az); rv.rotation.y = Math.atan2(-Math.sin(a)*ax, Math.cos(a)*az); }; }

  /* Sky: Earth with continents and clouds, the Milky Way, dense stars and a glaring sun. One dome around the camera. */
  const u = { sun: { value: new THREE.Vector3(.42, .52, .74).normalize() }, ed: { value: new THREE.Vector3(-.78, .36, .52).normalize() }, t: { value: 0 } };
  const fs = MNOISE + `uniform vec3 sun, ed; uniform float t; varying vec3 d;
void main(){ vec3 v = normalize(d), col = vec3(0.);
  for (int i = 0; i < 2; i++) { float g = i == 0 ? 70. : 150.; vec3 p = v*g, id = floor(p); float r = h3(id + 3.1); if (r > .88) { vec3 o = vec3(h3(id + 11.), h3(id + 23.), h3(id + 37.))*.5 + .25, q = normalize(id + o); float dd = acos(clamp(dot(q, v), -1., 1.)), sz = .0010 + .0012*r; col += vec3(.92,.94,1.)*(.35 + 1.8*pow((r - .88)*8., 2.))*(1. - smoothstep(sz*.3, sz, dd)); } }
  float band = dot(v, normalize(vec3(.42,.72,-.55))), mw = exp(-band*band*18.);
  col += vec3(.42,.44,.56)*mw*(.25 + .9*fb(v*4. + 7., 5))*.75;
  float an = acos(clamp(dot(v, ed), -1., 1.)), R = .20;
  if (an < R + .01) { float rr = an/R; vec3 perp = normalize(v - ed*dot(v, ed) + vec3(1e-5)), n = normalize(ed*sqrt(max(1. - rr*rr, 0.)) + perp*rr);
    float land = smoothstep(.50, .53, fb(n*2.2 + 9., 5)), cl = smoothstep(.55, .74, fb(n*4.5 + t*.0003, 5));
    vec3 ec = mix(vec3(.05,.22,.50), vec3(.24,.46,.20), land); ec = mix(ec, vec3(.93,.95,.98), cl*.88);
    float lit = smoothstep(-.30, .25, dot(n, sun)); ec *= lit*.92 + .12;
    col = mix(col, ec, 1. - smoothstep(R*.985, R, an)); }
  else { col += vec3(.25,.5,1.)*.22*exp(-(an - R)*90.)*step(R, an); }
  float sa = acos(clamp(dot(v, sun), -1., 1.));
  col += vec3(1.,.96,.88)*((1. - smoothstep(.02, .03, sa))*8. + .5*exp(-sa*10.) + .12*exp(-sa*2.5));
  gl_FragColor = vec4(col, 1.);
#include <colorspace_fragment>
}`;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: u,
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix*vec4(mat3(viewMatrix)*position, 1.); gl_Position = p.xyww*vec4(1.,1.,.99999,1.); }', fragmentShader: fs }));
  sky.frustumCulled = false; sky.renderOrder = -1000; scene.add(sky);
}

return { add, draw, land, DEF };
})();
if (typeof module !== 'undefined') module.exports = MOONBASE;
