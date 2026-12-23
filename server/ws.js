// Minimal WebSocket server side. No dependencies, no fragmentation, small frames only.
// Frames above maxBytes, or any frame that is masked wrong or fragmented, close the connection.
'use strict';
const crypto = require('crypto');

function accept(req, sock, maxBytes) {
  const key = req.headers['sec-websocket-key'];
  if (!key) { sock.destroy(); return null; }
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' +
    crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
  sock.setNoDelay(true);
  let buf = Buffer.alloc(0);
  const c = {
    open: true, bytesIn: 0, bytesOut: 0, seen: Date.now(),
    onmessage() {}, onclose() {},
    // A client that stops reading gets its frames dropped rather than queued without bound.
    send(data) {
      if (!c.open || sock.writableLength > 256 * 1024) return false;
      const bin = typeof data !== 'string';
      const p = bin ? data : Buffer.from(data, 'utf8'), n = p.length;
      const h = n < 126 ? Buffer.from([bin ? 130 : 129, n])
        : n < 65536 ? Buffer.from([bin ? 130 : 129, 126, n >> 8, n & 255])
        : Buffer.from([bin ? 130 : 129, 127, 0, 0, 0, 0, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
      c.bytesOut += h.length + n;
      sock.write(Buffer.concat([h, p]));
      return true;
    },
    ping() { if (c.open) sock.write(Buffer.from([137, 0])); },
    close() { if (!c.open) return; c.open = false; sock.destroy(); c.onclose(); },
  };
  sock.on('data', d => {
    c.bytesIn += d.length;
    buf = buf.length ? Buffer.concat([buf, d]) : d;
    while (c.open && buf.length >= 2) {
      const op = buf[0] & 15, masked = buf[1] & 128;
      let n = buf[1] & 127, o = 2;
      if (!masked || !(buf[0] & 128)) return c.close(); // browsers always mask; unmasked is broken
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; }
      else if (n === 127) { if (buf.length < 10) return; if (buf.readUInt32BE(2) !== 0) return c.close(); n = buf.readUInt32BE(6); o = 10; }
      if (n > maxBytes) return c.close();
      if (buf.length < o + 4 + n) return;
      const m = buf.subarray(o, o + 4), p = Buffer.from(buf.subarray(o + 4, o + 4 + n));
      for (let i = 0; i < n; i++) p[i] ^= m[i & 3];
      buf = buf.subarray(o + 4 + n);
      c.seen = Date.now();
      if (op === 8) return c.close();
      if (op === 9) sock.write(Buffer.concat([Buffer.from([138, p.length]), p])); // ping: answer with pong
      else if (op === 2) c.onmessage(p, true);
      else if (op === 1) c.onmessage(p.toString('utf8'), false);
    }
  });
  sock.on('close', () => c.close());
  sock.on('error', () => c.close());
  return c;
}
exports.accept = accept;
