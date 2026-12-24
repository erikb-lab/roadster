/* Multiplayer. Each player simulates only their own car. Other cars are drawn from packets:
   the last packet is carried forward by its age (with velocity and turn rate), the error at each
   new packet fades out over about 0.15 s, and a car silent for 0.5 s turns see-through and cannot
   be touched. The server (server/server.js) relays packets; WebRTC links are used when they work.
   NETW is pure (no DOM, no THREE) so the Node tests in server/test can load it. */
const NETW = (() => {
  const SIZE = 28, TAU = Math.PI * 2;
  const wrap = a => a - TAU * Math.round(a / TAU);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  // flags: bit 0 air, bit 1 jets firing, bit 2 reset (a jump is allowed), bit 3 hover, bit 6 fan, bits 4-5 mode (0 car, 1 on foot, 2 orbit)
  // bit 7 SPACE: the car is above the height range of the packet (3276 m), so it is not drawn
  const F = { AIR: 1, JETS: 2, RESET: 4, HOVER: 8, FAN: 64, SPACE: 128 };
  // Packet, 28 bytes: u32 t (server ms), i32 x*100, i16 y*10, i32 z*100, 3 x i16 angles, 3 x i16 velocity*50, i8 steer, u8 flags
  function pack(v, o, s) {
    if (Math.abs(s.y) > 3276) s.flags |= F.SPACE; // i16 x 10 holds +-3276.7 m
    v.setUint32(o, s.t >>> 0); v.setInt32(o + 4, Math.round(s.x * 100)); v.setInt16(o + 8, Math.round(clamp(s.y, -3276, 3276) * 10));
    v.setInt32(o + 10, Math.round(s.z * 100));
    [s.yaw, s.pitch, s.roll].forEach((a, i) => v.setInt16(o + 14 + i * 2, Math.round(wrap(a || 0) / Math.PI * 32767)));
    [s.vx, s.vy, s.vz].forEach((a, i) => v.setInt16(o + 20 + i * 2, Math.round(clamp((a || 0) * 50, -32767, 32767))));
    v.setInt8(o + 26, Math.round(clamp(s.delta || 0, -1, 1) * 127)); v.setUint8(o + 27, s.flags | 0);
  }
  function unpack(v, o) {
    const a = i => v.getInt16(o + 14 + i * 2) / 32767 * Math.PI, w = i => v.getInt16(o + 20 + i * 2) / 50;
    return { t: v.getUint32(o), x: v.getInt32(o + 4) / 100, y: v.getInt16(o + 8) / 10, z: v.getInt32(o + 10) / 100,
      yaw: a(0), pitch: a(1), roll: a(2), vx: w(0), vy: w(1), vz: w(2), delta: v.getInt8(o + 26) / 127, flags: v.getUint8(o + 27) };
  }
  // Estimates one remote car. `at` is the estimated server time in ms; `now` is local seconds.
  class Remote {
    constructor() { this.p = null; this.w = 0; this.err = [0, 0, 0]; this.errAt = -1; this.out = {}; }
    // State at server time `at`: carried forward at most 1 s, then held.
    at(at) {
      const p = this.p, h = clamp((at - p.t) / 1000, 0, 1), o = { t: p.t, flags: p.flags, delta: p.delta, pitch: p.pitch, roll: p.roll, vx: p.vx, vy: p.vy, vz: p.vz };
      const sp = Math.hypot(p.vx, p.vz), th = Math.atan2(p.vx, p.vz), w = this.w;
      if (Math.abs(w) > .02 && sp > .5) { // constant turn rate and speed
        o.x = p.x + sp * (Math.cos(th) - Math.cos(th + w * h)) / w; o.z = p.z + sp * (Math.sin(th + w * h) - Math.sin(th)) / w;
      } else { o.x = p.x + p.vx * h; o.z = p.z + p.vz * h; }
      o.y = p.y + p.vy * h - (p.flags & F.AIR && !(p.flags & F.HOVER) ? 4.9 * h * h : 0);
      o.yaw = p.yaw + w * h; o.mode = (p.flags >> 4) & 3;
      return o;
    }
    // Takes a packet. Returns false for old or repeated packets.
    push(s, at, now) {
      if (this.p && s.t <= this.p.t) return false;
      if (this.p) {
        const dt = (s.t - this.p.t) / 1000;
        if (dt > 0 && dt < 1) this.w = .5 * this.w + .5 * clamp(wrap(s.yaw - this.p.yaw) / dt, -3, 3);
        const est = this.at(s.t), ex = est.x - s.x, ey = est.y - s.y, ez = est.z - s.z;
        if (s.flags & F.RESET || Math.hypot(ex, ey, ez) > 25) this.err = [0, 0, 0]; // a jump is shown as a jump
        else { this.err = [ex, ey, ez]; this.errAt = now; }
      }
      this.p = s;
      return true;
    }
    // Pose to draw now. Corrections fade over about 0.15 s.
    pose(at, now) {
      const o = this.at(at), k = this.errAt < 0 ? 0 : Math.exp(-(now - this.errAt) / .05), out = this.out;
      out.x = o.x + this.err[0] * k; out.y = o.y + this.err[1] * k; out.z = o.z + this.err[2] * k;
      out.yaw = o.yaw; out.pitch = o.pitch; out.roll = o.roll; out.air = !!(o.flags & F.AIR); out.hover = !!(o.flags & F.HOVER);
      out.space = !!(o.flags & F.SPACE); out.jets = !!(o.flags & F.JETS); out.fan = !!(o.flags & F.FAN); out.delta = o.delta; out.vx = Math.hypot(o.vx, o.vz); out.mode = o.mode;
      return out;
    }
    // Milliseconds since the last packet, by the estimated server clock.
    age(at) { return this.p ? Math.max(0, at - this.p.t) / 1000 : Infinity; }
  }
  // Clock sync from the samples with the lowest round trip. Returns the offset: server ms minus local ms.
  class Clock {
    constructor() { this.s = []; this.off = 0; this.rtt = 0; }
    sample(sent, recv, serverMs) {
      const rtt = Math.max(0, recv - sent);
      this.s.push({ rtt, off: serverMs - (sent + rtt / 2) });
      if (this.s.length > 12) this.s.shift();
      const best = this.s.reduce((a, b) => (b.rtt < a.rtt ? b : a));
      this.off = best.off; this.rtt = best.rtt;
    }
  }
  return { SIZE, TAU, F, wrap, pack, unpack, Remote, Clock };
})();
if (typeof module !== 'undefined') module.exports = NETW;

// ---- Plug-in: sessions, remote cars, screen ---------------------------------
if (typeof MOD !== 'undefined' && typeof document !== 'undefined') MOD.add((() => {
  const COLOURS = ['#e8111c', '#ffffff', '#2f80ff', '#ffd23f', '#3ddc84', '#b56cff', '#ff8c1a', '#29d3e0', '#ff6fa8', '#9aa3ad'];
  const PHRASES = ['Nice!', 'Wait up', 'Race you', 'Good drift', 'Oops', 'Follow me', 'Hello', 'GG'];
  const TRACKS = Object.fromEntries(SIM.TRACKS.map(t => [t.id, t.name])); // every map the game has
  const MODES = { free: 'Free drive together', race: 'Race', tag: 'Stunt tag' };
  const STALE = .5, GONE = 4, TAG_R = 3, CONTACT_R = 2.4;
  const $ = s => document.querySelector(s);
  const el = (tag, props = {}, kids = []) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
      else if (k === 'text') e.textContent = v;
      else if (k === 'cls') e.className = v;
      else if (k === 'style') Object.assign(e.style, v);
      else e.setAttribute(k, v);
    }
    for (const c of [].concat(kids)) if (c) e.append(c);
    return e;
  };
  const N = {
    g: null, ws: null, state: 'off', err: '', you: -1, code: '', token: '', host: -1, stun: [], cfg: { track: 'proving', mode: 'free', contact: false, laps: 2 },
    it: -1, results: [], players: [], rem: new Map(), peers: new Map(), playing: false, acc: 0, retry: 0, retryT: 0, goT: 0, pingT: 0,
    listeners: [], url: null, paths: { relay: 0, direct: 0 }, tabHeld: false, sticky: false, ping: 0, resetN: 0, last: null, wantCode: '', bubbleSelf: null, self: null, chatT: 0, tagT: 0, tabT: 0, mapC: null,
  };
  const clock = new NETW.Clock();
  const emit = (type, data) => { for (const f of N.listeners) try { f(type, data); } catch (e) { console.error('net listener', e); } };
  const serverNow = () => performance.now() + clock.off;
  const nowS = () => performance.now() / 1000;
  const connected = () => N.ws && N.ws.readyState === 1;
  const buf = new Uint8Array(NETW.SIZE + 1), bufV = new DataView(buf.buffer), pk = buf.subarray(1);

  // ---- server address and session ----
  // Explicit address (from the API) wins; otherwise same origin over http(s), or the saved box.
  // A typed address wins (GitHub Pages cannot run the server); empty means the server this page came from.
  function serverUrl() {
    if (N.url) return normUrl(N.url);
    const typed = N.g.store.get('net.server', '');
    if (typed) return normUrl(typed);
    if (/\.github\.io$/.test(location.hostname)) return ''; // GitHub Pages only holds files, it cannot run the server
    if (/^https?:$/.test(location.protocol)) return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
    return '';
  }
  function normUrl(u) {
    u = String(u || '').trim().replace(/\/+$/, '').replace(/^http/, 'ws');
    if (u && !/^[a-z]+:\/\//i.test(u)) u = (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u) ? 'ws://' : 'wss://') + u; // typed without http
    if (!/^wss?:\/\/[^/]+/.test(u)) return '';
    return /\/ws$/.test(u) ? u : u + '/ws';
  }
  const name = () => (N.g.store.get('net.name', '') || '').trim().slice(0, 16) || 'Driver';
  function setStatus(s) { N.err = s; const e = $('#netStatus'); if (e) e.textContent = s; }
  // One socket at a time: an older one that is still connecting is dropped
  function dropSock() { if (N.sock) { N.sock.hold = true; try { N.sock.close(); } catch {} N.sock = null; } }
  function connect() {
    const url = serverUrl();
    if (!url) { setStatus('Type the server address first'); return; }
    let opened = false, ws; dropSock();
    try { ws = new WebSocket(url); } catch (e) { setStatus('Cannot reach ' + url); return; }
    ws.binaryType = 'arraybuffer'; N.sock = ws;
    const giveUp = setTimeout(() => { if (!opened) ws.close(); }, 9000);
    setStatus(N.state === 'reconnecting' ? 'Connection lost, reconnecting' : 'Connecting');
    ws.onopen = () => {
      if (ws.hold || N.state === 'off') { ws.hold = true; ws.close(); return; } // left while it was still connecting
      opened = true; clearTimeout(giveUp); N.ws = ws; N.retry = 0;
      ws.send(JSON.stringify({ t: 'join', code: N.code || N.wantCode, token: N.token, name: name(), colour: N.g.store.get('net.colour', 0) }));
    };
    ws.onmessage = e => onMsg(e.data);
    ws.onclose = () => {
      clearTimeout(giveUp);
      if (N.ws === ws) N.ws = null;
      if (N.state === 'off' || ws.hold) return;
      for (const id of [...N.peers.keys()]) dropPeer(id);
      // A sleeping free-tier server takes up to a minute to wake: keep retrying with growing gaps.
      setStatus(opened ? 'Connection lost, reconnecting' : 'Waking the server, up to a minute'); 
      N.state = 'reconnecting';
      if (++N.retry > 25) { leave(); setStatus('Lost the server'); return; }
      N.retryT = setTimeout(connect, Math.min(8000, 1000 * N.retry));
    };
  }
  function leave() {
    N.url = null;
    clearTimeout(N.retryT); clearTimeout(N.goT);
    if (connected()) N.ws.send(JSON.stringify({ t: 'leave' }));
    if (N.ws) { N.ws.hold = true; N.ws.close(); } dropSock();
    N.ws = null; N.state = 'off'; N.code = ''; N.token = ''; N.you = -1; N.players = []; N.results = []; N.it = -1;
    for (const id of [...N.peers.keys()]) dropPeer(id);
    for (const id of [...N.rem.keys()]) dropRemote(id);
    N.wantCode = ''; N.playing = false;
    try { history.replaceState(null, '', location.pathname + location.search); } catch {}
    refresh();
  }
  function hostGame(url) {
    N.url = url || null; N.wantCode = 'NEW'; N.code = ''; N.token = ''; N.state = 'connecting'; connect();
  }
  function joinGame(code, url) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 4) { setStatus('The code has 4 letters or digits'); return; }
    N.url = url || null; N.wantCode = code; N.code = ''; N.token = ''; N.state = 'connecting'; connect();
  }
  // The look of the on-foot character, sent so others see the same person.
  function sendLook() { const c = N.g && N.g.cfg; if (c && connected()) send({ t: 'look', look: c.look || 'casual', outfit: c.outfit | 0, hair: c.hair | 0 }); }
  function send(o) { if (connected()) N.ws.send(JSON.stringify(o)); }

  // ---- messages ----
  function onMsg(data) {
    if (data instanceof ArrayBuffer) return onBatch(new DataView(data));
    let m; try { m = JSON.parse(data); } catch { return; }
    switch (m.t) {
      case 'welcome':
        N.you = m.you; sendLook(); N.code = m.code; N.token = m.token; N.stun = m.stun || []; N.state = 'lobby'; N.wantCode = '';
        N.g.store.set('net.last', { code: m.code, token: m.token });
        try { history.replaceState(null, '', location.pathname + location.search + '#room=' + m.code); } catch {}
        setStatus(''); break;
      case 'room': applyRoom(m); break;
      case 'pong': clock.sample(m.c, performance.now(), m.s); break;
      case 'go': emit('go', m.cfg); scheduleGo(m); break;
      case 'results': N.results = m.list || []; refresh(); break;
      case 'chat': bubble(m.from, m.i); emit('chat', { from: m.from, i: m.i }); break;
      case 'it': N.it = m.id; emit('it', m.id); break;
      case 'toy': MOD.all('netToy', m.from, m.d); break;
      case 'sdp': peerSignal(m.from, m.d); break;
      case 'error': setStatus(m.msg); if (N.state !== 'lobby') leave(); break;
      case 'hello': break;
    }
  }
  function onBatch(dv) {
    const n = dv.getUint8(1); let o = 2; const now = nowS(), at = serverNow();
    for (let i = 0; i < n; i++, o += NETW.SIZE + 1) {
      const rec = N.rem.get(dv.getUint8(o)); if (!rec) continue;
      N.paths.relay++;
      rec.rem.push(NETW.unpack(dv, o + 1), at, now);
    }
  }
  function applyRoom(m) {
    N.code = m.code; N.host = m.host; N.cfg = m.cfg; N.it = m.it; N.results = m.results || []; N.players = m.players || [];
    emit('room', N.players);
    const keep = new Set();
    for (const p of N.players) {
      if (p.id === N.you) { N.self = p; continue; }
      keep.add(p.id);
      let rec = N.rem.get(p.id);
      if (!rec) { rec = { id: p.id, rem: new NETW.Remote(), rig: null, person: null, tag: null, bubble: null, ghost: false, wheel: 0, name: p.name, colour: p.colour }; N.rem.set(p.id, rec); }
      rec.name = p.name; rec.colour = p.colour; rec.look = p.look; rec.outfit = p.outfit; rec.hair = p.hair; rec.tagDirty = true;
      if (rec.rig) rec.rig.body.paint(COLOURS[p.colour] || COLOURS[0], false);
    }
    for (const id of [...N.rem.keys()]) if (!keep.has(id)) dropRemote(id);
    // direct links only when the room allows them; the server relays everything else
    if (!N.cfg.direct) for (const id of [...N.peers.keys()]) dropPeer(id);
    if (N.you >= 0 && N.cfg.direct) for (const p of N.players) {
      if (p.id === N.you || !p.online) continue;
      if (N.you < p.id && !N.peers.has(p.id) && 'RTCPeerConnection' in window) createPeer(p.id, true);
    }
    for (const id of [...N.peers.keys()]) if (!keep.has(id)) dropPeer(id);
    refresh();
  }

  // ---- direct links (WebRTC data channels, unordered, no retransmits, relay as fallback) ----
  function createPeer(id, initiator) {
    const pc = new RTCPeerConnection({ iceServers: N.stun.length ? [{ urls: N.stun }] : [] });
    const rec = { id, pc, dc: null, open: false, queue: [] };
    N.peers.set(id, rec);
    pc.onicecandidate = e => { if (e.candidate) send({ t: 'sdp', to: id, d: { c: e.candidate.toJSON() } }); };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) dropPeer(id); };
    if (initiator) {
      rec.dc = pc.createDataChannel('car', { ordered: false, maxRetransmits: 0 }); setupChannel(rec);
      pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => send({ t: 'sdp', to: id, d: { sdp: pc.localDescription } })).catch(() => dropPeer(id));
    } else pc.ondatachannel = e => { rec.dc = e.channel; setupChannel(rec); };
    return rec;
  }
  function setupChannel(rec) {
    const dc = rec.dc; dc.binaryType = 'arraybuffer';
    const up = () => { rec.open = true; sendDirect(); };
    dc.onopen = up;
    if (dc.readyState === 'open') up(); // the answering side can get the channel already open
    dc.onclose = () => { rec.open = false; sendDirect(); };
    dc.onmessage = e => { const r = N.rem.get(rec.id); if (r && e.data.byteLength === NETW.SIZE) { N.paths.direct++; r.rem.push(NETW.unpack(new DataView(e.data), 0), serverNow(), nowS()); } };
  }
  async function peerSignal(from, d) {
    let rec = N.peers.get(from);
    if (!rec) { if (!d.sdp || d.sdp.type !== 'offer' || !('RTCPeerConnection' in window)) return; rec = createPeer(from, false); }
    try {
      if (d.sdp) {
        await rec.pc.setRemoteDescription(d.sdp);
        for (const c of rec.queue.splice(0)) rec.pc.addIceCandidate(c).catch(() => {});
        if (d.sdp.type === 'offer') { await rec.pc.setLocalDescription(await rec.pc.createAnswer()); send({ t: 'sdp', to: from, d: { sdp: rec.pc.localDescription } }); }
      } else if (d.c) { if (rec.pc.remoteDescription) rec.pc.addIceCandidate(d.c).catch(() => {}); else rec.queue.push(d.c); }
    } catch { dropPeer(from); }
  }
  function dropPeer(id) {
    const rec = N.peers.get(id); if (!rec) return;
    N.peers.delete(id); try { rec.dc && rec.dc.close(); rec.pc.close(); } catch {}
    sendDirect();
  }
  // Tell the server which senders reach us directly, so it stops relaying them to us.
  function sendDirect() { send({ t: 'direct', ids: [...N.peers.values()].filter(r => r.open).map(r => r.id) }); }

  // ---- remote cars ----
  // Light car for quality 0 and for cars far away: one merged, static car (body, glass, wheels) in one draw call
  const PROXY = [];
  function proxyFor(colour) {
    const k = (colour | 0) % COLOURS.length; if (PROXY[k]) return PROXY[k];
    const hex = new THREE.Color(COLOURS[k]).getHex();
    const geo = CAR.merge([CAR.box(0, .62, .1, 1.9, .86, 4.3, hex), CAR.box(0, 1.22, -.25, 1.6, .58, 2.1, 0x17191d), ...[[.86, 1.35], [-.86, 1.35], [.86, -1.3], [-.86, -1.3]].map(([x, z]) => CAR.box(x, .36, z, .32, .72, .72, 0x0c0d0f))]);
    return (PROXY[k] = { geo, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3, metalness: .25 }) });
  }
  const FAR_M = 90; // beyond this distance a remote car is drawn with the light proxy
  function makeRig(rec) {
    const g = N.g, body = CAR.make({ lo: g.qual === 0 });
    body.paint(COLOURS[rec.colour] || COLOURS[0], false);
    body.blob = new THREE.Mesh(g.FX.blob.G, g.FX.blob.m); body.blob.renderOrder = 4;
    const cv = el('canvas', { width: 256, height: 96 }), tex = new THREE.CanvasTexture(cv);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
    sprite.scale.set(4.2, 1.575, 1); sprite.center.set(.5, 0); sprite.renderOrder = 10;
    const pr = proxyFor(rec.colour); rec.rig = { body, sprite, cv, tex, drawn: '', proxy: new THREE.Mesh(pr.geo, pr.mat) }; rec.rig.proxy.visible = false;
    addToScene(rec);
    rec.tagDirty = true;
  }
  function addToScene(rec) {
    if (!N.g.W) return;
    if (rec.rig) N.g.W.scene.add(rec.rig.body.root, rec.rig.body.blob, rec.rig.sprite, rec.rig.proxy);
    if (rec.person) N.g.W.scene.add(rec.person);
  }
  // On-foot players are drawn as the walk plug-in's character; a car is hidden while they walk.
  function personFor(rec) {
    const W = MOD.by.walk;
    if (!W || !W.makePerson) return null;
    const key = [rec.look, rec.outfit, rec.hair].join('|');
    if (rec.person && rec.personKey === key) return rec.person;
    if (rec.person) N.g.W.scene.remove(rec.person);
    rec.person = W.makePerson(rec.look || 'casual', rec.outfit | 0, rec.hair | 0); rec.personKey = key;
    N.g.W.scene.add(rec.person);
    return rec.person;
  }
  function dropRemote(id) {
    const rec = N.rem.get(id); if (!rec) return;
    if (N.g.W && rec.rig) N.g.W.scene.remove(rec.rig.body.root, rec.rig.body.blob, rec.rig.sprite, rec.rig.proxy);
    if (N.g.W && rec.person) N.g.W.scene.remove(rec.person);
    N.rem.delete(id);
  }
  function drawTag(rec) {
    const r = rec.rig, c = r.cv.getContext('2d'), it = N.it === rec.id, b = rec.bubble && rec.bubble.until > nowS() ? rec.bubble.text : '';
    const key = [rec.name, rec.colour, it, b].join('|');
    if (key === r.drawn) return; r.drawn = key;
    c.clearRect(0, 0, 256, 96);
    if (b) { c.font = '600 26px system-ui, sans-serif'; const w = Math.min(250, c.measureText(b).width + 26); c.fillStyle = 'rgba(0,0,0,.88)'; c.strokeStyle = '#e8111c'; c.lineWidth = 3;
      c.beginPath(); c.roundRect ? c.roundRect(128 - w / 2, 6, w, 36, 8) : c.rect(128 - w / 2, 6, w, 36); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(b, 128, 33); }
    c.font = '700 24px system-ui, sans-serif'; c.textAlign = 'center'; c.fillStyle = 'rgba(0,0,0,.7)';
    const label = (it ? 'IT  ' : '') + rec.name, w = Math.min(246, c.measureText(label).width + 22);
    c.fillRect(128 - w / 2, 56, w, 34);
    c.fillStyle = it ? '#ff4650' : '#fff'; c.fillText(label, 128, 81);
    r.tex.needsUpdate = true;
  }
  function bubble(from, i) {
    const text = PHRASES[i] || '';
    const until = nowS() + 3;
    if (from === N.you) { N.bubbleSelf = { text, until }; return; }
    const rec = N.rem.get(from); if (rec) { rec.bubble = { text, until }; rec.tagDirty = true; }
  }
  function setGhost(rec, on) {
    rec.ghost = on;
    rec.rig.body.root.traverse(o => {
      if (!o.material) return;
      if (o.userData.op === undefined) o.userData.op = [o.material.opacity === undefined ? 1 : o.material.opacity, !!o.material.transparent];
      o.material.transparent = on || o.userData.op[1]; o.material.opacity = on ? .3 : o.userData.op[0];
    });
  }

  // Draws remote cars at the estimated present. Called every frame.
  function drawRemotes(dt) {
    const g = N.g, at = serverNow(), now = nowS(), T = g.T;
    for (const rec of N.rem.values()) {
      if (!rec.rem.p) continue;
      if (!rec.rig) { makeRig(rec); }
      const r = rec.rig, age = rec.rem.age(at), P = rec.rem.pose(at, now), gh = T.at(P.x, P.z, { i: -1 });
      const y = Math.max(P.y, gh.h);
      const show = age < GONE && P.mode === 0 && !P.space;
      if (P.mode === 1 && age < GONE && !P.space) { // on foot
        const per = personFor(rec); if (per) { per.visible = true; per.position.set(P.x, Math.max(P.y, gh.h), P.z); per.rotation.y = P.yaw; }
        if (rec.rig) { rec.rig.body.root.visible = false; rec.rig.body.blob.visible = false; rec.rig.proxy.visible = false; }
        if (rec.person) rec.person.visible = true;
      } else if (rec.person) rec.person.visible = false;
      if (age < GONE && (age > STALE) !== rec.ghost) setGhost(rec, age > STALE);
      rec.wheel += P.vx * dt / .36;
      const dm = Math.hypot(P.x - g.me.x, P.z - g.me.z), light = g.qual === 0 || dm > FAR_M; // light proxy for quality 0 and far cars
      r.body.root.visible = show && !light; r.body.blob.visible = show; r.proxy.visible = show && light;
      r.proxy.position.set(P.x, y, P.z); r.proxy.rotation.set(0, P.yaw, 0);
      const q = rec.pose || (rec.pose = {});
      Object.assign(q, { x: P.x, y, z: P.z, yaw: P.yaw, pitch: P.pitch, roll: P.roll, air: P.air, hovering: P.hover, boosting: P.jets, fan: P.fan, wheel: rec.wheel, delta: P.delta });
      r.body.pose(q, dt);
      r.body.blob.position.set(P.x, gh.h + .03, P.z); r.body.blob.rotation.set(0, P.yaw, 0);
      r.sprite.position.set(P.x, y + 2.4, P.z);
      const d = dm, a = d < 60 ? 1 : d < 160 ? 1 - (d - 60) / 100 : 0;
      r.sprite.visible = age < GONE && a > 0; r.sprite.material.opacity = a * (rec.ghost ? .45 : 1);
      if (rec.bubble && rec.bubble.until < now && rec.bubble.text) { rec.bubble = null; rec.tagDirty = true; }
      if (rec.tagDirty) { drawTag(rec); rec.tagDirty = false; }
    }
  }

  // ---- sending ----
  function sendState(dt) {
    const g = N.g, me = g.me, F = Math.sin(me.yaw), C = Math.cos(me.yaw);
    const moved = N.last ? Math.hypot(me.x - N.last.x, me.z - N.last.z) : 0;
    N.last = { x: me.x, z: me.z };
    if (moved > 30) N.resetN = 4; // a jump, such as a reset, is sent as one so others do not smooth it
    const mode = MOD.by.walk && (MOD.by.walk.active || MOD.by.walk.on) ? 1 : MOD.by.orbit && (MOD.by.orbit.active || MOD.by.orbit.on) ? 2 : 0;
    const flags = (me.air ? NETW.F.AIR : 0) | (me.boosting > 0 ? NETW.F.JETS : 0) | (N.resetN > 0 ? NETW.F.RESET : 0) |
      (me.hovering ? NETW.F.HOVER : 0) | (me.fan > .05 ? NETW.F.FAN : 0) | (mode << 4);
    if (N.resetN > 0) N.resetN--;
    const s = { t: Math.round(serverNow()) >>> 0, x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: me.pitch || 0, roll: me.roll || 0,
      vx: F * me.vx + C * me.vy, vy: me.vh || 0, vz: C * me.vx - F * me.vy, delta: me.delta || 0, flags };
    NETW.pack(bufV, 1, s); buf[0] = 1;
    if (connected()) N.ws.send(buf);
    for (const rec of N.peers.values()) if (rec.open && rec.dc.readyState === 'open') rec.dc.send(pk);
  }

  // ---- race and go ----
  function scheduleGo(m) {
    clearTimeout(N.goT);
    N.goT = setTimeout(() => goNow(m.cfg), Math.max(0, m.at - serverNow()));
    setStatus(m.cfg.mode === 'race' ? 'Race starts in a moment' : 'Starting');
  }
  function goNow(c) {
    const g = N.g, cfg = g.cfg;
    sendLook();
    if (!TRACKS[c.track]) { setStatus('This server sent a track this game does not have: ' + c.track); return; }
    N.cfg = c; N.it = c.mode === 'tag' ? N.it : -1;
    cfg.track = c.track; cfg.laps = c.laps; cfg.mode = c.mode === 'race' ? 'race' : 'free';
    if (g.G.state !== 'menu') g.menu();
    closeScreen(); g.start(); N.raceOn = c.mode === 'race';
  }

  // ---- screen ----
  // The panel is plain HTML. It sits in the overlay (open()) or in the menu's Multiplayer tab (html()).
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function homeHtml() {
    const name = esc(N.g.store.get('net.name', '')), srv = esc(N.g.store.get('net.server', ''));
    return `<div class="netp" data-netp>
      <div class="head"><div><h2>Play together</h2><p>Same Wi-Fi or across the internet, up to 10 cars</p></div></div>
      <label class="nf"><span>Your name</span><input id="netName" maxlength="16" autocomplete="off" value="${name}"></label>
      <label class="nf"><span>Server address</span><input id="netServer" placeholder="${/^https?:$/.test(location.protocol) ? 'this page (leave empty)' : 'https://your-game.onrender.com'}" value="${srv}"></label>
      <div class="nrow"><button class="red big" data-act="host">Host a drive</button></div>
      <div class="nsep">or join with a code</div>
      <div class="nrow"><input id="netCode" class="code" maxlength="4" autocomplete="off" placeholder="ABCD" aria-label="Room code" value="${esc(N.wantCode)}"><button class="big" data-act="join">Join</button></div>
      <div class="status" id="netStatus">${esc(N.err)}</div></div>`;
  }
  function lobbyHtml() {
    const isHost = N.you === N.host;
    const players = N.players.map(p => `<li class="np${p.id === N.you ? ' me' : ''}${p.online ? '' : ' off'}"><span class="dot" style="background:${COLOURS[p.colour] || '#fff'}"></span><span class="pn">${esc(p.name)}${p.id === N.you ? ' (you)' : ''}</span><span class="tags">${esc([p.id === N.host ? 'Host' : '', p.ready ? 'Ready' : '', p.online ? '' : 'Reconnecting', spaceOf(p.id) ? 'in space' : ''].filter(Boolean).join(' '))}</span></li>`).join('');
    const swatches = COLOURS.map((c, i) => `<button class="sw${N.self && N.self.colour === i ? ' on' : ''}" style="background:${c}" data-colour="${i}" aria-label="Colour ${i + 1}"></button>`).join('');
    const tracks = Object.entries(TRACKS).map(([id, t]) => `<button class="${N.cfg.track === id ? 'on' : ''}" data-track="${id}">${esc(t)}</button>`).join('');
    const modes = Object.entries(MODES).map(([id, t]) => `<button class="${N.cfg.mode === id ? 'on' : ''}" data-mode="${id}">${esc(t)}</button>`).join('');
    const results = (N.results || []).map((r, i) => `<li><span>${i + 1}. ${esc(r.name)}</span><span>${fmtTime(r.ms)}</span></li>`).join('');
    return `<div class="netp" data-netp>
      <div class="head"><div><h2>Play together</h2><p>Same Wi-Fi or across the internet, up to 10 cars</p></div></div>
      <div class="code-big">${esc(N.code.split('').join(' '))}</div>
      <div class="nrow"><button data-act="copy">Copy invite link</button><button data-act="leave">Leave</button></div>
      <div class="link">${esc(inviteLink())}</div>
      <ul class="plist">${players}</ul>
      <div class="nrow"><button class="big" data-act="ready">${N.self && N.self.ready ? 'Not ready' : 'Ready'}</button><div class="swatches">${swatches}</div></div>
      ${isHost ? `<div>
        <div class="nsep">Track</div><div class="seg">${tracks}</div>
        <div class="nsep">Mode</div><div class="seg">${modes}</div>
        ${N.cfg.mode === 'race' ? `<div class="nf"><span>Laps</span><select id="netLaps">${[1, 2, 3, 4, 5].map(n => `<option value="${n}"${n === N.cfg.laps ? ' selected' : ''}>${n}</option>`).join('')}</select></div>` : ''}
        <label class="chk"><input id="netContact" type="checkbox"${N.cfg.contact ? ' checked' : ''}><span>Cars can touch each other</span></label>
        <label class="chk"><input id="netDirect" type="checkbox"${N.cfg.direct ? ' checked' : ''}><span>Direct links: players here can see each other's network address</span></label>
        <div class="nrow"><button id="netStart" class="red big" data-act="start">Start drive</button></div>
      </div>` : ''}
      ${N.results.length ? `<div class="nsep">Race results</div><ol class="plist">${results}</ol>` : ''}
      ${TRACKS[N.cfg.track] ? '' : `<p class="status">This server sent a track this game does not have (${esc(N.cfg.track)}). Ask the host to pick another.</p>`}
      <div class="status" id="netStatus">${esc(N.err)}</div></div>`;
  }
  const panelHtml = () => (N.state === 'lobby' || (N.state === 'reconnecting' && N.code) ? lobbyHtml() : homeHtml());
  function spaceOf(id) { const r = N.rem.get(id); return !!(r && r.rem.p && r.rem.out.space); }
  function fmtTime(ms) { const s = ms / 1000; return Math.floor(s / 60) + ':' + (s % 60).toFixed(2).padStart(5, '0'); }
  function inviteLink() { return location.origin + location.pathname + '#room=' + N.code; }
  // Redraws every panel on the page (overlay and menu tab).
  function refresh() { for (const e of document.querySelectorAll('[data-netp]')) e.outerHTML = panelHtml(); renderTab(); }
  function openScreen() {
    const s = $('#netScreen'); if (!s) return;
    // the menu's Multiplayer tab is already showing the panel: no second copy on top
    const inMenu = [...document.querySelectorAll('[data-netp]')].some(e => !e.closest('#netScreen') && e.offsetParent !== null);
    if (!inMenu) s.classList.remove('hide');
    refresh();
  }
  function closeScreen() { const s = $('#netScreen'); if (s) s.classList.add('hide'); }
  // Sends only what changed: the server merges it, so two quick clicks cannot undo each other.
  function setCfg(patch) { if (N.host === N.you) send({ t: 'cfg', ...patch }); }
  function copyLink() {
    const t = inviteLink();
    const fallback = () => { const a = el('textarea', { style: { position: 'fixed', opacity: 0 } }); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); setStatus('Invite link copied'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(() => setStatus('Invite link copied'), fallback);
    else fallback();
  }
  function renderTab() {
    const t = $('#netTab'); if (!t) return;
    const show = N.state === 'lobby' && (N.tabHeld || N.sticky) && N.playing;
    t.classList.toggle('hide', !show);
    if (!show) return;
    const rows = $('#netTabRows'); rows.replaceChildren();
    for (const p of N.players) {
      const pingTxt = p.id === N.you ? N.ping : p.ping;
      rows.append(el('li', { cls: (p.id === N.you ? 'me ' : '') + (p.id === N.it ? 'it' : '') }, [
        el('span', { cls: 'dot', style: { background: COLOURS[p.colour] || '#fff' } }),
        el('span', { cls: 'pn', text: p.name + (p.id === N.host ? ' (host)' : '') + (p.id === N.it ? ' IT' : '') }),
        el('span', { cls: 'pg', text: !p.online ? 'away' : spaceOf(p.id) ? 'in space' : pingTxt ? pingTxt + ' ms' : '' }),
      ]));
    }
    const ph = $('#netPhrases'); if (ph.childElementCount === 0) PHRASES.forEach((p, i) => ph.append(el('button', { 'data-chat': i, text: (i + 1) + '  ' + p })));
    ph.classList.toggle('live', !!N.sticky);
  }
  function sendChat(i) {
    if (!connected() || N.state !== 'lobby') return;
    if (Date.now() - N.chatT < 600) return; N.chatT = Date.now();
    send({ t: 'chat', i });
  }
  // One delegated listener serves the overlay and the menu tab.
  function bindDom() {
    const v = id => { const x = document.getElementById(id); return x ? x.value.trim() : null; };
    const saveFields = () => { const n = v('netName'), u = v('netServer'); if (n !== null) N.g.store.set('net.name', n); if (u !== null) N.g.store.set('net.server', u); };
    document.addEventListener('click', e => {
      const b = e.target.closest('button[data-act],button[data-colour],button[data-track],button[data-mode],button[data-chat]'); if (!b) return;
      if (b.dataset.colour !== undefined) return send({ t: 'colour', i: +b.dataset.colour });
      if (b.dataset.track) return setCfg({ track: b.dataset.track });
      if (b.dataset.mode) return setCfg({ mode: b.dataset.mode });
      if (b.dataset.chat !== undefined) return sendChat(+b.dataset.chat);
      switch (b.dataset.act) {
        case 'host': saveFields(); if (serverOk()) hostGame(); break;
        case 'join': saveFields(); if (serverOk()) joinGame(v('netCode')); break;
        case 'copy': copyLink(); break;
        case 'leave': leave(); setStatus(''); break;
        case 'ready': send({ t: 'ready', on: !(N.self && N.self.ready) }); break;
        case 'start': send({ t: 'start' }); break;
        case 'close': closeScreen(); break;
      }
    });
    document.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'netContact') setCfg({ contact: t.checked });
      else if (t.id === 'netDirect') setCfg({ direct: t.checked });
      else if (t.id === 'netLaps') setCfg({ laps: +t.value });
      else if (t.id === 'netName') { N.g.store.set('net.name', t.value.trim()); send({ t: 'name', n: t.value.trim() }); }
      else if (t.id === 'netServer') N.g.store.set('net.server', t.value.trim());
    });
    document.addEventListener('input', e => { if (e.target.id === 'netCode') e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  }
  // ---- contact and tag ----
  function nearest(r) {
    let best = null, bd = 1e9;
    for (const rec of N.rem.values()) {
      if (!rec.rem.p || !rec.rig || rec.rem.age(serverNow()) > STALE) continue;
      const d = Math.hypot(rec.rem.out.x - r.x, rec.rem.out.z - r.z); if (d < bd) { bd = d; best = { rec, d }; }
    }
    return best;
  }

  // ---- minimap dots ----
  function drawMap() {
    const g = N.g, c = $('#map'); if (!c || !g.T) return;
    if (!N.mapC) { // a canvas laid over the minimap, sized once
      N.mapC = el('canvas', { cls: 'netmap' }); c.parentNode.append(N.mapC);
      Object.assign(N.mapC.style, { left: c.offsetLeft + 'px', top: c.offsetTop + 'px', width: c.clientWidth + 'px', height: c.clientHeight + 'px' });
      N.mapC.width = c.width; N.mapC.height = c.height;
    }
    const o = N.mapC, x = o.getContext('2d'), T = g.T; let a = 1e9, b = -1e9, d = 1e9, e = -1e9;
    for (let i = 0; i < T.N; i++) { a = Math.min(a, T.X[i]); b = Math.max(b, T.X[i]); d = Math.min(d, T.Z[i]); e = Math.max(e, T.Z[i]); }
    const s = 300 / Math.max(b - a, e - d), cx = (a + b) / 2, cz = (d + e) / 2, k = c.width / 340;
    x.clearRect(0, 0, o.width, o.height);
    const put = (px, pz, col) => { x.fillStyle = col; x.beginPath(); x.arc(170 * k + (px - cx) * s * k, 170 * k + (pz - cz) * s * k, 5 * k, 0, 6.3); x.fill(); };
    for (const rec of N.rem.values()) if (rec.rem.p && rec.rem.age(serverNow()) < GONE) { const P = rec.rem.out; put(P.x, P.z, COLOURS[rec.colour] || '#fff'); }
  }

  // ---- hooks ----
  return {
    name: 'net',
    // Public API for other plug-ins and the menu
    on(fn) { N.listeners.push(fn); return () => { N.listeners = N.listeners.filter(f => f !== fn); }; },
    host(url) { hostGame(url); },
    join(url, code) { joinGame(code, url); },
    leave() { leave(); setStatus(''); },
    // the menu's Multiplayer tab shows the panel itself; the overlay is for play outside the menu
    open() { if (MOD.by.menu && MOD.by.menu.tab === 'friends') refresh(); else openScreen(); },
    html() { return panelHtml(); }, // the menu's Multiplayer tab
    get code() { return N.code; },
    get players() { return N.players.map(p => ({ ...p })); },
    // Remote cars as seen here: where they are drawn, how old their last packet is, and whether they are see-through.
    get remotes() { return N.rem; }, // test hook: seated remote cars by id (the frame test adds fake ones)
    get cars() { const at = serverNow(); return [...N.rem.values()].filter(r => r.rem.p).map(r => ({ id: r.id, name: r.name, x: r.rem.out.x, z: r.rem.out.z, age: r.rem.age(at), ghost: r.ghost })); },
    get linked() { return [...N.peers.values()].filter(r => r.open).map(r => r.id); }, // players reached over a direct WebRTC link
    get ping() { return N.ping; },
    get it() { return N.it; }, // player id of the car that is it (stunt tag)
    get you() { return N.you; },
    get cfg() { return { ...N.cfg }; }, // track, mode, contact and laps of this room
    get paths() { return { ...N.paths }; }, // packets received through the server relay and through direct links
    init() {
      N.g = this.g;
      const g = this.g;
      document.body.append(el('div', { id: 'netScreen', cls: 'hide' }, [el('div', { 'data-netp': '' }), el('button', { cls: 'close', 'data-act': 'close', text: 'Back', 'aria-label': 'Back to menu' })]));
      document.body.append(el('div', { id: 'netTab', cls: 'hide' }, [
        el('ul', { id: 'netTabRows', cls: 'plist' }), el('div', { id: 'netPhrases' }),
        el('div', { cls: 'hint', text: 'Hold Tab, then press 1 to 8 for a quick message' }),
      ]));
      bindDom();
      // keys: hold Tab for the list and quick messages; digits 1 to 8 send a message while Tab is held
      window.addEventListener('keydown', e => {
        if (N.state !== 'lobby') return;
        if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) { N.tabHeld = true; renderTab(); } return; }
        if (N.tabHeld && /^Digit[1-8]$/.test(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); sendChat(+e.code.slice(5) - 1); }
      }, true);
      window.addEventListener('keyup', e => { if (e.code === 'Tab') { N.tabHeld = false; renderTab(); } }, true);
      window.addEventListener('blur', () => { N.tabHeld = false; renderTab(); });
      if (g.touch && g.touch.add) g.touch.add('netPlayers', 'Players', 'NetPlayers');
      const m = /#room=([A-Za-z0-9]{4})/.exec(location.hash);
      if (m) { openScreen(); if (serverOk()) joinGame(m[1]); }
    },
    load() {
      if (!N.g.W) return;
      for (const rec of N.rem.values()) addToScene(rec); if (N.self_rig) N.g.W.scene.add(N.self_rig.sp);
      N.mapC = null;
    },
    start() { N.playing = true; wrapToys(); },
    stop() { N.raceOn = false; N.playing = false; N.sticky = false; renderTab(); },
    nopause() { return N.state === 'lobby'; }, // losing focus must not freeze the car for the others
    act(code) {
      if (code !== 'NetPlayers' || N.state !== 'lobby') return false;
      N.sticky = !N.sticky; renderTab(); return true;
    },
    tick(dt) {
      if (N.state !== 'lobby' || !N.playing || !N.cfg.contact) return;
      const r = N.g.me, hit = nearest(r);
      if (!hit || hit.d > CONTACT_R) return;
      const o = hit.rec.rem.out, dx = r.x - o.x, dz = r.z - o.z, d = Math.max(hit.d, .01), push = (CONTACT_R - d) * .5;
      r.x += dx / d * push; r.z += dz / d * push;
      r.vx *= .995; // a bump costs a little speed
    },
    frame(dt) {
      const g = N.g;
      if (!g || !g.W || !g.me) return;
      if (N.state === 'lobby' && N.playing) {
        N.acc += dt; while (N.acc >= 1 / 30) { N.acc -= 1 / 30; sendState(1 / 30); }
        if (N.g.G.state === 'drive' && N.cfg.mode === 'tag' && N.it === N.you && performance.now() > N.tagT) {
          const hit = nearest(g.me);
          if (hit && hit.d < TAG_R) { N.tagT = performance.now() + 1000; send({ t: 'tag', to: hit.rec.id }); }
        }
      }
      if (N.state === 'lobby' || N.state === 'reconnecting') {
        if (performance.now() > N.pingT) { N.pingT = performance.now() + 2000; send({ t: 'ping', c: performance.now() }); }
        const pl = Math.round(clock.rtt); if (pl !== N.ping) { N.ping = pl; if (connected()) send({ t: 'lat', ms: pl }); }
      }
      drawRemotes(dt);
      if (N.bubbleSelf && N.bubbleSelf.until > nowS()) {
        // own bubble: drawn over the player's own car, one sprite
        if (!N.self_rig) { N.self_rig = { cv: el('canvas', { width: 256, height: 96 }) }; N.self_rig.tex = new THREE.CanvasTexture(N.self_rig.cv); N.self_rig.sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: N.self_rig.tex, transparent: true, depthWrite: false, depthTest: false })); N.self_rig.sp.scale.set(4.2, 1.575, 1); N.self_rig.sp.center.set(.5, 0); g.W.scene.add(N.self_rig.sp); }
        const sr = N.self_rig, c = sr.cv.getContext('2d'); c.clearRect(0, 0, 256, 96); c.font = '600 26px system-ui, sans-serif'; c.textAlign = 'center';
        const w = Math.min(250, c.measureText(N.bubbleSelf.text).width + 26); c.fillStyle = 'rgba(0,0,0,.88)'; c.strokeStyle = '#e8111c'; c.lineWidth = 3; c.fillRect(128 - w / 2, 6, w, 36); c.strokeRect(128 - w / 2, 6, w, 36); c.fillStyle = '#fff'; c.fillText(N.bubbleSelf.text, 128, 33);
        sr.tex.needsUpdate = true; sr.sp.visible = true; sr.sp.position.set(g.me.x, g.me.y + 2.6, g.me.z);
      } else if (N.self_rig) N.self_rig.sp.visible = false;
      if (N.g.G.state === 'drive' || N.g.G.state === 'pause') drawMap();
      if (performance.now() > N.tabT) { N.tabT = performance.now() + 250; renderTab(); }
    },
    done(title, rows) {
      if (N.state === 'lobby' && N.raceOn && connected()) { N.raceOn = false; send({ t: 'result', ms: Math.round(N.g.G.t * 1000) }); }
    },
    netToy(from, d) { // a friend placed a toy on the map we are both on
      const t = MOD.by.toys; if (!t || !d || d.map !== N.g.G.track || !N.playing || ![d.x, d.z, d.yaw].every(Number.isFinite)) return;
      t.place(String(d.k), d.x, d.z, d.yaw, true);
    },
  };
  // Toys placed by the toys plug-in are sent reliably (as a chat-style message over the server socket).
  function wrapToys() {
    const toys = MOD.by.toys;
    if (!toys || !Array.isArray(toys.onPlace) || toys.netWrapped) return;
    toys.onPlace.push(d => { if (N.state === 'lobby' && N.playing) send({ t: 'toy', d: { ...d, map: N.g.G.track } }); });
    toys.netWrapped = true;
  }
  function serverOk() {
    if (serverUrl()) return true;
    setStatus(/\.github\.io$/.test(location.hostname) ? 'This page has no game server. Type your server\'s address in the box, for example your Render address' : 'Type the server address first'); return false;
  }
})());
