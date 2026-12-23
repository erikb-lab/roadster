// The player's Roadster: reduced STL panels plus wheels, lights, fans, thruster plumes and cockpit.
// +z is forward, +x is the car's left, units are metres.
const CAR = (() => {
const ZF = 1.359, ZR = -1.359, RW = .325, OFF = .0;
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function unpack(m) {
  const G = new THREE.BufferGeometry(), q = new Int16Array(bytes(m.p).buffer), P = new Float32Array(q.length); for (let i = 0; i < q.length; i++) P[i] = q[i]*.0001;
  G.setAttribute('position', new THREE.BufferAttribute(P, 3)); const n = new Int8Array(bytes(m.n).buffer), N = new Float32Array(n.length); for (let i = 0; i < n.length; i++) N[i] = n[i]/120; G.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  G.setIndex(new THREE.BufferAttribute(m.w === 2 ? new Uint16Array(bytes(m.i).buffer) : new Uint32Array(bytes(m.i).buffer), 1)); let s = 0; m.g.forEach((c, k) => { if (c) G.addGroup(s, c, k); s += c; }); return G;
}
function merge(list) { // [geometry, matrix, colour] to one vertex-coloured geometry
  let nv = 0, ni = 0; for (const [G] of list) { nv += G.attributes.position.count; ni += G.index ? G.index.count : G.attributes.position.count; }
  const P = new Float32Array(nv*3), N = new Float32Array(nv*3), C = new Float32Array(nv*3), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, k = 0; const col = new THREE.Color();
  for (const [G, m, c] of list) { const g = m ? G.clone().applyMatrix4(m) : G, n = g.attributes.position.count; P.set(g.attributes.position.array, v*3); N.set(g.attributes.normal.array, v*3); if (c === null) C.set(g.attributes.color.array, v*3); else { col.set(c === undefined ? 0xffffff : c); for (let i = 0; i < n; i++) col.toArray(C, (v+i)*3); } if (g.index) for (let i = 0; i < g.index.count; i++) I[k++] = g.index.array[i]+v; else for (let i = 0; i < n; i++) I[k++] = i+v; v += n; }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N, 3)); G.setAttribute('color', new THREE.BufferAttribute(C, 3)); G.setIndex(new THREE.BufferAttribute(I, 1)); return G;
}
const mat4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const box = (x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) => [new THREE.BoxGeometry(w, h, d), mat4(x, y, z, rx, ry, rz), c];
let g = null, M = null;
function build() {
  if (g) return; g = {}; for (const k in MESH) g[k] = SKIN.fuse(unpack(MESH[k]));
  const K = 0x15171b, W = 0xe4e4e2, D = 0x2a2d33, inn = [box(0,.60,.85,1.62,.12,.62,K,.12), box(0,.645,.53,1.50,.03,.07,W,.3), box(0,.40,-.05,.22,.20,1.2,D), box(0,.17,-.1,1.6,.04,2.2,K), box(0,.40,1.0,1.44,.46,.04,K)];
  for (const s of [1,-1]) { inn.push(box(s*.36,.28,-.36,.46,.13,.50,W), box(s*.36,.56,-.68,.44,.62,.12,W,-.32), box(s*.36,.60,-.62,.20,.40,.11,D,-.32), box(s*.36,.88,-.79,.24,.15,.09,W,-.2), box(s*.80,.46,0,.08,.30,1.3,D), box(s*.80,.63,.05,.10,.03,1.2,W));
}
  g.inn = merge(inn);
  g.yoke = merge([box(0,-.02,0,.15,.095,.035,0x5a5f69), box(0,-.055,0,.30,.03,.028,0x6d727d), ...[1,-1].map(s => [new THREE.CapsuleGeometry(.019,.12,3,8), mat4(s*.16,.0,0,0,0,s*-.12), 0x6d727d])]);
  // Rear module, after the launch photos: octagonal housing, four nozzles above four ducted turbines in divided bays, sloped lip below
  const C0 = 0x24262b, C1 = 0x1a1c20, C2 = 0x0a0b0d, mod = [], oct = new THREE.Shape(); [[-.49,.505],[.49,.505],[.615,.42],[.615,.165],[.55,.10],[-.55,.10],[-.615,.165],[-.615,.42]].forEach((p, i) => i ? oct.lineTo(...p) : oct.moveTo(...p));
  const inr = new THREE.Path(); [[-.575,.372],[-.575,.19],[-.535,.125],[.535,.125],[.575,.19],[.575,.372]].forEach((p, i) => i ? inr.lineTo(...p) : inr.moveTo(...p)); oct.holes.push(inr);
  mod.push([new THREE.ExtrudeGeometry(oct, { depth: .27, bevelEnabled: true, bevelSize: .010, bevelThickness: .012, bevelSegments: 1 }), mat4(0,0,-2.10), C0]);
  mod.push(box(0,.245,-1.885,1.14,.27,.02,C2), box(0,.378,-1.97,1.14,.012,.18,C1), box(-.566,.245,-1.97,.012,.27,.18,C1), box(.566,.245,-1.97,.012,.27,.18,C1), box(0,.155,-2.02,1.13,.012,.16,C0,-.55));
  for (const x of [-.2825, 0, .2825]) mod.push(box(x,.28,-1.985,.014,.19,.17,C0));
  const duct = new THREE.CylinderGeometry(.088,.078,.13,24,1,true), lip = new THREE.TorusGeometry(.090,.0075,6,28), nz = new THREE.LatheGeometry([[.030,.06],[.034,.02],[.043,0],[.049,.004],[.049,.03]].map(p => new THREE.Vector2(...p)), 22);
  const BX = [-.424,-.1413,.1413,.424], NX = [-.36,-.12,.12,.36]; for (const x of BX) { mod.push([duct, mat4(x,.275,-1.97,-Math.PI/2), C1], [lip, mat4(x,.275,-2.037), 0x3a3e46]); for (let i = 0; i < 3; i++) mod.push([new THREE.BoxGeometry(.007,.08,.02), mat4(x,.275,-1.915).multiply(new THREE.Matrix4().makeRotationZ(i*2.094+.5)).multiply(mat4(0,.04,0)), C0]); }
  for (const x of NX) mod.push([nz, mat4(x,.442,-2.118,Math.PI/2), 0xc9a25a], [new THREE.CircleGeometry(.032,18), mat4(x,.442,-2.09,0,Math.PI), 0x020202]);
  g.mod = merge(mod).applyMatrix4(new THREE.Matrix4().set(1,0,0,0, 0,1,0,0, 0,-.34,1,0, 0,0,0,1)); g.mod.translate(0, 0, .175); { const q = g.mod.attributes.position; let m = 9; for (let i = 0; i < q.count; i++) m = Math.min(m, q.getZ(i)); g.modZ = m; } g.mod.computeVertexNormals();
  // Turbine: eleven swept, twisted blades on a spinner cone
  const f = [[new THREE.ConeGeometry(.026,.06,16), mat4(0,0,-.03,-Math.PI/2), 0x7a808b], [new THREE.CylinderGeometry(.027,.027,.03,16), mat4(0,0,.012,Math.PI/2), 0x2b2e34]];
  for (let i = 0; i < 11; i++) { const P = [], I = []; for (let r = 0; r <= 4; r++) { const t = r/4, R = .024 + t*.056, sw = t*t*.55, w = .30 - t*.10, tw = .020 - t*.009; for (const e of [-1,1]) P.push(Math.cos(sw+e*w*.5)*R, Math.sin(sw+e*w*.5)*R, e*tw); } for (let r = 0; r < 4; r++) { const a = r*2; I.push(a,a+1,a+2,a+1,a+3,a+2); } const B = new THREE.BufferGeometry(); B.setAttribute('position', new THREE.Float32BufferAttribute(P,3)); B.setIndex(I); B.computeVertexNormals(); f.push([B, new THREE.Matrix4().makeRotationZ(i/11*Math.PI*2), 0x4b515c]); }
  // Tail: a clean body-colour panel over the rear, a dark band in it and the light bar. Outline is depth at each distance from the middle
  const O = [[0,-2.104],[.45,-2.102],[.60,-2.097],[.68,-2.084],[.75,-2.040],[.81,-1.955],[.87,-1.830],[.925,-1.680]], oz = x => { x = Math.abs(x); let i = 1; while (i < O.length-1 && x > O[i][0]) i++; const [a, u] = O[i-1], [b, v] = O[i], t = (x-a)/(b-a); return u + (v-u)*t; };
  const loft = (w, rows, n = 56) => { const P = [], I = [], m = rows.length; for (let i = 0; i <= n; i++) { const x = w*(2*i/n - 1); for (const f of rows) { const [y, d] = f(Math.abs(x)); P.push(x, y, oz(x) + d); } if (i) for (let k = 0; k < m-1; k++) { const a = (i-1)*m + k, b = i*m + k; I.push(a, a+1, b, b, a+1, b+1); } } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setIndex(I); G.computeVertexNormals(); return G; };
  const low = x => .652 + .060*Math.min(1, Math.max(0, (x-.38)/.12)) - .10*Math.max(0, (x-.80)/.12)**1.6, end = (x, a, b) => Math.max(0, 1 - Math.max(0, (x-a)/(b-a))**4);
  g.panel = loft(.918, [x => [.872, .20], () => [.878, .02], () => [.868, -.004], () => [.80, -.010], x => [low(x)+.02, -.008], x => [low(x), .02]]);
  g.band = loft(.90, [x => [.796 + .030*end(x,.80,.90), -.014], x => [.796 - .030*end(x,.80,.90), -.014]]);
  g.bar = loft(.885, [x => [.796 + .016*end(x,.80,.885), -.019], x => [.796 - .016*end(x,.80,.885), -.019]]);
  g.core = loft(.86, [x => [.796 + .005*end(x,.76,.86), -.023], x => [.796 - .005*end(x,.76,.86), -.023]]);
  { const half = (a, b, y) => { const P = [], I = []; for (const s of [-1,1]) for (let i = 0; i <= 10; i++) { const x = s*(a + (b-a)*i/10), v = P.length/3; P.push(x, y+.006, oz(x)-.018, x, y-.006, oz(x)-.018); if (i) I.push(v-2,v-1,v, v,v-1,v+1); } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P,3)); G.setIndex(I); G.computeVertexNormals(); return G; }; g.bar2 = half(.56, .86, .738); }
  { const P = [], I = []; [-.60,-.41,-.2,0,.2,.41,.60].forEach((x, i) => { const y = .452 - x*x*.05, z = 2.376 - x*x*.285; P.push(x,y-.006,z, x,y+.006,z); if (i) { const v = i*2; I.push(v-2,v-1,v, v,v-1,v+1); } }); const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P,3)); G.setIndex(I); G.computeVertexNormals(); g.barF = G; }
  g.fan = merge(f); g.blur = new THREE.RingGeometry(.026,.080,28);
  
  // Wheel after the launch photos: six dark twin spokes standing proud of pale aero panels
  const wh = [], TY = 0x141517, PN = 0xc4c7cb, SP = 0x17191d, cyl = (r0, r1, h, x, c, open, seg = 36) => [new THREE.CylinderGeometry(r0, r1, h, seg, 1, open), mat4(x,0,0,0,0,Math.PI/2), c];
  wh.push([new THREE.LatheGeometry([[.258,-.13],[.300,-.142],[.318,-.125],[.325,-.09],[.325,.09],[.318,.125],[.300,.142],[.258,.13]].map(p => new THREE.Vector2(...p)), 40), mat4(0,0,0,0,0,Math.PI/2), TY], cyl(.258,.258,.25,0,0x0c0d0f,true), cyl(.248,.248,.012,.092,PN), cyl(.10,.10,.01,.100,0x9a9ea4));
  wh.push([new THREE.TorusGeometry(.256,.006,6,44), mat4(.128,0,0,0,Math.PI/2), 0x9da1a8]);
  for (let i = 0; i < 6; i++) { const R = new THREE.Matrix4().makeRotationX(i/6*Math.PI*2), sh = new THREE.Shape(); [[-.040,.03],[-.046,.11],[-.030,.256],[-.008,.256],[-.009,.12],[.009,.12],[.008,.256],[.030,.256],[.046,.11],[.040,.03]].forEach((p, j) => j ? sh.lineTo(...p) : sh.moveTo(...p)); const G = new THREE.ExtrudeGeometry(sh, { depth: .022, bevelEnabled: true, bevelSize: .003, bevelThickness: .003, bevelSegments: 1 }); wh.push([G, R.clone().multiply(mat4(.100,0,0,0,Math.PI/2)), SP]); }
  wh.push(cyl(.040,.052,.03,.120,SP,false,18), cyl(.020,.020,.034,.121,0x5b6068,false,14)); g.wheel = merge(wh);
  const L = o => new THREE.MeshLambertMaterial(o), S = o => new THREE.MeshStandardMaterial(o), D2 = THREE.DoubleSide;
  const pc = document.createElement('canvas'); pc.width = 256; pc.height = 128; const k = pc.getContext('2d'); k.fillStyle = '#8b8e94'; k.fillRect(0,0,256,128); k.strokeStyle = '#5d6066'; k.lineWidth = 6; k.strokeRect(8,8,240,112); k.fillStyle = '#53565c'; k.font = '700 74px Oswald, "Arial Narrow", sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText('RDSTR',128,68,200); const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace;
  M = { band: S({ color: 0x050607, roughness: .22, side: D2 }), core: new THREE.MeshBasicMaterial({ color: 0xffb8a8, side: D2, toneMapped: false }), plate: new THREE.MeshLambertMaterial({ map: pt }), glass: S({ color: 0x0d1117, roughness: .04, metalness: .75 }), dark: S({ color: 0x2c2f35, roughness: .30, metalness: .55 }), tyre: L({ color: 0x141517 }), hub: L({ color: 0x26282d }), v: L({ vertexColors: true, side: D2 }), mod: S({ vertexColors: true, side: D2, roughness: .42, metalness: .35 }) };
}
function make(opt = {}) {
  build(); const lo = opt.lo, gh = opt.ghost, root = new THREE.Group(), shell = new THREE.Group(), tilt = new THREE.Group(); tilt.rotation.order = 'YXZ'; root.add(tilt); tilt.add(shell); 
  const Std = o => new THREE.MeshStandardMaterial(o), paint = opt.cockpit ? new THREE.MeshPhysicalMaterial({ color: 0xe9eaec, roughness: .34, metalness: .3, clearcoat: 1, clearcoatRoughness: .05 }) : Std({ color: 0xe9eaec, roughness: .24, metalness: .3 }), paint2 = paint.clone(), wing = SKIN.calm(Std({ color: 0x1c1e22, roughness: .38, metalness: .2 })), rim = Std({ color: 0x8f949c, roughness: .4, metalness: .5 }), head = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), brake = new THREE.MeshBasicMaterial({ color: 0xff1420, side: THREE.DoubleSide }), none = new THREE.MeshBasicMaterial({ visible: false });
  const wmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .25 });
  let glass = M.glass, dark = M.dark, tyre = M.tyre, hub = M.hub; if (gh) { const m = new THREE.MeshBasicMaterial({ color: 0x8fd6ff, transparent: true, opacity: .22, depthWrite: false }); glass = dark = tyre = hub = m; }
  const add = (G, m, p = shell) => { const o = new THREE.Mesh(G, m); p.add(o); return o; };
  const body = add(lo ? g.body_lo : g.body_hi, gh ? [glass,glass,glass] : [SKIN.dress(paint), head, wing]);
  const wheels = []; for (const [z, s] of [[ZF,1],[ZF,-1],[ZR,1],[ZR,-1]]) { const st = new THREE.Group(), sp = new THREE.Group(), w = add(g.wheel, gh ? glass : wmat, sp); st.position.set(s*(z > 0 ? .765 : .815), RW, z); const big = z < 0 ? 1.115 : 1.02; sp.scale.set(z < 0 ? 1.22 : 1.03, big, big); if (s < 0) w.rotation.y = Math.PI; st.add(sp); tilt.add(st); wheels.push({ st, sp, r: RW*big }); }
  const fans = [], jets = {}, inn = new THREE.Group(); let yoke = null, screen = null; inn.visible = false; shell.add(inn);
  if (!gh) {
    paint2.side = THREE.DoubleSide; add(g.panel, paint2); add(g.band, M.band); add(g.bar, brake); add(g.bar2, brake); add(g.core, M.core); add(g.barF, head); if (!lo) { const p = add(new THREE.PlaneGeometry(.30,.15), M.plate); p.position.set(0,.585,-2.135); p.rotation.y = Math.PI; }
    add(g.mod, M.mod); if (!lo) for (const x of [-.424,-.1413,.1413,.424]) { const f = add(g.fan, M.mod); f.position.set(x,.275,-1.883); const b = add(g.blur, new THREE.MeshBasicMaterial({ color: 0x8c96a6, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); b.position.set(x,.275,-1.912); f.blur = b; fans.push(f); }
    // Nozzle groups, drawn by gas.js: position and thrust-gas direction in the car's own frame
    const N = (k, ax, pts, free) => jets[k] = { ax, pts, free, on: false, str: 0, len: free, hit: 0 };
    N('back', [0,-.02,-1], [[-.36,.442,-2.12],[-.12,.442,-2.12],[.12,.442,-2.12],[.36,.442,-2.12]], 7); N('front', [0,-.05,1], [[-.6,.28,2.28],[.6,.28,2.28]], 4.5); N('down', [0,-1,0], [[.82,.24,.80],[-.82,.24,.80],[.80,.26,-.72],[-.80,.26,-.72]], 8); N('left', [-1,0,0], [[-.95,.42,-.1]], 4); N('right', [1,0,0], [[.95,.42,-.1]], 4);
  }
  let cab = null; if (opt.cockpit) { cab = INTERIOR.build(); inn.add(cab.group); yoke = cab.yoke; screen = cab.screen; } if (0) { add(g.inn, M.v, inn); yoke = new THREE.Group(); const y2 = add(g.yoke, M.v, yoke); yoke.position.set(.36,.72,.30); yoke.rotation.x = .3; inn.add(yoke); const cv = document.createElement('canvas'); cv.width = 384; cv.height = 240; const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; screen = { cv, tx, c: cv.getContext('2d') }; const sm = add(new THREE.PlaneGeometry(.36,.225), new THREE.MeshBasicMaterial({ map: tx }), inn); sm.position.set(0,.70,.46); sm.rotation.order = 'YXZ'; sm.rotation.y = Math.PI; sm.rotation.x = -.2; }
  // Light spill, seen only when the lamps are on
  const spill = new THREE.Group(); spill.visible = false; shell.add(spill); let tail = null; if (!gh) { const gm = c => new THREE.MeshBasicMaterial({ map: WORLD.glow(), color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -30 }), pl = (w, h, m, x, y, z, flatten) => { const p = add(new THREE.PlaneGeometry(w, h), m, spill); p.position.set(x,y,z); if (flatten) p.rotation.x = -Math.PI/2; p.renderOrder = 6; return p; }; tail = [gm(0xff1a26), gm(0xff1a26)]; pl(3.6, 1.1, tail[0], 0, .80, -2.25); spill.ground = pl(4.6, 6.5, tail[1], 0, .04, -3.3, 1); const hm = gm(0xe9f2ff); for (const s of [-1,1]) pl(1.5, 1.0, hm, s*.72, .62, 2.12); }
  const paint1 = paint; let t = 0; return { root, spill, tail, shell, tilt, body, wheels, inn, screen, jets, head, brake, fans,
    paint(c, matte) { for (const paint of [paint1, paint2]) { paint.color.set(c); paint.roughness = matte ? .8 : opt.cockpit ? .34 : .24; paint.metalness = matte ? .05 : .3; if (paint.isMeshPhysicalMaterial) paint.clearcoat = matte ? 0 : 1; } }, rims(c) { wmat.color.set(c); },
    light(k) { cab && cab.light(k); }, get cabin() { return cab; }, cockpit(on) { inn.visible = on; for (const o of shell.children) if (o !== inn && (o.isMesh || o.isGroup)) { if (on) { if (o.userData.was === undefined) o.userData.was = o.visible; o.visible = false; } else if (o.userData.was !== undefined) { o.visible = o.userData.was; delete o.userData.was; } } for (const w of wheels) w.st.visible = !on; if (on) return; },
    pose(p, dt = .016) { root.position.set(p.x, p.y, p.z); root.rotation.y = p.yaw; tilt.position.y = p.air ? .45 : 0; for (const w of wheels) w.st.position.y = w.r - tilt.position.y; shell.position.y = -tilt.position.y - (p.squat||0); tilt.rotation.x = -(p.pitch||0); tilt.rotation.z = -(p.roll||0)*-1;
      const c = THREE.MathUtils.clamp; shell.rotation.x = c(-(p.fax||0)*.0014, -.03, .03); shell.rotation.z = c((p.fay||0)*.0020, -.03, .03); wheels[0].st.rotation.y = wheels[1].st.rotation.y = p.delta||0; for (const w of wheels) w.sp.rotation.x = p.wheel||0; if (yoke) yoke.children[0].rotation.z = -(p.steer||0)*1.3;
      if (fans.length) for (const f of fans) { f.rotation.z += (p.fan||0)*dt*46; f.blur.material.opacity = (p.fan||0)*.30; } t += dt; const up = Math.cos(p.roll||0)*Math.cos(p.pitch||0), st = p.air && p.hovering ? (p.steer||0) : 0; // steer: rolling in flight
      for (const k in jets) { const j = jets[k]; j.on = !!(k === 'back' ? p.boosting > 0 : k === 'front' ? p.boosting < 0 : k === 'down' ? p.hovering : k === 'left' ? st > .3 : st < -.3); const want = !j.on ? 0 : k === 'down' && p.liftF !== undefined ? Math.max(.3, Math.min(1, p.liftF*1.35)) : 1; j.str += (want - j.str)*Math.min(1, dt*(j.on ? 22 : 9)); const room = k === 'down' && up > .35 ? ((p.clear ?? 99) + .3)/up : 99; j.hit = room < j.free ? 1 : 0; j.len = Math.max(.3, Math.min(j.free*(.55 + .45*j.str), room)); } } };
}
return { make, merge, mat4, box, build };
})();
