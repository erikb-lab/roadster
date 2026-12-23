/* Walk: get out of the car in free drive and walk the world. Y gets in or out. The car stays parked
   while you walk; G whistles it to you. Everything is drawn in code, no assets. */
(() => {
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, f) => a + (b - a)*f;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const JOINTS = ['pelvis', 'spine', 'head', 'armL', 'elbowL', 'handL', 'armR', 'elbowR', 'handR', 'hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR'];
  const JI = Object.fromEntries(JOINTS.map((n, i) => [n, i*3]));
  // Joint tree: name, parent, offset from the parent. The pelvis sits 1 m above the feet
  const TOPO = [
    ['pelvis', null, [0, 1.0, 0]], ['spine', 'pelvis', [0, 0.1, 0]], ['head', 'spine', [0, 0.42, 0]],
    ['armL', 'spine', [0.25, 0.4, 0]], ['elbowL', 'armL', [0, -0.32, 0]], ['handL', 'elbowL', [0, -0.27, 0]],
    ['armR', 'spine', [-0.25, 0.4, 0]], ['elbowR', 'armR', [0, -0.32, 0]], ['handR', 'elbowR', [0, -0.27, 0]],
    ['hipL', 'pelvis', [0.11, -0.04, 0]], ['kneeL', 'hipL', [0, -0.44, 0]], ['ankleL', 'kneeL', [0, -0.42, 0]],
    ['hipR', 'pelvis', [-0.11, -0.04, 0]], ['kneeR', 'hipR', [0, -0.44, 0]], ['ankleR', 'kneeR', [0, -0.42, 0]]];
  // Which palette tints each joint: hood (outfit top), jeans, or white (no tint)
  const PAL_OF = { pelvis: 'jeans', spine: 'hood', head: 'white', armL: 'hood', elbowL: 'hood', handL: 'white', armR: 'hood', elbowR: 'hood', handR: 'white', hipL: 'jeans', kneeL: 'jeans', ankleL: 'white', hipR: 'jeans', kneeR: 'jeans', ankleR: 'white' };
  const OUTFITS = [
    { name: 'Red', hood: 0xe8111c, jeans: 0x2f4f7f }, { name: 'Blue', hood: 0x2f7bd6, jeans: 0x23262d },
    { name: 'Grey', hood: 0x6b6f78, jeans: 0x3b4a63 }, { name: 'Lime', hood: 0x9bd13c, jeans: 0x2f4f7f },
    { name: 'Black', hood: 0x1d1f24, jeans: 0x4a4f5a }];
  const LOOKS = ['casual', 'astronaut', 'racer', 'hotdog'];
  const LOOK_NAME = { casual: 'Casual', astronaut: 'Astronaut', racer: 'Racer', hotdog: 'Hot dog' };
  const WHITE = 0xffffff;

  // ---- geometry -------------------------------------------------------------
  // Shapes are baked into their joint's frame with a flat colour and a soft shade from the normal (cheap ambient occlusion).
  // Tinted parts are white and take the outfit colour from the joint palette.
  const M4 = new THREE.Matrix4(), QT = new THREE.Quaternion(), EU = new THREE.Euler(), SC = new THREE.Vector3(), PV = new THREE.Vector3();
  function part(list, joint, geo, p, col, o = {}) {
    const r = o.rot || [0, 0, 0], s = o.s || [1, 1, 1];
    QT.setFromEuler(EU.set(r[0], r[1], r[2])); PV.set(p[0], p[1], p[2]); SC.set(s[0], s[1], s[2]); M4.compose(PV, QT, SC);
    const g = geo.toNonIndexed(); geo.dispose(); g.applyMatrix4(M4);
    const c = new THREE.Color(col), n = g.attributes.position.count, C = new Float32Array(n*3), N = g.attributes.normal.array;
    // Baked key light from the upper front, so folds, sleeves and shoes read even in warm sunset light
    const LX = .45, LY = .8, LZ = .4, LL = Math.hypot(LX, LY, LZ);
    for (let i = 0; i < n; i++) { const d = (N[i*3]*LX + N[i*3+1]*LY + N[i*3+2]*LZ)/LL, k = .4 + .6*(d*.5 + .5); C[i*3] = c.r*k; C[i*3+1] = c.g*k; C[i*3+2] = c.b*k; }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); list.push([joint, g, o.metal ? col : null]);
  }
  function mergeGeos(gs) {
    let n = 0; for (const g of gs) n += g.attributes.position.count;
    const P = new Float32Array(n*3), N = new Float32Array(n*3), C = new Float32Array(n*3); let o = 0;
    for (const g of gs) { P.set(g.attributes.position.array, o*3); N.set(g.attributes.normal.array, o*3); C.set(g.attributes.color.array, o*3); o += g.attributes.position.count; }
    const m = new THREE.BufferGeometry();
    m.setAttribute('position', new THREE.BufferAttribute(P, 3)); m.setAttribute('normal', new THREE.BufferAttribute(N, 3)); m.setAttribute('color', new THREE.BufferAttribute(C, 3));
    return m;
  }
  // One look's shapes. lod: the light crowd version (fewer faces, no eyes)
  function lookParts(look, hair, lod) {
    const L = [], RS = lod ? 6 : 14, SS = lod ? [6, 4] : [12, 9];
    const E = (j, r, p, col, s, o) => part(L, j, new THREE.SphereGeometry(r, SS[0], SS[1]), p, col, { s, ...o });
    const C = (j, rt, rb, len, p, col, o) => part(L, j, new THREE.CylinderGeometry(rt, rb, len, RS, 1), p, col, o);
    const SKIN = 0xf1c3a0, DARK = 0x17181c, HAIR = [0x3b2a1e, 0x2a1d14, 0x6b3d1f][hair % 3] , TINT = 0xffffff;
    // Limbs: tapered, each joint has a ball of the same colour, so there is never a gap in any pose
    const limbs = (col, hand, legCol, shoe, sole, sleeve) => {
      for (const s of ['L', 'R']) {
        const sx = s === 'L' ? 1 : -1;
        E('hip' + s, .105, [0, 0, 0], legCol, [1, 1, 1]);
        C('hip' + s, .105, .085, .44, [0, -.22, 0], legCol);
        E('knee' + s, .085, [0, 0, 0], legCol, [1, 1, 1]);
        C('knee' + s, .085, .06, .42, [0, -.21, 0], legCol);
        E('ankle' + s, .06, [0, 0, 0], shoe, [1, 1, 1]);
        if (!lod) {
          E('ankle' + s, .062, [0, -.035, .05], shoe, [.86, .74, 1.95]); // sneaker body
          part(L, 'ankle' + s, new THREE.BoxGeometry(.12, .045, .27), [0, -.085, .05], sole); // dark sole
        } else C('ankle' + s, .06, .06, .1, [0, -.05, .04], shoe);
        E('arm' + s, .072, [0, 0, 0], sleeve, [1, 1, 1]); // shoulder ball
        C('arm' + s, .07, .056, .3, [0, -.15, 0], sleeve);
        E('elbow' + s, .056, [0, 0, 0], sleeve, [1, 1, 1]);
        C('elbow' + s, .056, .046, .27, [0, -.135, 0], sleeve);
        E('hand' + s, lod ? .05 : .05, [0, -.04, 0], hand, [.95, 1.25, .72]);
        if (!lod) E('hand' + s, .022, [sx*.034, -.03, .018], hand, [.6, 1.6, .6]); // thumb
      }
    };
    const head = (skin, hairStyle, eyesBaked) => {
      E('head', .125, [0, .12, 0], skin, [.92, 1.08, .98]);
      E('head', .09, [0, -.01, .03], skin, [1, .6, .95]); // jaw
      if (!lod) {
        for (const sx of [-1, 1]) E('head', .03, [sx*.124, .1, 0], skin, [.5, 1, .8]); // ears
        E('head', .026, [0, .095, .125], skin, [.7, 1.1, .9]); // nose
        for (const sx of [-1, 1]) E('head', .032, [sx*.045, .178, .11], 0x3b2a1e, [1.6, .32, .5]); // brows
      }
      if (eyesBaked) for (const sx of [-1, 1]) E('head', .02, [sx*.045, .135, .112], DARK, [1, 1.15, .6]);
      if (hairStyle === 0 || lod) E('head', .136, [0, .19, -.01], HAIR, [1.02, .72, 1.05]); // short
      if (hairStyle === 1) { E('head', .136, [0, .19, -.01], HAIR, [1.02, .72, 1.05]); E('head', .12, [0, .03, -.05], HAIR, [1.04, .95, .9]); for (const sx of [-1, 1]) E('head', .05, [sx*.11, .07, -.01], HAIR, [.6, 1.4, .9]); } // bob
      if (hairStyle === 2 && !lod) { E('head', .13, [0, .18, -.01], HAIR, [1.02, .68, 1.03]); for (let i = 0; i < 5; i++) { const a = -.9 + i*.45; C('head', 0, .03, .12, [Math.sin(a)*.07, .27, -.02 - Math.abs(a)*.01 ], HAIR, [1, 1, 1], { rot: [0, 0, -a*.8] }); } } // spiky
    };
    if (look === 'astronaut') {
      const SUIT = 0xf4f4f1, RED = 0xd7352a, GOLD = 0xd9a63a;
      E('pelvis', .18, [0, .03, 0], SUIT, [1.05, .78, .82]);
      E('spine', .215, [0, .36, 0], SUIT, [1.2, .95, .8]); E('spine', .19, [0, .12, 0], SUIT, [1.02, .9, .82]);
      if (!lod) { for (const y of [.22, .3]) C('spine', .222, .222, .018, [0, y, 0], RED, [1, 1, .82]); E('spine', .14, [0, .5, -.12], SUIT, [1.0, .95, .9]); }
      part(L, 'spine', new THREE.BoxGeometry(.3, .36, .14), [0, .26, -.25], 0xdedede); // life pack
      if (!lod) { C('spine', .05, .05, .3, [0, .26, -.33], 0x9ad0ff, [1, 1, 1]); for (const sx of [-1, 1]) C('spine', .01, .04, .1, [sx*.09, -.02, -.36], 0x6c6c6c); } // tank and thrusters
      E('head', .19, [0, .13, 0], SUIT, [1, 1.02, 1]); // helmet
      if (!lod) part(L, 'head', new THREE.SphereGeometry(.15, 12, 8, 0, Math.PI*2, 0, Math.PI*.6), [0, .13, .17], 0xd9a63a, { s: [.95, .9, .5], rot: [.2, 0, 0], metal: true }); // gold visor, out past the helmet shell
      limbs(SUIT, SUIT, SUIT, 0xdedede, 0x6c6c6c, SUIT);
    } else if (look === 'racer') {
      const SUIT = 0xe8111c, WH = 0xffffff, DK = 0x1b1b1b;
      E('pelvis', .17, [0, .03, 0], 0x1c1d22, [1.05, .78, .82]);
      E('spine', .205, [0, .36, 0], WH, [1.2, .95, .78]); E('spine', .18, [0, .12, 0], WH, [1.02, .9, .8]);
      if (!lod) for (const sx of [-1, 1]) E('spine', .02, [sx*.02, .4, .2], WH, [.4, 3.5, 1]);
      E('head', .15, [0, .13, 0], WH, [1, 1.02, 1]); if (!lod) E('head', .12, [0, .12, .09], DK, [1.1, .72, .6]);
      limbs(WH, DK, 0x1c1d22, 0x202020, SUIT, WH);
    } else if (look === 'hotdog') {
      const RED = 0xd7352a, BUN = 0xc9843e, MUST = 0xf2c12e;
      E('spine', .2, [0, .36, 0], RED, [1.14, .95, .78]); E('spine', .17, [0, .12, 0], RED, [1.02, .9, .8]);
      if (!lod) C('spine', .036, .036, .5, [0, .3, .17], MUST, [1, 1, .9]);
      E('pelvis', .17, [0, .03, 0], RED, [1.05, .78, .82]);
      head(SKIN, 0, true);
      E('head', .22, [0, .27, 0], BUN, [1.3, .58, 1.2]); E('head', .2, [0, .05, 0], BUN, [1.25, .5, 1.1]);
      limbs(RED, RED, RED, MUST, MUST, RED);
    } else { // casual: a hoodie with a hood, jeans, sneakers, hair and face
      E('pelvis', .17, [0, .03, 0], TINT, [1.05, .75, .8]);
      E('spine', .2, [0, .36, 0], TINT, [1.22, .95, .78]); E('spine', .17, [0, .13, 0], TINT, [1, .9, .8]);
      C('spine', .175, .18, .05, [0, .06, 0], TINT); // hem
      if (!lod) {
        E('spine', .15, [0, .5, -.12], TINT, [1, .95, .9]); // hood on the back
        E('spine', .12, [0, .14, .17], 0xbdbdbd, [1.4, .22, .55]); // front pocket
        for (const sx of [-1, 1]) C('spine', .006, .006, .14, [sx*.04, .3, .2], 0xeeeeee); // drawstrings
      }
      head(SKIN, hair, false);
      limbs(TINT, SKIN, TINT, 0xf4f4f1, 0x23262d, TINT);
    }
    // Merge per joint into one geometry, and keep metal parts apart
    const by = {}, metal = [];
    for (const [j, g, m] of L) { if (typeof m === 'number') metal.push([j, g, m]); else (by[j] = by[j] || []).push(g); }
    return { parts: Object.entries(by).map(([j, gs]) => [j, mergeGeos(gs)]), metal };
  }
  const GEO = {};
  // Geometry per look, hair style and level of detail, built once and shared
  const geosFor = (look, hair = 0, lod = false) => { const k = look + '|' + hair + '|' + lod; return GEO[k] || (GEO[k] = lookParts(look, hair, lod)); };
  function palFor(look, outfit) {
    const o = OUTFITS[outfit] || OUTFITS[0];
    if (look === 'astronaut') return { hood: 0xf4f4f1, jeans: 0xe6e6e3, white: 0xffffff };
    if (look === 'racer') return { hood: 0xe8111c, jeans: 0x1c1d22, white: 0xffffff };
    if (look === 'hotdog') return { hood: 0xffffff, jeans: 0xffffff, white: 0xffffff };
    return { hood: o.hood, jeans: o.jeans, white: 0xffffff };
  }

  // ---- rig and pose ---------------------------------------------------------
  function buildJoints(root) {
    const J = {};
    for (const [n, par, off] of TOPO) { J[n] = new THREE.Object3D(); J[n].position.set(off[0], off[1], off[2]); if (par) J[par].add(J[n]); else root.add(J[n]); }
    return J;
  }
  const A = new Float32Array(46), S = Math.sin, C = Math.cos;
  // Target angles for a named pose into out. Joint angles are 3 per joint; out[45] is the pelvis height
  function poseTo(name, t, out) {
    out.fill(0);
    const set = (n, x, y = 0, z = 0) => { const i = JI[n]; out[i] = x; out[i+1] = y; out[i+2] = z; };
    switch (name) {
      case 'walk': case 'run': {
        const run = name === 'run', a = run ? .95 : .5, sw = S(t), sl = S(t + Math.PI);
        set('hipL', -a*sw); set('hipR', -a*sl); set('kneeL', .55*Math.max(0, -sw) + (run ? .25 : 0)); set('kneeR', .55*Math.max(0, -sl) + (run ? .25 : 0));
        set('armL', a*.9*sl, 0, -.04); set('armR', a*.9*sw, 0, .04); set('elbowL', run ? -1.15 : -.45); set('elbowR', run ? -1.15 : -.45);
        set('spine', run ? .2 : .04, -.12*sw*(run ? 1.3 : 1)); set('pelvis', 0, .08*sw*(run ? 1.4 : 1)); out[45] = (run ? -.05 : 0) + (run ? .05 : .025)*C(2*t); break;
      }
      case 'crouch': set('hipL', -.9); set('kneeL', 1.2); set('hipR', -.9); set('kneeR', 1.2); set('armL', .5, 0, .1); set('armR', .5, 0, -.1); set('elbowL', -.5); set('elbowR', -.5); set('spine', .25); out[45] = -.22; break;
      case 'swim': { const k = S(t*3.4); set('armL', -1.6 + 1.4*k, 0, .1); set('armR', -1.6 - 1.4*k, 0, -.1); set('elbowL', -.25); set('elbowR', -.25); set('hipL', -.25*S(t*5)); set('hipR', -.25*S(t*5 + 1.6)); set('kneeL', .3 + .25*S(t*5)); set('kneeR', .3 + .25*S(t*5 + 1.6)); set('spine', 0, .2*k); break; }
      case 'dance': { const b = S(t*6); set('armL', -2.1 + .5*b, 0, .7); set('armR', -2.1 - .5*b, 0, -.7); set('elbowL', -1.3); set('elbowR', -1.3); set('spine', .05*b, .15*S(t*3)); set('hipL', .1*b); set('hipR', -.1*b); set('kneeL', .15*(1 - b)); set('kneeR', .15*(1 + b)); out[45] = .05*Math.abs(b); break; }
      case 'robot': { const q = Math.floor(t*4)/4; set('armL', -1.57*(Math.floor(q*2) % 2), 0, 0); set('elbowL', -1.57*((Math.floor(q*4)) % 2)); set('armR', -1.57*((Math.floor(q*2) + 1) % 2), 0, 0); set('elbowR', -1.57*((Math.floor(q*4) + 1) % 2)); set('head', 0, Math.floor(t*2) % 2 ? .4 : -.4); break; }
      case 'point': set('armR', -1.5, 0, -.1); set('elbowR', -.05); set('armL', .1, 0, .15); set('spine', .05, -.15); break;
      case 'flex': set('armL', -2.1, 0, .6); set('elbowL', -2.3); set('armR', -2.1, 0, -.6); set('elbowR', -2.3); set('spine', .05 + .03*S(t*4)); out[45] = .03*S(t*4); break;
      case 'sit': set('hipL', -1.45); set('hipR', -1.45); set('kneeL', 1.5); set('kneeR', 1.5); set('armL', .25, 0, .2); set('armR', .25, 0, -.2); set('elbowL', -.3); set('elbowR', -.3); set('spine', .08); set('head', 0, .1*S(t*.6)); out[45] = -.42; break;
      case 'selfie': set('armR', -2.5, 0, -.25); set('elbowR', -1.7); set('armL', .15, 0, .2); set('elbowL', -.3); set('head', .12, .2*S(t*1.4)); set('spine', .05, -.1); break;
      case 'hips': set('armL', .2, 0, .55); set('elbowL', -1.9); set('armR', .2, 0, -.55); set('elbowR', -1.9); set('spine', .04); break;
      case 'jump': set('armL', -2.5, 0, -.2); set('armR', -2.5, 0, .2); set('elbowL', -.2); set('elbowR', -.2); set('hipL', -.7); set('kneeL', .9); set('hipR', -.4); set('kneeR', .6); set('spine', .1); break;
      case 'fall': set('armL', -.9, 0, .9); set('armR', -.9, 0, -.9); set('elbowL', -.2); set('elbowR', -.2); set('hipL', -.25); set('kneeL', .2); set('hipR', .15); set('kneeR', .1); set('spine', -.12); break;
      case 'land': { const e = Math.exp(-t*9); set('hipL', .7*e); set('kneeL', e); set('hipR', .7*e); set('kneeR', e); set('armL', -.6*e, 0, .5*e); set('armR', -.6*e, 0, -.5*e); set('spine', .35*e); out[45] = -.2*e; break; }
      case 'flail': set('armL', 2.1*S(t*11), 0, -.6 + .4*S(t*7)); set('armR', 2.1*S(t*11 + 2), 0, .6 + .4*S(t*8 + 1)); set('elbowL', -1.1 - .4*S(t*9)); set('elbowR', -1.1 - .4*S(t*10));
        set('hipL', .9*S(t*9 + 1)); set('hipR', .9*S(t*8 + 2)); set('kneeL', .7 + .6*S(t*7)); set('kneeR', .7 + .6*S(t*6 + 1)); set('spine', .3*S(t*5)); out[45] = -.1; break;
      case 'sit': set('hipL', -1.45); set('kneeL', 1.45); set('hipR', -1.45); set('kneeR', 1.45); set('armL', -.9, 0, .05); set('armR', -.9, 0, -.05); set('elbowL', -.8); set('elbowR', -.8); set('spine', .2); out[45] = -.4; break;
      case 'wave': set('armR', -2.45, 0, -.25); set('elbowR', -.5 + .55*S(t*10)); set('armL', .08); break;
      case 'push': set('armR', -1.25, 0, -.05); set('elbowR', -.1); set('armL', .1); set('spine', .15); set('hipR', -.3); set('kneeR', .25); break;
      case 'dive': set('armL', -2.3, 0, .2); set('armR', -2.3, 0, -.2); set('elbowL', -.1); set('elbowR', -.1); set('hipL', -.4); set('hipR', -.4); set('kneeL', .4); set('kneeR', .4); out[45] = -.25; break;
      case 'getup': { const e = Math.exp(-t*4); set('armL', -1.6*e, 0, .8*e); set('armR', -1.6*e, 0, -.8*e); set('hipL', -.6*e); set('hipR', -.6*e); set('kneeL', .9*e); set('kneeR', .9*e); out[45] = -.3*e; break; }
      default: set('spine', .025*S(t*2.1), .05*S(t*.5)); set('head', 0, .35*S(t*.37) + .12*S(t*1.9)); set('armL', .06 + .03*S(t*2.1 + .5), 0, .1); set('armR', .06 + .03*S(t*2.1), 0, -.1); set('elbowL', -.65 + .05*S(t*2.1)); set('elbowR', -.65 + .05*S(t*2.1 + .4)); out[45] = .008*S(t*2.1);
    }
  }
  const POSE_RATE = 12;
  // Blend the joints towards a pose, and write them onto the tree
  function pose(cur, joints, name, t, dt) {
    poseTo(name, t, A); const k = 1 - Math.exp(-dt*POSE_RATE);
    for (let i = 0; i < 46; i++) cur[i] += (A[i] - cur[i])*k;
    for (const n of JOINTS) { const i = JI[n]; joints[n].rotation.set(cur[i], cur[i+1], cur[i+2]); }
    joints.pelvis.position.y = TOPO[0][2][1] + cur[45];
  }
  // The posable player: one mesh per joint, tinted by the outfit, eyes that blink, and metal visor parts
  const METAL = { metalness: .85, roughness: .18 };
  function fillBody(J, look, outfit, hair) {
    const { parts, metal } = geosFor(look, hair, false), pal = palFor(look, outfit), made = [];
    for (const [j, g] of parts) { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, metalness: 0, color: pal[PAL_OF[j]] })); J[j].add(m); made.push(m); }
    for (const [j, g, col] of metal) { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: col, ...METAL })); J[j].add(m); made.push(m); }
    return made;
  }
  function makePerson(look, outfit, hair = 0) {
    const root = new THREE.Group(), J = buildJoints(root), cur = new Float32Array(46), made = fillBody(J, look, outfit, hair);
    const eyes = [];
    if (look !== 'hotdog') for (const sx of [-1, 1]) { // eyes: a white ball with a pupil, squeezed for a blink
      const e = new THREE.Group(); e.position.set(sx*.045, .135, .1);
      const w = new THREE.Mesh(new THREE.SphereGeometry(.024, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .4 }));
      const k = new THREE.Mesh(new THREE.SphereGeometry(.014, 8, 6), new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: .3 }));
      k.position.z = .014; e.add(w, k); J.head.add(e); eyes.push(e);
    }
    root.userData = { J, cur, look, outfit, hair, made, eyes, blink: 2 + Math.random()*3, idle: 0, emote: null, emoteT: 0, pose: (name, t, dt = 1/60) => pose(cur, J, name, t, dt) };
    return root;
  }
  // Blink and look-around for the player's head
  function blinkEyes(ud, dt) {
    ud.blink -= dt; const closed = ud.blink < .12 && ud.blink > 0; if (ud.blink <= 0) ud.blink = 2.5 + Math.random()*3;
    for (const e of ud.eyes) e.scale.y = closed ? .12 : 1;
  }

  // ---- terrain and solids ---------------------------------------------------
  let g = null, mod = null, person = null, crowd = null, WK = null, WKX = null, tBtn = null, wBtn = null;
  const ob = { i: -1 };
  const groundRaw = (x, z) => g.T.at(x, z, ob).h;
  // Highest solid top under (x, z) that the feet can reach, at most max above y
  function solidTop(x, z, y, max) {
    const L = g.T.solidsAt(x, z); let best = -1e9; if (!L) return best;
    for (const b of L) {
      if (b.r) { if (Math.hypot(x - b.x, z - b.z) < b.r && b.h <= y + max && b.h > best) best = b.h; }
      else { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.a || 0), s = Math.sin(b.a || 0), X = c*dx - s*dz, Y = s*dx + c*dz; if (Math.abs(X) < b.hx && Math.abs(Y) < b.hz && b.top <= y + max && b.top > best) best = b.top; }
    }
    return best;
  }
  const groundAt = (x, y, z) => Math.max(groundRaw(x, z), solidTop(x, z, y, .45));
  // Push the body (radius rad) out of solids that are too tall to step onto
  function pushOut(p, rad) {
    const L = g.T.solidsAt(p.x, p.z); if (!L) return;
    for (const b of L) {
      if (b.r) {
        const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz), R = b.r + rad;
        if (b.h <= p.y + .45 || d >= R) continue;
        if (d > 1e-4) { p.x = b.x + dx*R/d; p.z = b.z + dz*R/d; } else p.x = b.x + R;
      } else {
        if (b.top <= p.y + .45) continue;
        const dx = p.x - b.x, dz = p.z - b.z, c = Math.cos(b.a || 0), s = Math.sin(b.a || 0), X = c*dx - s*dz, Y = s*dx + c*dz, hx = b.hx + rad, hz = b.hz + rad;
        if (Math.abs(X) >= hx || Math.abs(Y) >= hz) continue;
        if (hx - Math.abs(X) < hz - Math.abs(Y)) { const nX = (X < 0 ? -hx : hx) - X; p.x += c*nX; p.z -= s*nX; }
        else { const nY = (Y < 0 ? -hz : hz) - Y; p.x += s*nY; p.z += c*nY; }
      }
    }
  }
  // Is the point (x, y, z) inside a solid, with margin m
  function inSolid(x, y, z, m) {
    const L = g.T.solidsAt(x, z); if (!L) return false;
    for (const b of L) {
      if (b.r) { if (b.h > y && Math.hypot(x - b.x, z - b.z) < b.r + m) return true; }
      else if (b.top > y) { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.a || 0), s = Math.sin(b.a || 0), X = c*dx - s*dz, Y = s*dx + c*dz; if (Math.abs(X) < b.hx + m && Math.abs(Y) < b.hz + m) return true; }
    }
    return false;
  }

  // ---- state ----------------------------------------------------------------
  const P = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, grounded: true, jumps: 0, landT: 9, rag: null, tx: 0, tz: 0, t: 0, ph: 0, sq: 0, jumpWait: 0, swim: false, lean: 0, prevYaw: 0, idle: 0, emote: null };
  const W8 = { on: false, jet: false, ride: null, mode: 'walk', el: 0, from: null, to: null, camYaw: 0, camPitch: .32, camD: 3.9, whistle: false, arrive: false, pushT: 0, stick: null, stickId: -1, lookId: -1, lx: 0, ly: 0, pendingJump: false, gpY: false, gpA: false, mouse: false };
  const BR = { thr: 0, brk: 1, steer: 0, tc: true, noRev: true, boost: false, hover: false, hand: false, down: false, spin: false, hold: false, ty: 0, rx: 0, ry: 0, analog: false, soft: true, fan: false, refill: false, freeLift: false };
  const ZM = new THREE.Matrix4().makeScale(0, 0, 0);
  const SEA = -3.4, DOOR = 1.05; // the sea height on the coast and island maps // the door is this far out from the car's centre line
  const carDoor = () => { const me = g.me, s = Math.sin(me.yaw), c = Math.cos(me.yaw); return { x: me.x + c*DOOR, z: me.z - s*DOOR }; };
  const carSlow = () => Math.abs(g.me.vx) < 2 && !g.me.air;
  const carDist = (x, z) => Math.hypot(g.me.x - x, g.me.z - z);
  const grav = () => (g.T.def && g.T.def.g) || 9.81;

  // ---- sound and effects ----------------------------------------------------
  let AC = null;
  function doorSound() { // a clunk from an oscillator and a noise burst
    try {
      if (AUDIO.muted) return;
      AC = AC || new (window.AudioContext || window.webkitAudioContext)(); const t = AC.currentTime, o = AC.createOscillator(), gn = AC.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(52, t + .14);
      gn.gain.setValueAtTime(.55, t); gn.gain.exponentialRampToValueAtTime(.001, t + .24); o.connect(gn).connect(AC.destination); o.start(t); o.stop(t + .26);
      const n = AC.createBuffer(1, AC.sampleRate*.05 | 0, AC.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random()*2 - 1)*(1 - i/d.length);
      const ns = AC.createBufferSource(), hp = AC.createBiquadFilter(), ng = AC.createGain(); ns.buffer = n; hp.type = 'highpass'; hp.frequency.value = 1400; ng.gain.value = .35;
      ns.connect(hp).connect(ng).connect(AC.destination); ns.start(t + .18);
    } catch { /* no sound in this browser */ }
  }
  const dust = (x, y, z, n) => { for (let i = 0; i < n; i++) g.puff(x + Math.random()*.6 - .3, y + .05, z + Math.random()*.6 - .3, Math.random()*2 - 1, .6, Math.random()*2 - 1, .4, .3, 1, { grow: .7, life: .5 }); };

  // ---- crowd ----------------------------------------------------------------
  const CROWD_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, metalness: 0 });
  // One InstancedMesh per joint for all 24 people, each person's joints posed in code
  function buildCrowd(n) {
    const root = new THREE.Group(), meshes = {}, geos = geosFor('casual', 0, true).parts;
    for (const [j, geo] of geos) { const im = new THREE.InstancedMesh(geo, CROWD_MAT, n); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; meshes[j] = im; root.add(im); }
    const people = [];
    for (let k = 0; k < n; k++) {
      const top = new THREE.Object3D(), J = buildJoints(top), out = OUTFITS[k % OUTFITS.length], pal = { hood: out.hood, jeans: out.jeans, white: WHITE };
      for (const j in meshes) meshes[j].setColorAt(k, new THREE.Color(pal[PAL_OF[j]]));
      people.push({ top, J, cur: new Float32Array(46), x: 0, y: 0, z: 0, yaw: 0, tx: 0, tz: 0, home: null, mode: 'wander', wait: Math.random()*3, ph: Math.random()*TAU, clock: 0, look: 0, wave: 0, dive: 0, dvx: 0, dvz: 0, gy: 0, gyT: 0, live: false, ag: 0 });
    }
    for (const j in meshes) meshes[j].instanceColor.needsUpdate = true;
    return { root, meshes, people };
  }
  // Pavements: beside the track, off the road, away from solids
  // Spots that suit a track better than the road edge: the island beach towels and the dancers at the stage front
  const SPOTS = { island: { beach: [-470, -240, 338, 360], stage: { x: -262, z: 246 }, front: [-269, 256], volcano: { x: 770, z: 190 }, village: [-470, -300, 155, 210], deck: [-226, -204, 690, 880] } };
  // Moon footprints: one InstancedMesh of 200 prints, the oldest is reused after that
  let prints = null, printN = 0;
  const PRINT_M = new THREE.Matrix4(), PRINT_Q = new THREE.Quaternion(), PRINT_E = new THREE.Euler(), PRINT_P = new THREE.Vector3(), PRINT_S = new THREE.Vector3(1, 1, 1);
  function buildPrints() {
    const m = new THREE.InstancedMesh(new THREE.CircleGeometry(.5, 12), new THREE.MeshBasicMaterial({ color: 0xd9d4ca, transparent: true, opacity: .9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 200);
    m.name = 'prints'; m.frustumCulled = false; PRINT_M.makeScale(0, 0, 0); for (let i = 0; i < 200; i++) m.setMatrixAt(i, PRINT_M); return m;
  }
  function printAt() {
    if (!prints || !W8.on) return;
    PRINT_E.set(-Math.PI/2, 0, P.yaw); PRINT_Q.setFromEuler(PRINT_E); PRINT_P.set(P.x, P.y + .03, P.z); PRINT_S.set(.85, 1, 1.5);
    PRINT_M.compose(PRINT_P, PRINT_Q, PRINT_S); prints.setMatrixAt(printN % 200, PRINT_M); printN++; prints.instanceMatrix.needsUpdate = true;
  }
  // Eight benches on the island promenade, one merged mesh (one draw call)
  let benches = null;
  function buildBenches() {
    const L = [], T = g.T, WOOD = 0x9b6b3f, IRON = 0x2b2f36;
    for (let i = 0; i < 8; i++) {
      const x = -446 + i*24, z = 328, y = T.at(x, z, ob).h;
      if (!(y > -3)) continue;
      part(L, 'b', new THREE.BoxGeometry(1.6, .08, .45), [x, y + .45, z], WOOD);
      part(L, 'b', new THREE.BoxGeometry(1.6, .5, .05), [x, y + .85, z - .22], WOOD, { rot: [-.12, 0, 0] });
      for (const sx of [-.7, .7]) part(L, 'b', new THREE.BoxGeometry(.07, .45, .4), [x + sx, y + .22, z], IRON);
    }
    const m = new THREE.Mesh(mergeGeos(L.map(e => e[1])), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 }));
    m.name = 'benches'; return m;
  }
  function placeCrowd() {
    const T = g.T, n = g.qual <= 0 ? 8 : g.qual === 1 ? 16 : 24, sp = SPOTS[T.def.id];
    for (let k = 0; k < crowd.people.length; k++) {
      const q = crowd.people[k]; q.live = k < n; q.top.visible = q.live; q.mode = 'wander'; q.dance = false; if (!q.live) continue;
      const kind = sp ? k % 5 : -1; // 0 dancer at the stage, 1 beach towel, 2 road edge as usual, 3 village, 4 carrier deck crew
      if (kind === 0) { const a = Math.random()*TAU, r = 2 + Math.random()*3, x = sp.front[0] + Math.cos(a)*r, z = sp.front[1] + Math.sin(a)*r; if (!inSolid(x, 0, z, .4) && T.at(x, z, ob).surf !== 2) { q.home = { x, z }; q.dance = true; q.wait = 0; } }
      const offRoad = (x, z) => Math.abs(T.at(x, z, ob).d) > T.half + 1 && T.at(x, z, ob).surf !== 2 && !inSolid(x, 0, z, 2);
      if (kind === 1) for (let tries = 0; tries < 8 && !q.home; tries++) { const x = sp.beach[0] + Math.random()*(sp.beach[1] - sp.beach[0]), z = sp.beach[2] + Math.random()*(sp.beach[3] - sp.beach[2]); if (offRoad(x, z)) q.home = { x, z }; }
      if (kind === 3) for (let tries = 0; tries < 8 && !q.home; tries++) { const x = sp.village[0] + Math.random()*(sp.village[1] - sp.village[0]), z = sp.village[2] + Math.random()*(sp.village[3] - sp.village[2]); if (offRoad(x, z)) q.home = { x, z }; }
      if (kind === 4) for (let tries = 0; tries < 8 && !q.home; tries++) { const x = sp.deck[0] + Math.random()*(sp.deck[1] - sp.deck[0]), z = sp.deck[2] + Math.random()*(sp.deck[3] - sp.deck[2]), y = groundAt(x, 20, z); if (y > 4 && y < 6.5) { q.home = { x, z }; q.crew = true; } } // carrier deck at height 5
      for (let tries = 0; tries < 16 && !q.home; tries++) {
        const i = Math.floor(Math.random()*T.N), side = Math.random() < .5 ? -1 : 1, d = Math.min(T.wall - 1.5, T.half + 2 + Math.random()*4)*side;
        const x = T.X[i] + T.TZ[i]*d, z = T.Z[i] - T.TX[i]*d;
        if (T.at(x, z, ob).surf !== 2 && !inSolid(x, 0, z, 2)) q.home = { x, z };
      }
      if (!q.home) { q.live = false; q.top.visible = false; continue; }
      q.x = q.tx = q.home.x; q.z = q.tz = q.home.z; q.gy = q.y = q.crew ? groundAt(q.x, 20, q.z) : groundRaw(q.x, q.z); q.yaw = Math.random()*TAU; q.wait = Math.random()*3;
      if (q.dance) q.yaw = Math.atan2(sp.stage.x - q.x, sp.stage.z - q.z); // dancers face the stage
      if (q.crew) q.wait = 1e9; // deck crew stand still, so they never walk off the edge
    }
  }
  const CAR_DANGER = 7.5;
  function updateCrowd(dt) {
    if (!crowd || !g.T) return;
    const me = g.me, speed = Math.abs(me.vx), fx = Math.sin(me.yaw), fz = Math.cos(me.yaw), wr = [];
    const sp = SPOTS[g.T.def.id], pe = W8.on && P.emote ? P.emote.n : null; // the emote you are doing on foot, copied by the crowd near you
    for (const q of crowd.people) {
      if (!q.live) continue;
      const dx = q.x - me.x, dz = q.z - me.z, d = Math.hypot(dx, dz);
      q.gyT -= dt; if (q.gyT <= 0) { q.gyT = .25; q.gy = q.crew ? groundAt(q.x, 20, q.z) : groundRaw(q.x, q.z); }
      q.clock += dt;
      // A fast car ahead or beside: dive out of its way. It can never hit anyone
      if (q.mode === 'wander' && speed > 3.5 && d < CAR_DANGER && dx*fx + dz*fz > -2) {
        const side = dx*fz - dz*fx, s = side >= 0 ? 1 : -1; q.mode = 'dive'; q.dive = 0; q.dvx = fz*s; q.dvz = -fx*s;
      }
      let anim = 'idle', spd = 0;
      if (q.mode === 'dive') { q.dive += dt; anim = q.dive < .45 ? 'dive' : 'getup'; if (q.dive < .45) { q.x += q.dvx*3*dt; q.z += q.dvz*3*dt; } if (q.dive > 1.5) { q.mode = 'wander'; q.wait = 1 + Math.random()*2; q.tx = q.x; q.tz = q.z; } }
      else if (pe && q.mode === 'wander' && Math.hypot(q.x - P.x, q.z - P.z) < 14) anim = pe; // the crowd copies your emote
      else if (W8.on && !P.grounded && P.vy > 0 && q.mode === 'wander' && Math.hypot(q.x - P.x, q.z - P.z) < 12) anim = 'wave'; // cheer a jump nearby
      else if (sp && sp.volcano && q.mode === 'wander' && q.home && Math.hypot(q.home.x - sp.volcano.x, q.home.z - sp.volcano.z) < 150 && q.clock % 9 < 3) anim = 'point'; // point at the volcano
      else if (q.dance) anim = 'dance';
      else if (q.wave > 0) { q.wave -= dt; anim = 'wave'; }
      else if (q.wait > 0) q.wait -= dt;
      else {
        if (Math.hypot(q.tx - q.x, q.tz - q.z) < .3 || q.ag > 7) { const a = Math.random()*TAU, r = 3 + Math.random()*8, tx = q.home.x + Math.cos(a)*r, tz = q.home.z + Math.sin(a)*r; if (!inSolid(tx, 0, tz, 1.2)) { q.tx = tx; q.tz = tz; } q.wait = Math.random() < .5 ? 1.5 + Math.random()*3 : 0; q.ag = 0; }
        const ex = q.tx - q.x, ez = q.tz - q.z;
        if (Math.hypot(ex, ez) > .3) { spd = 1.3; q.yaw += wrap(Math.atan2(ex, ez) - q.yaw)*Math.min(1, dt*5); q.x += Math.sin(q.yaw)*spd*dt; q.z += Math.cos(q.yaw)*spd*dt; q.ag += dt; anim = 'walk'; }
      }
      if (q.mode === 'wander' && inSolid(q.x, 0, q.z, .4)) { q.x = q.home.x; q.z = q.home.z; q.tx = q.x; q.tz = q.z; }
      // Look at the car when it is near, else at the way ahead
      const look = d < 14 && anim !== 'dive' ? wrap(Math.atan2(-dx, -dz) - q.yaw) : 0;
      q.look += (clamp(look, -1.2, 1.2) - q.look)*Math.min(1, dt*3);
      q.ph += anim === 'walk' ? spd*3.9*dt : 0;
      if (!Number.isFinite(q.gy)) q.gy = 0;
      q.y = q.gy; q.top.position.set(q.x, q.y, q.z); q.top.rotation.set(anim === 'dive' ? -.9*Math.min(1, q.dive*4) : 0, q.yaw, 0);
      pose(q.cur, q.J, anim, anim === 'walk' ? q.ph : anim === 'dive' || anim === 'getup' ? q.dive : q.clock, dt);
      q.J.head.rotation.y += q.look;
    }
    for (let k = 0; k < crowd.people.length; k++) {
      const q = crowd.people[k];
      if (!q.live) { for (const j in crowd.meshes) crowd.meshes[j].setMatrixAt(k, ZM); continue; }
      q.top.updateMatrixWorld(true);
      for (const j in crowd.meshes) crowd.meshes[j].setMatrixAt(k, q.J[j].matrixWorld);
    }
    for (const j in crowd.meshes) crowd.meshes[j].instanceMatrix.needsUpdate = true;
  }

  // ---- walker ---------------------------------------------------------------
  function teleportNearCar() {
    const d = carDoor(), yaw = g.me.yaw; P.x = d.x + Math.cos(yaw)*.5; P.z = d.z - Math.sin(yaw)*.5; P.y = groundAt(P.x, g.me.y, P.z);
    P.vx = P.vy = P.vz = 0; P.grounded = true; P.yaw = yaw; W8.camYaw = yaw;
  }
  function setOnFoot(on) {
    W8.on = on; document.body.classList.toggle('onfoot', on); if (person) person.visible = on;
  }
  function startWalk(mode) {
    if (mode === 'exit') g.store.set('walk.exits', (g.store.get('walk.exits', 0) | 0) + 1);
    setOnFoot(true); W8.mode = mode; W8.el = 0; W8.whistle = false; P.vx = P.vy = P.vz = 0; P.rag = null; P.jumps = 0; P.landT = 9; W8.camYaw = P.yaw; W8.camPitch = .32;
  }
  // Big wheel on the island: Y at the foot sits you in the nearest cabin of the island's 16 cabins (one InstancedMesh)
  const WHEEL = { x: -255, z: 402 };
  let CAB = null; const CM = new THREE.Matrix4(), CV = new THREE.Vector3();
  function cabinMesh() {
    if (CAB) return CAB;
    g.W.scene.traverse(o => { if (!CAB && o.isInstancedMesh && o.count === 16) { o.updateMatrixWorld(true); o.getMatrixAt(0, CM); CV.setFromMatrixPosition(CM).applyMatrix4(o.matrixWorld); if (Math.abs(CV.z - WHEEL.z) < 1 && Math.abs(CV.x - WHEEL.x) < 40) CAB = o; } });
    return CAB;
  }
  function cabinAt(i) { CAB.getMatrixAt(i, CM); return CV.setFromMatrixPosition(CM).applyMatrix4(CAB.matrixWorld); }
  function rideStart() {
    if (W8.jet || !cabinMesh() || g.G.track !== 'island') return false;
    let best = -1, bd = 1e9;
    for (let i = 0; i < 16; i++) { const c = cabinAt(i), d = Math.hypot(c.x - P.x, c.z - P.z) + Math.abs(c.y - P.y)*.2; if (d < bd) { bd = d; best = i; } }
    if (bd > 9) return false;
    W8.ride = best; P.vx = P.vy = P.vz = 0; P.grounded = false; P.emote = null; g.say('Big wheel', 'Y to get off', 1.6); return true;
  }
  function rideEnd() {
    const x = WHEEL.x - 5, z = WHEEL.z; W8.ride = null; P.x = x; P.z = z; P.y = groundRaw(x, z); P.grounded = true; P.vy = 0;
  }
  function rideStep(dt) {
    if (!cabinMesh()) { W8.ride = null; return; }
    const c = cabinAt(W8.ride); P.x = c.x; P.y = c.y - 1.1; P.z = c.z; P.vx = P.vy = P.vz = 0; P.yaw = 0; P.t += dt;
    W8.camYaw = 0; W8.camPitch = .22; W8.ridePull = 9; // the camera stands outside the cabin and looks across the wheel
    if (person) { person.position.set(P.x, P.y, P.z); person.rotation.set(0, P.yaw, 0); const ud = person.userData; ud.pose('sit', P.t, dt); blinkEyes(ud, dt); }
  }
  // Orbit: the astronaut floats out on a jet pack, the car stays in orbit and can be re-boarded
  const inOrbit = () => !!(MOD.by.space && MOD.by.space.active);
  function jetOut() {
    const me = g.me; P.x = me.x; P.z = me.z; P.y = me.y + 1.5; P.yaw = me.yaw; P.tx = P.tz = 0; P.grounded = false;
    startWalk('exit'); W8.mode = 'walk'; W8.jet = true; applyLook(); doorSound(); return true;
  }
  function flyJet(dt) {
    W8.pendingJump = false;
    const K = g.K, s = Math.sin(W8.camYaw), c = Math.cos(W8.camYaw);
    const fwd = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0), side = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0);
    const up = (K.Space ? 1 : 0) - (K.KeyX ? 1 : 0), boost = K.ShiftLeft || K.ShiftRight ? 2.6 : 1;
    const ax = s*fwd + c*side, az = c*fwd - s*side, len = Math.hypot(ax, up, az) || 1;
    const on = fwd || side || up, ix = ax/len, iy = up/len, iz = az/len;
    if (on) { P.vx += ix*7*boost*dt; P.vy += iy*7*boost*dt; P.vz += iz*7*boost*dt; }
    const damp = Math.exp(-dt*.35); P.vx *= damp; P.vy *= damp; P.vz *= damp;
    const sp = Math.hypot(P.vx, P.vy, P.vz), vmax = 9*boost; if (sp > vmax) { P.vx *= vmax/sp; P.vy *= vmax/sp; P.vz *= vmax/sp; }
    P.x += P.vx*dt; P.y += P.vy*dt; P.z += P.vz*dt; P.grounded = false; P.t += dt;
    if (on && Math.random() < dt*30) g.puff(P.x - ix*.45, P.y - iy*.45, P.z - iz*.45, -ix*2, -iy*2, -iz*2, .35, .8, 1, { grow: .5, life: .4 }); // jet gas
    P.yaw += dt*.35; P.tx = .12*Math.sin(P.t*.7); P.tz = .18*Math.cos(P.t*.5); // slow tumble in space
    if (person) { person.position.set(P.x, P.y, P.z); person.rotation.set(P.tx, P.yaw, P.tz); const ud = person.userData; ud.pose('flail', P.t, dt); blinkEyes(ud, dt); }
  }
  function exitCar() {
    if (W8.on) return false;
    if (inOrbit()) return jetOut();
    if (!carSlow()) return false;
    const d = carDoor(); P.x = d.x; P.z = d.z; P.yaw = g.me.yaw; P.y = groundAt(P.x, g.me.y, P.z); P.grounded = true;
    startWalk('exit'); doorSound(); return true;
  }
  function enterCar() {
    if (W8.jet) { // back into the car from the jet pack
      if (Math.hypot(P.x - g.me.x, P.z - g.me.z) > 6 || Math.abs(P.y - g.me.y) > 6) return false;
      W8.jet = false; setOnFoot(false); doorSound(); g.say('Back in', 'Pilot seat', 1.2); return true;
    }
    if (!W8.on || W8.mode !== 'walk' || !carSlow() || carDist(P.x, P.z) > 4.2) return false;
    const d = carDoor(); W8.from = { x: P.x, z: P.z }; W8.to = { x: d.x, z: d.z }; W8.mode = 'enter'; W8.el = 0; doorSound(); return true;
  }
  // The car drives to a point 5 m short of the player, on its own side
function whistleGoal() {
  const d = Math.max(1e-3, carDist(P.x, P.z)), k = (d - 5)/d, cx = g.me.x, cz = g.me.z;
  return { x: P.x + (cx - P.x)*(1 - k) , z: P.z + (cz - P.z)*(1 - k) };
}
function whistle() {
    if (!W8.on || W8.mode !== 'walk') return;
    if (W8.whistle) { W8.whistle = false; W8.arrive = true; g.setFsd(false); return; }
    if (carDist(P.x, P.z) < 5.5) { g.say('Already here', '', 1); return; }
    W8.whistle = true; g.setFsd(true, whistleGoal()); g.say('Whistle', 'The car is coming to you', 1.6);
  }
  function shove() { // a short push that moves loose things, when the toys plug-in is there
    W8.pushT = .4; const t = MOD.by && MOD.by.toys; if (t && typeof t.shove === 'function') t.shove(P.x + Math.sin(P.yaw)*1.2, P.z + Math.cos(P.yaw)*1.2, Math.sin(P.yaw), Math.cos(P.yaw), 9);
  }
  function honk() { // people nearby wave at the car
    if (!crowd) return;
    for (const q of crowd.people) if (q.live && q.mode === 'wander' && Math.hypot(q.x - g.me.x, q.z - g.me.z) < 25) q.wave = 2.5;
  }
  function launch(vx, vz) { P.rag = { t: 0, ax: 0, az: 0, wx: (Math.random()*2 - 1)*8, wz: (Math.random()*2 - 1)*8, done: 0 }; P.vx = vx; P.vz = vz; P.vy = 5.5; P.grounded = false; g.say('Bonk', 'Your own car got you', 1.4); }

  function updateWalker(dt) {
    if (W8.ride != null) { rideStep(dt); return; }
    if (W8.jet) { flyJet(dt); return; }
    const K = g.K, me = g.me, gr = grav(), frozen = W8.mode !== 'walk';
    let fwd = 0, side = 0, run = false, jumpP = W8.pendingJump;
    W8.pendingJump = false;
    const pd = navigator.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null;
    if (pd) {
      const dz = v => Math.abs(v) < .15 ? 0 : v;
      side += dz(pd.axes[0] || 0); fwd -= dz(pd.axes[1] || 0); run = run || (pd.buttons[5] && pd.buttons[5].value > .5);
      W8.camYaw -= dz(pd.axes[2] || 0)*dt*2.6; W8.camPitch = clamp(W8.camPitch + dz(pd.axes[3] || 0)*dt*1.8, -.2, 1.1);
    }
    if (K.KeyW || K.ArrowUp) fwd += 1; if (K.KeyS || K.ArrowDown) fwd -= 1; if (K.KeyD || K.ArrowRight) side += 1; if (K.KeyA || K.ArrowLeft) side -= 1;
    if (K.ShiftLeft || K.ShiftRight) run = true;
    if (W8.stick) { fwd -= W8.stick.y; side += W8.stick.x; }
    fwd = clamp(fwd, -1, 1); side = clamp(side, -1, 1);
    if (frozen) { fwd = side = 0; jumpP = false; }
    // Move relative to the camera: W is away from it, D is to its right
    const Sx = Math.sin(W8.camYaw), Cz = Math.cos(W8.camYaw);
    const wx = Sx*fwd - Cz*side, wz = Cz*fwd + Sx*side, mag = Math.min(1, Math.hypot(fwd, side)), len = Math.hypot(wx, wz) || 1;
    const tgt = (run ? 7.2 : 3.3)*mag*(P.swim ? .6 : 1), want = mag > .05 ? [wx/len*tgt, wz/len*tgt] : [0, 0], kk = 1 - Math.exp(-dt*(P.grounded ? 14 : 3.5));
    P.vx += (want[0] - P.vx)*kk; P.vz += (want[1] - P.vz)*kk;
    if (mag > .05 && !P.rag) P.yaw += wrap(Math.atan2(wx, wz) - P.yaw)*(1 - Math.exp(-dt*10));
    // Jump from the ground. In the air, the second press fires a jet burst on the car's thruster gas
    if (jumpP && !P.rag) {
      if (P.grounded && !P.swim) { P.jumpWait = .09; } // crouch first, then spring
      else if (P.jumps === 1) {
        P.jumps = 2;
        if (me.p.thrust && me.tank > 0) {
          const litres = me.tank*me.p.tank, use = Math.min(4, litres); me.tank = Math.max(0, (litres - use)/me.p.tank);
          P.vy = Math.max(P.vy, 0) + 4.6; dust(P.x, P.y, P.z, 3);
        } else g.say('No jet gas', 'Rocket and Unlimited carry thruster gas', 1.4);
      }
    }
    // Walk in two steps, pushed out of walls, then fall or stand on the ground
    for (let s = 0; s < 2; s++) { P.x += P.vx*dt/2; P.z += P.vz*dt/2; pushOut(P, .32); }
    if (P.jumpWait > 0 && (P.jumpWait -= dt) <= 0) { P.vy = Math.sqrt(2*gr*1.15); P.grounded = false; P.jumps = 1; P.landT = 9; }
    const gnd0 = groundAt(P.x, P.y, P.z);
    P.swim = !P.rag && gnd0 < SEA - .05 && P.vy <= 0;
    if (P.swim) { P.y = SEA + .05; P.vy = 0; P.grounded = true; P.jumps = 0; } // floats at the surface
    else {
      if (!P.grounded) P.vy -= gr*dt;
      P.y += P.vy*dt;
      const gnd = groundAt(P.x, P.y, P.z);
      if (P.vy <= 0 && P.y <= gnd + (P.grounded ? .45 : 0)) {
        if (!P.grounded && P.vy < -2.5) { P.landT = 0; dust(P.x, gnd, P.z, 5); }
        if (!P.grounded && g.G.track === 'moon') { printAt(); dust(P.x, gnd, P.z, 7); }
        P.y = gnd; P.vy = 0; P.grounded = true; P.jumps = 0;
      } else P.grounded = false;
    }
    // On the moon a walk becomes long bounding hops: the low gravity keeps each one in the air for seconds
    P.hopT = (P.hopT || 0) - dt;
    if (g.G.track === 'moon' && W8.on && W8.mode === 'walk' && P.grounded && !P.rag && hs0(P) > .6 && P.hopT <= 0 && !P.swim) { P.vy = 2.6; P.grounded = false; P.hopT = .9; }
    P.landT += dt;
    // Lean into turns and runs, and sit still a while after standing idle for long
    const dyaw = Math.atan2(Math.sin(P.yaw - P.prevYaw), Math.cos(P.yaw - P.prevYaw))/Math.max(dt, 1e-3); P.prevYaw = P.yaw;
    P.lean += (clamp(-dyaw*Math.hypot(P.vx, P.vz)*.035, -.35, .35) - P.lean)*(1 - Math.exp(-dt*6));
    P.idle = hs0(P) < .3 && P.grounded && !P.emote ? P.idle + dt : 0;
    if (P.emote && (hs0(P) > .6 || !P.grounded)) P.emote = null;
    if (P.emote && (P.emote.t += dt) > EMOTE[P.emote.n]) P.emote = null;
    // Launched by the car: tumble, then get up
    if (P.rag) {
      const r = P.rag; r.t += dt; r.ax += r.wx*dt; r.az += r.wz*dt;
      if (P.grounded) r.done += dt;
      if (r.done > 1.1 || r.t > 6) P.rag = null;
    }
    if (!P.rag && (g.auto || g.fsdOn) && carDist(P.x, P.z) < 2.2 && Math.abs(me.vx) > 1.5) launch(Math.sin(me.yaw)*Math.abs(me.vx)*.6, Math.cos(me.yaw)*Math.abs(me.vx)*.6);
    // The car stops 5 m away when whistled, and then holds still
    // The whistle ends when the car is 5.6 m off, or when its own driving parks it
    if (W8.whistle && (carDist(P.x, P.z) < 5 + Math.abs(me.vx)*.22 || g.fsd.arrived || !g.fsdOn)) { W8.whistle = false; W8.arrive = true; if (g.fsdOn) g.setFsd(false); }
    // Animation choice
    const hs = Math.hypot(P.vx, P.vz);
    let an = 'idle';
    if (W8.mode === 'enter') an = 'walk';
    else if (W8.mode === 'exit') an = 'getup';
    else if (P.rag) an = 'flail';
    else if (W8.pushT > 0) { an = 'push'; W8.pushT -= dt; }
    else if (P.swim) an = 'swim';
    else if (P.jumpWait > 0) an = 'crouch';
    else if (P.emote) an = P.emote.n;
    else if (!P.grounded) an = P.vy > 0 ? 'jump' : 'fall';
    else if (P.idle > 7 && an === 'idle') an = 'hips';
    else if (P.landT < .55) an = 'land';
    else if (hs > .35) an = run && hs > 4.5 ? 'run' : 'walk';
    if (an === 'walk' || an === 'run') P.ph += hs*(an === 'run' ? 3.3 : 2.6)*dt;
    P.t += dt;
    const tt = an === 'walk' || an === 'run' ? P.ph : an === 'land' ? P.landT : P.emote && an === P.emote.n ? P.emote.t : P.t;
    // Tilt: a tumble while launched, and back upright after
    const tiltK = 1 - Math.exp(-dt*(P.rag ? 8 : 3));
    P.tx += ((P.rag ? P.rag.ax : 0) - P.tx)*tiltK; P.tz += ((P.rag ? P.rag.az : 0) - P.tz)*tiltK;
    P.sq = P.landT < .22 ? .08*(1 - P.landT/.22) : 0;
    if (person) {
      const ud = person.userData;
      W8.el += dt;
      if (W8.mode === 'enter') {
        const f = clamp(W8.el/.5, 0, 1), k = f < .6 ? 'walk' : 'sit';
        ud.pose(k, f < .6 ? P.ph : 0, dt);
        person.position.set(lerp(W8.from.x, W8.to.x, f), P.y, lerp(W8.from.z, W8.to.z, f));
        person.rotation.set(0, P.yaw, 0);
        if (f >= 1) { W8.el = 0; W8.mode = 'walk'; setOnFoot(false); W8.arrive = true; }
      } else if (W8.mode === 'exit') {
        ud.pose(W8.el < .25 ? 'sit' : 'getup', W8.el, dt);
        if (W8.el > .5) { W8.el = 0; W8.mode = 'walk'; }
      } else ud.pose(an, tt, dt);
      blinkEyes(ud, dt);
      if (W8.mode === 'walk') {
        person.position.set(P.x, P.y, P.z);
        const runLean = -.07*clamp(hs/7, 0, 1);
        person.position.y = P.swim ? SEA + .12 : P.y;
        person.rotation.set((P.swim ? -1.25 : 0) + P.tx + runLean, P.yaw, P.tz + P.lean);
        person.scale.set(1 + P.sq*.6, 1 - P.sq, 1 + P.sq*.6);
      }
    }
  }

  // Camera: over the shoulder, pulled in when the ground or a wall is in the way
  function placeCam(dt) {
    const cam = g.cam, s = Math.sin(W8.camYaw), c = Math.cos(W8.camYaw), cp = Math.cos(W8.camPitch), sp = Math.sin(W8.camPitch);
    const D = W8.ride != null ? 9 : 3.9, tx = P.x, ty = P.y + 1.45, tz = P.z, dx = -s*cp*D, dy = sp*D, dz = -c*cp*D;
    let best = .12; // the nearest clear point along the arm
    for (let f = .12; f <= 1.001; f += .08) { const x = tx + dx*f, y = ty + dy*f, z = tz + dz*f; if (y < groundRaw(x, z) + .35 || inSolid(x, y, z, .3)) break; best = f; }
    W8.camD += (best*D - W8.camD)*(1 - Math.exp(-dt*(best*D < W8.camD ? 18 : 3)));
    const k = W8.camD/D;
    cam.position.set(tx + dx*k, ty + dy*k, tz + dz*k); cam.up.set(0, 1, 0); cam.lookAt(tx, ty, tz);
    cam.fov = 58; cam.updateProjectionMatrix();
  }

  // Missions: onUse holds near(x, z) functions, or objects { near, use }. near returns true or a label such as 'talk'
  function nearUse() {
    for (const e of mod.onUse) {
      const f = typeof e === 'function' ? e : e && e.near; if (!f) continue;
      const r = f(P.x, P.z); if (r) return { label: typeof r === 'string' ? r : 'talk', use: typeof e === 'function' ? null : e.use };
    }
    return null;
  }
  const EMOTES = ['wave', 'dance', 'robot', 'point', 'sit', 'flex'], EMOTE = { wave: 2.6, dance: 4, robot: 3.2, point: 2, sit: 6, flex: 2.4, selfie: 3 };
  const hs0 = p => Math.hypot(p.vx, p.vz);
  // Selfie: the camera swings to face you, you hold up an arm, nearby people join in, then photo mode opens
  function selfie() {
    if (!P.grounded || P.swim || P.rag || P.jumpWait > 0) return;
    P.emote = { n: 'selfie', t: 0 }; W8.camYaw = P.yaw + Math.PI; W8.camD = 1.7;
    setTimeout(() => { const ph = MOD.by.photo; if (ph && !ph.on && W8.on) ph.toggle(); }, 900);
  }
  function startEmote(n) { if (!P.grounded || P.swim || hs0(P) > .3 || P.rag || P.jumpWait > 0) return; P.emote = { n, t: 0 }; }
  // The help line shows for the first two times you get out
  const helpLeft = () => (g.store.get('walk.exits', 0) | 0) <= 2;
  function hintText() {
    if (!W8.on) return carSlow() && g.G.mode === 'free' && !g.me.air ? (document.body.classList.contains('tch') ? 'Get out' : 'Y: get out') : '';
    if (W8.mode !== 'walk') return '';
    if (carSlow() && carDist(P.x, P.z) < 4.2) return document.body.classList.contains('tch') ? 'Get in' : 'Y: get in';
    const u = nearUse(); return u ? (document.body.classList.contains('tch') ? u.label : 'Y: ' + u.label) : '';
  }
  function applyLook() {
    if (!person) return;
    const ud = person.userData, look = currentLook(), outfit = g.cfg.outfit | 0, hair = g.cfg.hair | 0;
    if (ud.look === look && ud.outfit === outfit && ud.hair === hair) return;
    for (const m of ud.made) m.parent.remove(m);
    ud.made = fillBody(ud.J, look, outfit, hair);
    ud.look = look; ud.outfit = outfit; ud.hair = hair;
  }
  // The moon gets the astronaut suit. Everywhere else the look is the one chosen
  function currentLook() {
    if (W8.jet) return 'astronaut';
    if (g.T && g.T.def && g.T.def.theme === 'moon') return 'astronaut';
    const l = g.cfg.look; return LOOKS.includes(l) ? l : 'casual';
  }
  function cycleLook() { const i = LOOKS.indexOf(currentLook()); g.cfg.look = LOOKS[(i + 1) % LOOKS.length]; applyLook(); g.save(); g.say(LOOK_NAME[g.cfg.look], g.T.def.theme === 'moon' ? 'Moon: astronaut suit' : '', 1.2); }
  function cycleOutfit() { g.cfg.outfit = ((g.cfg.outfit | 0) + 1) % OUTFITS.length; applyLook(); g.save(); g.say(OUTFITS[g.cfg.outfit].name + ' top', '', 1); }
  // Pointer: a stick on the left of a touch screen, look drag on the right, and mouse drag looks
  const onUI = e => e.target.closest && e.target.closest('button,#card,#menu,#wk,#map,#info,#nav,#cl,#rep');  /* the touch pad itself is not UI: its empty area is the walk stick */
  function ptrDown(e) {
    if (!W8.on || W8.mode !== 'walk' || onUI(e)) return;
    if (e.pointerType === 'touch') {
      if (e.clientX < innerWidth*.5 && W8.stickId < 0) { W8.stickId = e.pointerId; W8.stick = { x: 0, y: 0, ox: e.clientX, oy: e.clientY }; }
      else if (W8.lookId < 0) { W8.lookId = e.pointerId; W8.lx = e.clientX; W8.ly = e.clientY; }
    } else if (e.button === 0) {
      W8.lookId = e.pointerId; W8.lx = e.clientX; W8.ly = e.clientY;
      const el = g.R && g.R.domElement; if (el && el.requestPointerLock && !document.pointerLockElement) { try { el.requestPointerLock(); } catch { /* drag still works */ } }
    }
  }
  function ptrMove(e) {
    if (!W8.on) return;
    if (e.pointerId === W8.stickId && W8.stick) { W8.stick.x = clamp((e.clientX - W8.stick.ox)/70, -1, 1); W8.stick.y = clamp((e.clientY - W8.stick.oy)/70, -1, 1); return; }
    if (e.pointerId === W8.lookId) {
      const lock = !!document.pointerLockElement, dx = lock ? e.movementX : e.clientX - W8.lx, dy = lock ? e.movementY : e.clientY - W8.ly;
      W8.lx = e.clientX; W8.ly = e.clientY; W8.camYaw -= dx*.0055; W8.camPitch = clamp(W8.camPitch + dy*.0045, -.2, 1.1);
    }
  }
  function ptrUp(e) { if (e.pointerId === W8.stickId) { W8.stick = null; W8.stickId = -1; } if (e.pointerId === W8.lookId) W8.lookId = -1; }

  mod = {
    name: 'walk',
    onUse: [],
    get on() { return W8.on; },
    get pos() { return P; },
    get jet() { return W8.jet; },
    get figure() { return person; },
    get crowd() { return crowd && crowd.people; },
    get ragdoll() { return !!P.rag; },
    enter: () => enterCar(),
    exit: () => exitCar(),
    makePerson,
    init() {
      g = this.g;
      person = makePerson(currentLook(), g.cfg.outfit | 0, g.cfg.hair | 0); person.visible = false;
      crowd = buildCrowd(24);
      WK = document.createElement('div'); WK.id = 'wk'; WK.className = 'hide';
      WK.innerHTML = '<div id="wkg-row"><span>Gas</span><b id="wkg">0 L</b></div><div id="wkh"></div><div id="wkb"><button id="wkl" type="button">Look</button><button id="wko" type="button">Top</button></div>';
      document.body.append(WK);
      document.getElementById('wkl').onclick = cycleLook; document.getElementById('wko').onclick = cycleOutfit;
      WKX = document.createElement('div'); WKX.id = 'wkx'; WKX.className = 'hide'; document.body.append(WKX);
      tBtn = g.touch.add('walk-get', 'Get out', 'KeyY'); tBtn.style.display = 'none';
      wBtn = g.touch.add('walk-whistle', 'Whistle', 'KeyG'); wBtn.style.display = 'none';
      window.addEventListener('pointerdown', ptrDown, true); window.addEventListener('pointermove', ptrMove, true);
      window.addEventListener('pointerup', ptrUp, true); window.addEventListener('pointercancel', ptrUp, true);
    },
    load() {
      if (!g.T) return;
      ob.i = -1; // the height hint belongs to the track before; a new track starts a fresh search
      if (!person.parent) g.W.scene.add(person);
      person.visible = W8.on;
      applyLook();
      if (g.G.track === 'hub') { crowd.root.visible = false; return; }
      if (!crowd.root.parent) g.W.scene.add(crowd.root);
      crowd.root.visible = true; placeCrowd();
      if (g.G.track === 'island') { if (!benches) benches = buildBenches(); if (!benches.parent) g.W.scene.add(benches); }
      if (g.G.track === 'moon') { if (!prints) prints = buildPrints(); if (!prints.parent) g.W.scene.add(prints); }
    },
    unload() {
      if (crowd && crowd.root.parent) crowd.root.parent.remove(crowd.root);
      if (person && person.parent) person.parent.remove(person);
      if (benches && benches.parent) benches.parent.remove(benches);
      W8.ride = null; CAB = null;
      if (prints && prints.parent) prints.parent.remove(prints);
      W8.on = false; W8.whistle = false; W8.arrive = false; document.body.classList.remove('onfoot');
    },
    start() { W8.on = false; W8.whistle = false; W8.arrive = false; setOnFoot(false); },
    stop() { W8.on = false; W8.whistle = false; W8.arrive = false; setOnFoot(false); },
    act(k) {
      if (k === 'KeyQ') { honk(); return; }
      if (g.G.mode !== 'free' || g.G.over) return;
      // A mission start on the prompt wins the Y key over the walker's talk and get-in (missions owns Y and Enter there)
      if (k === 'KeyY' && W8.on) { const mp = document.getElementById('ms-prompt'); if (mp && !mp.hidden && !mp.classList.contains('off') && !nearUse()) return false; }
      if (!W8.on) { if (k === 'KeyY') { if (!carSlow() && !inOrbit()) g.say('Stop first', 'Get out when the car is slow', 1.4); else exitCar(); return true; } return; }
      if (W8.ride != null && k === 'KeyY') { rideEnd(); return true; }
      if (W8.mode !== 'walk') return true;
      switch (k) {
        case 'KeyY': {
          if (enterCar()) return true;
          if (rideStart()) return true;
          const u = nearUse(); if (u && u.use) u.use(); else if (!u) g.say('Not by the car', 'Walk to the door, then Y', 1.2); return true;
        }
        case 'Space': case 'KeyZ': W8.pendingJump = true; return true;
        case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5': case 'Digit6': startEmote(EMOTES[+k.slice(5) - 1]); return true;
        case 'KeyG': whistle(); return true;
        case 'KeyE': shove(); return true;
        case 'Digit7': selfie(); return true;
        case 'KeyR': teleportNearCar(); return true;
        case 'KeyB': case 'KeyJ': case 'KeyH': case 'KeyN': return true; // driving only
      }
    },
    input(I) {
      if (!W8.on && !W8.whistle && !W8.arrive) return;
      I.steer = 0; I.analog = false; I.hand = false; I.hover = false; I.down = false; I.spin = false; I.ty = 0; I.rx = 0; I.ry = 0; I.boost = false;
      I.brk = 0; I.thr = W8.whistle && carDist(P.x, P.z) > 14 ? 1 : 0; // a whistled car drives itself and lets go of the gas 14 m out, to brake in
    },
    drive(I) {
      if ((W8.on && !W8.whistle) || W8.arrive) { BR.fan = I.fan; BR.refill = I.refill; BR.freeLift = I.freeLift; return BR; }
    },
    cam(dt) {
      if (!W8.on) return false;
      updateWalker(dt); placeCam(dt); return true;
    },
    frame(dt) {
      updateCrowd(dt);
      if (W8.jet && !inOrbit()) { W8.jet = false; setOnFoot(false); }  // orbit ended while floating: the car takes you back
      if (W8.arrive && Math.abs(g.me.vx) < .3) W8.arrive = false; // the car has stopped, so it can drive again
      // Gamepad edges: Y (button 10) gets in or out, A jumps
      const pd = navigator.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null;
      if (pd) {
        const y = !!(pd.buttons[10] && pd.buttons[10].pressed), a = !!(pd.buttons[0] && pd.buttons[0].pressed);
        if (y && !W8.gpY && g.G.state === 'drive') mod.act('KeyY');
        if (a && !W8.gpA && W8.on) W8.pendingJump = true;
        W8.gpY = y; W8.gpA = a;
      }
    },
    info() { if (W8.on) { const h = hintText(), help = helpLeft() ? '<small class="wkhelp">WASD walk, Shift run, Space jump</small>' : ''; return '<b>On foot</b>' + (h ? '<small>' + h + '</small>' : '') + help + '<small class="wkemo">1 wave, 2 dance, 3 robot, 4 point, 5 sit, 6 flex</small>'; } },
    hud() {
      const free = g.G.mode === 'free' && g.G.state === 'drive';
      if (WK) WK.classList.toggle('hide', !W8.on);
      if (tBtn) { tBtn.style.display = free ? '' : 'none'; tBtn.textContent = W8.on ? 'Get in' : 'Get out'; }
      if (wBtn) wBtn.style.display = W8.on ? '' : 'none';
      if (W8.on) {
        const me = g.me;
        document.getElementById('wkg').textContent = me.p.thrust ? (me.tank*me.p.tank).toFixed(0) + ' L' : 'None';
        document.getElementById('wkh').textContent = helpLeft() ? 'E push, G whistle, R reset car' : '';
      }
      const hx = free && !W8.on ? hintText() : '';
      WKX.className = hx ? '' : 'hide'; WKX.textContent = hx;
    },
    done() {},
  };
  MOD.add(mod);
})();
