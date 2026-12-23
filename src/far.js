/* Land past the edge of the map. Square tiles follow the camera, small and detailed close by, large and coarse far off. They use the same heights
   the car drives on (T.node), so there is no end to it. In the city, blocks of towers go on as well. */
const FAR = (() => {
const { clamp, lerp, smooth } = SIM, N = 16;
function make(E) {
  const { T, S, mat, landCol } = E, g = T.grid, base = g.cs*N, X1 = g.x0 + g.nx*g.cs, Z1 = g.z0 + g.nz*g.cs, live = new Map(), k = new THREE.Color(); let shown = new Set(), cx = 1e9, cy = 0, cz = 0, todo = false;
  const inMap = (i, j) => i > 0 && j > 0 && i < g.nx && j < g.nz;
  function tile(l, a, b) { // level, and position in tiles of that level
    const st = 1 << l, i0 = a*N*st, j0 = b*N*st, x0 = g.x0 + i0*g.cs, z0 = g.z0 + j0*g.cs, P = [], C = [], Q = [], I = [], w = N + 3, drop = Math.min(90, 3*st);
    for (let v = -1; v <= N+1; v++) for (let u = -1; u <= N+1; u++) { // the outer ring hangs down to hide seams between tile sizes
      const rim = u < 0 || v < 0 || u > N || v > N; let i = i0 + clamp(u, 0, N)*st, j = j0 + clamp(v, 0, N)*st;
      if (inMap(i, j)) { const L = i, R = g.nx - i, D = j, U = g.nz - j, m = Math.min(L, R), n = Math.min(D, U); if (m < st) i = L < R ? 0 : g.nx; if (n < st) j = D < U ? 0 : g.nz; }
      const x = g.x0 + i*g.cs, z = g.z0 + j*g.cs, h = T.node(i, j), s = Math.min(st, 4); P.push(x - x0, h - (rim ? drop : 0), z - z0); const nx = T.node(i-s, j) - T.node(i+s, j), nz = T.node(i, j-s) - T.node(i, j+s), ny = 2*s*g.cs, q = Math.hypot(nx, ny, nz); Q.push(nx/q, ny/q, nz/q); landCol(k, x, z, h); C.push(k.r, k.g, k.b); }
    for (let v = 0; v < N+2; v++) for (let u = 0; u < N+2; u++) { const i = i0 + clamp(u-1, 0, N-1)*st, j = j0 + clamp(v-1, 0, N-1)*st; if (i >= 0 && j >= 0 && i + st <= g.nx && j + st <= g.nz) continue; const s = v*w + u; if ((i/st + j/st) & 1) I.push(s, s+w, s+1, s+1, s+w, s+w+1); else I.push(s, s+w, s+w+1, s, s+w+1, s+1); }
    if (!I.length) return { mesh: null }; const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); G.setIndex(I); G.computeBoundingSphere();
    const m = new THREE.Mesh(G, mat); m.position.set(x0, 0, z0); m.receiveShadow = E.q > 1; m.renderOrder = .5; m.visible = false; S.add(m); return { mesh: m }; }
  let want = []; function pick(R) { want = []; let top = 0; while (base*(1 << top) < R*1.2) top++; const z = base*(1 << top), a0 = Math.floor((cx - R - g.x0)/z), a1 = Math.floor((cx + R - g.x0)/z), b0 = Math.floor((cz - R - g.z0)/z), b1 = Math.floor((cz + R - g.z0)/z), lift = Math.max(0, cy - T.land(cx, cz));
    const go = (l, a, b) => { const s = base*(1 << l), x = g.x0 + a*s, z = g.z0 + b*s, d = Math.hypot(Math.max(x - cx, 0, cx - x - s), Math.max(z - cz, 0, cz - z - s)); if (d > R || (x >= g.x0 && z >= g.z0 && x + s <= X1 && z + s <= Z1)) return; const e = Math.hypot(d, lift*.6); if (l && e < s*1.35) { for (let q = 0; q < 4; q++) go(l-1, a*2 + (q&1), b*2 + (q>>1)); return; } want.push([e, l, a, b, l + '_' + a + '_' + b]); };
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) go(top, a, b); want.sort((a, b) => a[0] - b[0]); }
  let R0 = 0; return { live, update(cam, R, ms) { const p = cam.position; if (Math.hypot(p.x - cx, (p.y - cy)*.6, p.z - cz) > base*.22 || Math.abs(R - R0) > R0*.12) { cx = p.x; cy = p.y; cz = p.z; R0 = R; pick(R); todo = true; } if (!todo) return true;
    const t = performance.now(); for (const w of want) if (!live.has(w[4])) { live.set(w[4], tile(w[1], w[2], w[3])); if (performance.now() - t > ms) return false; }
    todo = false; const now = new Set(want.map(w => w[4])); for (const [n, o] of live) { if (o.mesh) o.mesh.visible = now.has(n); if (!now.has(n) && live.size > 260) { if (o.mesh) { S.remove(o.mesh); o.mesh.geometry.dispose(); } live.delete(n); } } shown = now; return true; } }; }
// Towers past the map
function city(E) { const { T, S, G, mat, tones } = E, MAX = 1500, im = new THREE.InstancedMesh(G, mat, MAX), M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), up = new THREE.Vector3(0,1,0), C = new THREE.Color(); im.setColorAt(0, C); im.count = 0; im.frustumCulled = false; S.add(im); let lx = 1e9, lz = 0, lr = 0;
  return (cam, vis) => { const { x, z } = cam.position, R = Math.min(vis, 1900); if (Math.hypot(x-lx, z-lz) < 60 && Math.abs(R - lr) < 150) return; lx = x; lz = z; lr = R; const n = Math.ceil(R/96), a = Math.floor(x/96), b = Math.floor(z/96); let c = 0;
    for (let i = a-n; i <= a+n; i++) for (let j = b-n; j <= b+n && c < MAX; j++) { const l = T.farSolids(i*96 + 48, j*96 + 48), t = l && l[0]; if (!t) continue; const d = Math.hypot(t.x-x, t.z-z); if (d > R) continue; im.setMatrixAt(c, M.compose(P.set(t.x, -1, t.z), Q.setFromAxisAngle(up, t.a), V.set(t.hx*2, (t.top + 1)*smooth(R, R*.82, d) + .1, t.hz*2))); im.setColorAt(c++, tones(C, t.tone)); }
    im.count = c; im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = true; }; }
return { make, city };
})();
