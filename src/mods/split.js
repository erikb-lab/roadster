/* Split screen: a second car on the same screen. P1 drives with WASD and the first gamepad, P2 with the arrows, Enter (boost),
   Right Shift (climb) and Slash (slide), or the second gamepad. Free drive and race. Each half is drawn by the normal frame
   pipeline with its own chase camera. Touch controls hide while split is on. If the frame rate drops under 45, both halves
   render at a lower pixel ratio, one step at a time, and go back up when there is room. */
const SPLIT = (() => {
  let g = null, on = false, car2 = null, body2 = null, savedPr = 0, panes = [], div = null, placed = false, lvl = 0, slow = 0, fast = 0, fpsT = 0, fpsN = 0, fps = 60, p2Shown = false, touchEl = null, streakEl = null;
  const cams = [new THREE.PerspectiveCamera(60, 1, .3, 9000), new THREE.PerspectiveCamera(60, 1, .3, 9000)], yaw = [0, 0];
  const LV = [1, .8, .64, .5], DT = 1/240; // pixel ratio steps, relative to the game's own ratio
  const dz = v => Math.abs(v) < .1 ? 0 : (v - Math.sign(v)*.1)/.9, pad = n => { const ps = navigator.getGamepads ? [...navigator.getGamepads()].filter(p => p && p.connected) : []; return ps[n] || null; };
  const btnOf = (p, i) => p && p.buttons[i] ? p.buttons[i].value : 0;

  // P1: WASD and the first pad. While split is on, the arrows belong to P2.
  function p1Input(I) {
    const K = g.K, TB = g.TB, p = pad(0), s = p ? dz(p.axes[0] || 0) : 0, left = K.KeyA || TB.lt, right = K.KeyD || TB.rt;
    I.thr = K.KeyW || TB.up ? 1 : btnOf(p, 7); I.brk = K.KeyS || TB.dn ? 1 : btnOf(p, 6);
    I.steer = left ? 1 : right ? -1 : -s*Math.abs(s)**.5; I.analog = !left && !right && !!s;
    I.boost = !!(K.ShiftLeft || TB.boost) || btnOf(p, 5) > .5; I.hover = !!(K.Space || TB.hop) || btnOf(p, 0) > .5;
    I.hand = !!(K.KeyE || TB.hand) || btnOf(p, 1) > .5; I.down = !!(K.KeyX || TB.down) || btnOf(p, 13) > .5;
  }
  // P2: arrows plus Enter, Right Shift and Slash, or the second pad. Fields match what Car.step reads.
  function p2Input() {
    const K = g.K, p = pad(1), s = p ? dz(p.axes[0] || 0) : 0, left = K.ArrowLeft, right = K.ArrowRight;
    const I = { thr: K.ArrowUp || btnOf(p, 7) > .5 ? 1 : btnOf(p, 7), brk: K.ArrowDown || btnOf(p, 6) > .5 ? 1 : btnOf(p, 6), steer: left ? 1 : right ? -1 : -s*Math.abs(s)**.5, analog: !left && !right && !!s };
    I.boost = !!(K.Enter || K.NumpadEnter) || btnOf(p, 5) > .5; I.hover = !!K.ShiftRight || btnOf(p, 0) > .5; I.hand = !!K.Slash || btnOf(p, 1) > .5; I.down = btnOf(p, 13) > .5;
    I.fan = true; I.tc = true; I.drift = false; I.launch = true; I.soft = true; I.refill = g.cfg.refill === 'game'; I.freeLift = g.G.mode === 'free'; I.spin = false; I.sr = 0; I.sp = 0; I.hold = false;
    return I;
  }
  // Behind P1 on the same track, 9 m back
  function place() {
    const me = g.me, i = (me.surf.i - Math.round(9/g.T.ds) + g.T.N) % g.T.N; g.onTrack(car2, i, 3.2); yaw[1] = car2.yaw; placed = true;
  }
  function chaseCam(k, c, dt) { // a simple follow camera: the yaw eases, the height grows with speed
    const v = Math.min(Math.hypot(c.vx, c.vy || 0), 100), e = SIM.wrapA(c.yaw - yaw[k]); yaw[k] += e*Math.min(1, dt*6);
    const F = Math.sin(yaw[k]), C = Math.cos(yaw[k]), D = 7 + v*.03, H = 2.3 + v*.01, cam = cams[k], x = c.x - F*D, z = c.z - C*D, gy = g.T.at(x, z, { i: -1 }).h;
    cam.position.set(x, Math.max(c.y + H, gy + 1.2), z); cam.lookAt(c.x + F*4, c.y + .9, c.z + C*4); cam.fov = 60 + v*.05;
  }
  // Can split start now? Only from the pause card, or a drive that has run for half a second, so the game's own start hook never turns it on
  function canStart() { const G = g.G; return !on && !!g.me && (G.mode === 'free' || G.mode === 'race') && (G.state === 'pause' || (G.state === 'drive' && G.t > .5)); }
  function start() {
    if (!canStart()) return false;
    body2 = body2 || CAR.make({ cockpit: false }); body2.paint(0x123f9c, 0); body2.rims(0xffffff);
    car2 = g.addCar(g.cfg.trim, body2); car2.remote = true; car2.fan = 1; place();
    on = true; p2Shown = false; savedPr = g.pr; lvl = 0; slow = fast = 0; g.pr = savedPr*LV[lvl]; yaw[0] = g.me.yaw; div.style.display = 'block';
    for (const s of panes) s.style.display = 'block'; if (touchEl) touchEl.classList.add('hide'); if (streakEl) streakEl.style.display = 'none'; // the speed streaks are sized for half the window and would cover one half
    g.say('Two players', 'P1 WASD. P2 arrows, Enter, Right Shift, Slash', 2.6); return true;
  }
  function stop() {
    if (!on) return; on = false; const i = g.G.cars.indexOf(car2); if (i >= 0) g.G.cars.splice(i, 1); if (body2) g.W.scene.remove(body2.root, body2.blob);
    car2 = null; placed = false; g.pr = savedPr; if (g.cam) { g.cam.aspect = innerWidth/innerHeight; g.cam.updateProjectionMatrix(); }
    for (const s of panes) s.style.display = 'none'; div.style.display = 'none'; if (touchEl) touchEl.classList.remove('hide'); if (streakEl) streakEl.style.display = '';
  }
  // Frame rate guard: under 45 fps for two seconds, drop one pixel-ratio step; over 58 for four seconds, go back up one step
  function guard(dt) {
    fpsT += dt; fpsN++; if (fpsT < 2) return; fps = fpsN/fpsT; fpsT = fpsN = 0;
    if (fps < 45) { slow++; fast = 0; if (lvl < LV.length - 1) { lvl++; slow = 0; g.pr = savedPr*LV[lvl]; g.say('Lower resolution', 'Holding 45 fps', 1.6); } }
    else if (fps > 58) { fast++; slow = 0; if (fast >= 2 && lvl > 0) { lvl--; fast = 0; g.pr = savedPr*LV[lvl]; } }
    else slow = fast = 0;
  }
  // P2's finish line on the race card: placed by the cars that finished before it
  function p2Line() { const pl = g.G.cars.filter(o => o.finished && o !== car2).length + 1; return `<p>P2 finished ${pl} of ${g.G.cars.length}, ${g.fmt(car2.finished)}</p>`; }

  const mod = {
    name: 'split',
    init() { g = this.g; touchEl = document.getElementById('touch'); streakEl = document.getElementById('streak');
      for (const x of [0, 1]) { const d = document.createElement('div'); d.style.cssText = 'position:fixed;bottom:14px;transform:translateX(-50%);z-index:5;background:#000;color:#fff;border:1px solid #e8111c;border-radius:6px;padding:4px 12px;font:700 18px system-ui,sans-serif;pointer-events:none;display:none;white-space:nowrap'; d.style.left = x ? '75%' : '25%'; document.body.append(d); panes.push(d); }
      div = document.createElement('div'); div.style.cssText = 'position:fixed;top:0;bottom:0;left:50%;width:2px;margin-left:-1px;background:#e8111c;z-index:4;pointer-events:none;display:none'; document.body.append(div);
      g.act2.splitOn = () => { if (start()) g.resume(); }; g.act2.splitOff = () => { stop(); g.resume(); }; },
    get on() { return on; },
    get fps() { return fps; }, get level() { return lvl; }, get car2() { return car2; },
    enable: start, stop, // not called start: that name is the hook every plug-in gets when a drive begins
    hud() { document.body.classList.toggle('split', on); },
    begin() { stop(); }, // a new mode or restart ends the split; the pause card can start it again
    unload() { stop(); },
    pauseHtml() {
      const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(p => p && p.connected).length : 0, touch = document.body.classList.contains('tch');
      if (on) return g.btn('splitOff', 'End split screen');
      if ((g.G.mode === 'free' || g.G.mode === 'race') && (!touch || pads >= 2)) return g.btn('splitOn', 'Two players');
      return '';
    },
    input(I) { if (on && g.G.state === 'drive') p1Input(I); },
    tick(dt) { // P2's car steps here, at 240 Hz, like every other car
      if (!on || g.G.state !== 'drive') return; const J = g.G.count > 0 ? { thr: 0, brk: 1, steer: 0, tc: true, noRev: true, fan: true } : p2Input();
      car2.inp = J; car2.step(DT, J, g.T, g.W.grip); void dt;
    },
    draw(dt, drawAll) { // both halves through the whole pipeline. Each half keeps the full viewport and is clipped by a scissor box;
      // the camera is shifted so the car sits at the centre of its half. The post passes size themselves from the viewport, so it stays whole.
      if (!on) return false; const R = g.R, W = innerWidth, H = innerHeight, half = Math.floor(W/2), cam = g.cam, boxes = [[0, half], [half, W - half]];
      chaseCam(0, g.me, dt); chaseCam(1, car2, dt);
      const svo = cam.setViewOffset, cvo = cam.clearViewOffset, sm = R.shadowMap, auto = sm.autoUpdate, srt = R.setRenderTarget;
      let box = null, k = 0;
      cam.setViewOffset = () => svo.call(cam, W, H, k ? -W/4 : W/4, 0, W, H); cam.clearViewOffset = () => svo.call(cam, W, H, k ? -W/4 : W/4, 0, W, H); // the game's own offset is replaced
      R.setRenderTarget = function (t, ...rest) { srt.call(R, t, ...rest); if (!box) return; if (t) R.setScissor(0, 0, W, H); else R.setScissor(...box); }; // post targets see the whole canvas
      R.setScissorTest(true);
      boxes.forEach(([x, w], i) => { k = i; box = [x, 0, w, H]; sm.autoUpdate = i === 0 ? auto : false; R.setScissor(...box);
        cam.position.copy(cams[i].position); cam.quaternion.copy(cams[i].quaternion); cam.fov = cams[i].fov; cam.aspect = W/H; cam.near = .4; cam.setViewOffset(W, H, i ? -W/4 : W/4, 0, W, H); cam.updateProjectionMatrix(); drawAll(dt); });
      sm.autoUpdate = auto; R.setRenderTarget = srt; cam.setViewOffset = svo; cam.clearViewOffset = cvo; box = null;
      R.setScissorTest(false); R.setScissor(0, 0, W, H); cam.aspect = W/H; cam.clearViewOffset(); cam.updateProjectionMatrix(); return true;
    },
    frame(dt) {
      if (!on) return; const G = g.G;
      if (!G.cars.includes(car2)) G.cars.push(car2); // a load or a menu visit can rebuild the car list
      if (body2.root.parent !== g.W.scene) g.W.scene.add(body2.root, body2.blob);
      if (!placed) place();
      if (G.state === 'drive') { const c = [g.me, car2]; for (let k = 0; k < 2; k++) panes[k].textContent = `P${k + 1}  ${Math.round(g.spd(Math.abs(c[k].vx)))} ${g.cfg.unit}`; guard(dt); }
      if (car2.finished && !p2Shown) { p2Shown = true; if (G.over) { const c = document.querySelector('#card'); if (c) c.insertAdjacentHTML('beforeend', p2Line()); } else g.say('P2 finished', 'Keep going for P1', 2.4); }
    },
    done() { if (on && car2 && car2.finished && !p2Shown) { p2Shown = true; const c = document.querySelector('#card'); if (c) c.insertAdjacentHTML('beforeend', p2Line()); } },
    stop() { stop(); }
  };
  return MOD.add(mod);
})();
