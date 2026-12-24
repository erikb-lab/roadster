// Cockpit: a closed cabin built from code. +z forward, +x the car's left (driver side), metres.
// Lighting is baked into vertex colours, so it needs no lights and one tint sets day or night.
// Draw calls: solid, red glow, yoke with hands, cup, duck, screen, mirror (fixed count, no per-frame lights).
const INTERIOR = (() => {
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const SUEDE = 0x4a4e57, DARK = 0x2c2f36, FLOOR = 0x2e3138, TRIM = 0x666b74, WHITE = 0xe2e1de, GREY = 0xbfc2c6, METAL = 0x8d9198, BRONZE = 0x9a7b4a, BODY = 0xdcdee2, RED = 0xff1c2c, STITCH = 0xc41e2c, GLOVE = 0x5b606a, SLEEVE = 0x4a6583, DUCK = 0xffc83a, BEAK = 0xff7a1a;
// Look and sway offsets, set by the cabin plug-in each frame
const look = { x: 0, y: 0 }, sway = { x: 0, y: 0 };

function bin() {
  const P = [], C = [];
  const L = V(.15, .85, .5).normalize(), n = new THREE.Vector3(), e = new THREE.Vector3(), col = new THREE.Color();
  // a triangle soup; shade comes from the face normal, darkness from depth in the footwell
  function tri(a, b, c, hex, flat) {
    n.subVectors(b, a).cross(e.subVectors(c, a)).normalize();
    const k = flat ? 1 : .64 + .36*Math.abs(n.dot(L));
    for (const p of [a, b, c]) { const ao = flat ? 1 : (.80 + .20*THREE.MathUtils.smoothstep(p.y, .14, .82)) * (1 - .22*THREE.MathUtils.smoothstep(Math.abs(p.x), .62, .88)); col.set(hex).multiplyScalar(k*ao); P.push(p.x, p.y, p.z); C.push(col.r, col.g, col.b); }
  }
  const quad = (a, b, c, d, hex, flat) => { tri(a, b, c, hex, flat); tri(a, c, d, hex, flat); };
  function geo(G, m, hex) {
    const g = G.index ? G.toNonIndexed() : G; if (m) g.applyMatrix4(m);
    const a = g.attributes.position; for (let i = 0; i < a.count; i += 3) tri(V().fromBufferAttribute(a, i), V().fromBufferAttribute(a, i+1), V().fromBufferAttribute(a, i+2), hex);
  }
  const mat = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
  const box = (x, y, z, w, h, d, hex, rx, ry, rz) => geo(new THREE.BoxGeometry(w, h, d), mat(x, y, z, rx, ry, rz), hex);
  // square bar from a to b, w across and h thick
  function beam(a, b, w, h, hex) {
    const d = V().subVectors(b, a), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d.normalize());
    geo(new THREE.BoxGeometry(w, h, len), new THREE.Matrix4().compose(V().addVectors(a, b).multiplyScalar(.5), q, V(1, 1, 1)), hex);
  }
  // 2D outline in (x,y), given depth along z, small bevel
  function slab(pts, depth, bevel, m, hex) {
    const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
    const G = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 6 }); G.translate(0, 0, -depth/2); geo(G, m, hex);
  }
  // a curved surface: rows of x, each a list of (y, z) points, joined as a grid
  function ribbon(rows, hex) {
    const v = p => Array.isArray(p) ? V(...p) : p;
    for (let i = 0; i < rows.length - 1; i++) { const a = rows[i], b = rows[i+1]; for (let j = 0; j < a.length - 1; j++) quad(v(a[j]), v(a[j+1]), v(b[j+1]), v(b[j]), hex); }
  }
  const mesh = mtl => { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); G.computeBoundingSphere(); return new THREE.Mesh(G, mtl); };
  return { tri, quad, geo, box, beam, slab, ribbon, mat, mesh, P };
}

// The windscreen as a quad, from the header down to the dash, for the drops overlay
function glassQuad() { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute([-.62,1.16,.16, .62,1.16,.16, .60,.82,.96, -.62,1.16,.16, .60,.82,.96, -.60,.82,.96], 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute([0,1, 1,1, 1,0, 0,1, 1,0, 0,0], 2)); return G; }
// Canvas textures, drawn once: a 6 mm carbon weave for trim, and a fine fabric grain for everything soft
function surfaceTexture(carbon) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const k = cv.getContext('2d');
  if (!carbon) { k.fillStyle = '#7d8189'; k.fillRect(0, 0, 128, 128); for (let i = 0; i < 2600; i++) { k.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.05)'; k.fillRect(Math.random()*128, Math.random()*128, 1, 1); } const t0 = new THREE.CanvasTexture(cv); t0.wrapS = t0.wrapT = THREE.RepeatWrapping; t0.colorSpace = THREE.SRGBColorSpace; return t0; }
  k.fillStyle = '#8c9098'; k.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) { const a = (x/8 + y/8) % 2; k.fillStyle = a ? '#6e737c' : '#5f646c'; k.fillRect(x, y, 8, 8); k.fillStyle = a ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.14)'; for (let i = 0; i < 8; i += 2) k.fillRect(x, y+i, 8, 1); }
  for (let i = 0; i < 900; i++) { k.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.10)'; k.fillRect(Math.random()*128, Math.random()*128, 1, 1); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

function shell(B, T) {
  const { quad, box, beam, slab, mat, ribbon } = B;
  // closed floor, firewall, rear bulkhead with a small window
  quad(V(-.90,.16,-1.05), V(.90,.16,-1.05), V(.90,.16,1.12), V(-.90,.16,1.12), FLOOR);
  quad(V(-.90,.16,1.10), V(.90,.16,1.10), V(.90,.80,1.10), V(-.90,.80,1.10), FLOOR);
  quad(V(-.90,.16,-1.02), V(.90,.16,-1.02), V(.84,.86,-1.02), V(-.84,.86,-1.02), DARK);
  for (const s of [1,-1]) quad(V(s*.40,.86,-1.02), V(s*.84,.86,-1.02), V(s*.62,1.17,-.90), V(s*.34,1.17,-.90), SUEDE);
  beam(V(-.42,1.155,-.91), V(.42,1.155,-.91), .05, .05, SUEDE); beam(V(-.42,.86,-1.01), V(.42,.86,-1.01), .04, .04, TRIM);
  for (const s of [1,-1]) {
    const x = s*.88;
    // door card: lower wall, ledge at the window line, grey wing-shaped armrest
    quad(V(x,.16,-1.05), V(x,.16,1.10), V(x,.80,1.10), V(x,.80,-1.05), DARK);
    quad(V(x,.80,-1.0), V(x,.80,1.05), V(s*.79,.805,1.0), V(s*.80,.79,-1.0), SUEDE);
    quad(V(s*.80,.79,-1.0), V(s*.79,.805,1.0), V(s*.87,.74,.95), V(s*.87,.74,-1.0), DARK);
    quad(V(s*.865,.57,-.95), V(s*.865,.55,.45), V(s*.865,.73,.82), V(s*.865,.70,-.95), TRIM);
    // armrest: a soft curved pad, red stitching along its top
    ribbon([[[s*.86,.52,-.85],[s*.80,.50,-.80],[s*.78,.49,-.20],[s*.79,.49,.30],[s*.86,.50,.45]], [[s*.86,.545,-.85],[s*.80,.535,-.80],[s*.78,.525,-.20],[s*.79,.525,.30],[s*.86,.535,.45]]], GREY);
    for (let i = 0; i < 9; i++) box(s*.835, .541, -.78 + i*.14, .012, .006, .05, STITCH);
    // speaker grille: a 4 by 3 dark mesh in the door card
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) box(s*.872, .34 + j*.035, .18 + i*.035, .006, .024, .024, 0x0e0f12);
    box(s*.83,.30,-.1, .08,.16,1.3, FLOOR);
    beam(V(s*.868,.805,-.90), V(s*.868,.805,.90), .018, .016, METAL); // window trim
    beam(V(s*.838,.665,-.46), V(s*.838,.665,-.24), .016, .016, METAL); box(s*.838,.642,-.46, .018,.030,.018, METAL); box(s*.838,.642,-.24, .018,.030,.018, METAL); // grab handle
    box(s*.66,.93,.78, .07,.05,.10, DARK); quad(V(s*.625,.905,.735), V(s*.625,.905,.825), V(s*.625,.955,.825), V(s*.625,.955,.735), 0x9aa0a8); // side mirror and its glass
    // A pillar, quarter-light strut, cant rail, rear pillar
    beam(V(s*.86,.80,1.02), V(s*.61,1.175,.16), .065, .055, SUEDE);
    beam(V(s*.80,.80,.70), V(s*.70,1.04,.40), .030, .028, SUEDE);
    beam(V(s*.61,1.175,.18), V(s*.60,1.175,-.55), .075, .05, SUEDE);
    beam(V(s*.60,1.175,-.55), V(s*.80,.82,-1.02), .11, .06, SUEDE);
    // roof: rails around each glass panel
    beam(V(s*.15,1.185,.16), V(s*.15,1.19,-.92), .045, .03, SUEDE);
    beam(V(s*.15,1.185,-.62), V(s*.60,1.175,-.62), .08, .03, SUEDE);
    // sill
    T.box(s*.80,.21,0, .14,.10,2.1, DARK);
  }
  // windscreen header with a padded centre, roof spine, camera fin
  beam(V(-.63,1.175,.15), V(.63,1.175,.15), .10, .05, SUEDE);
  quad(V(-.15,1.20,.14), V(.15,1.20,.14), V(.15,1.20,-.92), V(-.15,1.20,-.92), SUEDE);
  box(0,1.168,-.05, .20,.022,.22, DARK); box(0,1.168,-.34, .24,.022,.26, DARK);
  box(0,1.148,.17, .018,.030,.018, DARK); slab([[-.038,0],[.038,0],[.026,-.018],[-.026,-.018]], .030, .003, mat(0,1.134,.175), DARK);
  // dash: a sculpted top, eight rows so the curve reads, with the red air vent slot
  const dash = [];
  for (let i = 0; i <= 8; i++) { const t = i/8, z = .56 + t*.52, y = .795 + .04*t*t - .06*Math.sin(t*Math.PI)*(1-t); const row = []; for (let j = 0; j <= 8; j++) { const u = j/8, x = -.87 + u*1.74, bow = .03*Math.cos(u*Math.PI - Math.PI/2)*(1 - t*.5); row.push(V(x, y + bow*.4, z)); } dash.push(row); }
  B.ribbon(dash, 0x7a6556);
  for (let i = 0; i < 5; i++) box(-.36 + i*.18, .812, .66, .12, .010, .030, DARK, -.12); // air vent slats
  for (let i = 0; i < 30; i++) box(-.84 + i*.056, .803, .632, .026, .003, .005, STITCH); // seam below the leather
  // the dash front roll drops to the footwell lip
  quad(V(-.87,.735,.53), V(.87,.735,.53), V(.87,.795,.56), V(-.87,.795,.56), 0x4a4e56);
  quad(V(-.87,.722,.53), V(.87,.722,.53), V(.87,.735,.53), V(-.87,.735,.53), METAL);
  quad(V(-.87,.600,.57), V(.87,.600,.57), V(.87,.722,.53), V(-.87,.722,.53), DARK);
  quad(V(-.87,.470,.72), V(.87,.470,.72), V(.87,.600,.57), V(-.87,.600,.57), SUEDE);
  quad(V(-.87,.40,1.10), V(.87,.40,1.10), V(.87,.470,.72), V(-.87,.470,.72), FLOOR);
  for (const s of [1,-1]) quad(V(s*.87,.47,.72), V(s*.87,.82,1.08), V(s*.87,.795,.56), V(s*.87,.60,.57), DARK);
  // red stitch along the dash top edge and a thin vent slot
  for (let i = 0; i < 26; i++) box(-.84 + i*.067, .797, .575, .028, .003, .006, STITCH);
  // steering column
  beam(V(.36,.66,.33), V(.36,.60,.56), .060, .050, DARK);
  // demister slot and binnacle cowl
  box(0,.828,.98, 1.30,.006,.028, DARK); box(.36,.803,.60, .30,.012,.07, DARK, .1);
  // screen stalk and housing
  box(-.055,.63,.55, .09,.12,.07, DARK);
  slab([[-.182,-.116],[.182,-.116],[.182,.116],[-.182,.116]], .018, .006, mat(-.055,.738,.509, .16,-.15,0), 0x0b0c0e);
  // centre tunnel and console: the cup well is at the front, a white armrest behind
  T.box(0,.27,-.25, .20,.22,1.45, DARK);
  slab([[-.085,0],[.085,0],[.070,.050],[-.070,.050]], .50, .012, mat(0,.385,-.55), WHITE);
  box(0,.395,-.02, .14,.02,.30, SUEDE); box(0,.45,.30, .10,.035,.22, DARK, -.45); box(0,.475,.31, .075,.008,.17, METAL, -.45);
  // a small button bank on the console, no logo
  for (let i = 0; i < 4; i++) box(-.035 + (i%2)*.07, .43, .10 + Math.floor(i/2)*.05, .03, .008, .03, 0x2d3036);
  // pedals
  box(.44,.29,.86, .085,.15,.018, METAL, -.45); box(.27,.30,.88, .075,.10,.018, METAL, -.45); box(.57,.27,.90, .06,.12,.018, DARK, -.45);
  // bonnet and front wing peaks, seen through the windscreen
  quad(V(-.52,.775,1.14), V(.52,.775,1.14), V(.44,.46,2.14), V(-.44,.46,2.14), BODY);
  for (const s of [1,-1]) {
    quad(V(s*.52,.775,1.14), V(s*.80,.815,1.28), V(s*.66,.50,2.10), V(s*.44,.46,2.14), 0xc4c7cd);
    quad(V(s*.80,.815,1.28), V(s*.93,.74,1.10), V(s*.88,.42,2.00), V(s*.66,.50,2.10), 0x9da1a9);
    quad(V(s*.52,.775,1.14), V(s*.80,.815,1.28), V(s*.93,.74,1.10), V(s*.85,.80,1.02), 0xb6bac1);
  }
  quad(V(-.85,.80,1.075), V(.85,.80,1.075), V(.52,.775,1.14), V(-.52,.775,1.14), 0x101114); // scuttle
}

function seats(B) {
  const { box, slab, mat, beam } = B;
  for (const s of [1,-1]) box(s*.40,.166,.55, .46,.008,.62, 0x33363d);
  for (const s of [1,-1]) {
    const x = s*.40, side = new THREE.Matrix4().makeRotationY(Math.PI/2);
    // cushion and back are side profiles extruded across the seat
    const prof = (pts, w, hex, dx = 0) => slab(pts, w, .022, new THREE.Matrix4().makeTranslation(x + dx, 0, 0).multiply(side), hex); // profile x is -z
    prof([[.62,.23],[.10,.22],[.12,.31],[.30,.29],[.60,.31]], .34, WHITE);
    prof([[.62,.24],[.80,.82],[.88,.83],[.76,.22]], .34, WHITE);
    // side bolsters in grey alcantara, stitched in red
    for (const t of [1,-1]) { prof([[.60,.24],[.12,.23],[.12,.36],[.58,.39]], .050, GREY, t*.205); prof([[.60,.30],[.74,.86],[.86,.84],[.74,.24]], .055, WHITE, t*.20); }
    slab([[-.11,0],[.11,0],[.085,.19],[-.085,.19]], .075, .025, mat(x,.87,-.855, -.20), WHITE);
    box(x,.835,-.79, .15,.055,.02, DARK, -.26);
    for (let i = 0; i < 8; i++) box(x - .056 + i*.016,.835,-.777, .010,.016,.004, 0xd81828, -.26); // lettering, as dashes
    box(x,.20,-.36, .40,.07,.44, DARK);
    // red three-point belt: from the shoulder over the chest to the buckle at the side
    beam(V(x + s*.02, .84, -.74), V(x - s*.06, .34, -.46), .048, .012, RED);
    beam(V(x - s*.06, .34, -.46), V(x + s*.20, .25, -.30), .048, .012, RED);
    box(x + s*.19, .22, -.30, .05, .05, .03, 0x2a2c31);
  }
}

// Red strips with a soft falloff, drawn additively so they read by day and glow at night
function glow(B) {
  const { quad, tri } = B;
  const line = (pts, h, fall) => { for (let i = 0; i < pts.length-1; i++) { const [a, b] = [pts[i], pts[i+1]], up = V(0, h, 0); quad(a, b, V().addVectors(b, up), V().addVectors(a, up), RED, true);
    if (fall) { const c = V().addVectors(a, V(0, -fall, 0)), d = V().addVectors(b, V(0, -fall, 0)); shade(a, b, d, c); } } };
  const col = new THREE.Color(RED).multiplyScalar(.16);
  const P = B.P, fade = [];
  function shade(a, b, d, c) { const at = P.length/3; tri(a, b, d, 0x000000, true); tri(a, d, c, 0x000000, true); fade.push(at, at+1, at+3); }
  for (const s of [1,-1]) {
    const x = s*.855; line([V(x,.615,-.95), V(x,.600,.40), V(x,.655,.62), V(x,.720,.80)], .004, .045);
    if (s < 0) line([V(-.855,.716,.522), V(-.26,.716,.522)], .0025, .014); else line([V(.855,.716,.522), V(.56,.716,.522)], .0025, .014);
  }
  // a second, wider glow along the dash lip
  line([V(-.80,.725,.535), V(.80,.725,.535)], .010, .030);
  return () => { const m = B.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })), c = m.geometry.attributes.color; for (const i of fade) c.setXYZ(i, col.r, col.g, col.b); return m; };
}

// Squared yoke with leather grips and stitching, bronze paddles, and two gloved hands that turn with it
function yoke(B) {
  const { slab, box, mat, beam } = B, RIM = 0x646975, z = -.012;
  const bar = (x0, y0, x1, y1, w, hex, d = .022) => beam(V(x0, y0, 0), V(x1, y1, 0), w, d, hex);
  for (const s of [1,-1]) {
    bar(s*.176,.070, s*.186,-.055, .030, RIM);            // side
    bar(s*.186,-.055, s*.140,-.085, .030, RIM);           // lower corner
    bar(s*.182,.072, s*.118,.076, .022, RIM);             // horn
    bar(s*.050,.012, s*.180,.022, .020, 0x4a4e57, .014);  // spoke
    beam(V(s*.180,.060,z-.006), V(s*.188,-.048,z-.006), .030, .014, GLOVE); // leather grip
    beam(V(s*.180,.058,z-.016), V(s*.188,-.046,z-.016), .004, .004, STITCH); // grip stitching
    box(s*.112,.040,.026, .040,.048,.008, BRONZE);
    box(s*.092,.012,z-.004, .020,.016,.006, METAL);
    // hand: palm and thumb on the grip, a forearm back toward the driver
    box(s*.192,-.002,z-.030, .050,.046,.030, GLOVE);
    box(s*.170,.024,z-.030, .024,.020,.028, GLOVE);
    beam(V(s*.200,.000,z-.040), V(s*.252,-.028,z-.400), .056, .040, SLEEVE); // narrower forearm
    beam(V(s*.236,-.014,z-.230), V(s*.246,-.022,z-.236), .062, .046, 0x2e4663); // sleeve fold
    box(s*.196,.000,z-.050, .044,.034,.044, 0x2b2d33); // cuff at the wrist
    for (let i = 0; i < 4; i++) box(s*.196, .030 - i*.017, z-.036, .026, .012, .020, GLOVE); // four fingers over the front of the grip
    box(s*.168, .046, z-.030, .034, .012, .022, GLOVE); // thumb over the top
  }
  bar(-.142,-.085, .142,-.085, .026, RIM); beam(V(-.140,-.085,z-.004), V(.140,-.085,z-.004), .006, .004, METAL);
  bar(0,-.035, 0,-.085, .030, 0x4a4e57, .014);
  slab([[-.062,.036],[.062,.036],[.052,-.030],[0,-.048],[-.052,-.030]], .034, .006, mat(0,-.002,-.002), 0x3a3e46);
  box(0,.002,-.027, .034,.005,.004, METAL);
}

function build() {
  const group = new THREE.Group();
  const A = bin(), T = bin(); shell(A, T); seats(A);
  // two textured solids: fabric and leather for the soft parts, carbon weave (10 per metre) on the trim
  const planar = (Bn, k) => { const uv = new Float32Array(Bn.P.length/3*2); for (let i = 0; i < Bn.P.length/3; i++) { uv[2*i] = Bn.P[3*i]*k; uv[2*i+1] = (Bn.P[3*i+1] + Bn.P[3*i+2])*k; } return new THREE.Float32BufferAttribute(uv, 2); };
  const solid = A.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, map: surfaceTexture(false) })); solid.geometry.setAttribute('uv', planar(A, 40)); group.add(solid);
  const trim = T.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, map: surfaceTexture(true) })); trim.geometry.setAttribute('uv', planar(T, 10)); group.add(trim);
  const E = bin(), lamps = glow(E)(); group.add(lamps);

  // yoke and hands: one mesh, so the hands turn with the wheel
  const Y = bin(); yoke(Y);
  const wheel = Y.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })), col = new THREE.Group(); col.add(wheel); col.position.set(.36,.708,.29); col.scale.setScalar(.90); col.rotation.x = .28; group.add(col);

  // cup in the holder, duck on the dash
  const cupBin = bin(), cupGeo = new THREE.CylinderGeometry(.034, .027, .085, 12), lid = new THREE.CylinderGeometry(.031, .031, .006, 12);
  cupGeo.translate(0, .0425, 0); lid.translate(0, .085, 0); cupBin.geo(cupGeo, null, 0xf1f0ec); cupBin.geo(lid, null, 0x2a2b2f);
  const cupMesh = cupBin.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const cup = new THREE.Group(); cup.add(cupMesh); cup.position.set(0, .472, .30); group.add(cup);
  const D = bin(), sph = (r, sx, sy, sz, x, y, z, hex) => { const g = new THREE.SphereGeometry(r, 14, 10); g.scale(sx, sy, sz); g.translate(x, y, z); D.geo(g, null, hex); };
  sph(.042, 1.25, .8, 1, 0, .036, 0, DUCK); sph(.028, 1, 1, 1, 0, .078, .030, DUCK); sph(.014, 1, .9, 1.1, 0, .054, -.050, DUCK); sph(.004, 1, 1, 1, -.011, .088, .052, 0x111111); sph(.004, 1, 1, 1, .011, .088, .052, 0x111111);
  const beak = new THREE.ConeGeometry(.011, .03, 10); beak.rotateX(Math.PI/2); beak.translate(0, .070, .064); D.geo(beak, null, BEAK);
  const duck = new THREE.Group(); duck.add(D.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }))); duck.position.set(-.52, .808, .74); duck.rotation.y = .3; group.add(duck);

  // the screen, angled to the driver
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 320; const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(.350,.219), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false })); sm.position.set(-.055,.738,.492); sm.rotation.order = 'YXZ'; sm.rotation.y = Math.PI - .15; sm.rotation.x = -.16; group.add(sm);

  // interior mirror: a cheap rear view, 160 by 48, drawn every third frame on medium and up
  const rt = new THREE.WebGLRenderTarget(160, 48, { depthBuffer: true });
  rt.texture.repeat.x = -1; rt.texture.offset.x = 1; // a mirror shows the right side on the right
  const mirrorMat = new THREE.MeshBasicMaterial({ map: rt.texture, toneMapped: false }), dark = new THREE.MeshBasicMaterial({ color: 0x07080a });
  const rounded = (w, h, r) => { const x = w/2, y = h/2, s = new THREE.Shape(); s.moveTo(-x+r, -y); s.lineTo(x-r, -y); s.quadraticCurveTo(x, -y, x, -y+r); s.lineTo(x, y-r); s.quadraticCurveTo(x, y, x-r, y); s.lineTo(-x+r, y); s.quadraticCurveTo(-x, y, -x, y-r); s.lineTo(-x, -y+r); s.quadraticCurveTo(-x, -y, -x+r, -y); return new THREE.ShapeGeometry(s, 8); };
  const mirrorX = -.10, mirrorZ = .09;
  const mirror = new THREE.Mesh(rounded(.18, .05, .018), mirrorMat); mirror.position.set(mirrorX, 1.135, mirrorZ - .002); mirror.rotation.y = Math.PI; group.add(mirror);
  const mframe = new THREE.Mesh(rounded(.19, .06, .024), new THREE.MeshBasicMaterial({ color: 0x0b0c0e })); mframe.position.set(mirrorX, 1.135, mirrorZ); mframe.rotation.y = Math.PI; group.add(mframe);
  const rear = new THREE.PerspectiveCamera(42, 160/48, .1, 300); rear.position.set(mirrorX, 1.135, mirrorZ - .01); group.add(rear);

  // tinted glass: roof panels, side windows, a shade band at the top of the windscreen
  const P = [], q = (a, b, c, d) => P.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (const s of [1,-1]) { q([s*.16,1.19,.13],[s*.60,1.178,.13],[s*.60,1.178,-.60],[s*.16,1.19,-.60]); q([s*.875,.80,-.9],[s*.875,.80,.98],[s*.615,1.17,.16],[s*.61,1.17,-.55]); }
  q([-.62,1.155,.17],[.62,1.155,.17],[.66,1.11,.27],[-.66,1.11,.27]);
  // a faint reflection of the dash on the glass: brighter at the top, fading to nothing at the dash
  const RF = new THREE.BufferGeometry(), RP = [], RC = [];
  const gr = (x0, x1, yT, yB, z, a) => { RP.push(x0, yB, z, x1, yB, z, x1, yT, z, x0, yB, z, x1, yT, z, x0, yT, z); for (const c of [0, 0, a, 0, a, a]) RC.push(c, c, c); };
  gr(-.6, .6, 1.14, .80, .18, .12);
  RF.setAttribute('position', new THREE.Float32BufferAttribute(RP, 3)); RF.setAttribute('color', new THREE.Float32BufferAttribute(RC, 3));
  group.add(new THREE.Mesh(RF, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  group.add(new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ color: 0x2a1e12, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false })));
  // cup slides in its holder, duck wobbles and bobs; both respond to the car's acceleration
  function anim(dt, lat, long, time) {
    const k = 1 - Math.exp(-dt*9), tx2 = THREE.MathUtils.clamp(-lat*.010, -.014, .014), tz = THREE.MathUtils.clamp(-long*.0008, -.010, .010);
    cup.position.x += (tx2 - (cup.position.x)) * k; cup.position.z += (.30 + tz - cup.position.z) * k;
    duck.rotation.z = Math.sin(time*2.3)*.06 + THREE.MathUtils.clamp(lat*.002, -.12, .12); duck.position.y = .808 + Math.sin(time*3.1)*.0015;
  }
  // mirror pass: quality 0 keeps dark glass; 1 and up draw the rear view every third frame
  let frameNo = 0;
  function mirrorPass(R, scene, q) {
    if (q < 1) { mirror.material = dark; return; }
    mirror.material = mirrorMat;
    if (frameNo++ % 3) return;
    const was = group.visible, cur = R.getRenderTarget(); group.visible = false; mirror.visible = false;
    R.setRenderTarget(rt); R.render(scene, rear); R.setRenderTarget(cur); group.visible = was; mirror.visible = true;
  }
  // windscreen: rain drops that run up the glass (scrolled), two wipers, a sun glare and a dash halo at night
  const fxTex = (draw, w, h) => { const cv2 = document.createElement('canvas'); cv2.width = w; cv2.height = h; draw(cv2.getContext('2d'), w, h); const t2 = new THREE.CanvasTexture(cv2); t2.colorSpace = THREE.SRGBColorSpace; return t2; };
  const dropTex = fxTex((k, w, h) => { k.clearRect(0, 0, w, h); for (let i = 0; i < 90; i++) { const x = Math.random()*w, y = Math.random()*h, r = 1.5 + Math.random()*2.5, g = k.createLinearGradient(x, y, x, y + 14 + r*4); g.addColorStop(0, 'rgba(230,240,255,.0)'); g.addColorStop(1, 'rgba(230,240,255,.35)'); k.fillStyle = g; k.fillRect(x - r*.5, y, r, 14 + r*4); k.beginPath(); k.arc(x, y, r, 0, 7); k.fillStyle = 'rgba(235,245,255,.55)'; k.fill(); } }, 256, 256);
  const drops = new THREE.Mesh(glassQuad(), new THREE.MeshBasicMaterial({ map: dropTex, transparent: true, depthWrite: false, opacity: 0, color: 0xffffff }));
  drops.renderOrder = 2; group.add(drops);
  const wipers = [-1, 1].map(s => { const w = new THREE.Group(), arm = new THREE.Mesh(new THREE.BoxGeometry(.012, .50, .012), new THREE.MeshBasicMaterial({ color: 0x0b0c0e })); arm.position.y = .25; w.add(arm); const X = V(1,0,0), Yg = V(0,.39,-.92), Zn = V(0,.92,.39); w.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Yg, Zn)); w.position.set(s*.30, .83, .97).addScaledVector(Zn, .008); w.visible = false; group.add(w); return w; });
  const glare = new THREE.Mesh(new THREE.PlaneGeometry(.55, .40), new THREE.MeshBasicMaterial({ map: fxTex((k, w, h) => { const g = k.createRadialGradient(w/2, h/2, 0, w/2, h/2, w/2); g.addColorStop(0, 'rgba(255,236,200,.55)'); g.addColorStop(.4, 'rgba(255,220,170,.12)'); g.addColorStop(1, 'rgba(255,220,170,0)'); k.fillStyle = g; k.fillRect(0, 0, w, h); }, 128, 128), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  glare.position.set(.15, 1.02, .16); glare.rotation.y = Math.PI; glare.renderOrder = 3; group.add(glare);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.9, .10), new THREE.MeshBasicMaterial({ map: fxTex((k, w, h) => { const g = k.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,28,44,0)'); g.addColorStop(.5, 'rgba(255,28,44,.55)'); g.addColorStop(1, 'rgba(255,28,44,0)'); k.fillStyle = g; k.fillRect(0, 0, w, h); }, 8, 64), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  halo.position.set(0, .735, .55); halo.rotation.x = -.42; group.add(halo);
  // rain: drops scroll up the glass with road speed; wipers sweep at a steady rate
  const fx = { rain: false, night: false, scroll: 0, wipe: 0 };
  function effects(dt, on, night, speed) {
    fx.rain = on; fx.night = night;
    drops.material.opacity = on ? .9 : 0; for (const w of wipers) w.visible = on;
    glare.material.opacity = !night ? .35 : 0; halo.material.opacity = night ? .9 : 0;
    if (on) { fx.scroll = (fx.scroll + dt * (.5 + speed*.012)) % 1; dropTex.offset.y = fx.scroll; fx.wipe += dt * 1.8; const a = Math.sin(fx.wipe) * .75; wipers[0].rotation.z = a; wipers[1].rotation.z = a; }
  }
  window.INTSTAT = () => { let tris = 0, draws = 0; group.traverse(o => { if (o.isMesh) { draws++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count)/3; } }); return { tris, draws }; };
  const dcv = document.createElement('canvas'); dcv.width = 256; dcv.height = 128; const dtx = new THREE.CanvasTexture(dcv); dtx.colorSpace = THREE.SRGBColorSpace;
  const dials = new THREE.Mesh(new THREE.PlaneGeometry(.17,.085), new THREE.MeshBasicMaterial({ map: dtx, toneMapped: false })); dials.position.set(.36,.845,.50); dials.rotation.order = 'YXZ'; dials.rotation.y = Math.PI - .15; dials.rotation.x = -.16; dials.visible = false; group.add(dials);
  // classic Roadster: a three-spoke wheel in place of the squared yoke
  const Wb = bin(), rim = new THREE.TorusGeometry(.16, .014, 6, 28); Wb.geo(rim, null, 0x2a2c31);
  for (const a of [Math.PI/2, Math.PI/2 + 2.094, Math.PI/2 - 2.094]) Wb.geo(new THREE.BoxGeometry(.30, .016, .016).translate(.15, 0, 0).rotateZ(a - 0), null, 0x3a3d45);
  Wb.geo(new THREE.CylinderGeometry(.03, .03, .03, 10).rotateX(Math.PI/2), null, 0x9aa0a8);
  const spokes = Wb.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); spokes.visible = false; col.add(spokes);
  return { group, yoke: col, spokes, dials, resize(n) { cv.width = n; cv.height = n * 5 / 8; }, setR1(on) { wheel.visible = !on; spokes.visible = on; dials.visible = on; }, screen: { cv, tx, c: cv.getContext('2d'), dcv, dtx, dc: dcv.getContext('2d') }, light(k) { solid.material.color.setScalar(k); }, anim, mirrorPass, effects };
}

// Two round dials for speed and power, with needles. Drawn on the dial plane for the classic Roadster
function paintDials(k, tex, d) {
  const dial = (cx, max, val, label, col) => {
    k.fillStyle = '#050506'; k.beginPath(); k.arc(cx, 64, 60, 0, 7); k.fill();
    k.strokeStyle = '#2a2b30'; k.lineWidth = 3; k.beginPath(); k.arc(cx, 64, 56, 0, 7); k.stroke();
    for (let i = 0; i <= 10; i++) { const a = Math.PI*.75 + i/10*Math.PI*1.5, r0 = i % 5 ? 46 : 40; k.strokeStyle = i/10 > val/max ? '#55575e' : col; k.lineWidth = i % 5 ? 1.5 : 3; k.beginPath(); k.moveTo(cx + Math.cos(a)*r0, 64 + Math.sin(a)*r0); k.lineTo(cx + Math.cos(a)*56, 64 + Math.sin(a)*56); k.stroke(); }
    const a = Math.PI*.75 + Math.min(1, val/max)*Math.PI*1.5; k.strokeStyle = col; k.lineWidth = 3; k.beginPath(); k.moveTo(cx, 64); k.lineTo(cx + Math.cos(a)*44, 64 + Math.sin(a)*44); k.stroke();
    k.fillStyle = '#fff'; k.font = '700 22px "Segoe UI",Roboto,sans-serif'; k.textAlign = 'center'; k.fillText(String(Math.round(val)), cx, 78); k.font = '600 11px "Segoe UI",Roboto,sans-serif'; k.fillStyle = '#aaa'; k.fillText(label, cx, 98); k.textAlign = 'left';
  };
  k.setTransform(1, 0, 0, 1, 0, 0); k.clearRect(0, 0, 256, 128); k.fillStyle = '#050506'; k.fillRect(0, 0, 256, 128);
  dial(64, 200, d.speed, d.unit, '#e8111c'); dial(192, 100, d.thrust ? d.tank*100 : 0, 'POWER %', '#ff4650');
  tex.needsUpdate = true;
}

// Screen pages. Events switch the page by themselves and hold for a few seconds.
const HOLD = 3.5;
function pick(s, d) {
  const want = d.thrust && d.tank <= 0 ? 'panic' : d.hover ? 'hover' : d.launch ? 'launch' : d.fsd ? 'fsd' : 'drive';
  if (want !== s.want) { s.want = want; s.until = d.time + HOLD; }
  if (want === 'panic') return want;
  return s.until > d.time ? want : 'drive';
}

// d: speed, unit, tank (0..1), litres (of this trim's tanks), soc, map canvas, fan, fsd, thrust, hover, hgt, vh, launch, time in seconds
function draw(s, d) {
  if (s.dc) paintDials(s.dc, s.dtx, d);
  const k = s.c, F = '"Segoe UI",Roboto,sans-serif', t = (str, x, y, size, col = '#fff', w = 600, al = 'left') => { k.fillStyle = col; k.textAlign = al; k.font = `${w} ${size}px ${F}`; k.fillText(str, x, y); };
  const bar = (x, y, wd, f, col) => { k.fillStyle = '#26272b'; k.fillRect(x, y, wd, 10); k.fillStyle = col; k.fillRect(x, y, wd*Math.max(0, Math.min(1, f)), 10); };
  const page = pick(s, d), low = d.thrust && d.tank < .15, blink = (d.time*3|0) % 2, litres = d.thrust ? Math.round(d.tank*d.litres) + ' L' : 'none';
  k.setTransform(s.cv.width/512, 0, 0, s.cv.height/320, 0, 0); k.fillStyle = '#050506'; k.fillRect(0,0,512,320); k.fillStyle = '#e8111c'; k.fillRect(0,0,512,4);
  if (page === 'drive') {
    t(d.fsd ? 'FSD' : 'DRIVE', 20, 34, 22, d.fsd ? '#4aa8ff' : '#e8111c', 700); t(d.fan ? 'FANS ON' : 'fans off', 240, 34, 18, d.fan ? '#ff5560' : '#777', 600, 'right');
    t(String(d.speed), 16, 138, 112, '#fff', 650); t(d.unit, 22, 164, 22, '#aaa');
    t('THRUSTER GAS', 20, 204, 17, low ? '#ffb020' : '#aaa'); t(litres, 240, 204, 22, '#fff', 700, 'right'); bar(20, 212, 220, d.thrust ? d.tank : 0, low ? '#ffb020' : '#e8111c');
    t('BATTERY', 20, 252, 17, '#aaa'); t(Math.round(d.soc*100) + ' %', 240, 252, 22, '#fff', 700, 'right'); bar(20, 260, 220, d.soc, '#e8e8ea');
    k.fillStyle = '#101114'; k.fillRect(262, 14, 236, 262); if (d.map) k.drawImage(d.map, 266, 31, 228, 228);
    if (low && blink) { k.fillStyle = '#ffb020'; k.fillRect(262, 234, 236, 42); t(d.tank <= 0 ? 'OUT OF GAS' : 'LOW GAS', 380, 263, 24, '#000', 800, 'center'); }
  } else if (page === 'hover') {
    t('HOVER HOLD', 20, 34, 22, '#e8111c', 700); t(d.hgt.toFixed(d.hgt < 10 ? 1 : 0), 16, 150, 110, '#fff', 650); t('m up', 22, 184, 22, '#aaa');
    t(d.vh > .4 ? 'climbing' : d.vh < -.4 ? 'sinking' : 'level', 20, 226, 24, '#fff', 600); t(Math.abs(d.vh).toFixed(1) + ' m/s', 240, 226, 24, '#fff', 600, 'right');
    t('THRUSTER GAS', 20, 272, 17, '#aaa'); t(litres, 240, 272, 22, '#fff', 700, 'right'); bar(20, 282, 220, d.thrust ? d.tank : 0, '#e8111c');
    k.fillStyle = '#101114'; k.fillRect(262, 14, 236, 262); if (d.map) k.drawImage(d.map, 266, 31, 228, 228);
  } else if (page === 'launch') {
    t('LAUNCH READY', 20, 34, 22, '#e8111c', 700); t(String(d.speed), 16, 200, 150, '#fff', 650); t(d.unit, 24, 240, 26, '#aaa');
    t('THRUSTER GAS', 20, 290, 17, '#aaa'); t(litres, 500, 290, 22, '#fff', 700, 'right');
  } else if (page === 'fsd') {
    t('FSD PATH', 20, 34, 22, '#4aa8ff', 700); t(d.speed + ' ' + d.unit, 492, 34, 22, '#fff', 700, 'right');
    k.fillStyle = '#101114'; k.fillRect(106, 46, 300, 262); if (d.map) k.drawImage(d.map, 110, 50, 292, 254);
  } else { // panic: thrusters empty, the car coasts down
    const on = blink ? '#ff4650' : '#fff';
    t("DON'T PANIC", 256, 130, 66, on, 800, 'center'); t('Thruster gas is empty', 256, 178, 24, '#ddd', 600, 'center');
    t('Coast down and land', 256, 212, 22, '#aaa', 600, 'center'); t(d.speed + ' ' + d.unit, 256, 270, 30, '#fff', 700, 'center');
  }
  k.textAlign = 'left'; s.tx.needsUpdate = true;
}

// Look and sway: the camera turns by look and moves by sway after the game has placed it
function aim(cam, dt) {
  cam.rotateY(look.x); cam.rotateX(look.y); cam.translateX(sway.x); cam.translateY(sway.y);
}
return { build, draw, aim, look, sway, r1: false };
})();
