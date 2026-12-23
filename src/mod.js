/* Plug-in layer. Each big feature is one file in src/mods/ that calls MOD.add({ name, hooks... }).
   Every hook gets the game API as `this.g` (set by MOD.init). Hooks, in the order they happen:
   init()              once, when the game is ready. Add tracks, modes, touch buttons, HTML here
   track(T)            once per built track. Wrap T.at, add solids
   unload(), load()    around every world build. Add meshes to g.W.scene in load
   begin(mode)         return true if this plug-in places the car for its own mode
   start(), stop()     a drive starts, or goes back to the menu
   act(code)           a key was pressed while driving. Return true to swallow it
   key(code)           a key was pressed outside driving
   input(I)            change the controls object of this frame
   drive(I)            return a different controls object for the car (each 1/240 s)
   step(dt, I)         return true to replace the car's own physics step
   tick(dt, I)         after the car's step, each 1/240 s
   cam(dt)             return true if the camera was placed here
   frame(dt, raw)      once a frame, before drawing, also in menus (check g.G.state)
   draw(dt, drawAll)   return true if this plug-in drew the frame itself
   info(), hud(dt)     text for the top right box, and a 16 Hz HUD update
   done(title, rows)   a result card was shown
   sense(list)         add cars the self-driving pilots should see (traffic, police) to list
   pauseHtml()         extra HTML for the pause card's button row
   nopause()           return true to keep running when the window loses focus */
const MOD = { list: [], busy: false, by: {},
  add(m) { this.list.push(m); this.by[m.name] = m; return m; },
  init(g) { this.g = g; for (const m of this.list) m.g = g; this.all('init'); },
  fail(m, h, e) { if (!m.bad || !m.bad[h]) { (m.bad = m.bad || {})[h] = 1; console.error('plug-in ' + m.name + '.' + h, e); } }, // one broken extra must not stop the game
  // Buttons for the pause card: a plug-in sets `pauseButtons = { id: ['Label', fn, freeOnly] }`
  pause(free) { const o = {}; for (const m of this.list) for (const [id, [t, f, only]] of Object.entries(m.pauseButtons || {})) if (free || !only) { o[id] = typeof t === 'function' ? t() : t; if (o[id]) this.g.act2[id] = () => { this.g.resume(); f.call(m); }; else delete o[id]; } return o; },
  all(h, ...a) { for (const m of this.list) if (m[h]) try { m[h](...a); } catch (e) { this.fail(m, h, e); } },
  run(h, ...a) { for (const m of this.list) if (m[h]) try { const r = m[h](...a); if (r) return r; } catch (e) { this.fail(m, h, e); } } };
