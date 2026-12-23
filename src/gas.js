/* Volumetric nitrogen. Everything here is ray-marched at reduced resolution against the scene's depth, then laid over the frame.
   Jets: each nozzle is a cone of turbulent density, intersected exactly so thin gas near the nozzle is never missed.
   Cloud: gas parcels are splatted into a 3D grid, light is swept down through the grid, and 3D noise carves the lumps. */
const GAS = (() => {
const NX = 56, NY = 20, NZ = 56, den = new Float32Array(NX*NY*NZ), lit = new Float32Array(NX*NY*NZ), grid = new Uint8Array(NX*NY*NZ*2);
let ready = false, U, jetS, cloudS, compS, quad, scene, cam0, rt, dt_, flat, gridT; const bmin = new THREE.Vector3(), bsz = new THREE.Vector3(1,1,1), v3 = new THREE.Vector3(), m4 = new THREE.Matrix4(), hidden = [];
function noise3() { // tiling 48-cubed noise: inverted cell noise at two scales for billows, plus fine value noise
  const n = 48, out = new Uint8Array(n*n*n); let s = 4711; const rnd = () => (s = (s*16807) % 2147483647)/2147483647, cells = c => { const P = new Float32Array(c*c*c*3).map(rnd); return (x, y, z) => { const X = x*c, Y = y*c, Z = z*c, ix = X|0, iy = Y|0, iz = Z|0; let m = 9; for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const o = (((iz+k+c)%c)*c*c + ((iy+j+c)%c)*c + (ix+i+c)%c)*3, a = ix+i+P[o]-X, b = iy+j+P[o+1]-Y, d = iz+k+P[o+2]-Z, q = a*a+b*b+d*d; if (q < m) m = q; } return 1 - Math.min(1, Math.sqrt(m)); }; }, A = cells(4), B = cells(9), C = cells(17);
  for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o++) { const X = x/n, Y = y/n, Z = z/n; out[o] = Math.min(255, Math.max(0, ((A(X,Y,Z)*.55 + B(X,Y,Z)*.30 + C(X,Y,Z)*.15) - .22)*1.75*255)); }
  const t = new THREE.Data3DTexture(out, n, n, n); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
const HEAD = `precision highp float; precision highp sampler3D; uniform sampler2D depth; uniform sampler3D noise; uniform mat4 ivp; uniform vec3 eye, amb, sun, sd; uniform float t; varying vec2 uvv;
  void ray(out vec3 d, out float far){ vec4 a = ivp*vec4(uvv*2.-1., texture2D(depth, uvv).r*2.-1., 1.), b = ivp*vec4(uvv*2.-1., 1., 1.); d = normalize(b.xyz/b.w - eye); far = length(a.xyz/a.w - eye); }
  float dither(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))) + t*7.3); }`;
const VS = 'varying vec2 uvv; void main(){ uvv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }';
function init() {
  ready = true; const nz = noise3(); gridT = new THREE.Data3DTexture(grid, NX, NY, NZ); gridT.format = THREE.RGFormat; gridT.minFilter = gridT.magFilter = THREE.LinearFilter; gridT.unpackAlignment = 1;
  U = { depth: { value: null }, noise: { value: nz }, ivp: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, amb: { value: new THREE.Color() }, sun: { value: new THREE.Color() }, sd: { value: new THREE.Vector3() }, t: { value: 0 } };
  const mk = (u, fs, def) => new THREE.ShaderMaterial({ uniforms: Object.assign({}, U, u), defines: def, vertexShader: VS, fragmentShader: HEAD + fs, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  jetS = mk({ inv: { value: new THREE.Matrix4() }, noz: { value: [0,1,2,3].map(() => new THREE.Vector3()) }, cnt: { value: 0 }, ax: { value: new THREE.Vector3() }, len: { value: 1 }, hit: { value: 0 }, str: { value: 1 } }, `
    uniform mat4 inv; uniform vec3 noz[4], ax; uniform int cnt; uniform float len, hit, str; const float R0 = .045, K = .118, KB = .20;
    float dens(vec3 q, float h, float R){ float r = length(q - ax*h)/R, far = clamp(h/len, 0., 1.);
      vec3 flow = q*vec3(.55) - ax*t*7.5; float n = texture(noise, flow*.62).r, m = texture(noise, flow*1.7 + .37).r, turb = n*.62 + m*.38;
      float edge = r + (turb-.5)*mix(.25, 1.25, smoothstep(0., .45, far)); float body = smoothstep(1.15, .15, edge);
      float fade = mix(1.-smoothstep(.45, 1., far + (n-.5)*.45), 1., hit); return body*mix(1., .35 + turb*1.1, smoothstep(.0, .25, far))*fade*str*mix(1.15, .55, far)/R; }
    void main(){ vec3 d; float far; ray(d, far); vec3 o = (inv*vec4(eye,1.)).xyz, w = normalize(mat3(inv)*d), L = normalize(mat3(inv)*sd); float T = 1., g = dither(); vec3 C = vec3(0.);
      for (int i = 0; i < 4; i++) { if (i >= cnt) break; float h0 = R0/KB; vec3 q = o - noz[i] + ax*h0; float qa = dot(q, ax), da = dot(w, ax), c2 = 1.+KB*KB;
        float ta = 0., tb = far; if (abs(da) > 1e-4) { float x = (h0-qa)/da, y = (h0+len-qa)/da; ta = max(ta, min(x,y)); tb = min(tb, max(x,y)); } else if (qa < h0 || qa > h0+len) continue; if (tb <= ta) continue;
        float A = 1. - c2*da*da, B = dot(q,w) - c2*qa*da, D = dot(q,q) - c2*qa*qa, S = B*B - A*D; if (S <= 0. && A > 0.) continue; S = sqrt(max(S, 0.));
        if (A > 1e-5) { ta = max(ta, (-B-S)/A); tb = min(tb, (-B+S)/A); } else if (A < -1e-5) { float r1 = min((-B-S)/A, (-B+S)/A), r2 = max((-B-S)/A, (-B+S)/A); if (da > 0.) ta = max(ta, r2); else tb = min(tb, r1); } if (tb <= ta) continue;
        float ds = (tb-ta)/float(JS); vec3 b = o - noz[i];
        for (int k = 0; k < JS; k++) { vec3 p = b + w*(ta + ds*(float(k)+g)); float h = dot(p, ax), R = R0 + K*h, e = dens(p, h, R); if (e < .01) continue;
          float s = dens(p + L*R*.6, dot(p + L*R*.6, ax), R)*R, a = 1. - exp(-e*ds*.95); vec3 alb = mix(vec3(.50,.72,.92), vec3(.95,.97,1.), clamp(e*R*.9 + hit*h/len*.4, 0., 1.)); C += T*a*alb*(amb*(.42 + .40*exp(-s)) + sun*.9*exp(-s*1.8)); T *= 1.-a; } if (T < .02) break; }
      if (T > .996) discard; gl_FragColor = vec4(C, 1.-T); }`, { JS: 10 });
  cloudS = mk({ grid: { value: gridT }, bmin: { value: bmin }, bsz: { value: bsz } }, `
    uniform sampler3D grid; uniform vec3 bmin, bsz;
    float carve(vec3 p, float b){ float n = texture(noise, (p - vec3(0., t*.55, 0.))*vec3(.115)).r, m = texture(noise, (p + vec3(t*.12, -t*.9, 0.))*.34).r; return clamp((b*1.30 - (1. - n*.72 - m*.28)*1.06)*2.1, 0., 1.); }
    void main(){ vec3 d; float far; ray(d, far); vec3 a = (bmin-eye)/d, b = (bmin+bsz-eye)/d, lo = min(a,b), hi = max(a,b); float t0 = max(max(lo.x,lo.y), max(lo.z, 0.)), t1 = min(min(hi.x,hi.y), min(hi.z, far)); if (t1 <= t0) discard;
      float ds = max((t1-t0)/float(CS), .16), s = t0 + ds*dither(), T = 1.; vec3 C = vec3(0.);
      for (int i = 0; i < CS; i++) { if (s > t1 || T < .02) break; vec3 p = eye + d*s; vec2 g = texture(grid, (p-bmin)/bsz).rg; if (g.r > .02) { float e = carve(p, g.r); if (e > .01) {
          vec3 q = p + sd*.55; float shade = exp(-carve(q, texture(grid, (q-bmin)/bsz).r)*2.6), pw = 1. - exp(-e*3.);
          float near = smoothstep(.3, 3.5, s), al = (1. - exp(-e*ds*2.7))*near; C += T*al*vec3(.95,.97,1.)*(amb*(.24 + .52*g.g)*(.58 + .42*shade) + sun*1.15*g.g*mix(shade, shade*pw + .06, .5)); T *= 1.-al; } } s += ds; }
      if (T > .996) discard; gl_FragColor = vec4(C, 1.-T); }`, { CS: 30 });
  compS = new THREE.ShaderMaterial({ uniforms: { map: { value: null } }, vertexShader: VS, fragmentShader: `uniform sampler2D map; varying vec2 uvv; void main(){ vec2 q = 1./vec2(textureSize(map, 0)); vec4 c = texture2D(map, uvv)*.25; // small blur hides the ray dither
      c += (texture2D(map, uvv+q*vec2(1.,0.)) + texture2D(map, uvv-q*vec2(1.,0.)) + texture2D(map, uvv+q*vec2(0.,1.)) + texture2D(map, uvv-q*vec2(0.,1.)))*.125 + (texture2D(map, uvv+q) + texture2D(map, uvv-q) + texture2D(map, uvv+q*vec2(1.,-1.)) + texture2D(map, uvv+q*vec2(-1.,1.)))*.0625; if (c.a < .003) discard; gl_FragColor = vec4(c.rgb/c.a, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb*c.a, c.a); }`, depthTest: false, depthWrite: false, transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3)); quad = new THREE.Mesh(G, compS); quad.frustumCulled = false; scene = new THREE.Scene(); scene.add(quad); cam0 = new THREE.Camera(); flat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
}
function target(R, k) { const s = R.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(2, Math.round(s.x*k)), h = Math.max(2, Math.round(s.y*k)); if (rt && rt.width === w && rt.height === h) return; if (rt) { rt.dispose(); dt_.dispose(); } rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }); dt_ = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true }); dt_.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); }
function splat(P, sd) {
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (const q of P) { const r = q.R; x0 = Math.min(x0,q.x-r); x1 = Math.max(x1,q.x+r); y0 = Math.min(y0,q.y-r); y1 = Math.max(y1,q.y+r); z0 = Math.min(z0,q.z-r); z1 = Math.max(z1,q.z+r); }
  const sx = Math.max(12, x1-x0), sy = Math.max(5, y1-y0), sz = Math.max(12, z1-z0), px = sx/(NX-2), py = sy/(NY-2), pz = sz/(NZ-2); bmin.set((x0+x1)/2 - sx/2 - px, y0 - py, (z0+z1)/2 - sz/2 - pz); bsz.set(px*NX, py*NY, pz*NZ); den.fill(0);
  for (const q of P) { const rx = Math.max(q.R, px*1.2), ry = Math.max(q.R*.85, py*1.2), rz = Math.max(q.R, pz*1.2), cx = (q.x-bmin.x)/px-.5, cy = (q.y-bmin.y)/py-.5, cz = (q.z-bmin.z)/pz-.5, ex = rx/px, ey = ry/py, ez = rz/pz, i0 = Math.max(0,Math.ceil(cx-ex)), i1 = Math.min(NX-1,Math.floor(cx+ex)), j0 = Math.max(0,Math.ceil(cy-ey)), j1 = Math.min(NY-1,Math.floor(cy+ey)), k0 = Math.max(0,Math.ceil(cz-ez)), k1 = Math.min(NZ-1,Math.floor(cz+ez)); for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) { const b = ((k-cz)/ez)**2 + ((j-cy)/ey)**2; if (b >= 1) continue; for (let i = i0, o = (k*NY+j)*NX+i0; i <= i1; i++, o++) { const f = 1 - b - ((i-cx)/ex)**2; if (f > 0) den[o] += f*f*q.A; } } }
  const up = Math.max(sd.y, .35), ox = Math.max(-3, Math.min(3, Math.round(sd.x/up*py/px))), oz = Math.max(-3, Math.min(3, Math.round(sd.z/up*py/pz)));
  for (let j = NY-1; j >= 0; j--) for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) { const o = (k*NY+j)*NX+i, a = i+ox, c = k+oz; let l = 1; if (j < NY-1 && a >= 0 && a < NX && c >= 0 && c < NZ) { const u = (c*NY+j+1)*NX+a; l = lit[u]*Math.exp(-Math.min(1, den[u])*py*1.15); } lit[o] = l; const e = i && k && j < NY-1 && i < NX-1 && k < NZ-1 ? 1 - Math.exp(-den[o]*1.25) : 0; grid[o*2] = e*255; grid[o*2+1] = (.07 + .93*l)*255; }
  gridT.needsUpdate = true;
}
/* bodies: car models whose jets may be firing; P: gas parcels {x,y,z,R,A}; light: {amb,sun,sd} */
// Per-frame helpers are made once here, so drawing allocates nothing but the jet list
const CLEAR = new THREE.Color(), hideFn = o => { const m = o.material; if (m && (!o.isMesh || (!Array.isArray(m) && (m.transparent || m.isShaderMaterial)))) hidden.push(o); };
function draw(R, world, cam, bodies, P, light, time, quality) {
  const jets = []; for (const b of bodies) if (b.root.parent && b.root.visible) for (const k in b.jets) if (b.jets[k].str > .02) jets.push([b, b.jets[k]]); if (!jets.length && !P.length) return 0; if (!ready) init();
  target(R, [.34,.5,.62,.75][quality]); jetS.defines.JS !== [6,10,14,18][quality] && (jetS.defines.JS = [6,10,14,18][quality], jetS.needsUpdate = true); cloudS.defines.CS !== [16,30,44,60][quality] && (cloudS.defines.CS = [16,30,44,60][quality], cloudS.needsUpdate = true);
  hidden.length = 0; world.traverseVisible(hideFn); for (const o of hidden) o.visible = false;
  const auto = R.shadowMap.autoUpdate, bg = world.background, ac = R.autoClear, tm = R.toneMapping; R.shadowMap.autoUpdate = false; world.background = null; world.overrideMaterial = flat; R.setRenderTarget(dt_); R.clear(); R.render(world, cam); world.overrideMaterial = null; world.background = bg; R.shadowMap.autoUpdate = auto; for (const o of hidden) o.visible = true;
  U.depth.value = dt_.depthTexture; U.ivp.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); U.eye.value.setFromMatrixPosition(cam.matrixWorld); U.amb.value.copy(light.amb); U.sun.value.copy(light.sun); U.sd.value.copy(light.sd); U.t.value = time % 480;
  const cc = R.getClearColor(CLEAR), ca = R.getClearAlpha(); R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(); R.autoClear = false;
  for (const [b, j] of jets) { const u = jetS.uniforms; b.shell.updateWorldMatrix(true, false); u.inv.value.copy(b.shell.matrixWorld).invert(); j.pts.forEach((p, i) => u.noz.value[i].fromArray(p)); u.cnt.value = j.pts.length; u.ax.value.fromArray(j.ax); u.len.value = j.len; u.hit.value = j.hit; u.str.value = j.str || 1; jetS.uniformsNeedUpdate = true; quad.material = jetS; R.render(scene, cam0); }
  if (P.length) { splat(P, light.sd); quad.material = cloudS; R.render(scene, cam0); }
  R.setRenderTarget(null); R.setClearColor(cc, ca); compS.uniforms.map.value = rt.texture; quad.material = compS; R.toneMapping = tm; R.render(scene, cam0); R.autoClear = ac; return jets.length + 1;
}
return { draw, init: () => { if (!ready) init(); } };
})();
