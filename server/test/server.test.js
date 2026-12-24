// Protocol tests against the real server process: rooms, codes, relay, host migration, seat hold, limits.
'use strict';
const assert = require('assert');
const { startServer, connect, until, packet, sleep } = require('./helpers.js');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('serves the game at / and health at /health', async s => {
  const h = await (await fetch(s.base + '/health')).json();
  assert.strictEqual(h.ok, true);
  const r = await fetch(s.base + '/');
  assert.ok(r.status === 200 || r.status === 503);
  if (r.status === 200) assert.match(await r.text(), /<html/i);
});

test('room codes: 4 letters, no look-alikes, join by code', async s => {
  const a = await connect(s.url); a.send({ t: 'join', code: 'NEW', name: 'Ann', colour: 2 });
  const w = await until(a, m => m.t === 'welcome');
  assert.match(w.code, /^[A-Z2-9]{4}$/);
  for (const ch of 'ILOB08 01') assert.ok(!w.code.includes(ch), 'look-alike ' + ch);
  const b = await connect(s.url); b.send({ t: 'join', code: w.code.toLowerCase(), name: 'Ben' });
  const wb = await until(b, m => m.t === 'welcome');
  assert.notStrictEqual(wb.you, w.you);
  const r = await until(b, m => m.t === 'room' && m.players.length === 2);
  assert.strictEqual(r.host, w.you, 'first player is host');
  a.ws.close(); b.ws.close();
});

test('names are cleaned: no HTML, 16 characters at most', async s => {
  const a = await connect(s.url); a.send({ t: 'join', code: 'NEW', name: '<img src=x onerror=1>' + 'Z'.repeat(40) });
  const r = await until(a, m => m.t === 'room');
  const n = r.players[0].name;
  assert.ok(!/[<>"'`]/.test(n) || n.includes("'"), 'html chars removed: ' + n);
  assert.ok(n.length <= 16 && n.length > 0, 'length ' + n.length);
  a.ws.close();
});

test('relays binary packets to other players, not back to the sender', async s => {
  const a = await connect(s.url); a.send({ t: 'join', code: 'NEW', name: 'A' });
  const w = await until(a, m => m.t === 'welcome');
  const b = await connect(s.url); b.send({ t: 'join', code: w.code, name: 'B' });
  await until(b, m => m.t === 'welcome');
  await sleep(50);
  for (let i = 0; i < 10; i++) { a.ws.send(packet(10 + i, 5, 0, i * 33)); await sleep(34); }
  await sleep(120);
  const batches = b.msgs.filter(m => m.bin);
  assert.ok(batches.length > 0, 'B gets batches');
  const first = Buffer.from(batches[batches.length - 1].bin);
  assert.strictEqual(first[0], 2); assert.strictEqual(first[1], 1); assert.strictEqual(first[2], w.you);
  assert.strictEqual(a.msgs.filter(m => m.bin).length, 0, 'sender gets nothing back');
  a.ws.close(); b.ws.close();
});

test('only the host can change the track and start', async s => {
  const a = await connect(s.url); a.send({ t: 'join', code: 'NEW', name: 'A' });
  const w = await until(a, m => m.t === 'welcome');
  const b = await connect(s.url); b.send({ t: 'join', code: w.code, name: 'B' });
  await until(b, m => m.t === 'room' && m.players.length === 2);
  b.send({ t: 'cfg', track: 'spa', mode: 'race', laps: 3 }); await sleep(80);
  a.send({ t: 'cfg', track: 'spa', mode: 'race', laps: 3 });
  const r = await until(b, m => m.t === 'room' && m.cfg.track === 'spa');
  assert.strictEqual(r.cfg.mode, 'race'); assert.strictEqual(r.cfg.laps, 3);
  b.send({ t: 'start' }); await sleep(80);
  assert.strictEqual(b.json.filter(m => m.t === 'go').length, 0, 'guest cannot start');
  a.send({ t: 'start' });
  const go = await until(b, m => m.t === 'go');
  assert.ok(go.at > 0);
  a.ws.close(); b.ws.close();
});

test('host passes on when the host leaves', async s => {
  const a = await connect(s.url); a.send({ t: 'join', code: 'NEW', name: 'A' });
  const w = await until(a, m => m.t === 'welcome');
  const b = await connect(s.url); b.send({ t: 'join', code: w.code, name: 'B' });
  const wb = await until(b, m => m.t === 'welcome');
  a.send({ t: 'leave' });
  const r = await until(b, m => m.t === 'room' && m.host === wb.you);
  assert.strictEqual(r.players.length, 1);
  b.ws.close();
});

test('a dropped player keeps the seat for 20 s with the token', async s => {
  const a = await connect(s.url); a.send({ t: 'join', code: 'NEW', name: 'A' });
  const w = await until(a, m => m.t === 'welcome');
  const b = await connect(s.url); b.send({ t: 'join', code: w.code, name: 'B' });
  const wb = await until(b, m => m.t === 'welcome');
  b.ws.close(); await sleep(150);
  const away = await until(a, m => m.t === 'room' && m.players.some(p => p.id === wb.you && !p.online));
  assert.ok(away);
  const b2 = await connect(s.url); b2.send({ t: 'join', code: w.code, token: wb.token, name: 'B' });
  const again = await until(b2, m => m.t === 'welcome');
  assert.strictEqual(again.you, wb.you, 'same seat back');
  a.ws.close(); b2.ws.close();
});

test('a room is full at 10 players', async s => {
  const first = await connect(s.url); first.send({ t: 'join', code: 'NEW', name: 'P0' });
  const w = await until(first, m => m.t === 'welcome');
  const socks = [first];
  for (let i = 1; i < 10; i++) { const c = await connect(s.url); c.send({ t: 'join', code: w.code, name: 'P' + i }); await until(c, m => m.t === 'welcome'); socks.push(c); }
  const extra = await connect(s.url); extra.send({ t: 'join', code: w.code, name: 'Extra' });
  const err = await until(extra, m => m.t === 'error');
  assert.match(err.msg, /full/);
  for (const c of [...socks, extra]) c.ws.close();
});

test('the host can change the map after a drive has started, and start again', async s => {
  const a = await connect(s.url); a.send({ t: 'join', code: 'NEW', name: 'A' });
  await until(a, m => m.t === 'welcome');
  a.send({ t: 'cfg', track: 'spa', mode: 'race', laps: 2 }); a.send({ t: 'start' });
  await until(a, m => m.t === 'go' && m.cfg.track === 'spa');
  a.send({ t: 'cfg', track: 'city', mode: 'free' });
  await until(a, m => m.t === 'room' && m.cfg.track === 'city');
  a.send({ t: 'start' });
  const g = await until(a, m => m.t === 'go' && m.cfg.track === 'city');
  assert.strictEqual(g.cfg.mode, 'free');
  a.ws.close();
});
test('stunt tag: only the car that is it can tag', async s => {
  const a = await connect(s.url); a.send({ t: 'join', code: 'NEW', name: 'A' });
  const w = await until(a, m => m.t === 'welcome');
  const b = await connect(s.url); b.send({ t: 'join', code: w.code, name: 'B' });
  const wb = await until(b, m => m.t === 'welcome');
  a.send({ t: 'cfg', track: 'city', mode: 'tag', laps: 2 }); await sleep(60);
  a.send({ t: 'start' }); await sleep(60);
  b.send({ t: 'tag', to: w.you }); await sleep(60);
  assert.strictEqual(b.json.filter(m => m.t === 'it').length, 0, 'guest without it cannot tag');
  a.send({ t: 'tag', to: wb.you });
  const it = await until(b, m => m.t === 'it');
  assert.strictEqual(it.id, wb.you);
  a.ws.close(); b.ws.close();
});

test('limits: oversize frames close the socket, bad packets are ignored, floods are dropped', async s => {
  const a = await connect(s.url); a.send({ t: 'join', code: 'NEW', name: 'A' });
  await until(a, m => m.t === 'welcome');
  a.ws.send(Buffer.alloc(10)); // wrong length: ignored
  for (let i = 0; i < 300; i++) a.ws.send('{"t":"ping","c":' + i + '}');
  await sleep(200);
  assert.ok(!a.closed, 'not closed by a flood');
  const h = await (await fetch(s.base + '/health')).json();
  assert.ok(h.ok, 'server still answers');
  const big = await connect(s.url); big.ws.send('x'.repeat(40000));
  await sleep(200);
  assert.ok(big.closed, 'oversize frame closes the socket');
  a.ws.close();
});

test('unknown room code gives an error', async s => {
  const a = await connect(s.url); a.send({ t: 'join', code: 'ZZZZ', name: 'A' });
  const err = await until(a, m => m.t === 'error');
  assert.match(err.msg, /No room/);
  a.ws.close();
});

test('a connection that never joins is closed after its grace period', async s => {
  const c = await connect(s.url);
  await sleep(6500); // the sweep runs every 5 s, so allow one full sweep after the 1 s grace
  assert.ok(c.closed, 'unseated connection closed');
});

test('the game file is gzipped and answers 304 to a matching ETag', async s => {
  const r = await fetch(s.base + '/', { headers: { 'accept-encoding': 'gzip' } });
  if (r.status !== 200) return; // no game file in this checkout
  assert.strictEqual(r.headers.get('content-encoding'), 'gzip');
  const tag = r.headers.get('etag');
  assert.ok(tag, 'etag set');
  const again = await fetch(s.base + '/', { headers: { 'if-none-match': tag } });
  assert.strictEqual(again.status, 304);
});

test('behind Render the client address is the last x-forwarded-for entry', async () => {
  const { clientIp } = require('../server.js');
  const req = { headers: { 'x-forwarded-for': 'fake, 10.0.0.9, 203.0.113.7' }, socket: { remoteAddress: '10.1.1.1' } };
  const saved = process.env.RENDER;
  process.env.RENDER = '1';
  try { assert.strictEqual(clientIp(req), '203.0.113.7'); } finally { if (saved === undefined) delete process.env.RENDER; else process.env.RENDER = saved; }
  assert.strictEqual(clientIp(req), '10.1.1.1', 'without RENDER the socket address is used');
});

(async () => {
  const s = await startServer({ UNSEATED_MS: '1000' });
  let failed = 0;
  for (const t of tests) {
    try { await t.fn(s); console.log('  ok    ' + t.name); }
    catch (e) { failed++; console.log('  FAIL  ' + t.name + '\n        ' + e.message); }
  }
  s.stop();
  console.log(failed ? `${failed} server test(s) failed` : `all ${tests.length} server tests passed`);
  process.exitCode = failed ? 1 : 0;
})();
