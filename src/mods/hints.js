/* One short line at the bottom that teaches a control at the moment it helps. Each goes away for good once the control has been used. */
MOD.add({ name: 'hints', t: 0, now: null, wait: 5,
LIST: [ // id, key, pad, touch, text, when it helps
  ['go','W','Right trigger','Go','to drive', (g, m) => Math.abs(m.vx) < 1 && !m.air && g.G.t > 2.5],
  ['boost','Shift','RB','Boost','for the thrusters', (g, m) => m.p.thrust && m.vx > 14 && !m.air && m.tank > .1],
  ['jump','Space','A','Jump','to jump. Keep holding to climb', (g, m) => m.p.lift && m.vx > 20 && !m.air && g.G.t > 14],
  ['trick','W A S D','Left stick','Stick','in the air to flip and roll', (g, m) => m.air && m.hgt > 5 && !g.hold],
  ['hover','H','Right stick press','Hover','to hover and fly like a helicopter', (g, m) => m.air && m.hgt > 14 && m.p.lift && !g.hold],
  ['slide','E','B','Slide','to slide round corners', (g, m) => m.vx > 24 && Math.abs(m.steer || 0) > .3 && !m.air],
  ['cam','C','Y','Camera','to change the camera', (g) => g.G.t > 34],
  ['horn','Q','','','to honk', (g) => g.G.t > 42 && MOD.by.toys],
  ['build','U','','Build','to build ramps and drop toys', (g) => g.G.t > 62 && MOD.by.toys],
  ['fsd','B','D-pad left','FSD','and the car drives itself', (g) => g.G.t > 80],
  ['replay','V','','','to watch what you just did', () => true] ],
CODE: { KeyW: 'go', ArrowUp: 'go', ShiftLeft: 'boost', ShiftRight: 'boost', Space: 'jump', KeyH: 'hover', KeyE: 'slide', KeyC: 'cam', KeyQ: 'horn', KeyY: 'walk', KeyU: 'build', KeyB: 'fsd', KeyV: 'replay' },
init() { this.seen = this.g.store.get('hints', {}); this.el = document.createElement('div'); this.el.id = 'hint'; document.querySelector('#hud').append(this.el); addEventListener('keydown', e => { const k = this.CODE[e.code]; if (k) this.learn(k); }); },
learn(k) { if (this.seen[k]) return; this.seen[k] = 1; this.g.store.set('hints', this.seen); if (this.now === k) { this.now = null; this.el.classList.remove('on'); this.wait = 7; } },
start() { this.now = null; this.wait = 1.5; this.el.classList.remove('on'); },
hud(dt) {
  const g = this.g, m = g.me;
  // Power on but not moving for two seconds: say how to get back, in every mode
  this.stuck = (g.K.KeyW || g.K.ArrowUp) && Math.abs(m.vx) < 1.5 && !m.air && g.G.count == null && g.G.mode !== 'drag' && !(MOD.by.walk && MOD.by.walk.on) ? (this.stuck || 0) + dt : Math.min(this.stuck || 0, 0); if (this.stuck > 2) { this.stuck = -5; g.say('Stuck?', 'R puts you back on the road', 2); }
  if (g.G.mode !== 'free' || m.y > 1000 || (MOD.by.walk && MOD.by.walk.on) || (MOD.by.space && MOD.by.space.active)) return this.el.classList.remove('on');
  if (m.air && (m.rolls || m.flips)) this.learn('trick'); if (m.boosting > 0) this.learn('boost'); if (m.vx > 6) this.learn('go');
  if ((this.now === 'trick' || this.now === 'hover') && !m.air) { this.now = null; this.wait = 6; this.el.classList.remove('on'); } // too late to help
  if (this.now) { if ((this.t -= dt) < 0) { this.el.classList.remove('on'); this.now = null; this.wait = 14; } return; } if ((this.wait -= dt) > 0) return;
  const pad = navigator.getGamepads && [...navigator.getGamepads()].some(p => p && p.connected), tch = document.body.classList.contains('tch'); for (const [id, key, pd, tc, text, when] of this.LIST) { if (this.seen[id]) continue; const name = tch ? tc : pad ? pd : key; if (!name) continue; if (id !== 'replay' && !when(g, m)) continue; if (id === 'replay' && g.G.t < 100) continue; this.now = id; this.t = 7; this.el.innerHTML = `<kbd>${name}</kbd> ${text}`; this.el.classList.add('on'); return; }
} });
