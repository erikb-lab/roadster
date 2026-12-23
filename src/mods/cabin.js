// Cockpit extras (camera mode 3): look around by drag or the right stick, a little head sway,
// the cup and duck, and the rear-view mirror. The cabin itself is in interior.js.
MOD.add({
  name: 'cabin', drag: null,
  init() {
    const c = document.getElementById('c'), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    c.addEventListener('pointerdown', e => { if (this.live()) this.drag = { x: e.clientX, y: e.clientY }; });
    addEventListener('pointermove', e => {
      if (!this.drag) return; const L = INTERIOR.look;
      L.x = clamp(L.x - (e.clientX - this.drag.x) * .004, -1.3, 1.3); L.y = clamp(L.y - (e.clientY - this.drag.y) * .003, -.6, .6); this.drag = { x: e.clientX, y: e.clientY };
    });
    const up = () => { this.drag = null; }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
  },
  live() { return this.g.G.state === 'drive' && this.g.camMode === 3 && !!this.g.me; },
  frame(dt) {
    const L = INTERIOR.look, S = INTERIOR.sway, g = this.g, me = g.me, live = this.live();
    // the classic Roadster shares this cabin: its own wheel and dials, and the same eye point
    const r1 = g.cfg.car === 'r1', cabR = g.body && g.body.cabin;
    if (cabR) {
      if (INTERIOR.r1 !== r1) { INTERIOR.r1 = r1; cabR.setR1(r1); }
      cabR.spokes.rotation.z = cabR.yoke.children[0].rotation.z;
      const want = g.qual >= 2 ? 1024 : 512; if (cabR.screen.cv.width !== want) cabR.resize(want);
    }
    // the classic Roadster's wheels and bodywork sit outside the shell: hide them in the cockpit too
    const tilt = g.body && g.body.tilt, hideOut = live && r1;
    const shellG = g.body && g.body.shell;
    if (tilt) for (const c of tilt.children) { if (c === shellG) continue; if (hideOut && c.userData.cabVis === undefined) { c.userData.cabVis = c.visible; c.visible = false; } else if (!hideOut && c.userData.cabVis !== undefined) { c.visible = c.userData.cabVis; delete c.userData.cabVis; } }
    if (!live) { L.x = L.y = S.x = S.y = 0; return; }
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    // right stick looks around; with no input the view drifts back to the middle
    const pad = navigator.getGamepads ? navigator.getGamepads()[0] : null, dz = a => Math.abs(a) > .15 ? a : 0;
    const rx = pad ? dz(pad.axes[2] || 0) : 0, ry = pad ? dz(pad.axes[3] || 0) : 0;
    if (rx || ry) { L.x = clamp(L.x - rx * dt * 1.6, -1.3, 1.3); L.y = clamp(L.y - ry * dt * 1.2, -.6, .6); }
    else if (!this.drag) { const k = Math.exp(-dt * 2.5); L.x *= k; L.y *= k; }
    // g-force: lean away from the turn, dip the head under braking. Kept small
    const lat = clamp((me.steer || 0) * me.vx * me.vx / 50, -20, 20), long = clamp(me.ax || 0, -20, 20);
    const k = 1 - Math.exp(-dt * 8);
    S.x += (-lat * .0025 - S.x) * k; S.y += (-long * .0006 - S.y) * k;
    const cab = g.body && g.body.cabin; if (cab) cab.anim(dt, lat, long, performance.now() / 1000);
    const cab2 = g.body && g.body.cabin; if (cab2) cab2.effects(dt, !!(g.W.we && g.W.we.name === 'Rain'), !!g.W.night, Math.abs(me.vx));
  },
  draw(dt) {
    if (!this.live()) return;
    const cab = this.g.body && this.g.body.cabin; if (cab) cab.mirrorPass(this.g.R, this.g.W.scene, this.g.qual);
  },
  stop() { this.drag = null; },
});
