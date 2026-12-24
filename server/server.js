// Roadster multiplayer server. Zero dependencies: node server.js
// Serves the game file at /, a health check at /health, and WebSocket rooms at /ws.
// Each car is simulated by its own player. The server only relays their packets.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const zlib = require('zlib');
const ws = require('./ws.js');

const env = process.env;
const PORT = Number(env.PORT) || 8080;
const HOST = env.HOST || '0.0.0.0';
const GAME = env.GAME_FILE || [path.join(__dirname, '..', 'roadster.html'), path.join(__dirname, 'roadster.html')]
  .find(f => fs.existsSync(f)) || path.join(__dirname, '..', 'roadster.html');
const STUN = (env.STUN_URLS || 'stun:stun.l.google.com:19302').split(',').map(s => s.trim()).filter(Boolean);

const LIMITS = {
  seats: 10, rooms: 200, conns: 1000, connsPerIp: 120, seatHoldMs: 20000, heartbeatMs: 5000, deadMs: 20000, unseatedMs: Number(env.UNSEATED_MS) || 30000,
  frameBytes: 16384, jsonPerSec: 40, binPerSec: 75, badMax: 200, tickHz: 30, nameLen: 16,
  packetBytes: 28, toyBytes: 2048, sdpBytes: 12000, maxSpeed: 500,
};
const CODE_CHARS = 'ACDEFGHJKMNPQRSTUVWXYZ2345679'; // no I, L, O, B, 8, 0, 1: they look alike
const TRACK_ID = /^[a-z0-9]{2,16}$/; // any track id: the client ignores ones it does not know
const MODES = ['free', 'race', 'tag'];
const T0 = Date.now();
const now = () => (Date.now() - T0) >>> 0;

const rooms = new Map(); // code -> room
const ipCount = new Map(), conns = new Set();
let connCount = 0;

// Behind Render's proxy every request comes from one address. Render appends the real client address as the
// last entry of x-forwarded-for, and a client cannot add to the end of that list, so the last entry is used.
function clientIp(req) {
  if (env.RENDER) {
    const xf = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
    if (xf.length) return xf[xf.length - 1];
  }
  return req.socket.remoteAddress || '?';
}

const pick = a => a[crypto.randomInt(a.length)];
function newCode() {
  for (let tries = 0; tries < 1000; tries++) {
    let c = '';
    for (let i = 0; i < 4; i++) c += pick(CODE_CHARS);
    if (!rooms.has(c)) return c;
  }
  return null;
}
function cleanName(s) {
  const t = String(s == null ? '' : s).replace(/[^\p{L}\p{N} _.\-']/gu, '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.nameLen);
  return t || 'Driver';
}
const clampInt = (v, lo, hi, d) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

// ---- rooms -----------------------------------------------------------------
function makeRoom(code) {
  // direct: players may connect to each other (WebRTC), which shows their network address to the room.
  // Public servers (Render) default to relay only.
  return { code, seats: new Map(), host: -1, cfg: { track: 'proving', mode: 'free', contact: false, laps: 2, direct: !env.RENDER }, it: -1, results: [], timer: null, state: 'lobby' };
}
function freeSeat(room) {
  for (let i = 0; i < LIMITS.seats; i++) if (!room.seats.has(i)) return i;
  return -1;
}
function roster(room) {
  const players = [];
  for (const s of room.seats.values()) players.push({ id: s.id, name: s.name, colour: s.colour, ready: s.ready, ping: s.ping, online: !!s.conn, look: s.look, outfit: s.outfit, hair: s.hair });
  return { t: 'room', code: room.code, host: room.host, cfg: room.cfg, it: room.it, players, results: room.results };
}
function sendAll(room, obj) {
  const text = JSON.stringify(obj);
  for (const s of room.seats.values()) if (s.conn) s.conn.send(text);
}
function electHost(room) {
  let best = -1;
  for (const s of room.seats.values()) if (s.conn && (best < 0 || s.id < best)) best = s.id;
  room.host = best;
}
function dropRoomIfEmpty(room) {
  for (const s of room.seats.values()) if (s.conn || Date.now() < s.heldUntil) return;
  if (room.timer) clearInterval(room.timer);
  rooms.delete(room.code);
}
function seatGone(room, seat) {
  room.seats.delete(seat.id);
  if (room.host === seat.id) electHost(room);
  if (room.it === seat.id) room.it = -1;
  dropRoomIfEmpty(room);
  if (rooms.has(room.code)) sendAll(room, roster(room));
}
function leave(room, seat) {
  seat.conn = null;
  seat.heldUntil = 0;
  seatGone(room, seat);
}

// Relay tick: each player's latest packet goes to every other player, once per change, 30 times a second.
// A recipient who reported a direct WebRTC link from a sender skips that sender here.
function startRelay(room) {
  room.timer = setInterval(() => {
    for (const r of room.seats.values()) {
      if (!r.conn) continue;
      const parts = [];
      for (const o of room.seats.values()) {
        if (o === r || !o.pkt || r.sent.get(o.id) === o.pktSeq || r.direct.has(o.id)) continue;
        r.sent.set(o.id, o.pktSeq);
        parts.push(Buffer.from([o.id]), o.pkt);
      }
      if (parts.length) r.conn.send(Buffer.concat([Buffer.from([2, parts.length / 2]), ...parts]));
    }
  }, 1000 / LIMITS.tickHz);
}

// ---- connections -----------------------------------------------------------
function validPacket(b) {
  // Layout from src/mods/net.js: u32 t, i32 x*100, i16 y*10, i32 z*100, 3 x i16 angles, 3 x i16 velocity*50, i8 steer, u8 flags.
  if (b.length !== LIMITS.packetBytes) return false;
  const x = b.readInt32BE(4) / 100, y = b.readInt16BE(8) / 10, z = b.readInt32BE(10) / 100;
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && Math.abs(x) < 1e5 && Math.abs(z) < 1e5 && y > -3400 && y < 3400; // height is clamped to +-3276 m by the client; above that the in-space flag is set
}

function handleJoin(conn, msg, state) {
  let room = null, seat = null;
  if (msg.token && typeof msg.token === 'string' && msg.code) {
    room = rooms.get(String(msg.code).toUpperCase());
    if (room) seat = [...room.seats.values()].find(s => s.token === msg.token && !s.conn && Date.now() < s.heldUntil) || null;
  }
  if (!seat) {
    const code = String(msg.code || '').toUpperCase();
    if (code && code !== 'NEW') {
      room = rooms.get(code);
      if (!room) return conn.send(JSON.stringify({ t: 'error', msg: 'No room with that code' }));
    } else {
      if (rooms.size >= LIMITS.rooms) return conn.send(JSON.stringify({ t: 'error', msg: 'The server is full, try again later' }));
      room = makeRoom(newCode());
      if (!room.code) return conn.send(JSON.stringify({ t: 'error', msg: 'The server is full, try again later' }));
      rooms.set(room.code, room);
      room.timer = null;
      startRelay(room);
    }
    const id = freeSeat(room);
    if (id < 0) return conn.send(JSON.stringify({ t: 'error', msg: 'Room is full (10 players)' }));
    seat = { id, token: crypto.randomBytes(12).toString('hex'), name: '', colour: id % 10, ready: false, ping: 0, pkt: null, pktSeq: 0, sent: new Map(), direct: new Set(), conn: null, heldUntil: 0 };
    room.seats.set(id, seat);
  }
  seat.conn = conn; seat.heldUntil = 0; seat.name = cleanName(msg.name || seat.name);
  seat.colour = clampInt(msg.colour, 0, 9, seat.colour);
  seat.sent = new Map(); seat.direct = new Set();
  conn.room = room; conn.seat = seat;
  if (room.host < 0) room.host = seat.id;
  conn.send(JSON.stringify({ t: 'welcome', you: seat.id, token: seat.token, code: room.code, stun: STUN }));
  sendAll(room, roster(room));
  state.joined = true;
}

function onText(conn, text, state) {
  let msg;
  try { msg = JSON.parse(text); } catch { return bad(conn); }
  if (!msg || typeof msg !== 'object') return bad(conn);
  if (msg.t === 'ping') return conn.send(JSON.stringify({ t: 'pong', c: msg.c, s: now() }));
  if (msg.t === 'join') {
    if (conn.seat) return;
    if (text.length > 512) return bad(conn);
    return handleJoin(conn, msg, state);
  }
  const room = conn.room, seat = conn.seat;
  if (!room || !seat) return bad(conn);
  switch (msg.t) {
    case 'name': seat.name = cleanName(msg.n); break;
    case 'colour': seat.colour = clampInt(msg.i, 0, 9, seat.colour); break;
    case 'look': // how the on-foot character looks: a short word, a number for outfit and hair
      if (typeof msg.look === 'string' && /^[a-z]{1,12}$/.test(msg.look)) seat.look = msg.look;
      seat.outfit = clampInt(msg.outfit, 0, 9, seat.outfit || 0); seat.hair = clampInt(msg.hair, 0, 9, seat.hair || 0);
      break;
    case 'ready': seat.ready = !!msg.on; break;
    case 'cfg': {
      if (room.host !== seat.id) return bad(conn);
      room.cfg = { // also while a drive is running: it counts from the next start
        track: typeof msg.track === 'string' && TRACK_ID.test(msg.track) ? msg.track : room.cfg.track,
        mode: MODES.includes(msg.mode) ? msg.mode : room.cfg.mode,
        contact: msg.contact === undefined ? room.cfg.contact : !!msg.contact,
        laps: clampInt(msg.laps, 1, 10, room.cfg.laps),
        direct: msg.direct === undefined ? room.cfg.direct : !!msg.direct,
      };
      break;
    }
    case 'start': {
      if (room.host !== seat.id) return bad(conn);
      room.results = []; room.state = 'running';
      sendAll(room, { t: 'go', at: now() + 3500, cfg: room.cfg });
      if (room.cfg.mode === 'tag') room.it = seat.id;
      break;
    }
    case 'stop': if (room.host === seat.id) room.state = 'lobby'; break;
    case 'result': {
      if (room.state !== 'running') return;
      const ms = clampInt(msg.ms, 1000, 3600000 * 4, 0);
      if (!ms || room.results.some(r => r.id === seat.id)) return;
      room.results.push({ id: seat.id, name: seat.name, ms });
      room.results.sort((a, b) => a.ms - b.ms);
      if (room.results.length > 10) room.results.length = 10;
      sendAll(room, { t: 'results', list: room.results });
      break;
    }
    case 'chat': sendAll(room, { t: 'chat', from: seat.id, i: clampInt(msg.i, 0, 7, 0) }); break;
    case 'tag': { // only the current "it" car can tag, and only a seated player can be tagged
      if (room.it !== seat.id) return bad(conn);
      const to = clampInt(msg.to, 0, 9, -1);
      if (to === seat.id || !room.seats.has(to)) return;
      // the car just tagged may not tag straight back for 3 s
      const last = room.lastTag;
      if (last && last.from === to && last.to === seat.id && Date.now() - last.t < 3000) return;
      room.lastTag = { from: seat.id, to, t: Date.now() };
      room.it = to;
      sendAll(room, { t: 'it', id: to });
      break;
    }
    case 'toy': {
      if (text.length > LIMITS.toyBytes) return bad(conn);
      const out = JSON.stringify({ t: 'toy', from: seat.id, d: msg.d });
      for (const o of room.seats.values()) if (o !== seat && o.conn) o.conn.send(out);
      break;
    }
    case 'sdp': { // WebRTC offers, answers and candidates pass through the server unchanged
      if (text.length > LIMITS.sdpBytes) return bad(conn);
      const to = room.seats.get(clampInt(msg.to, 0, 9, -1));
      if (to && to.conn) to.conn.send(JSON.stringify({ t: 'sdp', from: seat.id, d: msg.d }));
      break;
    }
    case 'direct': { // this player receives these senders over a direct link
      seat.direct = new Set((Array.isArray(msg.ids) ? msg.ids : []).map(v => clampInt(v, 0, 9, -1)).filter(v => v >= 0));
      break;
    }
    case 'lat': seat.ping = clampInt(msg.ms, 0, 9999, 0); break; // round trip, shown in the player list
    case 'leave': leave(room, seat); conn.seat = null; conn.room = null; break;
    default: return bad(conn);
  }
  if (!['chat', 'result', 'sdp', 'toy', 'direct', 'tag', 'lat'].includes(msg.t)) sendAll(room, roster(room));
}

function bad(conn) {
  conn.bad = (conn.bad || 0) + 1;
  if (conn.bad > LIMITS.badMax) conn.close();
}

function onBinary(conn, buf) {
  const room = conn.room, seat = conn.seat;
  if (!room || !seat || buf.length !== LIMITS.packetBytes + 1 || buf[0] !== 1) return bad(conn);
  const pkt = Buffer.from(buf.subarray(1));
  if (!validPacket(pkt)) return bad(conn);
  if (Math.abs((pkt.readUInt32BE(0) - now()) | 0) > 4000) pkt.writeUInt32BE(now(), 0); // a wrong clock must not freeze this car on other screens
  seat.pkt = pkt; seat.pktSeq++;
}

// Per-connection rate limits: frames beyond the budget in a one-second window are dropped.
function budget(conn, kind) {
  const t = Date.now();
  if (!conn.win || t - conn.win.t >= 1000) conn.win = { t, json: 0, bin: 0 };
  const cap = kind === 'bin' ? LIMITS.binPerSec : LIMITS.jsonPerSec;
  return ++conn.win[kind] <= cap;
}

// ---- HTTP and upgrade ------------------------------------------------------
let gameCache = null, gameMtime = 0;
// The game file is gzipped once, when it changes, and served with an ETag so repeat visits get a 304.
let gameGz = null, gameTag = '';
function gameFile(cb) {
  fs.stat(GAME, (err, st) => {
    if (err) return cb(null);
    if (!gameGz || st.mtimeMs !== gameMtime) {
      const raw = fs.readFileSync(GAME);
      gameGz = zlib.gzipSync(raw, { level: 9 }); gameMtime = st.mtimeMs;
      gameTag = '"' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16) + '"';
    }
    cb({ gz: gameGz, tag: gameTag });
  });
}
const srv = http.createServer((req, res) => {
  const url = req.url.split(/[?#]/)[0];
  if (url === '/health') {
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: connCount, uptime: Math.round(process.uptime()) }));
  }
  if (url === '/' || url === '/index.html') {
    return gameFile(file => {
      if (!file) { res.statusCode = 503; res.setHeader('content-type', 'text/plain'); return res.end('Game file missing: run python3 build.py first\n'); }
      res.setHeader('etag', file.tag);
      res.setHeader('cache-control', 'no-cache');
      if (req.headers['if-none-match'] === file.tag) { res.statusCode = 304; return res.end(); }
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.setHeader('content-encoding', 'gzip');
      res.setHeader('vary', 'accept-encoding');
      res.end(file.gz);
    });
  }
  res.statusCode = 404; res.end('not found');
});
srv.headersTimeout = 10000; srv.requestTimeout = 15000;
srv.on('upgrade', (req, sock) => {
  if (req.url.split('?')[0] !== '/ws') return sock.destroy();
  const ip = clientIp(req);
  if (connCount >= LIMITS.conns || (ipCount.get(ip) || 0) >= LIMITS.connsPerIp) return sock.destroy();
  const conn = ws.accept(req, sock, LIMITS.frameBytes);
  if (!conn) return;
  conn.born = Date.now(); conns.add(conn);
  connCount++; ipCount.set(ip, (ipCount.get(ip) || 0) + 1);
  const state = { joined: false };
  conn.onclose = () => {
    connCount--; conns.delete(conn); const n = (ipCount.get(ip) || 1) - 1; if (n > 0) ipCount.set(ip, n); else ipCount.delete(ip);
    const room = conn.room, seat = conn.seat;
    if (!room || !seat) return;
    // Hold the seat for 20 s so a dropped phone can take it back with its token.
    seat.conn = null; seat.heldUntil = Date.now() + LIMITS.seatHoldMs;
    if (room.host === seat.id) electHost(room);
    sendAll(room, roster(room));
    setTimeout(() => {
      if (!seat.conn && Date.now() >= seat.heldUntil && room.seats.get(seat.id) === seat) seatGone(room, seat);
    }, LIMITS.seatHoldMs + 50);
  };
  conn.onmessage = (data, isBin) => {
    if (!budget(conn, isBin ? 'bin' : 'json')) return;
    if (isBin) onBinary(conn, data);
    else onText(conn, data, state);
  };
  conn.send(JSON.stringify({ t: 'hello', v: 1, now: now() }));
});

// Heartbeat: ping every 5 s, drop anything silent for 20 s. A connection that never takes a seat goes after 30 s.
setInterval(() => {
  const t = Date.now();
  for (const c of conns) if (!c.seat && t - c.born > LIMITS.unseatedMs) c.close();
  for (const room of rooms.values()) for (const s of room.seats.values()) {
    if (!s.conn) continue;
    if (t - s.conn.seen > LIMITS.deadMs) s.conn.close();
    else s.conn.ping();
  }
}, LIMITS.heartbeatMs).unref();
// Drop empty rooms whose last seat has been held out.
setInterval(() => { for (const room of [...rooms.values()]) dropRoomIfEmpty(room); }, 5000).unref();

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}

if (require.main === module) {
  srv.listen(PORT, HOST, () => {
    console.log('Roadster server on port ' + PORT);
    console.log('  this computer: http://localhost:' + PORT + '/');
    for (const ip of lanAddresses()) console.log('  other devices on the same Wi-Fi: http://' + ip + ':' + PORT + '/');
    if (!fs.existsSync(GAME)) console.log('  WARNING: game file not found at ' + GAME + ' (run python3 build.py)');
  });
  const stop = () => { console.log('Stopping'); srv.close(); process.exit(0); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
module.exports = { srv, rooms, LIMITS, validPacket, cleanName, newCode, CODE_CHARS, clientIp };
