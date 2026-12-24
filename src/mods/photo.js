// Photo mode (K, or the Photo button). Freezes the car, orbits a free camera around it, and
// saves or copies the frame with a filter and a caption. Works offline: the PNG is made from the canvas.
MOD.add({
  name: 'photo', on: false, yaw: 0, pitch: .18, dist: 7, fov: 60, tilt: 0, filt: 0, tgt: null, pts: new Map(), pinch: 0,
  POSES: ['wave', 'sit', 'flex', 'selfie', 'point'],
  FILTERS: [['Off', 'none'], ['Vivid', 'saturate(1.5) contrast(1.08)'], ['Noir', 'grayscale(1) contrast(1.3)'], ['Sepia', 'sepia(.8) contrast(1.05)'], ['Dream', 'blur(.6px) brightness(1.1) saturate(1.25)'], ['Retro', 'sepia(.35) hue-rotate(-18deg) contrast(1.15) saturate(.8)']],
  init() {
    const g = this.g, panel = document.createElement('div'), btn = (t, f, cls = '') => { const b = document.createElement('button'); b.textContent = t; b.className = cls; b.onclick = f; return b; };
    panel.id = 'photo';
    this.cap = document.createElement('div'); this.cap.id = 'photoCap';
    const row = document.createElement('div'); row.className = 'pr';
    this.fbtn = this.FILTERS.map(([name], i) => btn(name, () => this.setFilt(i), 'pf')); this.fbtn.forEach(b => row.append(b));
    const sl = (label, min, max, val, on) => { const l = document.createElement('label'); l.textContent = label; const r = document.createElement('input'); r.type = 'range'; r.min = min; r.max = max; r.value = val; r.oninput = () => on(+r.value); l.append(r); return l; };
    const row2 = document.createElement('div'); row2.className = 'pr';
    const tilt = sl('Tilt', -20, 20, 0, v => this.tilt = v * Math.PI / 180), zoom = sl('Zoom', 3, 20, this.dist, v => this.dist = v);
    tilt.classList.add('wide'); zoom.classList.add('wide');
    row2.append(sl('FOV', 30, 90, this.fov, v => this.fov = v), tilt, zoom);
    const row3 = document.createElement('div'); row3.className = 'pr';
    row3.append(btn('Save PNG', () => this.shot('save'), 'pb'), btn('Copy', () => this.shot('copy'), 'pb'), btn('Close', () => this.toggle(), 'pb'));
    const row5 = document.createElement('div'); row5.className = 'pr';
    this.pbtn = btn('Pose: wave', () => this.cyclePose(), 'pt'); row5.append(this.pbtn);
    const row4 = document.createElement('div'); row4.className = 'pr';
    this.tbtn = [['Day', 'day'], ['Sunset', 'sunset'], ['Night', 'night']].map(([name, t]) => btn(name, () => this.setTime(t), 'pt')); this.tbtn.forEach(b => row4.append(b));
    panel.append(this.cap, row, row4, row5, row2, row3); document.body.append(panel); this.panel = panel;
    g.touch.add('photo', 'Photo', 'KeyK');
    const c = document.getElementById('c');
    c.addEventListener('pointerdown', e => { if (this.on) this.pts.set(e.pointerId, e); });
    c.addEventListener('pointermove', e => this.drag(e, c));
    const up = e => { this.pts.delete(e.pointerId); if (this.pts.size < 2) this.pinch = 0; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { if (this.on) { this.dist = Math.min(20, Math.max(3, this.dist * (1 + Math.sign(e.deltaY) * .1))); e.preventDefault(); } }, { passive: false });
  },
  drag(e, c) {
    if (!this.on || !this.pts.has(e.pointerId)) return;
    const prev = this.pts.get(e.pointerId); this.pts.set(e.pointerId, e);
    if (this.pts.size === 2) { const [a, b] = [...this.pts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (this.pinch) this.dist = Math.min(20, Math.max(3, this.dist * this.pinch / d)); this.pinch = d; return; }
    if (e.buttons || e.pointerType === 'touch') { this.yaw -= (e.clientX - prev.clientX) * .006; this.pitch = Math.min(1.2, Math.max(-.3, this.pitch + (e.clientY - prev.clientY) * .004)); }
  },
  // a time change rebuilds the track's lighting, so it takes a moment on a slow machine
  // a driver stands beside the car with a pose from the walk mod; leaving photo mode removes them
  spawn() {
    const g = this.g, walk = MOD.by.walk, me = g.me;
    if (!walk || !walk.makePerson || !me || walk.on) return; // on foot you are in the picture yourself
    this.person = walk.makePerson(walk.look ? walk.look() : g.cfg.look || 'casual', g.cfg.outfit | 0, g.cfg.hair | 0);
    const rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw), fx = Math.sin(me.yaw), fz = Math.cos(me.yaw);
    this.person.position.set(me.x + rx*2.1, g.T.at(me.x + rx*2.1, me.z + rz*2.1, { i: -1 }).h, me.z + rz*2.1);
    this.person.rotation.y = me.yaw - Math.PI/2; g.W.scene.add(this.person); this.pt = 0; this.pIdx = this.pIdx || 0; this.pbtn.textContent = 'Pose: ' + this.POSES[this.pIdx];
  },
  unspawn() { if (this.person) { this.g.W.scene.remove(this.person); this.person = null; } },
  cyclePose() { const P = this.POSES; this.pIdx = ((this.pIdx || 0) + 1) % P.length; this.pbtn.textContent = 'Pose: ' + P[this.pIdx]; },
  setTime(t) { const g = this.g; g.cfg.time = t; this.tbtn.forEach(b => b.classList.toggle('on', b.textContent.toLowerCase() === t)); g.rebuild(); if (this.person) { this.person = null; this.spawn(); } if (g.me) this.tgt = { x: g.me.x, y: 0, z: g.me.z }; },
  setFilt(i) { this.filt = i; this.fbtn.forEach((b, j) => b.classList.toggle('on', j === i)); const c = document.getElementById('c'); c.style.filter = this.FILTERS[i][1]; },
  toggle() {
    const g = this.g, me = g.me; if (!me) return;
    this.on = !this.on;
    document.body.classList.toggle('photo', this.on);
    if (this.on) { this.spawn(); this.yaw = me.yaw + .6; this.pitch = .18; this.tgt = { x: me.x, y: 0, z: me.z }; this.panel.style.display = 'flex'; this.setFilt(this.filt); }
    else { this.unspawn(); this.panel.style.display = ''; const c = document.getElementById('c'); c.style.filter = ''; }
  },
  act(code) { if (code === 'KeyK') { this.toggle(); return true; } },
  stop() { if (this.on) this.toggle(); },
  cam(dt) {
    if (!this.on) return false;
    const g = this.g, K = g.K, t = this.tgt, k = dt * this.dist * .5, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    if (K.KeyW || K.ArrowUp) { t.x -= s * k; t.z -= c * k; } if (K.KeyS || K.ArrowDown) { t.x += s * k; t.z += c * k; }
    if (K.KeyD || K.ArrowRight) { t.x += c * k; t.z -= s * k; } if (K.KeyA || K.ArrowLeft) { t.x -= c * k; t.z += s * k; }
    const ground = g.T.at(t.x, t.z, { i: -1 }).h; t.y = g.me.air ? g.me.y + .6 : ground + .8; if (this.person) this.person.visible = !g.me.air || g.me.hgt < 1; // in the air the picture is about the car
    const cam = g.cam, cp = Math.cos(this.pitch);
    cam.position.set(t.x + s * cp * this.dist, t.y + Math.sin(this.pitch) * this.dist, t.z + c * cp * this.dist);
    cam.lookAt(t.x, t.y, t.z); cam.rotateZ(this.tilt); cam.fov = this.fov; cam.updateProjectionMatrix();
    return true;
  },
  frame(dt) {
    if (!this.on) return;
    if (this.person) { this.pt += dt; this.person.userData.pose(this.POSES[this.pIdx || 0], this.pt, dt); }
    const me = this.g.me; this.cap.textContent = `${Math.round(Math.abs(this.g.spd(me.air ? Math.hypot(me.vx, me.vy, me.vh) : me.vx)))} ${this.g.cfg.unit} · ${this.g.cfg.track} · ${this.g.cfg.time}`;
  },
  shot(mode) {
    const g = this.g, src = document.getElementById('c'), o = document.createElement('canvas');
    // wait two frames so the game has drawn this frame into the canvas
    // on High the picture is drawn at twice the pixel density; the screen goes back to normal straight after
    const prev = g.pr, hi = g.qual >= 2;
    if (hi) g.pr = Math.min(prev * 2, 4);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      o.width = src.width; o.height = src.height; const x = o.getContext('2d'); x.filter = this.FILTERS[this.filt][1]; x.drawImage(src, 0, 0);
      x.filter = 'none'; const h = o.height * .09, y = o.height - h; x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(0, y, o.width, h);
      x.fillStyle = '#fff'; x.font = `600 ${Math.round(h * .42)}px "Segoe UI",Roboto,sans-serif`; x.fillText(this.cap.textContent, h * .4, y + h * .62);
      x.fillStyle = '#e8111c'; x.fillRect(0, y, o.width, 3);
      if (hi) g.pr = prev;
      o.toBlob(async blob => {
        if (!blob) return g.say('Could not make the picture'); if (MOD.by.missions) MOD.by.missions.event('selfie');
        if (mode === 'save') { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'roadster-' + Date.now() + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); g.say('Saved PNG'); return; }
        try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); g.say('Copied to clipboard'); }
        catch (e) { g.say('Copy blocked by the browser: use Save PNG'); }
      }, 'image/png');
    }));
  },
});
