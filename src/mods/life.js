/* Life: ambient traffic on the city, coast, pass and island roads in free drive, and a police chase on O.
   Traffic and police are road-locked cosmetic cars kept out of G.cars. Only their hits touch the player's car. */
const LIFE = (() => {
  let g = null, T = null, W = null;
  const ROADS = ['city', 'coast', 'pass', 'island'], COUNT = [18, 32, 48, 64], CAP = 64, COPS = 14, LMAX = 40, PMAX = 240, SPIKES = 128;
  const rnd = (a, b) => a + Math.random()*(b - a), clampN = (v, a, b) => v < a ? a : v > b ? b : v;
  const smooth01 = (a, b, v) => { const t = clampN((v - a)/(b - a), 0, 1); return t*t*(3 - 2*t); };
  const pickW = ws => { let r = Math.random()*ws.reduce((a, b) => a + b, 0); for (let i = 0; i < ws.length; i++) if ((r -= ws[i]) < 0) return i; return 0; };
  const pick = a => a[(Math.random()*a.length)|0];
  const PALETTE = [0xe0b020, 0x1f7ae0, 0xd8303a, 0x2fbf71, 0xf0f0f0, 0x9a4fd0, 0xff7a20, 0x2a2f3a, 0x58c4dc, 0xffb3d1];
  const TRIM = 0x1b1f26, GLASS = 0x1a2633, RUBBER = 0x15171b, RIM = 0xb9c0ca, PLATE = 0xf1efe6, RED = 0xff1f2a, HEAD = 0xfff6dc, BLUE = 0x1d4fc6, DUCK = 0xffd21f, BEAK = 0xff8a1c, HELI = 0x1d2633, SPIKE = 0x3a3d44;
  const NIGHT = { value: 0 }, colA = new THREE.Color(), BUMP = ['Oi!', 'My bumper!', 'Watch it, mate.', 'Who taught you to drive?', 'That is a rental!', 'I was here first.'], NEAR = ['Two inches, mate!', 'Blimey!', 'Did you see that?'];

  /* Geometry. Body parts are white vertex colour and take the car's paint in the shader (aBody = 1).
     Lamps glow at night (aGlow = 1). Everything else keeps its own colour. Each car stays under 900 triangles. */
  const P = (geo, x, y, z, col, body = 0, glow = 0, rz = 0) => { if (rz) geo.rotateZ(rz); geo.translate(x, y, z); return { geo, col, body, glow }; };
  const box = (w, h, d, x, y, z, col, body = 0, glow = 0) => P(new THREE.BoxGeometry(w, h, d), x, y, z, col, body, glow);
  const wheel = (x, z, r) => [P(new THREE.CylinderGeometry(r, r, .26, 8), x, r, z, RUBBER, 0, 0, Math.PI/2), P(new THREE.CylinderGeometry(r*.55, r*.55, .27, 6), x, r, z, RIM, 0, 0, Math.PI/2)];
  // Side silhouette [forward, up]. Each corner is rounded with a quadratic curve, then the outline is extruded with a soft bevel.
  function rshape(pts, r) { const n = pts.length, Q = pts.map(([f, y]) => [-f, y]), s = new THREE.Shape();
    for (let i = 0; i < n; i++) { const a = Q[(i + n - 1)%n], b = Q[i], c = Q[(i + 1)%n];
      const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), rr = Math.min(r, la/2.2, lc/2.2);
      const p1 = [b[0] + (a[0] - b[0])*rr/la, b[1] + (a[1] - b[1])*rr/la], p2 = [b[0] + (c[0] - b[0])*rr/lc, b[1] + (c[1] - b[1])*rr/lc];
      if (i) s.lineTo(p1[0], p1[1]); else s.moveTo(p1[0], p1[1]); s.quadraticCurveTo(b[0], b[1], p2[0], p2[1]); }
    s.closePath(); return s; }
  function prof(pts, w, col, body = 1, r = .3) { const bev = w > .5 ? .12 : .04;
    const geo = new THREE.ExtrudeGeometry(rshape(pts, r), { depth: w - 2*bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev*.8, bevelSegments: 1, curveSegments: 2 });
    geo.computeBoundingBox(); const bb = geo.boundingBox; geo.translate(0, 0, -(bb.min.z + bb.max.z)/2); geo.rotateY(Math.PI/2);
    // Tumblehome: the roof edge and the sills narrow a little, so the car reads as curved rather than a slab
    const pa = geo.attributes.position; for (let i = 0; i < pa.count; i++) { const y = pa.getY(i), up = smooth01(.8, 1.9, y), dn = 1 - smooth01(.2, .6, y); pa.setX(i, pa.getX(i)*(1 - .16*up - .07*dn)); }
    geo.computeVertexNormals(); return { geo, col, body, glow: 0 }; }
  function merge(parts, inst) {
    let nv = 0, ni = 0; for (const p of parts) { nv += p.geo.attributes.position.count; ni += p.geo.index ? p.geo.index.count : p.geo.attributes.position.count; }
    const Pz = new Float32Array(nv*3), Nz = new Float32Array(nv*3), Cz = new Float32Array(nv*3), B = new Float32Array(nv), Gl = new Float32Array(nv), I = new Uint32Array(ni); let v = 0, k = 0;
    for (const p of parts) { const a = p.geo.attributes, n = a.position.count; Pz.set(a.position.array, v*3); Nz.set(a.normal.array, v*3); if (p.col === null) colA.setRGB(1, 1, 1); else colA.set(p.col);
      for (let j = 0; j < n; j++) { Cz[(v+j)*3] = colA.r; Cz[(v+j)*3+1] = colA.g; Cz[(v+j)*3+2] = colA.b; B[v+j] = p.body; Gl[v+j] = p.glow; }
      const ix = p.geo.index ? p.geo.index.array : null, m = ix ? ix.length : n; for (let j = 0; j < m; j++) I[k++] = (ix ? ix[j] : j) + v; v += n; }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(Pz, 3)); out.setAttribute('normal', new THREE.BufferAttribute(Nz, 3)); out.setAttribute('color', new THREE.BufferAttribute(Cz, 3));
    out.setAttribute('aBody', new THREE.BufferAttribute(B, 1)); out.setAttribute('aGlow', new THREE.BufferAttribute(Gl, 1)); out.setIndex(new THREE.BufferAttribute(I, 1));
    if (inst) out.setAttribute('aPaint', new THREE.InstancedBufferAttribute(new Float32Array(CAP*3), 3));
    out.keep = true; return out;
  }
  // Wheels with rims, bumpers, lamps and number plates. Axles sit at forward positions; the lamps sit at the ends of the car.
  function kit(L, W, R, axles, lampY, lampX) {
    const out = [];
    for (const a of axles) for (const sx of [-1, 1]) out.push(...wheel(sx*(W/2 - .1), a, R));
    out.push(box(W - .3, .16, .3, 0, .42, L/2 - .15, TRIM), box(W - .3, .16, .3, 0, .42, -L/2 + .15, TRIM));
    for (const sx of [-1, 1]) out.push(box(.36, .14, .06, sx*lampX, lampY, L/2 + .02, HEAD, 0, 1), box(.36, .14, .06, sx*lampX, lampY, -L/2 - .02, RED, 0, 1));
    out.push(box(.44, .16, .03, 0, .62, L/2 + .03, PLATE), box(.44, .16, .03, 0, .62, -L/2 - .03, PLATE));
    return out;
  }
  const SEDAN = [[-2.35, .38], [2.35, .38], [2.35, .92], [1.6, 1], [1, 1.38], [-.3, 1.41], [-1.5, 1.18], [-2.35, 1]];
  const TYPES = [
    { name: 'hatchback', L: 4, W: 1.75, build: () => [prof([[-2, .38], [2, .38], [2, .9], [1.5, .98], [.9, 1.42], [-.5, 1.45], [-1.3, 1.1], [-2, .95]], 1.75, null), prof([[-1.25, 1.02], [-.55, 1.38], [.85, 1.38], [1.3, 1.02]], 1.85, GLASS, 0, .2), ...kit(4, 1.75, .33, [-1.25, 1.25], .86, .6)] },
    { name: 'sedan', L: 4.7, W: 1.85, build: () => [prof(SEDAN, 1.85, null), prof([[-1.4, 1.04], [-.35, 1.34], [.95, 1.34], [1.5, 1.04]], 1.95, GLASS, 0, .2), ...kit(4.7, 1.85, .34, [-1.5, 1.5], .88, .62)] },
    { name: 'van', L: 5.2, W: 2, build: () => [prof([[-2.6, .4], [2.6, .4], [2.6, 1.1], [2.4, 1.9], [-2.6, 2.1]], 2, null, 1, .4), prof([[1.9, 1.25], [2.58, 1.25], [2.58, 1.9], [2.1, 1.95]], 2.1, GLASS, 0, .2), ...kit(5.2, 2, .36, [-1.8, 1.8], 1, .7)] },
    { name: 'pickup', L: 5.4, W: 1.9, build: () => [prof([[-2.7, .4], [2.7, .4], [2.7, 1.05], [1.2, 1.05], [.9, 1.75], [-.4, 1.78], [-.9, 1.3], [-2.7, 1.3]], 1.9, null), prof([[.95, 1.15], [1, 1.66], [-.3, 1.7], [-.7, 1.15]], 2, GLASS, 0, .15), box(1.8, .08, 2.5, 0, 1.31, -1.5, TRIM), ...kit(5.4, 1.9, .36, [-1.8, 1.8], 1.02, .66)] },
    { name: 'bus', L: 11, W: 2.5, build: () => [prof([[-5.5, .5], [5.5, .5], [5.5, 2.7], [5.2, 3.1], [-5.2, 3.1], [-5.5, 2.7]], 2.5, null, 1, .35), prof([[-5.3, 1.55], [5.3, 1.55], [5.3, 2.5], [-5.3, 2.5]], 2.6, GLASS, 0, .15), box(2.56, .16, 11, 0, 1, 0, BLUE, 0), ...kit(11, 2.5, .48, [-3.8, 3.8], 1.2, 1.1)] },
    { name: 'ice cream truck', L: 5.6, W: 2.1, build: () => [prof([[-2.8, .45], [2.8, .45], [2.8, 2.5], [2.2, 2.85], [-2.8, 2.85]], 2.1, null, 1, .35), prof([[2.2, 1.4], [2.82, 1.4], [2.82, 2.2], [2.25, 2.4]], 2.2, GLASS, 0, .15), P(new THREE.ConeGeometry(.62, 1.2, 10), 0, 3.4, .4, 0xff5ca8, 0), ...kit(5.6, 2.1, .36, [-2, 2], 1, .7)] },
    { name: 'tiny city car', L: 2.7, W: 1.5, build: () => [prof([[-1.35, .32], [1.35, .32], [1.35, .82], [.8, .9], [.3, 1.45], [-.6, 1.48], [-1.2, .95], [-1.35, .9]], 1.5, null, 1, .3), prof([[-.8, 1], [-.4, 1.4], [.5, 1.4], [.9, 1]], 1.6, GLASS, 0, .15), ...kit(2.7, 1.5, .27, [-.9, .9], .8, .5)] },
    { name: 'duck car', L: 4.2, W: 1.9, build: () => { const head = new THREE.SphereGeometry(.44, 8, 6); return [prof([[-2.1, .42], [2.1, .42], [2.1, 1], [1, 1.05], [.5, 1.45], [-1, 1.5], [-2.1, 1.1]], 1.9, null), prof([[-.9, 1.1], [.35, 1.42], [.95, 1.2]], 2, GLASS, 0, .15), P(head, 0, 1.92, 2.45, null), box(.42, .12, .55, 0, 1.84, 2.95, BEAK), box(.1, .1, .1, .17, 2.1, 2.72, TRIM), box(.1, .1, .1, -.17, 2.1, 2.72, TRIM), ...kit(4.2, 1.9, .32, [-1.3, 1.3], .88, .66)]; } }
  ];
  const TYPE_GEO = TYPES.map(t => merge(t.build(), true));
  const COP_GEO = merge([...TYPES[1].build(), box(1.9, .14, 3.8, 0, .72, 0, BLUE, 0), box(.9, .14, .3, 0, 1.5, .25, TRIM)], true);

  // One shared material for every car. Paint and night lamps are added to the stock shader; no lights are added to the scene.
  const carMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .18 });
  carMat.onBeforeCompile = s => { s.uniforms.uNight = NIGHT;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBody; attribute float aGlow; attribute vec3 aPaint; varying float vBody; varying float vGlow; varying vec3 vPaint;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvBody = aBody; vGlow = aGlow; vPaint = aPaint;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; varying float vBody; varying float vGlow; varying vec3 vPaint;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(1.), vPaint, vBody);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb*vGlow*uNight*1.4;'); };
  const heliMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .2 });
  const spikeMat = new THREE.MeshStandardMaterial({ color: SPIKE, roughness: .5, metalness: .3 });

  // Light points: roof bars and ground pools (headlights and tail lights at night, police light on the road). One additive shader.
  const lpos = new Float32Array(LMAX*3), lcol = new Float32Array(LMAX*3), lsz = new Float32Array(LMAX).fill(1.3);
  const lgeo = new THREE.BufferGeometry(), lmat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uScale: { value: 500 } },
    vertexShader: 'attribute vec3 col; attribute float sz; varying vec3 vc; uniform float uScale; void main(){ vc = col; vec4 mv = modelViewMatrix*vec4(position,1.); gl_PointSize = sz*uScale/max(1., -mv.z); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'varying vec3 vc; void main(){ float a = clamp(1. - length(gl_PointCoord - .5)*2., 0., 1.); gl_FragColor = vec4(vc*a*a, 1.); }' });
  lgeo.setAttribute('position', new THREE.BufferAttribute(lpos, 3)); lgeo.setAttribute('col', new THREE.BufferAttribute(lcol, 3)); lgeo.setAttribute('sz', new THREE.BufferAttribute(lsz, 1));
  const lights = new THREE.Points(lgeo, lmat); lights.frustumCulled = false; lights.renderOrder = 8;
  const ppos = new Float32Array(PMAX*3), pcol = new Float32Array(PMAX*3), psz = new Float32Array(PMAX).fill(8);
  const pgeo = new THREE.BufferGeometry(); pgeo.setAttribute('position', new THREE.BufferAttribute(ppos, 3)); pgeo.setAttribute('col', new THREE.BufferAttribute(pcol, 3)); pgeo.setAttribute('sz', new THREE.BufferAttribute(psz, 1));
  const pools = new THREE.Points(pgeo, lmat); pools.frustumCulled = false; pools.renderOrder = 7;

  // Helicopter: body, spinning rotor, searchlight cone.
  const sph = new THREE.SphereGeometry(1.2, 10, 8); sph.scale(1.1, 1, 2.6);
  const HELI_GEO = merge([P(sph, 0, 0, 0, HELI, 0), box(.35, .35, 3.5, 0, .2, -3.4, HELI), box(.08, 1, .7, 0, .9, -5, HELI), box(.1, .1, 2.6, .9, -1.3, 0, TRIM), box(.1, .1, 2.6, -.9, -1.3, 0, TRIM), box(2.2, .05, .1, 0, .6, -1.2, 0xffffff)], false);
  const ROTOR_GEO = merge([box(10, .05, .34, 0, 0, 0, TRIM), box(.34, .05, 10, 0, 0, 0, TRIM)], false);
  const CONE_GEO = new THREE.ConeGeometry(1, 1, 16, 1, true); CONE_GEO.translate(0, -.5, 0);
  const coneMat = new THREE.MeshBasicMaterial({ color: 0xfff4c8, transparent: true, opacity: .2, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });

  // Meshes are built once and added to each new world. Shared geometry is kept, so W.dispose() leaves it alone.
  const types = TYPE_GEO.map(geo => { const m = new THREE.InstancedMesh(geo, carMat, CAP); m.count = 0; m.frustumCulled = false; return m; });
  const copMesh = new THREE.InstancedMesh(COP_GEO, carMat, COPS); copMesh.count = 0; copMesh.frustumCulled = false;
  const SPIKE_GEO = new THREE.ConeGeometry(.12, .45, 5); SPIKE_GEO.keep = true;
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: .8, metalness: .1 }), stripPlate = new THREE.Mesh(new THREE.BoxGeometry(1, .05, 1), plateMat); stripPlate.visible = false; stripPlate.frustumCulled = false; stripPlate.geometry.keep = true;
  const spikeMesh = new THREE.InstancedMesh(SPIKE_GEO, spikeMat, SPIKES); spikeMesh.count = 0; spikeMesh.frustumCulled = false;
  const heliBody = new THREE.Mesh(HELI_GEO, heliMat), rotor = new THREE.Mesh(ROTOR_GEO, heliMat), cone = new THREE.Mesh(CONE_GEO, coneMat);
  heliBody.frustumCulled = rotor.frustumCulled = cone.frustumCulled = false;
  const ALL = [...types, copMesh, spikeMesh, stripPlate, heliBody, rotor, cone, lights, pools];
  for (const m of ALL) if (m.geometry) m.geometry.keep = true;

  /* Track coordinates: s metres along the loop, d sideways (positive to the track's left). */
  const vmaxCache = new WeakMap();
  function vmaxOf(Tr) { let v = vmaxCache.get(Tr); if (v) return v; const N = Tr.N; v = new Float32Array(N);
    for (let i = 0; i < N; i++) v[i] = Math.min(30, Math.sqrt(6.5/Math.max(Math.abs(Tr.K[i]), 1e-4)));
    for (let k = 0; k < 3; k++) for (let i = N - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i+1)%N]**2 + 12*Tr.ds));
    vmaxCache.set(Tr, v); return v; }
  const wrap = s => ((s % T.L) + T.L) % T.L, rel = x => { const L = T.L, r = ((x % L) + L) % L; return r > L/2 ? r - L : r; }, idx = s => ((Math.round(s/T.ds) % T.N) + T.N) % T.N;
  function toWorld(v) { const i = idx(v.s), tx = T.TX[i], tz = T.TZ[i]; v.x = T.X[i] + tz*v.d; v.z = T.Z[i] - tx*v.d; v.yaw = Math.atan2(tx, tz) + (v.dir < 0 ? Math.PI : 0); }
  function fromWorld(v) { T.at(v.x, v.z, v.hq); v.s = wrap(v.hq.s); v.d = v.hq.d; }
  const hint = { i: -1 }, groundXZ = (x, z) => T.at(x, z, hint).h, groundAt = v => T.at(v.x, v.z, v.hq).h;

  /* State */
  let traffic = [], cops = [], heli = null, chase = null, sirenN = null, hudEl = null, hudT = 0, touchBtn = null, hitSnd = 0, acc = 0, strip = null;
  const player = { s: 0, d: 0, v: 0, dir: 1, hl: 2.3, hw: .98, on: false }, obs = [], bubbles = [], _pv = new THREE.Vector3();
  const onRoad = () => !!T && g.G.mode === 'free' && ROADS.includes(T.def.id);
  const CHASE_TEXT = ['The cops were very polite about it.', 'They had a doughnut ready for you.', 'Your getaway ended in a very tidy roadblock.', 'Somebody parked a cone on you.', 'A gentle nudge and a ticket book.'];
  const lanes = () => T.half*.38;   // traffic lanes sit either side of the centre line, parked cars at the kerb
  const mass = c => { const t = TYPES[c.type]; return t.L*t.W*(c.park ? 3 : 1); };

  function makeCar(kind, type, s, d, dir = 1) {
    return { kind, type, paint: PALETTE[(Math.random()*PALETTE.length)|0], s, d, tgt: d, lane: d, dir, v: rnd(14, 20), v0: rnd(15, 22), park: false, dvl: 0, pushT: 0, bubT: 0, hl: TYPES[type].L/2, hw: TYPES[type].W/2, hit: 0, nohit: 0, cool: rnd(0, 3), brakeT: 0, nm: false, honkT: 0, hq: { i: -1 }, x: 0, y: 0, z: 0, yaw: 0, hy: 0, hvy: 0, hx: 0, hz: 0, w: 0, yoff: 0, role: 0 };
  }
  // Put a car at an offset (metres along the road) from the player. Oncoming cars keep their lane and drive back at the player.
  function place(c, off) { c.s = wrap(player.s + off); c.d = c.tgt = c.lane; c.v = c.park ? 0 : c.v0*rnd(.7, 1); c.pushT = 0; c.dvl = 0; c.nm = false; c.cool = rnd(1, 3); }
  // Placement rules: never two cars abreast going the same way, at most two cars in any 60 m of road (three in the city),
  // and nothing in the player's lane for the first 250 m from where the drive began.
  let plane = 0, clearS = null, bubCool = 0;
  function slotOK(c, s, d) {
    const lim = T.def && T.def.id === 'city' ? 3 : 2, rs = [];
    for (const o of traffic) { if (o === c || o.hit > 0 || o.off) continue;
      const r = rel(o.s - s), dd = Math.abs(o.d - d);
      if (Math.abs(r) < 14 && dd < 2.6) return false;            // abreast or on top of another car
      if (Math.abs(r) <= 60) rs.push(r); }
    for (let a = -60; a <= 0; a += 5) { let n = 1; for (const r of rs) if (r >= a && r <= a + 60) n++; if (n > lim) return false; } // every 60 m window that holds this car
    if (clearS !== null && Math.abs(d - plane) < 2.6) { const x = rel(s - clearS); if (x > -5 && x < 250) return false; }
    return true;
  }
  // Tries each offset (metres from the player) in turn; if none is clear, parks the car well out of the way and lets it come round later
  function placeOK(c, offs) {
    const tryAt = list => { for (const off of list) if (slotOK(c, wrap(player.s + off), c.lane)) { place(c, off); c.off = false; return true; } return false; };
    if (tryAt(offs)) return;
    c.off = true; c.offT = .5; c.v = 0; c.s = wrap(player.s + 900); c.pushT = 0; c.dvl = 0; // no clear spot: wait out of sight and try again
  }
  const offs = (a, b, k = 12) => Array.from({ length: k }, () => near(a, b));
  function spawnTraffic() {
    const n = COUNT[clampN(g.qual, 0, 3)], WT = [4, 4, 2, 2, 1, 1, 2, .15], np = [1, 2, 3, 4][clampN(g.qual, 0, 3)]; // parked cars sit in every window, so few of them
    plane = Math.abs(player.d + lanes()) < Math.abs(player.d - lanes()) ? -lanes() : lanes(); clearS = player.s; traffic = [];
    for (let i = 0; i < n; i++) {
      const park = i < np, dir = i % 2 ? 1 : -1, type = pickW(WT), c = makeCar(0, type, 0, 0, dir);
      if (TYPES[type].name === 'duck car') c.paint = DUCK;
      c.park = park; c.lane = park ? (i % 4 < 2 ? 1 : -1)*(T.half - .95) : dir > 0 ? -lanes() : lanes();
      placeOK(c, park ? offs(45, 260) : dir > 0 ? offs(45, 280) : offs(70, 300)); traffic.push(c);
    }
    return traffic;
  }
  const near = (a, b) => a + (b - a)*Math.random()**1.6; // spawn offsets lean towards the player, so the road is busy from the start
  function buildObs() {
    obs.length = 0; for (const c of traffic) if (c.hit <= 0 && !c.off) obs.push(c); for (const k of cops) if (k.hit <= 0) obs.push(k); if (player.on) obs.push(player);
  }
  // Intelligent driver model: smooth following at a set gap, braking hard only for real obstacles.
  function idm(v, v0, gap, dv) { const s0 = 10, Th = 2, a = 1.5, b = 3, /* wide enough gaps that two cars per 60 m is the natural spacing */ sStar = s0 + Math.max(0, v*Th + v*dv/(2*Math.sqrt(a*b))); return clampN(a*(1 - (v/v0)**4 - (sStar/Math.max(gap, .1))**2), -9, 2.5); }
  // Nearest car ahead in the car's own direction, and its speed along that direction (negative when it is oncoming)
  function leader(c) { let gap = 1e9, lv = 0; /* parked cars sit at the kerb, outside the lane */ for (const o of obs) { if (o === c || Math.abs(o.d - c.d) > (o.park ? 1.6 : 2.4)) continue; const ds = rel(o.s - c.s)*c.dir; if (ds <= 0) continue; const gp = ds - c.hl - o.hl; if (gp < gap) { gap = gp; lv = (o.v || 0)*(o.dir || 1)*c.dir; } } return [gap, lv]; }
  function honk(c) { if (c.honkT > 0) return; c.honkT = 1.8; AUDIO.beep(380 + Math.random()*120, .22, .12, 'square'); }

  /* Speech bubbles: a driver shouts a short line over their car. Off in split screen, where the camera changes per half. */
  function bubble(c, line) {
    if (c.bubT > 0 || bubCool > 0 || bubbles.length > 3 || (MOD.by.split && MOD.by.split.on)) return; c.bubT = 4; bubCool = 12;
    const el = document.createElement('div'); el.textContent = line;
    el.style.cssText = 'position:fixed;z-index:6;pointer-events:none;background:#000;color:#fff;border:1px solid #e8111c;border-radius:10px;padding:3px 9px;font:600 12px system-ui,sans-serif;white-space:nowrap;transform:translate(-50%,-100%);transition:opacity .3s';
    document.body.append(el); bubbles.push({ el, c, t: 2.6 });
  }
  function bubbleStep(dt) {
    for (let i = bubbles.length - 1; i >= 0; i--) { const b = bubbles[i]; b.t -= dt;
      if (b.t <= 0 || !g) { b.el.remove(); bubbles.splice(i, 1); continue; }
      _pv.set(b.c.x, b.c.y + 2.6, b.c.z).project(g.cam);
      const vis = _pv.z < 1 && Math.abs(_pv.x) < 1 && Math.abs(_pv.y) < 1;
      b.el.style.display = vis ? 'block' : 'none'; b.el.style.left = ((_pv.x + 1)/2*innerWidth) + 'px'; b.el.style.top = ((1 - _pv.y)/2*innerHeight) + 'px'; b.el.style.opacity = b.t < .4 ? b.t/.4 : 1; }
  }
  function clearBubbles() { for (const b of bubbles) b.el.remove(); bubbles.length = 0; }

  // Platoons form as faster cars catch slower ones. Twice a second, the rearmost car of any over-full stretch is sent round again.
  let crowdT = 0;
  function uncrowd(dt) {
    if ((crowdT -= dt) > 0 || !player.on) return; crowdT = .25;
    const lim = T.def && T.def.id === 'city' ? 3 : 2, live = traffic.filter(o => o.hit <= 0 && !o.off);
    for (const c of live) { if (c.park) continue; let behind = 0; const rs = [];
      for (const o of live) { if (o === c) continue; const r = rel(o.s - c.s); if (Math.abs(r) <= 60) rs.push(r); if (r < 0 && r >= -30 && !o.park) behind++; }
      let worst = 0; for (let a = -60; a <= 0; a++) { let n = 1; for (const r of rs) if (r >= a && r <= a + 60) n++; if (n > worst) worst = n; }
      if (worst > lim && behind === 0 && Math.abs(rel(c.s - player.s)) < 320) { c.nm = false; mod.uncrowds = (mod.uncrowds || 0) + 1; placeOK(c, c.dir > 0 ? offs(-330, -200, 8) : offs(200, 330, 8)); break; } }
  }
  function stepTraffic(dt) {
    const hv = vmaxOf(T), lim = T.half - 1.2, me = player; bubCool -= dt; uncrowd(dt);
    for (const c of traffic) {
      if (c.off) { if ((c.offT -= dt) <= 0 && me.on) { c.offT = .5; placeOK(c, offs(270, 390, 6)); } continue; }
      c.cool -= dt; c.honkT -= dt; c.nohit -= dt; c.bubT -= dt; c.pushT -= dt;
      if (c.hit > 0) { hitStep(c, dt); continue; }
      if (c.dvl) { c.dvl *= Math.exp(-5*dt); if (Math.abs(c.dvl) < .02) c.dvl = 0; c.d += c.dvl*dt; }
      if (c.pushT <= 0) c.tgt = c.lane;
      c.d = clampN(c.d + clampN(c.tgt - c.d, -1.8*dt, 1.8*dt), -lim, lim);
      if (c.park) { if (me.on && Math.abs(rel(c.s - me.s)) > 400) placeOK(c, offs(290, 390)); continue; }
      const [gap, lv] = leader(c), v0 = Math.min(c.v0, hv[idx(c.s)]);
      let a = idm(c.v, v0, gap, c.v - lv); if (c.brakeT > 0) { c.brakeT -= dt; a = Math.min(a, -2.5); }
      if (me.on) { // honk for a close pass, and count near misses for the missions and the score
        const ds = rel(me.s - c.s)*c.dir, lat = Math.abs(me.d - c.d), closing = Math.abs(me.v - c.v*c.dir);
        if (Math.abs(ds) < 6 && lat < 2.4 && closing > 5) honk(c);
        const edge = lat - (me.hw + c.hw);
        if (Math.abs(ds) < 4.5 && edge < 1.5 && closing > 20) { if (!c.nm) { c.nm = true; nearMiss(c, edge, closing); bubble(c, pick(NEAR)); } } else if (Math.abs(ds) > 12) c.nm = false;
      }
      c.v = Math.max(0, c.v + a*dt); c.s = wrap(c.s + c.dir*c.v*dt);
      // Cars that fall far behind the player come round again: forward cars from behind, oncoming cars from ahead
      if (me.on) { const o = rel(c.s - me.s); if (c.dir > 0 ? (o > 390 || o < -360) : (o < -300 || o > 420)) placeOK(c, c.dir > 0 ? (o > 0 ? offs(-260, -120) : offs(290, 380)) : offs(300, 400)); }
    }
    // Cars that overlap sideways are pushed apart by weight: the lighter one moves more. Both hold still briefly, so they do not shake.
    for (let i = 0; i < traffic.length; i++) { const a = traffic[i]; if (a.hit > 0) continue;
      for (let j = i + 1; j < traffic.length; j++) { const b = traffic[j]; if (b.hit > 0 || (a.park && b.park)) continue;
        const ds = rel(b.s - a.s), dd = b.d - a.d, ovL = a.hl + b.hl - Math.abs(ds), ovW = a.hw + b.hw - Math.abs(dd);
        if (ovL <= 0 || ovW <= 0 || ovW > ovL) continue; // one behind the other is the following model's job
        const sg = dd >= 0 ? 1 : -1, ma = mass(a), mb = mass(b), tot = ma + mb, amt = ovW + .03;
        a.d -= sg*amt*mb/tot; b.d += sg*amt*ma/tot; a.pushT = b.pushT = 1.2; a.tgt = a.d; b.tgt = b.d;
        a.d = clampN(a.d, -lim, lim); b.d = clampN(b.d, -lim, lim); }
    }
  }
  function nearMiss(car, gap, speed) { for (const f of mod.onNearMiss) try { f({ car, gap, speed }); } catch (e) { MOD.fail(mod, 'onNearMiss', e); } } // a broken listener must not stop traffic

  /* Hit cars tumble on their own physics, then rejoin: traffic respawns near the player, police get back on the road. */
  function hitStep(c, dt) {
    c.hit -= dt; c.x += c.hx*dt; c.z += c.hz*dt; c.yaw += c.w*dt; const k = Math.exp(-1.1*dt); c.hx *= k; c.hz *= k; c.w *= Math.exp(-.8*dt);
    c.hvy -= 18*dt; c.hy += c.hvy*dt; if (c.hy < 0) { c.hy = 0; c.hvy = Math.abs(c.hvy)*.35; }
    if (c.hit > 0) return;
    c.hy = 0; c.w = 0; c.hx = c.hz = 0;
    if (c.kind === 0) placeOK(c, c.dir > 0 ? offs(-260, -120) : offs(300, 400));
    else { c.block = false; c.role = 2; fromWorld(c); c.d = clampN(c.d, -(T.half - 1.2), T.half - 1.2); c.v = 0; toWorld(c); }
  }

  /* Player contact, run on every physics step (240 Hz). Overlap is tested in each car's own frame, so it stays stable at 300 mph. */
  function touchCar(me, v) {
    if (v.hit > 0 || v.nohit > 0) return;
    const dx = me.x - v.x, dz = me.z - v.z; if (dx*dx + dz*dz > 36) return;
    const sn = Math.sin(v.yaw), cs = Math.cos(v.yaw), fwd = dx*sn + dz*cs, lat = dx*cs - dz*sn, dy = me.y - v.y, hl = v.hl + 2.3, hw = v.hw + .98;
    if (Math.abs(fwd) > hl || Math.abs(lat) > hw) return;
    if (me.air && dy > 1.5) return; // jumped clean over
    if (me.air && dy > .9 && (me.hovering || me.boosting)) { blow(v, lat); return; } // thruster gas above it
    if (dy > 1.2) return;
    const rv = Math.max(4, Math.hypot(me.vx, me.vy || 0));
    if (v.kind === 0 && rv < 16) { nudge(me, v, rv); return; } // a bump: pushed aside by weight, not thrown
    const nf = Math.abs(fwd)/hl > Math.abs(lat)/hw, sg = nf ? Math.sign(fwd) || 1 : Math.sign(lat) || 1;
    const nx = nf ? sn*sg : cs*sg, nz = nf ? cs*sg : -sn*sg, pvx = Math.sin(me.yaw)*me.vx + Math.cos(me.yaw)*(me.vy || 0), pvz = Math.cos(me.yaw)*me.vx - Math.sin(me.yaw)*(me.vy || 0);
    const spd = Math.min(46, .6*Math.hypot(pvx, pvz) + 9);
    v.hx = pvx*.6 + nx*12; v.hz = pvz*.6 + nz*12; const sv = Math.hypot(v.hx, v.hz); if (sv > spd) { v.hx *= spd/sv; v.hz *= spd/sv; }
    v.w = (Math.random() < .5 ? -1 : 1)*(3 + rv*.04)*(v.kind === 0 ? 1 : .5);
    v.hit = v.kind === 0 ? 3.4 : 1; v.hvy = 5 + rv*.12; v.hy = 0; v.nohit = .5;
    me.vx *= 1 - Math.min(.02, .0004*rv);
    g.shake = Math.min(.7, g.shake + .12);
    if (hitSnd <= 0) { hitSnd = .12; AUDIO.hit(Math.min(8, rv*.2)); }
    for (let i = 0; i < 3; i++) g.puff(me.x + rnd(-1, 1), me.y + .3, me.z + rnd(-1, 1), rnd(-3, 3), 2, rnd(-3, 3), .5, .4, .3);
    if (v.kind === 0) { honk(v); bubble(v, pick(BUMP)); }
    if (chase) chase.heat = Math.min(5, chase.heat + (v.kind === 0 ? .04 : .2));
  }
  // A slow bump: the car is pushed sideways by its weight, swerves, honks, and the driver complains. No tumble.
  function nudge(me, v, rv) {
    const sg = v.d > player.d ? 1 : v.d < player.d ? -1 : (Math.random() < .5 ? -1 : 1), wf = clampN(8.7/(TYPES[v.type].L*TYPES[v.type].W), .3, 1), lim = T.half - 1.2;
    v.dvl = sg*Math.min(5, .35*rv*wf*(v.park ? .6 : 1)); v.tgt = clampN(v.d + sg*1.2, -lim, lim); v.pushT = 1.6; v.nohit = .6;
    me.vx *= 1 - Math.min(.03, .0012*rv);
    g.shake = Math.min(.7, g.shake + .06);
    if (hitSnd <= 0) { hitSnd = .3; AUDIO.hit(Math.min(4, rv*.15)); }
    honk(v); bubble(v, pick(BUMP));
  }
  // A car under thruster gas is pushed sideways and tumbles a little.
  function blow(v, lat) {
    if (v.hit > 0) return; const sg = Math.sign(lat) || 1, sn = Math.sin(v.yaw), cs = Math.cos(v.yaw);
    v.hx = cs*sg*8; v.hz = -sn*sg*8; v.w = .8*sg; v.hit = 1.2; v.hvy = 2.5; v.hy = 0; v.nohit = .4;
    g.puff(g.me.x, g.me.y - .4, g.me.z, rnd(-2, 2), -2, rnd(-2, 2), .9, .6, 0, { gas: 1, grow: 4, life: 1.2, drag: 1.6, rise: .3 });
  }

  /* Police */
  function spawnCop(role, s, d) { const k = makeCar(1, 1, s, d); k.role = role; k.hl = 2.35; k.hw = .92; k.paint = 0xf2f4f8; k.id = Math.random()*10; k.block = false; k.v = 0; cops.push(k); return k; }
  // Roadblock: three cars drive in across the road 120 to 150 m ahead, with a spike strip 26 m before them.
  function spawnBlock() {
    const s = wrap(player.s + rnd(120, 150)), w = T.half*.6;
    for (const d of [-w, 0, w]) { const k = spawnCop(3, wrap(s - 70), d); k.block = true; k.slotS = s; k.slotD = d; k.v = 14; }
    placeStrip(wrap(s - 26));
  }
  function copAI(k, dt) {
    if (k.role === 3) { // blocking: drive to the slot, then hold it
      const gap = rel(k.slotS - k.s); k.v += clampN(clampN(gap*.5, 0, 18) - k.v, -10*dt, 6*dt); k.s = wrap(k.s + Math.max(0, k.v)*dt); k.d += clampN(k.slotD - k.d, -6*dt, 6*dt); return; }
    const gapTo = s => rel(s - k.s); let tS, tD;
    if (k.role === 0) { tS = player.s - 4; tD = player.d; }                                  // tail, right behind
    else if (k.role === 1) { tS = player.s + 1; tD = player.d > 0 ? -lanes() : lanes(); }   // flank, on the far side
    else { tS = player.s + 7; tD = player.d; }                                              // front, to block the way
    const gap = clampN(gapTo(tS), -150, 150); // a little slower than the player, closes in when they slow, waits when they have overshot
    let vd = clampN(.92*player.v + .4*gap, 0, 68); if (gap > 0 && player.v < 3) vd = Math.max(vd, 2);
    for (const o of obs) { if (o === k || o === player) continue; const ds = rel(o.s - k.s); if (ds > 0 && ds < 8 && Math.abs(o.d - k.d) < 2.6) vd = Math.min(vd, o.v); } // police chase the player, they only yield to other cars
    k.v += clampN(vd - k.v, -10*dt, 7*dt); k.s = wrap(k.s + k.v*dt);
    k.d += clampN(tD - k.d, -6*dt, 6*dt); k.d = clampN(k.d, -(T.half - 1.2), T.half - 1.2);
  }
  // Spike strip: three rows of spikes across the road. It only slows a car that crosses it; there is no damage.
  function placeStrip(s) {
    strip = { s }; const half = T.half*.9, cols = Math.min(Math.floor(SPIKES/3), Math.floor(2*half/.5)), v = { s: 0, d: 0 }, p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), m = new THREE.Matrix4();
    let k = 0; for (let r = 0; r < 3; r++) for (let j = 0; j < cols; j++) { v.s = wrap(s + (r - 1)*.8); v.d = -half + (j + .5)*(2*half/cols); toWorld(v); p.set(v.x, groundXZ(v.x, v.z) + .17, v.z); spikeMesh.setMatrixAt(k++, m.compose(p, q, sc)); }
    spikeMesh.count = k; spikeMesh.instanceMatrix.needsUpdate = true;
    v.s = s; v.d = 0; toWorld(v); stripPlate.position.set(v.x, groundXZ(v.x, v.z) + .03, v.z); stripPlate.rotation.set(0, v.yaw, 0); stripPlate.scale.set(2*half + .4, 1, 2.8); stripPlate.visible = true;
  }
  function clearStrip() { strip = null; spikeMesh.count = 0; stripPlate.visible = false; }
  function chaseStep(dt, me) {
    const c = chase; c.t += dt; c.heat = Math.min(5, c.heat + dt/25);
    const want = 3 + (c.heat >= 2.2) + (c.heat >= 3.6), chasers = cops.filter(k => !k.block).length;
    for (let i = chasers; i < want; i++) spawnCop(i%3, wrap(player.s - (player.v >= 0 ? 1 : -1)*(90 + rnd(0, 30))), i%2 ? lanes() : -lanes());
    if (c.heat >= 4 && !heli) heli = { x: me.x, y: me.y + 40, z: me.z, a: 0, spin: 0, heading: 0 };
    c.blockT -= dt;
    if (c.heat >= 1.6 && c.blockT <= 0 && cops.filter(k => k.block).length < (c.heat >= 4 ? 6 : 3)) { spawnBlock(); c.blockT = 25; }
    cops = cops.filter(k => !(k.block && rel(k.slotS - player.s) < -120)); // roadblocks the player has passed are cleared
    if (strip && rel(strip.s - player.s) < -60) clearStrip();
    for (const k of cops) if (k.hit <= 0) copAI(k, dt); else hitStep(k, dt); // a rammed cop tumbles, then drives on
    // Boxed in and stopped for 3 s is a bust
    let near = 0; for (const k of cops) if (!k.block && Math.hypot(k.x - me.x, k.z - me.z) < 14) near++;
    c.stuck = near >= 2 && player.v < 2.24 ? c.stuck + dt : Math.max(0, c.stuck - 2*dt);
    // Hidden: out of sight behind, in a tunnel, or high above the road. Helicopters see from further up
    const seen = cops.some(k => !k.block && k.hit <= 0 && Math.abs(rel(k.s - player.s)) < 120) || (heli && Math.hypot(heli.x - me.x, heli.z - me.z) < 90);
    const tunnel = !!W.tunnel && me.surf.i > W.tunnel[0] && me.surf.i < W.tunnel[1];
    c.esc = !seen || tunnel || (me.air && me.hgt > 12) ? c.esc + dt : 0;
    c.peak = Math.max(c.peak, c.heat);
    if (c.stuck >= 3) endChase('busted'); else if (c.esc >= 8) endChase('escaped');
  }
  const nbOf = c => c.t > g.store.get('life.best', 0);
  function endChase(how) {
    const c = chase, ms = MOD.by.missions && MOD.by.missions.state, own = !!(ms && ms.run && ms.st && ms.st.d.t === 'police'); if (!c) return; chase = null; cops = []; heli = null; setSiren(false); clearStrip();
    for (const f of mod.onEnd) try { f(how); } catch (e) { console.error('life onEnd', e); }
    if (own) { hudEl.style.display = 'none'; if (nbOf(c)) g.store.set('life.best', c.t); return; } // the mission shows its own result
    const best = g.store.get('life.best', 0), nb = c.t > best; if (nb) g.store.set('life.best', c.t);
    const title = how === 'busted' ? 'Busted' : how === 'escaped' ? 'Clean getaway' : 'Gave up';
    const note = how === 'busted' ? pick(CHASE_TEXT) : how === 'escaped' ? 'Out of sight for 8 seconds.' : 'You pulled over on your own terms.';
    g.G.state = 'done';
    g.card(`<h2>${title}</h2><p>${note}</p>${g.rowsH([['On the run', g.fmt(c.t)], ['Heat reached', (Math.round(c.peak*10)/10) + ' of 5'], ['Best', g.fmt(nb ? c.t : best) + (nb ? ' (new)' : '')]])}<div class="row">${g.btn('lifeAgain', 'Go again', 'big')}${g.btn('menu', 'Menu')}</div>`);
    hudEl.style.display = 'none';
  }
  function startChase() {
    if (chase || !onRoad() || g.G.state !== 'drive') return false;
    chase = { t: 0, heat: 1, peak: 1, esc: 0, stuck: 0, blockT: 6 }; cops = []; heli = null; setSiren(true);
    // Two cops come up in front straight away so they are in view, one trails behind
    spawnCop(2, wrap(player.s + 44), lanes()); spawnCop(1, wrap(player.s + 58), -lanes()); spawnCop(0, wrap(player.s - 24), -lanes());
    g.say('Police!', 'Get out of sight for 8 s', 2.2); return true;
  }

  /* Siren: one swept oscillator, quieter with distance, panned toward the nearest car. */
  function setSiren(on) {
    const ctx = AUDIO.ctx; if (!ctx) return;
    if (!sirenN && on) { const osc = ctx.createOscillator(), gain = ctx.createGain(), pan = ctx.createStereoPanner(); osc.type = 'sawtooth'; gain.gain.value = 0; osc.connect(gain).connect(pan).connect(ctx.destination); osc.start(); sirenN = { osc, gain, pan }; }
    if (sirenN && !on) sirenN.gain.gain.setTargetAtTime(0, ctx.currentTime, .05);
  }
  function sirenUpdate(t) {
    const ctx = AUDIO.ctx, me = g.me; if (!sirenN || !ctx || !chase) return; let best = null, bd = 1e9;
    for (const k of cops) if (k.hit <= 0) { const d = Math.hypot(k.x - me.x, k.z - me.z); if (d < bd) { bd = d; best = k; } }
    const vol = AUDIO.muted || !best ? 0 : (AUDIO.vol ?? .75)*.09*(1 - smooth01(20, 170, bd)), S = sirenN;
    S.osc.frequency.setTargetAtTime(760 + 380*Math.sin(t*2*Math.PI/2.6), ctx.currentTime, .02); S.gain.gain.setTargetAtTime(vol, ctx.currentTime, .05);
    if (best) { const cy = Math.cos(me.yaw), sy = Math.sin(me.yaw), dx = best.x - me.x, dz = best.z - me.z; S.pan.pan.setTargetAtTime(clampN((dx*cy - dz*sy)/30, -1, 1), ctx.currentTime, .05); }
  }

  /* Drawing: every car is placed in one shared InstancedMesh per type */
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), _down = new THREE.Vector3(0, -1, 0), _dir = new THREE.Vector3();
  function setInst(v, mesh, slot) { _e.set(v.tilt || 0, v.yaw, v.roll || 0, 'YXZ'); _q.setFromEuler(_e); _p.set(v.x, v.y + (v.yoff || 0), v.z); mesh.setMatrixAt(slot, _m.compose(_p, _q, _one)); }
  function setPaint(mesh, slot, hex) { colA.set(hex); mesh.geometry.attributes.aPaint.setXYZ(slot, colA.r, colA.g, colA.b); }
  function updateHeli(dt) {
    const h = heli, me = g.me, air = me.air || me.y - groundXZ(me.x, me.z) > 6;
    h.a += dt*.35; const R = air ? 22 : 46, tx = me.x + Math.cos(h.a)*R, tz = me.z + Math.sin(h.a)*R, ty = groundXZ(me.x, me.z) + (air ? me.y - groundXZ(me.x, me.z) + 14 : 44);
    const dx = tx - h.x, dy = ty - h.y, dz = tz - h.z, D = Math.hypot(dx, dy, dz) || 1, k = Math.min(1, 31*dt/D); // about 70 mph: a fast car can leave it behind
    h.x += dx*k; h.y += dy*k; h.z += dz*k; h.spin += 40*dt; h.heading = Math.atan2(me.x - h.x, me.z - h.z);
    heliBody.position.set(h.x, h.y, h.z); heliBody.rotation.set(0, h.heading, 0);
    rotor.position.set(h.x, h.y + 1.1, h.z); rotor.rotation.set(0, h.heading + h.spin, 0);
    const gy = groundXZ(me.x, me.z) + .5, L = Math.hypot(me.x - h.x, gy - h.y, me.z - h.z) || 1, ax = (me.x - h.x)/L, ay = (gy - h.y)/L, az = (me.z - h.z)/L;
    cone.position.set(h.x, h.y, h.z); cone.scale.set(L*.11, L, L*.11); cone.quaternion.setFromUnitVectors(_down, _dir.set(ax, ay, az));
    // Inside the beam: heat builds faster
    if (chase && Math.acos(clampN(-ay, -1, 1)) < .14) { chase.heat = Math.min(5, chase.heat + .32*dt); if (!h.warned) { h.warned = true; g.say('Spotted', 'The searchlight found you', 1.4); } }
  }
  function updateMeshes(dt, t) {
    NIGHT.value = W.night ? 1 : 0; const counts = types.map(() => 0), night = NIGHT.value > 0, lit = night ? 1 : .55; let n = 0, cn = 0, pn = 0;
    const pool = (x, y, z, r, gg, b, sz) => { if (pn >= PMAX) return; const q = pn*3; ppos[q] = x; ppos[q+1] = y; ppos[q+2] = z; pcol[q] = r; pcol[q+1] = gg; pcol[q+2] = b; psz[pn] = sz; pn++; };
    for (const c of traffic) { if (c.off) continue; if (c.hit <= 0) toWorld(c); else c.hq.i = idx(c.s); c.y = groundAt(c) + c.hy; const i = c.type, slot = counts[i]++;
      if (slot < CAP) { setInst(c, types[i], slot); setPaint(types[i], slot, c.paint); }
      if (night && c.hit <= 0) { const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), L = c.hl + 3, gy = groundXZ(c.x, c.z) + .08;
        pool(c.x + fx*L, gy, c.z + fz*L, .16, .13, .08, 6); pool(c.x - fx*(c.hl + 1.6), gy, c.z - fz*(c.hl + 1.6), .12, .01, .01, 3); } }
    types.forEach((m, i) => { m.count = Math.min(counts[i], CAP); if (m.count) { m.instanceMatrix.needsUpdate = true; m.geometry.attributes.aPaint.needsUpdate = true; } });
    for (const k of cops) { if (k.hit <= 0) toWorld(k); k.y = groundAt(k) + k.hy;
      if (cn < COPS) { setInst(k, copMesh, cn); setPaint(copMesh, cn, 0xf2f4f8); cn++; }
      const flash = Math.floor((t*3.6 + k.id)*2) % 2, cy = Math.cos(k.yaw), sy = Math.sin(k.yaw), gy = groundAt(k) + .1;
      for (const sd of [-1, 1]) { const on = (sd < 0) === (flash === 0), rgb = on ? (sd < 0 ? [1, .12, .12] : [.2, .45, 1]) : [.04, .04, .06];
        if (n < LMAX) { const q = n*3; lpos[q] = k.x + cy*.42*sd; lpos[q+1] = k.y + 1.78; lpos[q+2] = k.z - sy*.42*sd; lcol[q] = rgb[0]*1.6; lcol[q+1] = rgb[1]*1.6; lcol[q+2] = rgb[2]*1.6; n++; }
        pool(k.x + cy*.9*sd, gy, k.z - sy*.9*sd, rgb[0]*lit*.35, rgb[1]*lit*.35, rgb[2]*lit*.35, 6); } // the flashing light on the road
    }
    copMesh.count = cn; if (cn) { copMesh.instanceMatrix.needsUpdate = true; copMesh.geometry.attributes.aPaint.needsUpdate = true; }
    lgeo.setDrawRange(0, n); lgeo.attributes.position.needsUpdate = lgeo.attributes.col.needsUpdate = true;
    pgeo.setDrawRange(0, pn); pgeo.attributes.position.needsUpdate = pgeo.attributes.col.needsUpdate = pgeo.attributes.sz.needsUpdate = true;
    heliBody.visible = rotor.visible = cone.visible = !!heli;
    if (heli) updateHeli(dt);
  }
  function hideAll() { for (const m of types) m.count = 0; copMesh.count = 0; clearStrip(); lgeo.setDrawRange(0, 0); pgeo.setDrawRange(0, 0); heliBody.visible = rotor.visible = cone.visible = false; }

  const mod = {
    name: 'life', onEnd: [], init() { g = this.g;
      touchBtn = g.touch.add('chase', 'Chase', 'KeyO');
      hudEl = document.createElement('div'); hudEl.style.cssText = 'position:fixed;top:62px;left:50%;transform:translateX(-50%);z-index:5;min-width:160px;text-align:center;background:#000;color:#fff;border:1px solid #e8111c;border-radius:6px;padding:5px 12px;font:600 14px system-ui,sans-serif;pointer-events:none;display:none';
      document.body.append(hudEl);
      g.act2.lifeAgain = () => g.start();
    },
    track(Tr) { vmaxOf(Tr); },
    load() { T = g.T; W = g.W; for (const m of ALL) W.scene.add(m); },
    unload() { if (!W) return; for (const m of ALL) W.scene.remove(m); clearBubbles(); },
    start() {
      T = g.T; W = g.W; player.s = wrap(g.me.surf.s); player.d = g.me.surf.d; cops = []; heli = null; chase = null; setSiren(false); hudEl.style.display = 'none'; clearBubbles();
      traffic = onRoad() ? spawnTraffic() : []; hideAll(); hudT = 0;
    },
    stop() { chase = null; cops = []; traffic = []; heli = null; setSiren(false); hudEl.style.display = 'none'; hideAll(); clearBubbles(); },
    act(code) { if (code !== 'KeyO') return false; if (chase) { endChase('gave up'); return true; } return startChase(); },
    tick(dt) { // runs at 240 Hz: player contacts, and the spike strip slows the car that crosses it
      if (!onRoad() && !chase) return; const me = g.me;
      if (strip && chase && !me.air && Math.abs(rel(strip.s - player.s)) < 4 && Math.abs(player.d) < T.half*.9) me.vx *= Math.exp(-.8*dt);
      for (const c of traffic) if (!c.off) touchCar(me, c); for (const k of cops) touchCar(me, k);
    },
    sense(list) { // self-driving sees traffic and police as cars: pilot reads surf, vx, x, z, yaw
      for (const c of traffic) if (c.hit <= 0 && !c.off) { c.surf = c; c.vx = c.v; list.push(c); }
      for (const k of cops) if (k.hit <= 0) { k.surf = k; k.vx = k.v; list.push(k); }
    },
    frame(dt) {
      if (!T || !g) return; const G = g.G, on = G.mode === 'free', me = g.me;
      touchBtn.style.display = on ? '' : 'none';
      if (!on) { hideAll(); return; }
      if (G.state === 'drive') {
        if (hitSnd > 0) hitSnd -= dt;
        player.on = true; player.s = wrap(me.surf.s); player.d = me.surf.d; player.v = me.vx; player.x = me.x; player.z = me.z; player.y = me.y;
        // Fixed 60 Hz steps for traffic and police
        acc = Math.min(.2, acc + dt);
        while (acc >= 1/60) { acc -= 1/60; buildObs(); stepTraffic(1/60); if (chase) { chaseStep(1/60, me); if (!chase) break; } }
      }
      // Traffic is only drawn on the roads
      updateMeshes(dt, G.t);
      bubbleStep(dt);
      if (chase && G.state !== 'drive') { if (sirenN && AUDIO.ctx) sirenN.gain.gain.setTargetAtTime(0, AUDIO.ctx.currentTime, .05); hudEl.style.display = 'none'; hudT = 0; } // quiet while paused
      else if (chase) { sirenUpdate(performance.now()/1000); hudT -= dt; if (hudT <= 0) { hudT = .1; hudEl.style.display = 'block';
        const n = clampN(Math.round(chase.heat), 1, 5); hudEl.textContent = `Police ${'★'.repeat(n)}${'☆'.repeat(5 - n)}  ${Math.round(chase.t)} s` + (chase.esc > 0 ? `  ·  hidden ${Math.min(8, Math.round(chase.esc))}/8` : ''); } }
      lmat.uniforms.uScale.value = g.R.domElement.height/(2*Math.tan(g.cam.fov*Math.PI/360));
    },
  };
  Object.defineProperties(mod, {
    heat: { get: () => chase ? chase.heat : 0, enumerable: true },
    cars: { get: () => traffic, enumerable: true },
    police: { get: () => cops, enumerable: true },
    lamps: { get: () => lgeo.drawRange.count + ':' + pgeo.drawRange.count, enumerable: true },
    spikes: { get: () => spikeMesh.count, enumerable: true },
    tris: { get: () => TYPE_GEO.concat([COP_GEO]).map(geo => geo.index ? geo.index.count/3 : geo.attributes.position.count/3), enumerable: true }
  });
  mod.onNearMiss = [];
  return MOD.add(mod);
})();
