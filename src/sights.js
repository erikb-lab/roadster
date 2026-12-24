// Sights beside the roads of the old maps. One set piece every 447 m of road (about 10 s at 100 mph),
// set on the ground well off the road. Static parts merge into one vertex-coloured mesh per map,
// signs share one text atlas, night lights are two point clouds, and each moving piece is one mesh
// that only updates while the camera is near.
const SIGHTS = (() => {
const SLOT = 447, HALF_PI = Math.PI/2, SEA = -3.4, NEAR = 450;
const UP = new THREE.Vector3(0, 1, 0);
// Bakes a yaw and a position into a geometry
const xf = (g, x, y, z, ry) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(1, 1, 1)));
const seeded = s => () => (s = (s*16807) % 2147483647) / 2147483647;

// A site is a local frame: u runs across it, v runs forward (towards the road), h is height above its base.
function site(x, z, ry, y, out) {
  const cs = Math.cos(ry), sn = Math.sin(ry), wx = (u, v) => x + u*cs + v*sn, wz = (u, v) => z - u*sn + v*cs;
  const put = (g, u, v, h, col, rot = 0) => { out.G.push([xf(g, wx(u, v), y + h, wz(u, v), ry + rot), null, col]); };
  return {
    x, z, ry, y, wx, wz, X: out.X,
    box: (u, v, h, w, hh, d, col, rot = 0) => put(new THREE.BoxGeometry(w, hh, d), u, v, h + hh/2, col, rot),
    cyl: (u, v, h, r, hh, col, n = 8, R = r) => put(new THREE.CylinderGeometry(R, r, hh, n), u, v, h + hh/2, col),
    cone: (u, v, h, r, hh, col, n = 8) => put(new THREE.ConeGeometry(r, hh, n), u, v, h + hh/2, col),
    ball: (u, v, hc, r, col, sy = 1) => { const g = new THREE.IcosahedronGeometry(r, 1); g.scale(1, sy, 1); put(g, u, v, hc, col); },
    // Four-sided hip roof over a w x d footprint
    roof: (u, v, h, w, d, hh, col) => { const g = new THREE.ConeGeometry(1, 1, 4, 1); g.rotateY(Math.PI/4); g.scale(w/Math.SQRT2, hh, d/Math.SQRT2); put(g, u, v, h + hh/2, col); },
    // Ready-made geometry centred at (u, v) with its lowest point at h
    geo: (g, u, v, h, col, rot = 0) => put(g, u, v, h, col, rot),
    lamp: (u, v, h, col, size = 6) => out.L.push([wx(u, v), y + h, wz(u, v), col, size]),
    // Light shaft from a lamp down to the ground (night only, translucent)
    beam: (u, v, h, r, hh, col) => { const g = new THREE.CylinderGeometry(.4, r, hh, 10, 1, true); out.B.push([xf(g, wx(u, v), y + h - hh/2, wz(u, v), ry), null, col]); },
    // Soft white puff (a sprite point, drawn in every light)
    mist: (u, v, h, size) => out.M.push([wx(u, v), y + h, wz(u, v), size]),
    solid: (u, v, r, h) => out.T.addSolid({ x: wx(u, v), z: wz(u, v), r, h }),
    // Flat-topped block a car can land on; h is its top above the base
    block: (u, v, hx, hz, h) => out.T.addSolid({ x: wx(u, v), z: wz(u, v), hx, hz, top: y + h, a: ry }),
    // Text panel from the shared atlas, on both faces
    sign: (u, v, h, w, hh, text, bg = '#101216', fg = '#ffffff', rot = 0) => {
      const key = [text, bg, fg].join('|'); let row = out.texts.findIndex(t => t.key === key); if (row < 0) { out.texts.push({ key, text, bg, fg }); row = out.texts.length - 1; }
      for (const turn of [0, Math.PI]) { const g = new THREE.PlaneGeometry(w, hh).toNonIndexed(); xf(g, wx(u, v), y + h, wz(u, v), ry + rot + turn); out.signs.push({ g, row }); } // both faces read correctly
    },
    // Moving part: f(time, node) runs only while the camera is near
    anim: (node, f, near = NEAR) => { out.A.push({ node, f, x, z, near }); out.S.add(node); return node; },
  };
}

// Shared pieces. A house is walls on a stone plinth, eaves over a hip roof, windows and a door on its front (+v) face, a chimney.
const house = (k, u, v, w, d, hh, wall, roof) => {
  k.block(u, v, w/2, d/2, hh + .4); k.box(u, v, 0, w + .3, .4, d + .3, 0x8a847c); k.box(u, v, .4, w, hh, d, wall); k.roof(u, v, hh + .4, w + 1.6, d + 1.6, 2.4, roof);
  const n = Math.max(1, Math.round(w/2.6)); for (let i = 0; i < n; i++) { const wu = u - w/2 + (i + .5)*w/n, wh = hh*.62; k.box(wu, v + d/2 + .02, wh, 1.5, 1.7, .12, 0xf2efe6); k.box(wu, v + d/2 + .09, wh, 1, 1.25, .1, 0x1d2a38); k.lamp(wu, v + d/2 + .2, wh, 0xffc070, 3); }
  k.box(u - w*.25, v + d/2 + .05, .4, 1.1, 2.1, .14, 0x5a3a26); k.box(u + w*.3, v - d*.2, hh + 1.6, .8, 3, .8, 0x6b6a66);
};
// A flag on a pole: pole at (u, v) from h, cloth of colour c
const flag = (k, u, v, h, c) => { k.cyl(u, v, h, .08, 6, 0xc9ccd0, 5); k.box(u + .8, v, h + 4.6, 1.6, 1, .05, c); };
// A tree of the given size: trunk and two shrubby crowns
const tree = (k, u, v, s, c) => { k.cyl(u, v, 0, .25*s, 2*s, 0x55483c, 5); k.ball(u, v, 3*s, 1.6*s, c, .9); k.ball(u + .5*s, v, 4*s, 1.1*s, c, .9); };
// Glowing dots on a moving part, shown at night only. k.X holds the glow texture and whether lights show.
const glowPts = (k, pos, col, size) => { if (!k.X.lights) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const p = new THREE.Points(g, new THREE.PointsMaterial({ map: k.X.glow, vertexColors: true, size, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .9 })); p.frustumCulled = false; return p; };
// Set pieces by map. R is the footprint radius (or a function of the clear distance for bridges that cross the road).
const KINDS = {
  proving: [
    { R: 5, f: k => { k.cyl(0, 0, 0, 2.2, 22, 0xe9ecef); k.cyl(0, 0, 22, 3.5, 3.6, 0x6f9fbb); k.cyl(0, 0, 22, 3.8, .4, 0xe9ecef); k.cyl(0, 0, 25.6, 3.9, .5, 0xe9ecef); k.roof(0, 0, 26, 5, 5, 1.8, 0xd8232a); k.cyl(0, 0, 0, 2.8, .6, 0x9aa3ad); k.solid(0, 0, 2.6, 22); k.lamp(0, 0, 27.5, 0xff4d4d, 6); for (let i = 0; i < 4; i++) { const a = i*HALF_PI; k.box(Math.sin(a)*2.2, Math.cos(a)*2.2, 25.6, .1, .5, .1, 0xd8232a, a); } } },
    { R: 25, f: k => { // hangar, open at both ends so a car drives straight through
      k.box(0, 0, 0, 40, .1, 28, 0x3a3f46); k.box(-19.5, 0, 0, 1, 13, 28, 0xcfd6dc); k.box(19.5, 0, 0, 1, 13, 28, 0xcfd6dc); k.box(0, 0, 13, 40, 1, 28, 0x9aa3ad); k.box(0, 0, 13.9, 41.5, .4, 29.5, 0x6b7480);
      for (let i = -4; i <= 4; i++) k.box(i*4.4, 0, 0, .4, 13, .2, 0x9aa3ad); k.box(0, 0, 13.5, 40, .3, 28.2, 0xcfd6dc, 0);
      k.block(-19.5, 0, .5, 14, 13); k.block(19.5, 0, .5, 14, 13); k.lamp(0, 0, 12, 0xfff1d0, 7); k.sign(0, 14.4, 5, 12, 2, 'HANGAR 2', '#1b2430', '#e8b52c'); } },
    { R: 14, f: k => { // parked jets, noses towards the road
      for (const u of [-6, 9]) { const body = new THREE.CylinderGeometry(.8, 1.1, 14, 8); body.rotateX(HALF_PI); k.geo(body, u, 0, 2.7, 0xeef1f4); const nose = new THREE.ConeGeometry(.8, 3, 8); nose.rotateX(-HALF_PI); k.geo(nose, u, 8.5, 2.7, 0xf26a1b);
        k.box(u, 0, 2.2, 12, .25, 3.4, 0xeef1f4); k.box(u, -6, 2.7, .25, 2.6, 2.4, 0xd8232a); k.box(u - 3.5, -.6, 1.3, 1.4, 1.2, 4, 0x9aa3ad); k.box(u + 3.5, -.6, 1.3, 1.4, 1.2, 4, 0x9aa3ad); } } },
    { R: 24, f: k => { // rocket pad: a rocket rolls out, counts down, lifts off with flame and a smoke column, climbs out of sight, then the next one rolls out
      const P = 90, alt = t => 5.5*t*t; // cycle in s; height in m after t s of flight
      k.box(0, 0, 0, 14, 1, 14, 0x6b7480); k.box(0, 0, 1, 8, .2, 8, 0x4a4f57); k.box(9, -1, 0, 1.2, 24, 1.2, 0x9aa3ad); k.box(9, 1, 0, 1.2, 24, 1.2, 0x9aa3ad); k.box(9, 0, 22, 3, 1, 3, 0x9aa3ad); k.box(7.5, 0, 6, 1.6, .3, 4, 0x9aa3ad);
      k.box(-14.5, 9, 0, .4, 10, .4, 0x6b7480); k.box(-3.5, 9, 0, .4, 10, .4, 0x6b7480); // countdown board poles
      const parts = [], add = (g, x, y, z, c) => { g.translate(x, y, z); parts.push([g, null, c]); };
      add(new THREE.CylinderGeometry(1.8, 1.8, 22, 12), 0, 12, 0, 0xf4f4f2); add(new THREE.CylinderGeometry(1.84, 1.84, 1.4, 12), 0, 14, 0, 0xd8232a); add(new THREE.CylinderGeometry(1.84, 1.84, .8, 12), 0, 7, 0, 0x1f5fbf);
      add(new THREE.ConeGeometry(1.8, 5, 12), 0, 25.5, 0, 0xf4f4f2); add(new THREE.CylinderGeometry(1.1, 1.8, 3, 12), 0, 2.5, 0, 0x3a3f46);
      for (let i = 0; i < 4; i++) { const g = new THREE.BoxGeometry(.3, 5, 3.2); g.rotateY(i*HALF_PI); add(g, 0, 4.5, 0, 0xd8232a); }
      const body = new THREE.Mesh(CAR.merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
      const fg = new THREE.ConeGeometry(2.4, 10, 10); fg.rotateX(Math.PI); fg.translate(0, -5, 0); // flame hangs below the nozzle
      const flame = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: 0xffa028, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false })); flame.position.y = 1; flame.visible = false;
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute([0, -3, 0], 3));
      const glow = new THREE.Points(gg, new THREE.PointsMaterial({ map: k.X.glow, color: 0xffa040, size: 34, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); glow.visible = false; glow.frustumCulled = false;
      const rocket = new THREE.Group(); rocket.add(body, flame, glow);
      k.anim(rocket, (t, n, cam) => { const ph = t % P, up = ph >= 28, h = up ? alt(ph - 28) : 0, x = ph < 8 ? -16*(1 - ph/8) : 0;
        n.visible = !up || h < 2000; n.position.set(k.wx(x, 0), k.y + h, k.wz(x, 0));
        flame.visible = glow.visible = up && h < 2000; flame.scale.set(1 + .08*Math.sin(t*31), .8 + .3*Math.sin(t*40), 1 + .08*Math.sin(t*31));
        if (up && ph < 40 && cam && typeof API !== 'undefined' && Math.hypot(cam.position.x - k.x, cam.position.z - k.z) < 600) API.shake = Math.max(API.shake, .35); }, 700);
      const smokeM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xe6e8ea }), 24), m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
      smokeM.frustumCulled = false;
      k.anim(smokeM, (t, o) => { const ph = t % P; for (let j = 0; j < 24; j++) { const rel = ph - (28 + j*.8), ok = rel > 0 && rel < 18, colH = Math.min(alt(j*.8), 1500); p.set(k.wx(Math.sin(j*2.4)*2.5 + Math.max(rel, 0)*.3, 0), k.y + colH*.6 + Math.max(rel, 0)*5, k.wz(Math.sin(j*2.4)*2.5, 0)); sc.setScalar(ok ? 3 + rel*1.4 : .001); o.setMatrixAt(j, m.compose(p, q, sc)); } o.instanceMatrix.needsUpdate = true; }, 700);
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192; const cx = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.5), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })); board.position.set(k.wx(-9, 9), k.y + 10, k.wz(-9, 9)); board.rotation.y = k.ry; let last = '';
      k.anim(board, t => { const ph = t % P, l = ph < 8 ? 'ROLLOUT' : ph < 28 ? 'T-' + Math.ceil(28 - ph) : ph < 47 ? (ph < 28.6 ? 'LIFTOFF' : 'ALT ' + Math.round(alt(ph - 28)) + ' M') : ph < 82 ? 'PAD CLEAR' : 'ROLLOUT';
        if (l === last) return; last = l; cx.fillStyle = '#05070a'; cx.fillRect(0, 0, 512, 192); cx.fillStyle = l[0] === 'T' || l === 'LIFTOFF' ? '#ff4d4d' : '#ffd23b'; cx.font = '800 92px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(l, 256, 100); tex.needsUpdate = true; }, 600);
    } },
    { R: 10, f: k => { // fuel tanks with domed ends
      for (const u of [-6, 0, 6]) { k.cyl(u, 0, 0, 2.6, 9, 0xe9ecef, 12); k.ball(u, 0, 9, 2.6, 0xe9ecef, .45); k.cyl(u, 0, 9, 2.7, .3, 0xd8232a, 12); } k.block(0, 0, 9, 4, 9); k.box(-6, 4, 0, 1, 4, 1, 0x6b7480); k.box(6, 4, 0, 1, 4, 1, 0x6b7480); } },
    { R: 10, f: k => { // car crusher with a flattened car under the press
      k.box(-6, 0, 0, 1, 7, 6, 0x6b7480); k.box(6, 0, 0, 1, 7, 6, 0x6b7480); k.box(0, 0, 0, 12, .4, 6, 0x4a4f57); k.box(0, 0, 6.5, 13, 1.2, 7, 0xb8632e);
      for (let i = 0; i < 3; i++) k.box(-3.5 + i*3.5, 3, .3, 3, 1.6, 4, [0xc9ccd0, 0x9aa0a8, 0xb8bec5][i]); k.block(0, 0, 6, 3, 1.6); } },
    { R: 22, f: (k, clr, r) => { // stand with a crowd in bright shirts
      for (let t = 0; t < 6; t++) k.box(0, -t*2.2, t*.9, 44, .9, 2.2, t%2 ? 0xd3d7db : 0xbfc4ca); k.box(0, -14, 9.6, 46, .3, 4, 0x2b3038); k.block(0, -6, 22, 7, 9.6);
      for (let i = 0; i < 180; i++) { const t = Math.floor(r()*6), u = -21 + r()*42; k.box(u, -t*2.2 - .2, t*.9 + .9, .7, .9, .6, [0xd8232a, 0xf2f2f2, 0x1f5fbf, 0xe8b52c, 0x33c4a0, 0xff7fb0][Math.floor(r()*6)]); } } },
    { R: 14, f: k => { // painted arrows and numbers on the tarmac
      for (const [u, v, a] of [[-6, -2, 0], [6, 4, Math.PI]]) { const s = new THREE.Shape(); s.moveTo(0, 6); s.lineTo(3.4, 1.5); s.lineTo(1.4, 1.5); s.lineTo(1.4, -6); s.lineTo(-1.4, -6); s.lineTo(-1.4, 1.5); s.lineTo(-3.4, 1.5); s.closePath(); const g = new THREE.ShapeGeometry(s); g.rotateX(HALF_PI); k.geo(g, u, v, .05, 0xe8b52c, a); }
      for (let i = 0; i < 3; i++) k.box(-8 + i*5, 8, .04, 2.6, .04, .4, 0xffffff); k.box(-12, 9, .04, 1.2, .04, 6, 0xffffff); } },
    { R: 24, f: k => { // wind tunnel: a tube you drive through, fan housing at one end
      const tube = new THREE.CylinderGeometry(5.5, 5.5, 44, 12, 1, true); tube.rotateZ(HALF_PI); k.geo(tube, 0, 0, 5.5, 0xb8bec5); for (const u of [-22, 22]) { const ring = new THREE.TorusGeometry(5.6, .35, 5, 12); ring.rotateY(HALF_PI); k.geo(ring, u, 0, 5.5, 0xd8232a); }
      k.box(0, 0, 0, 44, .3, 12, 0x6b7480); k.box(-22.6, 0, 0, 1.4, 2, 2, 0x3a3f46); k.lamp(0, 0, 11, 0xffffff, 5); k.lamp(-10, 0, 11, 0xffffff, 5); k.lamp(10, 0, 11, 0xffffff, 5); } },
  ],
  laguna: [
    { R: 22, f: k => { // vineyard rows on wires and posts
      for (let row = 0; row < 5; row++) { const u = -16 + row*8, c = row%2 ? 0x4f7a2c : 0x5d8a34; k.box(u, 0, .3, 1.6, 1.4, 40, c); k.box(u - .5, 0, .2, .6, .3, 40, 0x6b4a2a); k.box(u, 0, 1.5, .06, .06, 40, 0x3a3f46); for (let v = -18; v <= 18; v += 4) k.box(u, v, 0, .18, 1.9, .18, 0x5a4330); } } },
    { R: 14, f: k => { k.box(-3, 0, 0, 12, 7, 16, 0xb3302a); k.roof(-3, 0, 7, 13, 17, 3, 0x5a3a2a); k.box(-3, 8.05, 0, 3, 4, .1, 0xf2f2f2); k.box(-3, 0, 0, 14, .2, 18, 0x6b4426); k.cyl(8, -2, 0, 2.6, 14, 0xd9dcdf, 10); k.ball(8, -2, 14, 2.6, 0xbfc6cc, .5); k.block(-3, 0, 6, 8, 7); k.solid(8, -2, 2.7, 14); tree(k, -12, -10, 1.4, 0x5f8a3a); } },
    { R: c => c + 8, cross: true, f: (k, clr) => { // wooden footbridge over the road, legs off the verge
      const span = clr + 2; k.box(0, 0, 7, span*2, .6, 4.5, 0x9a6e44); k.box(0, -2.2, 7.6, span*2, .25, .25, 0x6b4426); k.box(0, 2.2, 7.6, span*2, .25, .25, 0x6b4426);
      for (let u = -span + 2; u < span - 1; u += 3) k.box(u, -2.2, 7.6, .14, 1.1, .14, 0x6b4426);
      for (const u of [-span, span]) { k.box(u, 0, 0, 1.4, 7, 2.6, 0x6b4426); k.solid(u, 0, 1, 7); } } },
    { R: 12, f: k => { for (let i = 0; i < 3; i++) { const u = -8 + i*8, v = i%2 ? 3 : -3, h = 16 + i*4, c = [0xd8232a, 0xffd23b, 0x35e6ff][i]; k.cyl(u, v, 0, .12, h - 6, 0x2b3038, 4); k.box(u, v, h - 7, 1.6, 1.2, 1.6, 0x6b4426); k.ball(u, v, h, 3.8, c, 1.15); } } },
    { R: 30, f: k => { // giant hot-air balloon, tethered by a cable to the ground
      k.cyl(0, 0, 0, .3, 22, 0x2b3038, 5); k.cyl(7, 0, 0, .15, 22, 0x2b3038, 4); k.box(0, 0, 21, 4.4, 3, 4.4, 0x6b4426); k.ball(0, 0, 38, 14, 0xf2b41c, 1.1); k.ball(0, 0, 38, 14.3, 0xd8232a, .5); k.box(0, 0, 25, 4, .5, 4, 0x2b3038);
      for (let i = 0; i < 4; i++) { const a = i*HALF_PI; k.box(Math.sin(a)*2, Math.cos(a)*2, 21, .1, 4, .1, 0x2b3038, a); } } },
    { R: 12, f: k => { k.cyl(0, 0, 0, 4.5, 8, 0xe9ecef, 10); k.ball(0, 0, 8, 4.6, 0xd6dde6, .6); k.solid(0, 0, 4.5, 8); k.lamp(0, 0, 14, 0xffe6a0, 4); } },
    { R: 18, f: k => { // race paddock: tents and trucks
      for (const [u, v, c] of [[-9, -6, 0xd8232a], [-3, -6, 0xf2f2f2], [3, -6, 0x1f5fbf]]) { k.box(u, v, 0, 4, .1, 5, 0x6b7480); k.roof(u, v, 0, 4, 5, 2.5, c); k.box(u, v + 2.6, .1, 2.2, 1.6, .1, 0x2b3038); }
      k.block(6, 3.5, 1.5, 6, 3.2); k.box(6, 5, 0, 3, 3.2, 9, 0xe9ecef); k.box(6, 1, 0, 3, 2.4, 3, 0xd8232a); k.box(-8, 6, 0, 3, 3.5, 12, 0x1f5fbf); k.block(-8, 6, 1.5, 6, 3.5); } },
    { R: 10, f: k => { for (let r = 0; r < 2; r++) for (let c = 0; c < 10; c++) for (let l = 0; l < 2; l++) k.cyl(-9 + c*2, -1.5 + r*1.6, l*.5, .55, .5, 0x222428, 8, .45); k.block(0, 0, 10, 1.6, 1.1); } },
    { R: 6, f: (k, clr, r) => { // sponsor arch with made-up names
      k.box(-3, 0, 0, .5, 4, .5, 0x5a4330); k.box(3, 0, 0, .5, 4, .5, 0x5a4330); k.box(0, 0, 3.9, 6.6, .8, .6, 0x2b3038);
      k.sign(0, .4, 2.6, 5.4, 1.4, ['KESTREL OIL', 'VOLTA FUEL', 'NORDIC GRIP', 'APEX ROUTE'][Math.floor(r()*4)], '#0c2a4d', '#ffffff'); k.block(-3, 0, .3, .3, 4); k.block(3, 0, .3, .3, 4); } },
    { R: 26, sea: true, f: (k, clr, r) => { // harbour town: water basin, boats and houses round it
      k.cyl(0, 0, 0, 14, .2, 0x2f8fb8, 16); k.box(0, -14.5, .2, 14, .4, 2.2, 0x9a6e44);
      for (const [u, v, c] of [[-6, -5, 0xf2f2f2], [5, 4, 0xd8232a], [-2, 8, 0x1f5fbf]]) { k.box(u, v, .2, 4, .8, 1.6, c); k.box(u - .6, v, 1, 1.8, .8, 1.3, 0xf2f2f2); k.cyl(u + .5, v, 1, .07, 4, 0xc9ccd0, 4); }
      house(k, -20, -6, 6, 5, 5, 0xf2efe6, 0x8f3d2a); house(k, -20, 6, 5, 5, 4, 0xe9ddc2, 0x3f5a7a); house(k, 17, -8, 5, 6, 6, 0xf2b41c, 0x8f3d2a); } },
    { R: 16, f: (k) => { // old mission church with a bell tower
      k.block(0, 0, 4, 9, 9); k.block(0, -12, 2.25, 2.25, 16); k.box(0, 0, 0, 8, 9, 18, 0xf2efe6); k.roof(0, 0, 9, 9, 19, 2.6, 0xb8532a); k.box(0, -12, 0, 4.5, 16, 4.5, 0xf2efe6); k.roof(0, -12, 16, 5.3, 5.3, 3, 0x8f3d2a); k.box(0, -12, 22.6, .25, 3, .25, 0x2b3038); k.box(0, -12, 23.6, 1.6, .25, .25, 0x2b3038);
      for (let i = 0; i < 3; i++) k.box(-3.6, -7 + i*6, 2, .8, 2.4, 1.4, 0x3a2e26); k.box(0, 9.5, 0, .4, 3, .4, 0x9a6e44); k.lamp(0, -12, 13, 0xffc070, 4); } },
  ],
  spa: [
    { R: 30, f: k => { // hill castle: warm stone walls, lighter corner towers, battlements, lit slits, banners, a moat with a bridge at the gate
      const W = 0xc9b48f, Lt = 0xe6d8b8, D = 0x8a7458, roofC = 0x4a3a5a, win = 0x2b3038, lit = 0xffc870, water = 0x3a8fb8;
      const battle = (u, v, len, along) => { for (let s = -len/2 + .8; s < len/2 - .5; s += 2.4) along ? k.box(u + s, v, 10, 1.3, 1.4, 2.2, Lt) : k.box(u, v + s, 10, 2.2, 1.4, 1.3, Lt); };
      const slits = (u, v, len, along) => { for (let s = -len/2 + 4; s < len/2 - 3; s += 6) { const x = along ? u + s : u, y = along ? v : v + s; k.box(x, y, 5.5, along ? .5 : .2, 2.4, along ? .2 : .5, win); k.lamp(x, y, 5.5, lit, 3); } };
      for (const [u, v, w, d] of [[0, -25, 52, 2.6], [0, 25, 52, 2.6], [-25, 0, 2.6, 52], [25, 0, 2.6, 52]]) k.box(u, v, -.1, w, .3, d, water); // moat ring
      k.box(0, 23.5, .05, 6, .4, 4.4, D); // bridge over the moat at the gate
      k.box(0, -18, 0, 40, 10, 1.8, W); k.box(0, 18, 0, 40, 10, 1.8, W); k.box(-20, 0, 0, 1.8, 10, 36, W); k.box(20, 0, 0, 1.8, 10, 36, W);
      k.block(0, -18, 20, .9, 10); k.block(-20, 0, .9, 18, 10); k.block(20, 0, .9, 18, 10); k.block(-12.75, 18, 7.25, .9, 10); k.block(12.75, 18, 7.25, .9, 10); k.block(0, 0, 7, 7, 20); // walls and keep are solid, the gate is open
      battle(0, -18, 40, true); battle(0, 18, 40, true); battle(-20, 0, 36, false); battle(20, 0, 36, false);
      slits(0, -18.9, 40, true); slits(0, 18.9, 40, true); slits(-20.9, 0, 36, false); slits(20.9, 0, 36, false);
      k.box(-12, 18.95, 6.5, 2.2, 3.6, .1, 0x1f5fbf); k.box(12, 18.95, 6.5, 2.2, 3.6, .1, 0xd8232a); // banners on the south wall
      for (const [u, v] of [[-20, -18], [20, -18], [-20, 18], [20, 18]]) { k.cyl(u, v, 0, 3.6, 22, Lt, 10); k.cyl(u, v, 21.4, 4, 1.2, D, 10); k.cone(u, v, 22.6, 4.4, 8, roofC, 10); k.solid(u, v, 3.6, 22); flag(k, u, v, 30.6, [0xd8232a, 0xf2b41c][(u > 0) + (v > 0) & 1]); }
      k.box(0, 0, 0, 14, 20, 14, Lt); k.roof(0, 0, 20, 15, 15, 4, roofC); for (let i = 0; i < 4; i++) for (const h of [6, 12]) { k.box(-6 + i*4, -7.05, h, 1, 2.6, .2, win); k.lamp(-6 + i*4, -7.05, h, lit, 3); }
      k.box(-7.5, 18.2, 0, 4, 12, 3.6, Lt); k.box(7.5, 18.2, 0, 4, 12, 3.6, Lt); k.box(0, 18.2, 9, 19, 5, 3.6, Lt); k.roof(0, 18.2, 14, 9, 5, 3.4, roofC); // gatehouse
      k.box(0, 20.05, 8, 7, 1.6, .2, D); k.block(-7.5, 18.2, 2, 1.8, 12); k.block(7.5, 18.2, 2, 1.8, 12);
      flag(k, 0, 0, 24, 0xd8232a); k.lamp(0, 20.6, 4, lit, 6); } },
    { R: 22, f: (k, clr, r) => { // village: timber houses and a church with a bell tower
      k.block(0, -6, 3, 5, 6); k.box(0, -6, 0, 6, 6, 10, 0xf2efe6); k.roof(0, -6, 6, 6.5, 11, 3, 0x7a3b2a); k.box(0, -6, 0, 4, 16, 4, 0xf2efe6); k.cone(0, -6, 16, 3.2, 6, 0x7a3b2a, 4); k.box(0, -3.9, 2, 1.2, 2.8, .14, 0x5a3a26); k.lamp(0, -3.9, 8, 0xffc070, 4);
      for (const [u, v] of [[-12, 2], [12, 0], [-9, 12], [9, 12]]) house(k, u, v, 6, 5, 4.6, [0x8a5a36, 0xc9a77c, 0xa86a40][Math.floor(r()*3)], 0x3a2e26);
      tree(k, -18, -8, 1.2, 0x3f7a55); tree(k, 18, -6, 1.1, 0x4a8860); } },
    { R: 16, f: k => { // log cabins with chimney smoke
      for (const [u, v] of [[-8, -4], [6, 2], [-2, 9]]) { k.block(u, v, 3.5, 2.5, 3.6); k.box(u, v, 0, 7, 3.6, 5, 0x8a5a36); k.roof(u, v, 3.6, 7.6, 5.6, 2, 0x3a2e26); k.box(u + 2, v + 1, 3.6, .7, 3.4, .7, 0x6b6a66); k.ball(u + 2, v + 1, 7.4, .6, 0xc8ccd0); k.ball(u + 2.4, v + 1, 8.6, .9, 0xc8ccd0); k.ball(u + 2.9, v + 1, 9.9, 1.2, 0xc8ccd0); k.lamp(u, v - 2.6, 1.8, 0xffc070, 4); } } },
    { R: c => c + 8, cross: true, f: (k, clr) => { // covered bridge over the road
      const span = clr + 2, L = span*2; k.box(0, 0, 6, L, .5, 4.4, 0x7a5a3a); k.box(0, -2.1, 6.5, L, 3, .3, 0x9a6e44); k.box(0, 2.1, 6.5, L, 3, .3, 0x9a6e44); k.box(0, 0, 9.5, L, .4, 4.8, 0x8a3b2a);
      for (const u of [-span, span]) { k.box(u, 0, 0, 1.4, 6, 4.4, 0x6b4426); k.solid(u, 0, 1, 6); } } },
    { R: 32, f: k => { // lake with boats
      k.cyl(0, 0, 0, 30, .2, 0x2f7fb0, 16); for (const [u, v, c] of [[-10, 8, 0x9a6e44], [8, -12, 0xd8232a], [14, 10, 0xf2f2f2]]) { k.box(u, v, .2, 3.6, .8, 1.4, c); k.box(u, v, 1, 1.2, .6, .9, 0xf2f2f2); } } },
    { R: 14, f: k => { // sawmill: shed, log pile and a spinning blade
      k.block(-4, 0, 5, 4, 6); k.box(-4, 0, 0, 10, 6, 8, 0x8a5a36); k.roof(-4, 0, 6, 11, 9, 2, 0x3a2e26); for (let i = 0; i < 4; i++) k.cyl(4 + (i%2)*2, -4 + Math.floor(i/2)*3, 0, .8, 1.2, 0x8a5a36, 8);
      const bg = new THREE.CylinderGeometry(3, 3, .25, 12); bg.rotateZ(HALF_PI); const blade = new THREE.Mesh(bg, new THREE.MeshLambertMaterial({ color: 0xb8bec5 })); blade.position.set(k.wx(6, 0), k.y + 4, k.wz(6, 0)); blade.rotation.order = 'YXZ'; blade.rotation.y = k.ry;
      k.anim(blade, (t, n) => { n.rotation.x = t*6; }); } },
    { R: 12, f: (k, clr, r) => { // camp site: tents round a fire
      for (const [u, v] of [[-6, -3], [5, -2], [0, 6]]) k.roof(u, v, 0, 5, 4, 2.6, [0xd8232a, 0xf2a51c, 0x2b6fb0][Math.floor(r()*3)]);
      for (let i = 0; i < 6; i++) { const a = i/6*Math.PI*2; k.ball(Math.cos(a)*1.1 + 3, Math.sin(a)*1.1 + 2, .2, .35, 0x6f6a62); } k.lamp(3, 2, .8, 0xff9a3a, 7); } },
  ],
  pass: [
    { R: 16, f: (k, clr, r) => { // ski village: chalets with snow on the roofs and a lit terrace
      for (const [u, v] of [[-9, -4], [6, -2], [-2, 7], [11, 8]]) { house(k, u, v, 6.5, 5, 4, 0x8a5a36, 0x4a3a2e); k.roof(u, v, 6.6, 7.4, 6.4, .5, 0xf4f8fb); } } },
    { R: 30, f: k => { // cable car: gondolas travel along the cable
      for (const u of [-24, -8, 8, 24]) k.cyl(u, 0, 0, .5, 11, 0x6f7880, 6); k.box(0, 0, 11.2, 52, .12, .12, 0x2b3038); k.box(-27, 0, 0, 4, 4, 4, 0x5a6470); k.box(27, 0, 0, 4, 4, 4, 0x5a6470);
      const n = 6, cars = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 2.4, 2.2), new THREE.MeshLambertMaterial({ color: 0xd8232a }), n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
      cars.frustumCulled = false; k.anim(cars, (t, o) => { for (let j = 0; j < n; j++) { const u = ((t*4 + j*52/n) % 52) - 26; p.set(k.wx(u, 0), k.y + 9.2, k.wz(u, 0)); o.setMatrixAt(j, m.compose(p, q, s)); } o.instanceMatrix.needsUpdate = true; }); } },
    { R: 22, f: k => { // stone viaduct with a train that runs back and forth across it
      for (let j = 0; j < 5; j++) { k.box(-16 + j*8, 0, 0, 2.4, 9, 3, 0x9b968e); k.block(-16 + j*8, 0, 1.2, 1.5, 9); } k.box(0, 0, 9, 36, 1.2, 4, 0x8a847c); k.box(0, -1.9, 10.2, 36, .3, .3, 0x6b7480); k.box(0, 1.9, 10.2, 36, .3, .3, 0x6b7480);
      const cars = []; for (let j = 0; j < 3; j++) cars.push([new THREE.BoxGeometry(5, 2.6, 2.4), new THREE.Matrix4().makeTranslation((j - 1)*5.2, 0, 0), [0xd8232a, 0xf2f2f2, 0xd8232a][j]]);
      const train = new THREE.Mesh(CAR.merge(cars), new THREE.MeshLambertMaterial({ vertexColors: true })); train.rotation.order = 'YXZ'; train.rotation.y = k.ry;
      k.anim(train, (t, n) => { const u = 13*Math.sin(t*.35); n.position.set(k.wx(u, 0), k.y + 11.5, k.wz(u, 0)); }); } },
    { R: 34, f: k => { k.cone(-6, 0, 0, 28, 60, 0x6a7480, 7); k.cone(-6, 0, 44, 10.8, 16, 0xf4f8fb, 7); k.cone(14, 6, 0, 22, 44, 0x7d8590, 7); k.cone(14, 6, 33, 8.6, 11, 0xf4f8fb, 7); } },
    { R: 10, f: k => { // summit cafe with flags
      k.box(0, 0, 0, 10, 4, 8, 0x8a5a36); k.roof(0, 0, 4, 11, 9, 1.6, 0x3a3f46); k.box(0, 0, 0, 2.2, 2.2, .2, 0xf4f1ea); k.box(0, 4.4, 0, 6, 1, .15, 0xd8232a);
      for (const [u, v, c] of [[-5, -4, 0xd8232a], [5, -4, 0xf4f1ea], [-5, 4, 0x2b8f4e], [5, 4, 0xf2b41c]]) flag(k, u, v, 0, c); } },
    { R: 24, f: k => { // waterfall with mist, dropping into a pool
      k.ball(0, 6, 14, 11, 0x6a7480, 1.4); k.box(0, 4.5, 0, 3.6, 28, 1, 0x7d8590);
      for (let i = 0; i < 5; i++) k.box(0, 4.2 - i*.05, 2 + i*5.4, 2.6, 5.4, .4, 0xcfe9f5);
      k.cyl(0, 6, 0, 7, .3, 0x4aa8d8, 12); k.cyl(0, 6, 0, 7.6, .1, 0x9aa3ad, 12); for (const h of [4, 9, 14]) k.mist(0, 4, h, 10 + h*.5); k.mist(0, 2, 2, 14); } },
    { R: 16, f: k => { // tunnel portal: stone face, a lighter arch round a dark mouth, lamps and a sign above
      const S0 = 0x9b968e, Lt = 0xd8d0c0, dk = 0x14181d;
      k.block(0, 0, 9, 1.6, 13); k.box(0, 0, 0, 18, 13, 3, S0); k.box(0, 1.56, 0, 11, 8, .1, dk); k.geo(new THREE.TorusGeometry(5.5, 1.1, 6, 14, Math.PI), 0, 1.6, 2.5, Lt);
      k.box(-5.5, 1.6, 0, 2.2, 2.5, 2.2, Lt); k.box(5.5, 1.6, 0, 2.2, 2.5, 2.2, Lt); k.box(0, 0, 13, 20, .8, 3.6, 0x8a847c);
      k.lamp(-3, 1.9, 2.5, 0xffe6a0, 6); k.lamp(3, 1.9, 2.5, 0xffe6a0, 6); k.sign(0, 1.7, 9.6, 7, 1.4, 'TUNNEL 1.4 KM', '#101216', '#ffd23b'); } },
    { R: 10, f: (k, clr, r) => { // goats on the rocks
      for (let i = 0; i < 4; i++) { const u = -4 + i*2.6, v = (i%2)*2 - 1; k.ball(u - 2, v, .3, 1.2, 0x8c8f8a, .6); k.box(u, v, .6, 1.2, .9, .8, 0xf4f1ea); k.box(u + .7, v, 1.3, .5, .6, .5, 0xf4f1ea); } } },
  ],
  city: [
    { R: 10, f: (k, clr, r) => { // tower with a rooftop pool and garden
      k.box(0, 0, 0, 12, 38, 12, 0xbfc4ca); for (let h = 6; h < 38; h += 5) k.box(0, 0, h, 12.2, .2, 12.2, 0x8f969e); k.block(0, 0, 6, 6, 38); k.box(0, 0, 38, 10, .4, 10, 0x3aa3d8);
      k.ball(-3, -3, 39.6, 1.4, 0x4f8a4a, .7); k.ball(3, 2, 39.4, 1.2, 0x5fa05a, .7); k.box(-4, 4, 38.4, 2, .8, 2, 0x8a5a36); } },
    { R: 22, f: k => { // giant video screen on two masts: a moving picture and a scrolling ticker, readable from the road
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 288; const cx = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(36, 20.25), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })); m.position.set(k.wx(0, .8), k.y + 22, k.wz(0, .8)); m.rotation.y = k.ry; let last = -1;
      for (const u of [-14, 14]) k.box(u, 0, 0, 1.2, 22, 1.2, 0x5b6470);
      const ads = ['NOVA CELL', 'VOLT GRID', 'APEX CHARGE'];
      k.anim(m, t => { if (t - last < .2) return; last = t; cx.fillStyle = '#05070a'; cx.fillRect(0, 0, 512, 288);
        for (let x = 0; x < 12; x++) { const h = 20 + (x*37 + Math.floor(t*3)*29) % 80; cx.fillStyle = ['#ff4fa0', '#35e6ff', '#ffd23b', '#7bff6b'][x%4]; cx.fillRect(18 + x*41, 270 - h*1.8, 26, h*1.8); }
        cx.font = '800 56px sans-serif'; cx.textBaseline = 'middle'; cx.textAlign = 'left'; cx.fillStyle = '#ffffff';
        const s = ads[Math.floor(t/8) % ads.length] + '     ', w = cx.measureText(s).width, x0 = 512 - ((t*70) % (w + 512));
        cx.fillText(s, x0, 40); cx.fillText(s, x0 + w, 40); tex.needsUpdate = true; });
    } },
    { R: 10, f: (k, clr, r) => { // giant billboard, made-up ads on both faces
      const t = ['NOVA CELL', 'VOLT GRID', 'APEX CHARGE', 'ORBIT TRANSIT', 'PLAID SODA'][Math.floor(r()*5)];
      k.box(-6, 0, 0, .6, 10, .6, 0x5b6470); k.box(6, 0, 0, .6, 10, .6, 0x5b6470); k.box(0, 0, 10, 14, 6, .6, 0x101216);
      k.sign(0, .35, 10, 13, 5, t, '#101216', '#ff4fa0'); k.sign(0, -.35, 10, 13, 5, t, '#101216', '#ff4fa0', Math.PI); } },
    { R: 22, f: k => { // elevated train on a long viaduct: warm lit windows on both sides, glowing at night, runs back and forth through the city
      k.box(0, 0, 13, 120, 1.2, 1.6, 0xe9ecef); for (let u = -60; u <= 60; u += 15) { k.box(u, 0, 0, 1.2, 13, 1.2, 0x6b7480); k.solid(u, 0, .7, 13); }
      const cars = [], wp = [], wc = [], c = new THREE.Color(0xffd27a);
      for (let j = 0; j < 4; j++) { const cu = (j - 1.5)*6.2; cars.push([new THREE.BoxGeometry(5.6, 3, 2.6), new THREE.Matrix4().makeTranslation(cu, 0, 0), [0xf2f2f2, 0x1f5fbf, 0xf2f2f2, 0xd8232a][j]]);
        for (let w = 0; w < 4; w++) for (const sz of [-1, 1]) { const x2 = cu + (w - 1.5)*1.2; cars.push([new THREE.BoxGeometry(.8, .9, .1), new THREE.Matrix4().makeTranslation(x2, .3, sz*1.31), 0xffd27a]); wp.push(x2, .3, sz*1.36); wc.push(c.r, c.g, c.b); } }
      const train = new THREE.Mesh(CAR.merge(cars), new THREE.MeshLambertMaterial({ vertexColors: true })); train.rotation.order = 'YXZ'; train.rotation.y = k.ry;
      const lp = glowPts(k, wp, wc, 5); if (lp) train.add(lp);
      k.anim(train, (t, n) => { const u = 50*Math.sin(t*.45); n.position.set(k.wx(u, 0), k.y + 14.6, k.wz(u, 0)); }); } },
    { R: 22, f: (k, clr, r) => { // park with a fountain and a lake
      k.cyl(0, 0, 0, 20, .15, 0x6fae5a, 16); k.cyl(-8, -6, 0, 7, .25, 0x3aa3d8, 14); k.cyl(0, 0, .15, 4, .6, 0xb8bec5, 12); k.cyl(0, 0, .6, 3.4, .2, 0x3aa3d8, 12); k.cone(0, 0, .8, .5, 1.8, 0xe9ecef, 6);
      for (const [u, v, h] of [[-8, 6, 2.4], [8, 4, 2.2], [-14, -10, 2], [12, -10, 2.6]]) tree(k, u, v, h/2, [0x3f7a55, 0x4a8860][Math.floor(r()*2)]); k.box(-12, 4, .4, .4, .4, 4, 0x8a5a36); k.box(12, 6, .4, .4, .4, 4, 0x8a5a36); } },
    { R: 40, f: k => { // stadium bowl with coloured tiers and four light masts with beams
      k.box(0, 0, 0, 36, .1, 24, 0x3f9a4a); for (let i = 0; i < 16; i++) { const a = i/16*Math.PI*2, cx = Math.cos(a)*26, cz = Math.sin(a)*18; for (let t = 0; t < 3; t++) k.box(cx*(1 + t*.07), cz*(1 + t*.07), t*2, 8, 2, 2.2, [0xd8232a, 0xf2f2f2, 0x1f5fbf][i%3], -a + HALF_PI); }
      for (const [u, v] of [[-30, -20], [30, -20], [-30, 20], [30, 20]]) { k.cyl(u, v, 0, .6, 28, 0x6b7480, 6); k.box(u, v, 28, 4, 1, 1, 0x2b3038); k.lamp(u, v, 28.6, 0xffffff, 7); k.beam(u, v, 28, 3, 24, [0xfff1d0, 0x35e6ff][(u > 0) + (v > 0) & 1]); } } },
    { R: 10, f: k => { // skyscraper with a passage through its base
      k.box(-5, 0, 0, 4, 8, 14, 0xc9ccd2); k.block(-5, 0, 2, 7, 8); k.box(5, 0, 0, 4, 8, 14, 0xc9ccd2); k.block(5, 0, 2, 7, 8);
      k.box(0, 0, 8, 14, 102, 14, 0xc9ccd2); k.box(0, 0, 60, 14.4, 1, 14.4, 0x4a4f57); k.lamp(0, 0, 4, 0xffe6a0, 6); } },
    { R: 16, f: k => { // tower crane
      k.box(0, 0, 0, 1.5, 40, 1.5, 0xe8b52c); k.solid(0, 0, 1.5, 40); k.box(-8, 0, 40, 26, 1.2, 1.6, 0xe8b52c); k.box(-19, 0, 38, 4, 2.6, 2.4, 0x4a4f57); k.box(9, 0, 40, 4, .6, 1.2, 0x4a4f57); } },
    { R: 8, f: (k, clr, r) => { // street stalls with awnings
      for (const u of [-6, 0, 6]) { k.block(u, 0, 1.5, 1.2, 2.6); k.box(u, 0, 0, 3, 2.6, 2.4, 0x8a5a36); k.box(u, 1.4, 2.6, 3.4, .2, 1.8, [0xd8232a, 0xf2a51c, 0x2b8f4e][Math.floor(r()*3)]); k.lamp(u, 1.8, 1.5, 0xffe6a0, 4); } } },
    { R: 4, f: k => { k.box(0, 0, 0, 4, .2, 2, 0x5b6470); k.box(-1.9, 0, .2, .15, 2.5, 2, 0x9aa3ad); k.box(0, 0, 2.5, 4, .2, 2.4, 0xe8b52c); k.sign(0, 1.1, 2.4, 3, .7, 'BUS 7 HUB', '#101216', '#e8b52c'); } },
    { R: 7, f: (k, clr, r) => { for (const u of [-5.6, 0, 5.6]) { k.box(u, 0, .3, 4.6, .9, 1.9, [0xb5121b, 0x1f4f9c, 0xe9eaec][Math.floor(r()*3)]); k.box(u - .3, 0, 1.2, 2.4, .7, 1.7, 0x2b3a4a); k.block(u, 0, 2.3, 1, 1.2); } } },
    { R: 3, f: k => { k.cyl(0, 0, 0, .12, 4.6, 0x4a4f57, 6); k.box(0, 0, 4.6, .6, 1.6, .5, 0x101216); k.lamp(0, .3, 5.2, 0x35e66b, 5); k.lamp(0, -.3, 4.2, 0xff3b3b, 5); } },
  ],
  coast: [
    { R: 24, sea: true, f: k => { // fishing pier on stilts out over the sea
      const h = Math.max(2.5, SEA + 3 - k.y); k.box(0, 0, h, 8, .8, 40, 0x9a6e44); for (let v = -18; v <= 18; v += 6) { k.box(-3.5, v, 0, .8, h, .8, 0x6b4426); k.box(3.5, v, 0, .8, h, .8, 0x6b4426); } k.lamp(-3.5, 14, h + 1, 0xffe6a0, 4); k.box(0, 16, h + .8, 1, 1.4, 1, 0xd8232a); } },
    { R: 54, ring: .4, f: k => { // Ferris wheel, very big, lit at night
      const g = [], N = 20, Rr = 46; for (let i = 0; i < N; i++) { const a = i/N*Math.PI*2, ring = new THREE.CylinderGeometry(.5, .5, .8, 6); ring.rotateZ(HALF_PI); ring.translate(0, Rr*Math.sin(a), Rr*Math.cos(a)); g.push([ring, null, 0xf2f2f2]);
        const car = new THREE.BoxGeometry(.6, 1.8, 1.8); car.translate(0, Rr*Math.sin(a) - 1.2, Rr*Math.cos(a)); g.push([car, null, [0xd8232a, 0xffd23b, 0x1f5fbf, 0x35e6ff][i%4]]); }
      for (let i = 0; i < 8; i++) { const sp = new THREE.BoxGeometry(.5, Rr*2, .5); sp.rotateX(i*Math.PI/8); g.push([sp, null, 0xf2f2f2]); }
      const hub = new THREE.CylinderGeometry(2.4, 2.4, 2.4, 10); hub.rotateZ(HALF_PI); g.push([hub, null, 0x6b7480]);
      for (const z of [-3.4, 3.4]) { const leg = new THREE.BoxGeometry(1.2, 60, 1.2); leg.translate(0, -30, z); g.push([leg, null, 0x6b7480]); }
      const wheel = new THREE.Mesh(CAR.merge(g), new THREE.MeshLambertMaterial({ vertexColors: true })); wheel.position.set(k.wx(0, 0), k.y + 60, k.wz(0, 0)); wheel.rotation.order = 'YXZ'; wheel.rotation.y = k.ry + HALF_PI; // the rim faces the road
      const rp = [], rc = []; for (let i = 0; i < N; i++) { const a = i/N*Math.PI*2; rp.push(0, Rr*Math.sin(a) - 1.2, Rr*Math.cos(a)); rc.push(1, .85, .45); } const lp = glowPts(k, rp, rc, 6); if (lp) wheel.add(lp); // lit rim at night
      k.anim(wheel, (t, n) => { n.rotation.x = t*.2; }); } },
    { R: 28, sea: true, f: k => { // marina: basin and moored boats
      k.cyl(0, 0, 0, 26, .2, 0x2f8fb8, 18); for (const [u, v, c] of [[-10, -6, 0xf2f2f2], [8, 9, 0xd8232a], [-6, 14, 0x1f5fbf], [12, -12, 0xf2a51c]]) { k.box(u, v, .2, 4.5, .9, 1.8, c); k.box(u - .4, v, 1.1, 2, .8, 1.4, 0xf2f2f2); k.cyl(u + .6, v, 1, .08, 4, 0xc9ccd0, 4); } k.box(0, -14, .3, 20, .3, 2, 0x9a6e44); } },
    { R: 8, f: (k, clr, r) => { // surf shack with boards out front
      k.box(0, 0, 0, 6, 3.4, 5, 0xe9d5a6); k.box(0, 0, 3.4, 6.6, .3, 5.6, 0xd8232a); for (let i = 0; i < 3; i++) k.box(-2.4 + i*2.4, 3, 0, .6, 2, .1, [0x35e6ff, 0xff7fb0, 0xf2a51c][i], .3*i); } },
    { R: 20, f: (k, clr, r) => { // cliff village of coloured houses
      for (let i = 0; i < 7; i++) { const u = -14 + (i%4)*9, v = (i < 4 ? -4 : 6) + r()*2, hh = 3 + r()*3; house(k, u, v, 4.4, 3.6, hh, [0xf2b41c, 0x35b3c9, 0xf26a6a, 0xf2e8c8, 0x9bd16a, 0xe58fc0][Math.floor(r()*6)], 0xb8532a); } } },
    { R: 22, f: k => { // cliff mansion with a terrace pool and railings
      house(k, 0, 0, 14, 10, 6, 0xf2efe6, 0x5a3a2a); k.box(0, -9, 0, 16, .6, 6, 0xd9cfbd); k.box(0, -9, .6, 10, .1, 4.6, 0x3aa3d8); k.box(0, -9, .6, 10.3, .25, .2, 0xf2f2f2); k.box(0, -10, 0, .2, .8, 0, 0xffffff);
      for (let u = -7; u <= 7; u += 1.4) k.box(u, -12, 0, .08, 1.1, .08, 0xf2f2f2); k.box(0, -12, 1, 14.4, .08, .08, 0xf2f2f2); tree(k, -10, -12, 1.2, 0x4f8a4a); tree(k, 10, -12, 1.1, 0x5fa05a); } },
    { R: 9, f: k => { // lighthouse with red and white bands and a lamp
      for (let i = 0; i < 8; i++) k.cyl(0, 0, i*3, 2.6 - i*.09, 3, i%2 ? 0xd8232a : 0xf2f2f2, 12, 2.5 - (i+1)*.09); k.cyl(0, 0, 24, 1.8, 2.4, 0x2b3038, 10); k.cone(0, 0, 26.4, 2.2, 1.8, 0x8b1f1f, 10); k.solid(0, 0, 2.6, 24); k.lamp(0, 0, 25.2, 0xfff1c0, 16); } },
    { R: 60, f: k => { // suspension bridge in the distance
      for (const u of [-40, 40]) { k.box(u, 0, 0, 3, 60, 3, 0xd8232a); k.box(u, 0, 40, 4, 2, 4, 0xd8232a); }
      k.box(0, 0, 12, 80, .9, 6, 0x9b968e); const cable = u => 20 + 40*Math.pow(u/40, 2);
      for (let i = 0; i <= 24; i++) { const u = -40 + i*80/24; k.box(u, 0, 12, .25, cable(u) - 12, .25, 0x2b3038); if (i < 24) { const u2 = u + 80/24; k.box((u + u2)/2, 0, (cable(u) + cable(u2))/2, 80/24, .35, .35, 0x2b3038); } } } },
    { R: 10, f: (k, clr, r) => { // beach umbrellas
      for (let i = 0; i < 6; i++) { const u = -7 + (i%3)*7, v = i < 3 ? -2 : 3; k.cyl(u, v, 0, .1, 2.4, 0xf2f2f2, 4); k.cone(u, v, 2.4, 1.6, .6, [0xd8232a, 0xf2f2f2, 0x35e6ff][i%3], 6); } k.box(0, 0, 0, 2, .3, 4, 0xf2f2f2); } },
  ],
};

// Showroom plaza in the middle of the hub: fountain, glass pavilion on columns, flag poles. Coordinates are world x, z.
const HUB = k => {
  k.cyl(0, 0, 0, 7, .9, 0xc9ccd2, 16); k.cyl(0, 0, .9, 6.2, .2, 0x3aa3d8, 16); k.cyl(0, 0, .9, 1, 2.4, 0xe9ecef, 8); k.solid(0, 0, 7, 1.1); // fountain
  k.box(0, 30, 0, 36, .4, 22, 0xe6e8ea); k.box(0, 40.5, .4, 36, 6.2, .4, 0x9fd3e8); k.box(0, 19.5, .4, 36, 6.2, .4, 0x9fd3e8); k.box(-17.8, 30, .4, .4, 6.2, 22, 0x9fd3e8); k.box(17.8, 30, .4, .4, 6.2, 22, 0x9fd3e8); // glass walls
  k.box(0, 30, 6.6, 38, .9, 24, 0xf4f5f7); for (const u of [-16, -5.5, 5.5, 16]) for (const v of [20, 40]) k.cyl(u, v, .4, .35, 6.2, 0xffffff, 8); // roof on columns
  for (let i = 0; i < 8; i++) { const a = i/8*Math.PI*2, u = Math.sin(a)*44, v = Math.cos(a)*44, c = [0xd8232a, 0xf2b41c, 0x1f5fbf, 0x2b8f4e][i%4]; k.cyl(u, v, 0, .12, 12, 0xc9ccd0, 6); k.box(u + .8, v, 9, 1.6, 1, .05, c, a); }
  for (const [u, v, c] of [[-24, -6, 0xf2f2f2], [24, -6, 0xd8232a]]) { k.box(u, v, 0, 4, 1, 4, 0x6b7480); k.ball(u, v, 2.6, 1.6, c, .8); } // plinths with a display ball
};
function joinPlanes(list) { // Plane geometries with uv, joined without an index
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n*3), N = new Float32Array(n*3), U = new Float32Array(n*2); let o = 0;
  for (const g of list) { const c = g.attributes.position.count; P.set(g.attributes.position.array, o*3); N.set(g.attributes.normal.array, o*3); U.set(g.attributes.uv.array, o*2); o += c; }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N, 3)); G.setAttribute('uv', new THREE.BufferAttribute(U, 2)); return G;
}

// Lowest and highest ground under a footprint of radius R
function ground(T, x, z, R, ring) { let lo = Infinity, hi = -Infinity; for (let j = 0; j < 9; j++) { const a = j/8*Math.PI*2, rr = j ? R*ring : 0, h = T.land(x + Math.cos(a)*rr, z + Math.sin(a)*rr); lo = Math.min(lo, h); hi = Math.max(hi, h); } return [lo, hi]; }
// True if an existing solid (or an earlier sight) stands inside the footprint
function blocked(T, x, z, R) { for (let j = 0; j < 9; j++) { const a = j/8*Math.PI*2, rr = j ? R*.8 : 0, L = T.solidsAt(x + Math.cos(a)*rr, z + Math.sin(a)*rr) || []; for (const b of L) if (Math.hypot(b.x - x, b.z - z) < R + 2 + (b.r || Math.hypot(b.hx, b.hz))) return true; } return false; }

// Builds every set piece of a map. E is the world's build state; X gives the glow texture and whether the lamps show.
function draw(E, X) {
  const T = E.T, def = T.def, kinds = KINDS[def.id];
  if (!kinds && def.id !== 'hub') return null;
  const S = E.S, c0 = S.children.length, out = { G: [], L: [], A: [], B: [], M: [], X, S, T, texts: [], signs: [], spots: [] }, clr = Math.max(def.wall, def.half + 1) + 6, rnd = seeded(T.N*7 + 3), sea = def.theme === 'coast';
  if (def.id === 'hub') HUB(site(0, 0, 0, T.land(0, 0) - .15, out));
  else for (let s = SLOT/2, k = 0; s < T.L; s += SLOT, k++) {
    const kind = kinds[k % kinds.length], side = k % 2 ? 1 : -1, i = Math.round(s/T.ds) % T.N, R = typeof kind.R === 'function' ? kind.R(clr) : kind.R;
    // Try the road-side spot first, then further out, then the other side of the road
    const tries = kind.cross ? [[0, 0, 1]] : [1, 2.5].flatMap(fac => [side, -side].flatMap(sd => [0, 8, 16, 24, 32, 40, 48].map(dd => [sd, dd, fac]))); // gentle slopes first, then steeper ones
    let spot = null;
    for (const [sd, dd, fac] of tries) {
      let x, z, ry;
      if (kind.cross) { x = T.X[i]; z = T.Z[i]; ry = Math.atan2(T.TX[i], T.TZ[i]); } // across the road
      else { const d = sd*(clr + R + 1 + dd); x = T.X[i] + T.TZ[i]*d; z = T.Z[i] - T.TX[i]*d; ry = Math.atan2(-sd*T.TZ[i], sd*T.TX[i]); } // front faces the road
      const [lo, hi] = ground(T, x, z, R, kind.ring || (kind.cross ? .9 : .8));
      if (!kind.cross && hi - lo > Math.max(3, R*.3)*fac) continue; // too steep to sit on
      if (sea && lo < SEA + .5 && !kind.sea) continue; // keep land things out of the sea
      if (blocked(T, x, z, kind.ring ? R*kind.ring : R)) continue;
      spot = { x, z, ry, base: lo - .15 }; break;
    }
    if (spot) {
      const st = site(spot.x, spot.z, spot.ry, spot.base, out); out.spots.push({ x: spot.x, z: spot.z, ry: spot.ry, kind: kinds.indexOf(kind) }); kind.f(st, clr, rnd);
      if (!kind.cross) for (let j = 0; j < 5; j++) st.ball((rnd() - .5)*2*R, -R*(.7 + rnd()*.4), .3, .7 + rnd()*.5, [0x3f8a4a, 0x4f9a52, 0x6b9a3a, 0x2f7046][Math.floor(rnd()*4)], .7); // shrubs behind the piece
    }
    else out.skipped = (out.skipped || 0) + 1;
  }
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  if (out.G.length) { const solid = new THREE.Mesh(E.shade(E.flat(out.G), .55), mat); solid.receiveShadow = E.q > 0; S.add(solid); }
  if (out.signs.length) {
    const N = out.texts.length, cv = document.createElement('canvas'); cv.width = 512; cv.height = 128*N; const cx = cv.getContext('2d');
    out.texts.forEach((t, r) => { cx.fillStyle = t.bg; cx.fillRect(0, r*128, 512, 128); cx.fillStyle = t.fg; cx.font = '800 64px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; const w = cx.measureText(t.text).width; if (w > 480) cx.font = '800 ' + Math.floor(64*480/w) + 'px sans-serif'; cx.fillText(t.text, 256, r*128 + 66); });
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    // Each panel samples its own row of the atlas (canvas row 0 is the top, so v = 1)
    for (const { g, row } of out.signs) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), (N - 1 - row + uv.getY(i))/N); }
    S.add(new THREE.Mesh(joinPlanes(out.signs.map(o => o.g)), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })));
  }
  if (X.lights && out.B.length) { // light shafts, see-through and additive
    const bm = new THREE.Mesh(CAR.merge(out.B), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); S.add(bm);
  }
  if (out.M.length) { // mist: white puffs, always visible
    const g = new THREE.BufferGeometry(), P = []; for (const [x, y, z] of out.M) P.push(x, y, z); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: X.glow, color: X.lights ? 0xb8c8d4 : 0xffffff, size: X.lights ? 6 : 12, transparent: true, blending: X.lights ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false, fog: true, opacity: X.lights ? .22 : .45 })); pts.frustumCulled = false; S.add(pts);
  }
  if (X.lights && out.L.length) { // night lamps: two point clouds, one per size
    const groups = new Map(), c = new THREE.Color();
    for (const [x, y, z, col, size] of out.L) { if (!groups.has(size)) groups.set(size, { p: [], c: [] }); const gr = groups.get(size); gr.p.push(x, y, z); c.setHex(col); gr.c.push(c.r, c.g, c.b); }
    for (const [size, gr] of groups) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(gr.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(gr.c, 3));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: X.glow, vertexColors: true, size, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: .9 })); pts.frustumCulled = false; S.add(pts); }
  }
  let clock = 0;
  // Cost of this map's sights: draw calls and triangles added to the scene
  let calls = 0, triCount = 0; for (const o of S.children.slice(c0)) { if (!o.geometry) continue; calls++; triCount += o.geometry.index ? o.geometry.index.count/3 : o.geometry.attributes.position.count/3; }
  return { first: c0, last: S.children.length, skipped: out.skipped || 0, calls, tris: triCount, spots: out.spots, update(cam, dt) { clock += dt; const cx = cam.position.x, cz = cam.position.z; for (const a of out.A) { const dx = a.x - cx, dz = a.z - cz; if (dx*dx + dz*dz < a.near*a.near) a.f(clock, a.node, cam); } } };
}

return { draw, KINDS, SLOT };
})();
