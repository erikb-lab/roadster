/* Car reflections. A cube camera sits at the car and fills one face at a time, so the paint, glass and trim
   of every car read the real surroundings. Low and Medium refresh at load and after each 250 m of travel;
   High and Ultra refresh one face every frame. Rough paint blurs by itself: Standard materials sample the
   cube map through its mip levels, so no per-frame filtering is needed. */
MOD.add({
  name: 'light',
  cube: null, size: 0, cams: [], face: -1, lastX: 1e9, lastZ: 0, seen: new WeakSet(),
  // Fixed face orientations, the same as THREE.CubeCamera uses (+x, -x, +y, -y, +z, -z)
  makeCams() {
    const dirs = [[1, 0, 0, 0, -1, 0], [-1, 0, 0, 0, -1, 0], [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, -1], [0, 0, 1, 0, -1, 0], [0, 0, -1, 0, -1, 0]];
    this.cams = dirs.map(([x, y, z, ux, uy, uz]) => { const c = new THREE.PerspectiveCamera(90, 1, .1, 9000); c.up.set(ux, uy, uz); c.lookAt(x, y, z); return c; });
  },
  ensure(qual) {
    const size = [64, 64, 128, 256][qual];
    if (this.cube && this.size === size) return;
    if (this.cube) this.cube.dispose();
    this.size = size;
    this.cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.face = -1; this.lastX = 1e9; this.seen = new WeakSet();
  },
  // Textures made by the first world (shared canvases, the sky and car masks) stay. Every later world disposes its own
  // textures, which otherwise pile up in GPU memory with each map change.
  textures(W, fn) { W.scene.traverse(o => { if (!o.material) return; for (const m of [].concat(o.material)) for (const k in m) if (m[k] && m[k].isTexture) fn(m[k]); }); },
  unload() {
    const W = this.g.W; if (!W || !this.keep) return;
    this.textures(W, t => { if (!this.keep.has(t)) t.dispose(); });
    W.scene.traverse(o => { const g = o.geometry; if (g && !this.keepG.has(g)) g.dispose(); });
  },
  load() {
    const g = this.g; if (!this.cams.length) this.makeCams();
    if (!this.keep && g.W) { this.keep = new Set(); this.keepG = new Set(); this.textures(g.W, t => this.keep.add(t)); g.W.scene.traverse(o => { if (o.geometry) this.keepG.add(o.geometry); }); }
    this.ensure(g.qual); this.face = 0; this.lastX = 1e9; // a new world recaptures at once
  },
  frame() {
    const g = this.g; if (!g.W || !g.me || g.G.state === 'menu') return;
    const qual = g.qual, R = g.R; this.ensure(qual);
    const me = g.me, far = Math.hypot(me.x - this.lastX, me.z - this.lastZ) > 250;
    if (this.face < 0 && (qual >= 2 || far)) { this.face = 0; }
    // High and Ultra share the work: one face every second frame keeps the cost near a third of a face per frame
    const half = qual >= 2 && (this.frameN = (this.frameN || 0) + 1) % 2 === 0;
    if (this.face >= 0 && !half) this.drawFace(g, R, me), this.face++;
    if (this.face >= 6) { this.face = qual >= 2 ? 0 : -1; if (qual < 2) { this.lastX = me.x; this.lastZ = me.z; } }
    // Every car in the race or traffic reads the same map
    for (const c of g.G.cars) { const r = c.body && c.body.root; if (r && !this.seen.has(r)) { this.seen.add(r); r.traverse(o => { const m = o.material; if (!m || (!m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial)) return; for (const mm of [].concat(m)) { mm.envMap = this.cube.texture; mm.envMapIntensity = 1; mm.needsUpdate = true; } }); } }
  },
  drawFace(g, R, me) {
    const S = g.W.scene, cars = g.G.cars.map(c => c.body && c.body.root).filter(Boolean), puffs = g.FX.puffs;
    const shadow = R.shadowMap.autoUpdate, vis = cars.map(r => r.visible), pv = puffs.visible;
    this.cams.forEach(c => c.position.set(me.x, me.y + .6, me.z));
    R.shadowMap.autoUpdate = false; cars.forEach(r => { r.visible = false; }); puffs.visible = false;
    R.setRenderTarget(this.cube, this.face); R.render(S, this.cams[this.face]); R.setRenderTarget(null);
    cars.forEach((r, i) => { r.visible = vis[i]; }); puffs.visible = pv; R.shadowMap.autoUpdate = shadow;
  },
});
