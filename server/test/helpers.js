// Shared helpers for the server tests: start the real server in a child process, and talk to it over WebSocket.
'use strict';
const { spawn } = require('child_process');
const path = require('path');
const SERVER = path.join(__dirname, '..', 'server.js');
let nextPort = 18100 + Math.floor(Math.random() * 500);

async function startServer(env = {}) {
  const port = nextPort++;
  const child = spawn(process.execPath, [SERVER], { env: { ...process.env, PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', d => { log += d; });
  child.stderr.on('data', d => { log += d; });
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/health`); if (r.ok) break; } catch {}
    await sleep(50);
  }
  return { port, base: `http://127.0.0.1:${port}`, url: `ws://127.0.0.1:${port}/ws`, child, log: () => log, stop: () => child.kill('SIGTERM') };
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
// A client with a queue of received messages. Binary frames arrive as ArrayBuffer.
function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url); ws.binaryType = 'arraybuffer';
    const c = { ws, msgs: [], bin: 0, closed: false, json: [], send: o => ws.send(typeof o === 'string' ? o : JSON.stringify(o)) };
    ws.onmessage = e => {
      if (e.data instanceof ArrayBuffer) { c.bin++; c.msgs.push({ bin: e.data }); return; }
      let m; try { m = JSON.parse(e.data); } catch { return; }
      c.json.push(m); c.msgs.push(m);
    };
    ws.onclose = () => { c.closed = true; };
    ws.onopen = () => resolve(c);
    ws.onerror = () => reject(new Error('ws error ' + url));
  });
}
// Waits until a JSON message matching `pred` arrives (already received ones count).
async function until(c, pred, ms = 3000) {
  const t0 = Date.now();
  for (;;) {
    const m = c.json.find(pred); if (m) return m;
    if (Date.now() - t0 > ms) throw new Error('timed out waiting for message');
    await sleep(20);
  }
}
// A valid 28-byte packet, sent as frame type 1.
function packet(x = 0, z = 0, flags = 0, t = 0) {
  const b = Buffer.alloc(29); b[0] = 1;
  b.writeUInt32BE(t >>> 0, 1); b.writeInt32BE(Math.round(x * 100), 5); b.writeInt16BE(0, 9); b.writeInt32BE(Math.round(z * 100), 11); b[28] = flags;
  return b;
}
module.exports = { startServer, connect, until, packet, sleep };
