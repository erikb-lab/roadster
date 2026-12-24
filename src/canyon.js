// Red Canyon: a 5.3 km loop through red rock. Stepped mesas, three natural arches, a 220 m gap jump beside the road,
// a turquoise river, a western town, a mine, wind pumps, cacti and a cable car. Everything is merged into three meshes.
const CANYON = (() => {
const S = typeof SIM !== 'undefined' ? SIM : require('./sim.js');
const { clamp, lerp, smooth } = S;

const SX = 900, SZ = 540, RC = 260;                                         // loop half sizes and corner radius
// Grid lines of the land are 13 m apart from x = -1520, so the lip and the far edge sit on grid lines (x1, x2)
const LANE = { z: -500, x0: -380, lip: 23, x1: 53, x2: 274, x3: 340, x4: 740, dw: 11 }; // x4: end of the flat run-out // jump lane: 400 m run-up, 30 deg ramp, 220 m chasm
const RAMP_SLOPE = 17.32 / (53 - 23);                           // 30 degrees
const TOWN = { x: -430, z: -270, hx: 190, hz: 110 }, MINE = { x: 430, z: -240, r: 90 };
const ARCHES = [-420, 0, 420], RIVER = 18, CHASM = -60;
const chasmFloor = x => CHASM*(1 - clamp((x - LANE.x1)/(LANE.x2 - LANE.x1), 0, 1)); // ramp road out at the far end
const DEF = { id: 'canyon', name: 'Red Canyon', note: 'Red rock loop. Arches, mesas, a 220 m gap jump, a river, a western town and a cable car', theme: 'canyon', half: 8, wall: 11, cell: 26, start: 60, open: false, bankTop: 0, farH: 0,
  pts: [[-SX, -SZ, 0, RC], [SX, -SZ, 0, RC], [SX, SZ, 0, 200],                        // south straight (jump), east side
    [560, SZ, 0, 120], [380, 470, 20, 100], [180, 560, 40, 100], [-20, 470, 55, 100], [-220, SZ, 60, 100], // S-bends climbing to the rim
    [-620, SZ, 60, 100], [-SX, SZ, 60, 200],                                             // tunnel straight on the rim, NW corner
    [-900, 300, 40, 60], [-760, 200, 28, 60], [-880, 100, 14, 60]] };                    // switchback down the west side
const hash = (a, b) => { const s = Math.sin(a*127.1 + b*311.7)*43758.5453; return s - Math.floor(s); };
const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x-i, v = z-j, a = u*u*(3-2*u), b = v*v*(3-2*v); return lerp(lerp(hash(i,j), hash(i+1,j), a), lerp(hash(i,j+1), hash(i+1,j+1), a), b); };
// Distance from (x, z) to the road centreline, from the sim's own samples bucketed on a 50 m grid (built once)
let CELLS = null;
function roadDist(x, z) {
  if (!CELLS) { const T = S.buildTrack(DEF); CELLS = new Map(); for (let i = 0; i < T.N; i++) { const k = Math.floor(T.X[i]/50) + ',' + Math.floor(T.Z[i]/50); if (!CELLS.has(k)) CELLS.set(k, []); CELLS.get(k).push(i, T.X[i], T.Z[i]); } CELLS.T = T; }
  let best = 1e9; const cx = Math.floor(x/50), cz = Math.floor(z/50);
  for (let a = cx - 3; a <= cx + 3; a++) for (let c = cz - 3; c <= cz + 3; c++) { const l = CELLS.get(a + ',' + c); if (l) for (let q = 0; q < l.length; q += 3) best = Math.min(best, Math.hypot(x - l[q+1], z - l[q+2])); }
  return Math.min(best, 150);
}
// Height of the land at (x, z). Called once per grid corner when the track loads.
function land(x, z) {
  const b = roadDist(x, z);
  const wc = 34 + 34*vn(x*.0025 + 3, z*.0025 + 7);                          // open floor beside the road: 34 to 68 m
  const mh = 62 + 58*vn(x*.004 + 11, z*.004 + 2);                           // mesa tops: 62 to 120 m
  let fl = -1.2 + .8*vn(x*.011, z*.011 + 5) - 9*Math.exp(-Math.pow((b - RIVER)/8, 2)); // a wide, deep channel: the 13 m grid still sits below the water // wash with the river channel
  let h = fl + mh*smooth(wc, wc + 30, b) + 6*vn(x*.03, z*.03);              // cliff walls rise from the floor
  const rd = (cx, cz, hx, hz) => Math.hypot(Math.max(Math.abs(x - cx) - hx, 0), Math.max(Math.abs(z - cz) - hz, 0));
  h = lerp(h, 1.5, 1 - smooth(0, 45, rd(TOWN.x, TOWN.z, TOWN.hx, TOWN.hz)));  // town floor
  h = lerp(h, -.5, 1 - smooth(0, 40, Math.hypot(x - MINE.x, z - MINE.z) - MINE.r)); // mine floor
  const dz = Math.abs(z - LANE.z), inX = smooth(LANE.x0 - 30, LANE.x0, x) * (1 - smooth(LANE.x3, LANE.x3 + 30, x));
  h = lerp(h, fl, inX * (1 - smooth(30, 60, dz)));                          // flat lane
  const ramp = Math.max(0, (x - LANE.lip)/(LANE.x1 - LANE.lip)) * 17.32 * (x < LANE.x1 + 2 ? 1 : 0);
  h = lerp(h, fl + ramp, smooth(LANE.lip - 1, LANE.lip, x) * (1 - smooth(LANE.x1 + .4, LANE.x1 + .6, x)) * (1 - smooth(LANE.dw, LANE.dw + 2, dz)));
  // Sharp edges on the grid lines, so the lip (x1) and the far edge (x2) stay at the ramp top and the landing
  const chasm = smooth(LANE.x1 + .4, LANE.x1 + .6, x) * (1 - smooth(LANE.x2 - .6, LANE.x2 - .4, x)) * (1 - smooth(13, 40, dz));
  h = lerp(h, chasmFloor(x), chasm);
  const land = smooth(LANE.x2 - 2, LANE.x2 + 2, x) * (1 - smooth(LANE.x4, LANE.x4 + 30, x)) * (1 - smooth(30, 40, dz));
  h = lerp(h, fl + .08*Math.min(60, Math.max(0, x - LANE.x2)), land);       // landing: a slope up, then flat run-out
  return h;
}

const W = 0xf1f2f4, RED = 0xb5563a, DRED = 0x7d3424, WOOD = 0x8a5a3a, WOOD2 = 0xa86e45, ROOF = 0x5a2a1e, CACT = 0x4d7a3a, GLASS = 0x2f4a5c, METAL = 0x6b6f75, YEL = 0xf2b33a, TURQ = 0x2ad0c0, DARK = 0x1a1410, STEEL = 0x9aa0a6;
function add(T) {
  // Wrap T.at so the jump lane counts as hard ground, not off-road
  const at = T.at; T.at = (x, z, o) => { at(x, z, o);
    if (o.surf === 1 && x > LANE.x0 && x < LANE.x3 && Math.abs(z - LANE.z) < LANE.dw + 3) o.surf = 0;
    // The chasm is exact here: a 13 m grid cell would slope the lip down and the car would never leave it
    if (x >= LANE.x1 && x < LANE.x2 && Math.abs(z - LANE.z) < 13) { o.h = chasmFloor(x); o.gx = o.gz = 0; o.surf = 0; }
    // The slope of the ramp, exact: the grid gradient at the lip would read the chasm and drop the car early
    if (x >= LANE.lip && x < LANE.x1 && Math.abs(z - LANE.z) < LANE.dw) { o.gx = RAMP_SLOPE; o.gz = 0; }
    return o; };
}

/* Drawing. Each part is [shape, x, y(centre), z, sx, sy, sz, colour, extra]: 'b' box, 'c' cylinder (sx = diameter), 'k' cone, 't' half torus */
function draw(T, scene, night) {
  const bins = [{ P: [], N: [], C: [] }, { P: [], N: [], C: [] }, { P: [], N: [], C: [] }], col = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), Sc = new THREE.Vector3();
  const geo = { b: new THREE.BoxGeometry(1, 1, 1), c: new THREE.CylinderGeometry(.5, .5, 1, 10), k: new THREE.ConeGeometry(.5, 1, 10), t: new THREE.TorusGeometry(1, .32, 6, 28, Math.PI) };
    const put = (g, mat, colour, glow) => { const h = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(mat), b = bins[glow ? 1 : 0]; col.set(colour); const p = h.attributes.position.array, n = h.attributes.normal.array; for (let i = 0; i < p.length; i += 3) { b.P.push(p[i], p[i+1], p[i+2]); b.N.push(n[i], n[i+1], n[i+2]); b.C.push(col.r, col.g, col.b); } };
  const mk = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), Sc.set(sx, sy, sz));
  const part = (sh, x, y, z, sx, sy, sz, colour, glow, rx = 0, ry = 0, rz = 0) => put(geo[sh], mk(x, y, z, sx, sy, sh === 'c' ? sx : sz, rx, ry, rz), colour, glow);
  const box = (x, y0, y1, z, sx, sz, colour, glow, ry = 0) => part('b', x, (y0 + y1)/2, z, sx, y1 - y0, sz, colour, glow, 0, ry);
  const ground = (x, z) => T.land(x, z);
  const block = (x, z, hx, hz, top) => T.addSolid({ x, z, hx, hz, top, a: 0 }), post = (x, z, r, h) => T.addSolid({ x, z, r, h }); // what the car hits; heights are world heights

  // Natural arches over the road: layered rock blocks, uneven legs flaring into the ground, a broken top and fallen blocks at the feet
  const BANDS = [RED, 0xc2714c, DRED, 0xd38a5e, 0x9c4a33];
  for (const ax of ARCHES) { const zc = -SZ, R = 14, base = ground(ax, zc);
    for (const sd of [-1, 1]) { const lz = zc + sd*R, g = ground(ax, lz); block(ax, lz + sd*.6, 3.6, 3.6, g + 22);
      for (let l = 0; l < 6; l++) { const hgt = 4.5 + hash(ax + sd*7, l)*1.5, wdt = 8.5 - l*.9 + hash(l, ax)*1.5;
        part('b', ax + (hash(l, sd + 3) - .5)*2, g - 2 + hgt/2 + l*4.2, lz - sd*(l*.25), wdt, hgt, wdt*.9, BANDS[l % 5], 0, (hash(l, 9) - .5)*.12, 0, (hash(l, 11) - .5)*.1); } }
    const SEG = 9; for (let k = 0; k < SEG; k++) { const th = Math.PI*(k + .5)/SEG, cz = zc + R*Math.cos(th), cy = base + 3 + R*Math.sin(th), j = hash(ax, k);
      part('b', ax + (j - .5)*2.2, cy, cz, 5 + j*2, 4 + hash(k, ax)*1.4, 4.4 + hash(k, 3)*1.2, BANDS[k % 5], 0, -(th + Math.PI/2) + (j - .5)*.2, 0, 0); }
    part('b', ax + 1, base + 19.5, zc - 2, 4, 1.5, 6, DRED, 0, 0, 0, .3);
    for (let f = 0; f < 4; f++) { const fr = (hash(ax, f + 40) - .5)*26, fz = zc + (Math.abs(fr) < T.half + 4 ? (fr < 0 ? -1 : 1)*(T.half + 4 + hash(f, 41)*3) : fr), fx = ax + (hash(f, ax + 40) - .5)*12, fg = ground(fx, fz); post(fx, fz, 1.9, fg + 2.6); part('b', fx, fg + 1.4, fz, 3 + hash(f, 5)*3, 2.6, 3 + hash(f, 6)*2, f % 2 ? DRED : RED, 0, hash(f, 2)*3, hash(f, 8)*3, hash(f, 4)*.5); } }
  // Lane markers: orange cones along both edges of the jump lane, and the chasm rail posts
  for (let x = LANE.x0; x < LANE.x3; x += 25) for (const s of [-1, 1]) { const y = ground(x, LANE.z + s*LANE.dw); part('k', x, y + 1.2, LANE.z + s*LANE.dw, 1.2, 2.4, 1.2, 0xf26a1b); }
  for (let x = LANE.x1; x <= LANE.x2; x += 22) for (const s of [-1, 1]) if (ground(x, LANE.z + s*13.2) > -1.5) box(x, -.2, 1.3, LANE.z + s*13.2, .3, .3, YEL, 1);
  // River: one continuous ribbon on both sides of the road, skipping the chasm; foam bands move along it
  { const P = (i, d) => [T.X[i] + T.TZ[i]*d, T.Z[i] - T.TX[i]*d], pos = [], uv = [], idx = [];
    const cut = p => p[0] > LANE.x1 - 10 && p[0] < LANE.x2 + 10 && Math.abs(p[1] - LANE.z) < 40;
    for (const d of [-RIVER, RIVER]) for (let i = 0; i < T.N; i++) { const j = (i + 1) % T.N, a = P(i, d - 7), b = P(i, d + 7), c2 = P(j, d + 7), d2 = P(j, d - 7);
      if (cut(a) || cut(c2)) continue; const base = pos.length/3; const s0 = i*.5, s1 = j*.5;
      for (const [q, u, v] of [[a, s0, 0], [b, s0, 1], [c2, s1, 1], [d2, s1, 0]]) { pos.push(q[0], -3, q[1]); uv.push(u, v); }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, side: THREE.DoubleSide, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uT; varying vec2 vUv; void main(){ float edge = 1.0 - abs(vUv.y*2.0 - 1.0); float w = sin(vUv.x*1.7 - uT*1.3 + sin(vUv.y*6.0 + uT*.7)*1.5)*.5 + .5; float foam = smoothstep(.72, .95, w*.6 + edge*.5) * smoothstep(.3, .7, edge + .25); gl_FragColor = vec4(mix(vec3(.16, .78, .74), vec3(.95, 1.0, .98), foam), 1.0); }' });
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.onBeforeRender = () => { mat.uniforms.uT.value = performance.now()/1000; }; scene.add(mesh); }
  // Sand banks on both sides of the river
  for (const d of [-RIVER - 9, RIVER + 9]) for (let i = 0; i < T.N; i += 6) { const x = T.X[i] + T.TZ[i]*d, z = T.Z[i] - T.TX[i]*d; if (x > LANE.x1 - 20 && x < LANE.x2 + 20 && Math.abs(z - LANE.z) < 50) continue; box(x, -4, -2.6, z, 9, 9, 0xe3c08f, 0, 0); }
  // Western town: 12 wooden houses with porches on a main street, saloon, water tower
  const houses = []; for (let k = 0; k < 6; k++) for (const s of [-1, 1]) houses.push({ x: TOWN.x - 150 + k*60 + (k % 2)*4, z: TOWN.z + s*24, s, k, w: 14 + (k % 3)*2, d: 10, h: 7 + (k % 3)*2, c: [WOOD, WOOD2, 0x7a4f32][(k + (s > 0)) % 3] });
  for (const hs of houses) { const g = ground(hs.x, hs.z), dz = -hs.s; // porch faces the street
    box(hs.x, g - 1, g + hs.h, hs.z, hs.w, hs.d, hs.c); block(hs.x, hs.z, hs.w/2, hs.d/2, g + hs.h);
    box(hs.x, g + hs.h, g + hs.h + .6, hs.z, hs.w + .8, hs.d + .8, ROOF);
    box(hs.x, g, g + .5, hs.z + dz*(hs.d/2 + 2), hs.w + 2, 4, WOOD2);
    part('b', hs.x, g + 1.5, hs.z + dz*(hs.d/2 + 3.6), hs.w + 2.4, .3, .3, DARK);
    box(hs.x, g + hs.h, g + hs.h + 3.4, hs.z + dz*(hs.d/2 - 1), hs.w, .6, hs.c);
    box(hs.x - hs.w*.3, g + 1.2, g + 3.5, hs.z + dz*(hs.d/2 + .2), 2.4, .3, GLASS, night ? 1 : 0);
    part('b', hs.x + hs.w*.4, g + 3.4, hs.z + dz*(hs.d/2 + 1.6), .8, .8, .8, YEL, 1); }
  { const g = ground(TOWN.x + 20, TOWN.z); box(TOWN.x + 20, g - 1, g + 12, TOWN.z, 30, 16, 0x9a6640); block(TOWN.x + 20, TOWN.z, 15, 8, g + 12); box(TOWN.x + 20, g + 12, g + 13, TOWN.z, 31, 17, ROOF);
    box(TOWN.x + 20, g + 12, g + 17, TOWN.z - 8.2, 30, .8, YEL, 1); box(TOWN.x + 20, g + 12, g + 18, TOWN.z + 0, 1, 1, DARK); // saloon sign
    part('c', TOWN.x + 20, g + 16, TOWN.z - 8.4, 1, 1, 1, YEL, 1);
    box(TOWN.x + 20, g + 12, g + 21, TOWN.z - 8.9, 31, .6, WOOD2); // false front, taller than the roof
    for (const sx of [-4, 4]) box(TOWN.x + 20 + sx, g, g + 4, TOWN.z - 9.4, 3, .3, DARK); // swinging doors
    for (const sx of [-12, 12]) box(TOWN.x + 20 + sx, g, g + 1, TOWN.z - 9.2, 6, 1.2, ROOF); }  // hitching rails' stops
  { const x = TOWN.x - 210, z = TOWN.z - 60, g = ground(x, z);           // water tower
    for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { part('c', x + a*3, g + 8, z + b*3, .5, 16, .5, WOOD); post(x + a*3, z + b*3, .35, g + 16); }
    part('c', x, g + 20, z, 9, 7, 9, STEEL); part('k', x, g + 25, z, 9.6, 3.5, 9.6, ROOF); }
  // Mine: head frame, wheel, dark adit, rails and carts
  { const g = ground(MINE.x, MINE.z);
    for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { part('b', MINE.x + a*5, g + 8, MINE.z + b*5, .6, 16, .6, METAL); post(MINE.x + a*5, MINE.z + b*5, .45, g + 16); }
    box(MINE.x, g + 16, g + 18, MINE.z, 12, 12, METAL); part('c', MINE.x, g + 15, MINE.z + 6.5, 3.6, 3.6, .6, STEEL, 0, Math.PI/2, 0, 0);
    block(MINE.x, MINE.z - 52, 9, 5, g + 8); part('b', MINE.x, g + 4, MINE.z - 52, 18, 8, 10, 0x2b2420); part('b', MINE.x, g + .2, MINE.z - 12, 30, .3, .3, DARK);
    for (const o of [-1.2, 1.2]) part('b', MINE.x, g + .15, MINE.z + o*1 - 6, 36, .3, .6, DARK);
    for (let i = 0; i < 3; i++) { const cx = MINE.x - 30 + i*12, cz = MINE.z - 6; block(cx, cz, 2, 1.5, g + 2.2); box(cx, g + .6, g + 2.2, cz, 4, 3, METAL); part('c', cx + 1.4, g + .6, cz + 1.8, 1, 1, .2, DARK, 0, Math.PI/2); part('c', cx - 1.4, g + .6, cz - 1.8, 1, 1, .2, DARK, 0, Math.PI/2); } }
  // Mine cart on the rails, rolling to and fro; a glowing lantern on each house
  { const g0 = ground(MINE.x, MINE.z), cart = new THREE.Mesh(new THREE.BoxGeometry(4, 2.2, 2.8), new THREE.MeshLambertMaterial({ color: METAL }));
    cart.frustumCulled = false; cart.position.set(MINE.x - 20, g0 + 1.6, MINE.z - 6); scene.add(cart);
    cart.onBeforeRender = () => { cart.position.x = MINE.x - 18 + 14*Math.sin(performance.now()/2600); }; }
  // Wind pumps: lattice-free tower, head, six blades and a vane
  for (const [x, z] of [[-120, 300], [150, 300], [300, 150]]) { const g = ground(x, z);
    post(x, z, 1.3, g + 20); part('k', x, g + 12, z, 3, 24, 3, 0xd8d4c8); part('b', x, g + 25, z, 4, 4, 4, METAL);
    for (let i = 0; i < 6; i++) { const a = i/6*Math.PI*2; part('b', x + Math.cos(a)*6, g + 25 + Math.sin(a)*6, z - 1.4, 9, 1.6, .3, i % 2 ? W : 0xc9b59a, 0, 0, 0, a); }
    part('b', x, g + 25, z - 8, .4, 8, 5, METAL); }
  // Cacti on the floor beside the road
  for (let i = 0; i < 44; i++) { const x = -640 + ((hash(i, 3)*1280) | 0), z = hash(i, 5) > .5 ? -SZ + 30 + hash(i, 9)*40 : SZ - 30 - hash(i, 9)*40;
    if (Math.abs(x - MINE.x) < 100 && Math.abs(z - MINE.z) < 100) continue; if (Math.abs(z - LANE.z) < 50) continue;
    { const j = T.near(x, z, -1); if (Math.hypot(T.X[j] - x, T.Z[j] - z) < T.half + 6) continue; } // clear of the road, also where it runs above
    const g = ground(x, z), h = 4 + hash(i, 7)*2.5; post(x, z, .8, g + h); part('c', x, g + h/2, z, 1.5, h, 1.5, CACT); part('c', x + 1.1, g + h*.6, z, 1, 2.4, 1, CACT, 0, 0, 0, Math.PI/2); part('c', x + 2.1, g + h*.6 + 1.2, z, 1, 2, 1, CACT); }
  // Tunnel through the mesa on the rim: rock rings over the road, a light shaft through the roof every third ring
  for (let i = 0; i < T.N; i += 3) { if (!(T.Z[i] > SZ - 10 && T.X[i] < -235 && T.X[i] > -615)) continue; if (i % 6 !== 0) continue;
    const zc = T.Z[i], xc = T.X[i], yc = T.H[i], Rt = 12.5, n = 6;
    for (let k = 0; k < n; k++) { const th = Math.PI*(k + .5)/n, cz = Rt*Math.cos(th), cy = Rt*Math.sin(th), j = hash(i, k);
      part('b', xc + (j - .5)*2, yc + 1 + cy, zc + cz, 3 + j*1.4, 2.6, 3.4 + hash(k, i)*1.2, BANDS[k % 5], 0, 0, 0, -(th + Math.PI/2)); }
    part('b', xc, yc + 13.5, zc, 5, 1, 19, DRED, 0, 0, 0, 0); part('b', xc, yc + 13.5, zc, 2.2, .4, 17, YEL, 1, 0, 0, 0); }
  // Hoodoos in the open floor beside the road: stacked rock tiers, each a little narrower and offset
  for (let k = 0; k < 30; k++) { const i = Math.floor(k*T.N/30) % T.N, d = (k % 2 ? 1 : -1)*(24 + hash(k, 21)*16), x = T.X[i] + T.TZ[i]*d, z = T.Z[i] - T.TX[i]*d;
    const g = ground(x, z), h = 16 + hash(k, 22)*22, r = 3.5 + hash(k, 23)*3, tiers = 4;
    for (let t = 0; t < tiers; t++) { const y0 = g + t*h/tiers, rr = r*(1 - t*.24), jx = (hash(k, t + 30) - .5)*r*1.1; if (!t) post(x + jx, z - jx*.6, r, g + h);
      part('c', x + jx, y0 + h/tiers/2, z - jx*.6, rr*2, h/tiers + .6, rr*2, [RED, DRED, 0xc2714c, DRED][t]); }
    part('b', x + (hash(k, 31) - .5)*r, g + h + .8, z, r*1.6, 1.2, r*1.4, DRED, 0, 0, hash(k, 32)*.9, hash(k, 33)*.3); }
  // Cable car: two towers and a sagging cable, with a cabin hung from it
  { const A = [-560, -120], B = [-160, -120], ga = ground(A[0], A[1]), gb = ground(B[0], B[1]), ta = ga + 36, tb = gb + 36;
    for (const [p, g] of [[A, ga], [B, gb]]) { block(p[0], p[1], 1.5, 1.5, g + 36); part('b', p[0], g + 18, p[1], 3, 36, 3, METAL); part('b', p[0], g + 35, p[1], 8, 1.2, 1.2, METAL); }
    const n = 24; for (let i = 0; i < n; i++) { const t0 = i/n, t1 = (i+1)/n, sag = y => -10*Math.sin(Math.PI*y) ; const x0 = lerp(A[0], B[0], t0), x1 = lerp(A[0], B[0], t1), y0 = lerp(ta, tb, t0) + sag(t0), y1 = lerp(ta, tb, t1) + sag(t1);
      const cx = (x0 + x1)/2, cy = (y0 + y1)/2, len = Math.hypot(x1 - x0, y1 - y0) + .4, ang = Math.atan2(y1 - y0, x1 - x0); part('b', cx, cy, A[1], len, .18, .18, METAL, 0, 0, 0, ang); }
    const tc = .5, cx = lerp(A[0], B[0], tc), cy = lerp(ta, tb, tc) - 10*Math.sin(Math.PI*tc) - 7;
    box(cx, cy - 2, cy + 1, A[1], 4, 3, 0xd8342c); box(cx, cy + 1, cy + 1.4, A[1], 4.4, 3.4, YEL); }
  // Build the three meshes
  bins.forEach((b, i) => { if (!b.P.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.C, 3));
    const mat = i === 2 ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }) : i ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true, emissive: night ? 0x18100c : 0x000000 });
    mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', '#ifdef USE_FOG\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, .42*smoothstep(fogNear, 2600.0, vFogDepth));\n#endif'); };
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; scene.add(mesh); });
}

if (!S.TRACKS.some(t => t.id === 'canyon')) S.TRACKS.splice(S.TRACKS.findIndex(t => t.id === 'hub'), 0, Object.assign({}, DEF, { land }));
return { add, draw, land, LANE, DEF };
})();
if (typeof module !== 'undefined') module.exports = CANYON;
