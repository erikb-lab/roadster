// Close-up surface textures, drawn once in code and shared by every map: sand, turf, dust, rock, asphalt.
// Each tile keeps a normal map in red and green, brightness in blue and height in alpha, so one lookup gives colour and relief.
const SURF = (() => {
const N = 512, cache = {};
function make(kind) {
  let s = 1337 + kind.length*97 + kind.charCodeAt(0); const r = () => (s = (s*16807) % 2147483647)/2147483647, H = new Float32Array(N*N), A = new Float32Array(N*N).fill(.5), M = N-1;
  // Tiling value noise with c cells across
  const lay = c => { const g = new Float32Array(c*c).map(r), U = new Float32Array(N), I = new Int32Array(N), J = new Int32Array(N); for (let i = 0; i < N; i++) { const x = i/N*c, k = x|0, f = x-k; I[i] = k; J[i] = (k+1)%c; U[i] = f*f*(3-2*f); } return (x, y) => { const a = g[I[y]*c + I[x]], b = g[I[y]*c + J[x]], d = g[J[y]*c + I[x]], e = g[J[y]*c + J[x]], u = U[x], v = U[y]; return a + (b-a)*u + (d + (e-d)*u - a - (b-a)*u)*v; }; };
  const each = f => { for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) f(x, y, i); };
  const dome = (cx, cy, R, h, tone, dip) => { const q = Math.ceil(R); for (let y = -q; y <= q; y++) for (let x = -q; x <= q; x++) { const d = (x*x + y*y)/(R*R); if (d > 1) continue; const i = ((cy+y)&M)*N + ((cx+x)&M), k = Math.sqrt(1-d); if (dip) H[i] += h*(d > .62 ? (1-d)*2.6 : -k*.9 + .98); else if (H[i] < h*k + .0) { H[i] = Math.max(H[i], h*k); if (tone !== undefined) A[i] = tone*(.86 + .14*k); } } };
  const crack = (n, len, deep, wide) => { for (let c = 0; c < n; c++) { let x = r()*N, y = r()*N, a = r()*6.28; for (let k = 0; k < len; k++) { a += (r()-.5)*.55; x += Math.cos(a)*1.4; y += Math.sin(a)*1.4; const w = wide*(1 - k/len); for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) { const d = Math.hypot(u, v); if (d > w + .6) continue; const i = ((y+v)&M)*N + ((x+u)&M), f = deep*(1 - d/(w + .7)); H[i] -= f; A[i] -= f*.32; } } } };
  let gain = 5;
  if (kind === 'sand') { const a = lay(5), b = lay(11), c = lay(90), d = lay(230); each((x, y, i) => { const w = a(x,y)*5.2 + b(x,y)*1.5, t = (y/N*13 + w)*6.2832, u = .5 + .5*Math.sin(t), rip = u**1.7; H[i] = rip*.52*(.45 + b(x,y)*.9) + c(x,y)*.13 + d(x,y)*.09; A[i] = .40 + rip*.13 + d(x,y)*.17 + c(x,y)*.05; }); for (let i = 0; i < 90; i++) dome(r()*N|0, r()*N|0, 1.6 + r()*3.4, .5 + r()*.4, .30 + r()*.42); gain = 4.2; }
  else if (kind === 'turf') { const a = lay(9), b = lay(34), c = lay(120); each((x, y, i) => { H[i] = a(x,y)*.35 + b(x,y)*.3 + c(x,y)*.12; A[i] = .30 + a(x,y)*.12 + b(x,y)*.14; });
    for (let k = 0; k < 15000; k++) { let x = r()*N, y = r()*N, a0 = r()*6.28; const l = 7 + r()*13, h = .25 + r()*.75, t = .30 + r()*.46, bend = (r()-.5)*.12; for (let j = 0; j < l; j++) { a0 += bend; x += Math.cos(a0); y += Math.sin(a0); const i = (y&M)*N + (x&M), z = h*(.35 + .65*j/l) + .25; if (z > H[i]) { H[i] = z; A[i] = t*(.62 + .5*j/l); } } } gain = 3; }
  else if (kind === 'dust') { const a = lay(6), b = lay(40), c = lay(170); each((x, y, i) => { H[i] = a(x,y)*.4 + b(x,y)*.18 + c(x,y)*.10; A[i] = .42 + b(x,y)*.10 + c(x,y)*.12; }); for (let i = 0; i < 130; i++) dome(r()*N|0, r()*N|0, 3 + r()*r()*24, .16 + r()*.22, 0, true); for (let i = 0; i < 900; i++) dome(r()*N|0, r()*N|0, 1 + r()*3, .55 + r()*.4, .36 + r()*.36); gain = 4; }
  else if (kind === 'rock') { const a = lay(4), b = lay(9), c = lay(22), d = lay(60), e = lay(190); each((x, y, i) => { const rg = n => 1 - Math.abs(n*2 - 1), v = rg(a(x,y))*.42 + rg(b(x,y))*.30 + rg(c(x,y))*.2, ledge = Math.floor(v*7 + d(x,y)*.8)/7; H[i] = ledge*.9 + v*.35 + d(x,y)*.10 + e(x,y)*.05; A[i] = .24 + ledge*.28 + d(x,y)*.13 + e(x,y)*.13; }); crack(26, 190, .42, 1.5); gain = 4.4; }
  else { const a = lay(7), b = lay(130); each((x, y, i) => { H[i] = a(x,y)*.12 + b(x,y)*.10; A[i] = .33 + a(x,y)*.09 + b(x,y)*.09; }); for (let i = 0; i < 9500; i++) dome(r()*N|0, r()*N|0, 2.0 + r()*3.6, .34 + r()*.5, .30 + r()*r()*.52); crack(3, 240, .7, 1.1); gain = 2.6; } // asphalt
  const px = new Uint8Array(N*N*4); each((x, y, i) => { const u = (H[y*N + ((x+1)&M)] - H[y*N + ((x-1)&M)])*gain, v = (H[((y+1)&M)*N + x] - H[((y-1)&M)*N + x])*gain, l = 1/Math.sqrt(u*u + v*v + 1), o = i*4, b = x => x < 0 ? 0 : x > 1 ? 255 : x*255; px[o] = b(.5 - u*l*.5); px[o+1] = b(.5 - v*l*.5); px[o+2] = b(A[i]); px[o+3] = b(H[i]*.7); });
  const t = new THREE.DataTexture(px, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
const OF = { desert: 'sand', coast: 'turf', moon: 'dust', mars: 'dust', canyon: 'sand', island: 'turf', city: 'asphalt' };
return { tex: k => cache[k] || (cache[k] = make(k)), of: theme => OF[theme] || 'turf' };
})();
