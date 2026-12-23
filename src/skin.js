// Car skin: one material for paint, glass and dark trim. Borders come from small drawn masks projected from the side, the top and the ends,
// so window, arch and panel lines stay sharp at any distance however coarse the mesh is.
// Mask channels: red = glass, green = dark trim, blue = panel gap.
const SKIN = (() => {
let U = null;
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); return x; };
const tex = x => { const t = new THREE.CanvasTexture(x.canvas); t.anisotropy = 8; t.flipY = true; return t; };
const RED = '#f00', GRN = '#0f0', BLU = '#00f';
function draw() {
  if (U) return U;
  // Smooth closed or open path through points, corners marked with a third value
  const path = (x, P, X, Y, close) => { x.beginPath(); P.forEach((p, i) => { const a = X(p[0]), b = Y(p[1]); if (!i) return x.moveTo(a, b); const q = P[i-1]; if (p[2]) x.quadraticCurveTo(X(p[2]), Y(p[3]), a, b); else x.lineTo(a, b); }); if (close) x.closePath(); };
  const s = canvas(2048, 512), X = z => (z + 2.5)/5*2048, Y = y => 512 - y/1.25*512; s.lineJoin = s.lineCap = 'round';
  const fill = (x, c, P, a, b) => { path(x, P, a, b, true); x.fillStyle = c; x.fill(); }, line = (x, c, w, P, a, b) => { path(x, P, a, b); x.strokeStyle = c; x.lineWidth = w; x.stroke(); };
  // Side: sills, bumper corners, arches, tail
  fill(s, GRN, [[2.5,.255],[1.0,.250],[.2,.276],[-.28,.300],[-.98,.415],[-1.5,.415],[-2.5,.40],[-2.5,0],[2.5,0]], X, Y);
  for (const [z, r] of [[1.348,.372],[-1.345,.392]]) { s.beginPath(); s.arc(X(z), Y(.322), r/5*2048, 0, 7); s.fillStyle = GRN; s.fill(); }
  fill(s, GRN, [[-1.70,.30],[-1.70,.545],[-1.93,.665],[-2.5,.70],[-2.5,.3]], X, Y);
  const win = [[1.150,.803],[.62,.786,.86,.783],[-.35,.866,.1,.80],[-.80,.945,-.6,.905],[-.875,1.030,-.86,.985],[-.40,1.078,-.62,1.063],[.03,1.103,-.18,1.096],[.36,1.066,.24,1.104]];
  path(s, win, X, Y, true); s.strokeStyle = GRN; s.lineWidth = 13; s.stroke(); s.fillStyle = RED; s.fill();
  s.save(); path(s, win, X, Y, true); s.clip(); line(s, GRN, 9, [[.60,.76],[.27,1.12]], X, Y); line(s, GRN, 9, [[-.33,.85],[-.42,1.10]], X, Y); s.restore();
  // Side: door, front wing vent, rear quarter
  line(s, BLU, 3.2, [[.815,.655],[.80,.60],[.715,.275]], X, Y); line(s, BLU, 3.2, [[-.26,.318],[-.465,.80],[-.44,.862]], X, Y); line(s, BLU, 3.2, [[.80,.655],[.70,.772]], X, Y);
  fill(s, GRN, [[1.10,.628],[.83,.652],[.82,.618],[1.05,.606]], X, Y); line(s, BLU, 3, [[-.02,.700],[-.17,.712]], X, Y);
  // Top, half a car wide: centre glass from the windscreen base to the engine cover
  const t = canvas(512, 2048), A = x => x*512, B = z => 2048 - (z + 2.5)/5*2048; t.lineJoin = t.lineCap = 'round';
  fill(t, GRN, [[0,1.890],[.385,1.850,.22,1.885],[.485,1.600],[0,1.60]], A, B);
  const roof = [[0,1.692],[.52,1.585,.32,1.680],[.755,1.300,.67,1.45],[.700,.93],[.632,.40],[.583,.12,.60,.25],[.575,-.35],[.592,-.90,.585,-.60],[.592,-1.700],[0,-1.70]];
  path(t, roof, A, B, true); t.strokeStyle = GRN; t.lineWidth = 11; t.stroke(); t.fillStyle = RED; t.fill();
  line(t, BLU, 3, [[.545,1.60],[.60,2.05],[.585,2.24]], A, B); line(t, BLU, 3, [[0,2.262],[.585,2.24,.35,2.262]], A, B); // bonnet
  fill(t, GRN, [[0,-1.715],[.592,-1.715],[.592,-2.5],[0,-2.5]], A, B);
  // Ends, half a car wide. Front above, rear below
  const e = canvas(512, 1024), Fy = y => 512 - y/1.25*512, Ry = y => 1024 - y/1.25*512; e.lineJoin = 'round';
  fill(e, GRN, [[0,.452],[.606,.452],[.606,.252],[1.0,.252],[1.0,0],[0,0]], A, Fy);
  fill(e, GRN, [[0,.652],[.39,.652],[.50,.704,.44,.655],[.78,.712,.6,.712],[.965,.545,.88,.690],[1,.54],[1,0],[0,0]], A, Ry);
 fill(e, GRN, [[0,.86],[.60,.86],[.60,1.25],[0,1.25]], A, Ry);
  return U = { kS: { value: tex(s) }, kT: { value: tex(t) }, kE: { value: tex(e) } };
}
// Paint, glass and trim groups become one, with the old group kept as a per-vertex default for places the masks do not cover
function fuse(G) {
  const gs = G.groups, I = G.index.array, P = G.attributes.position.array, N = G.attributes.normal.array, n = gs.slice(0, 3).reduce((a, q) => a + q.count, 0), map = new Map(), p = [], m = [], k = [], ix = new Uint32Array(I.length);
  for (let j = 0; j < I.length; j++) { const g = j < n ? gs.findIndex(q => j >= q.start && j < q.start + q.count) : 3, key = I[j]*4 + g; let v = map.get(key); if (v === undefined) { v = k.length; map.set(key, v); const a = I[j]*3; p.push(P[a], P[a+1], P[a+2]); m.push(N[a], N[a+1], N[a+2]); k.push(g === 3 ? 0 : g); } ix[j] = v; }
  const O = new THREE.BufferGeometry(); O.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); O.setAttribute('normal', new THREE.Float32BufferAttribute(m, 3)); O.setAttribute('kind', new THREE.Float32BufferAttribute(k, 1)); O.setIndex(new THREE.BufferAttribute(k.length < 65536 ? new Uint16Array(ix) : ix, 1));
  O.addGroup(0, n, 0); for (const q of gs.slice(3)) O.addGroup(q.start, q.count, q.materialIndex - 2); return O;
}
const CALM = `#include <lights_fragment_maps>
#if defined( RE_IndirectSpecular )
{ vec3 rw = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix); float dn = smoothstep(.12, -.25, rw.y), k = .75*dn + .12; radiance = mix(radiance, vec3(dot(radiance, vec3(.3,.5,.2))), k)*(1. - .35*dn); iblIrradiance = mix(iblIrradiance, vec3(dot(iblIrradiance, vec3(.3,.5,.2))), .6);
#ifdef USE_CLEARCOAT
clearcoatRadiance = mix(clearcoatRadiance, vec3(dot(clearcoatRadiance, vec3(.3,.5,.2))), k)*(1. - .35*dn);
#endif
}
#endif`;
// The same for plain trim such as the wing
const calm = m => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', CALM); }; m.customProgramCacheKey = () => 'calm'; return m; };
function dress(mat) {
  const u = draw(); mat.customProgramCacheKey = () => 'skin' + mat.type;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kind; varying vec3 kP, kN; varying float kK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nkP = position; kN = normal; kK = kind;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D kS, kT, kE; varying vec3 kP, kN; varying float kK; float kGlass = 0., kTrim = 0., kGap = 0.;
      vec3 kCut(vec3 m, vec3 w){ return clamp((m-.5)/max(w, vec3(.04))+.5, 0., 1.); }
      void kFind(){ vec3 n = normalize(kN), a = abs(n); float ax = abs(kP.x); vec2 q; vec3 m; int w = 0;
        vec3 S = texture2D(kS, vec2((kP.z+2.5)/5., kP.y/1.25)).rgb, T = texture2D(kT, vec2(ax, (kP.z+2.5)/5.)).rgb, E = texture2D(kE, vec2(ax, kP.y/2.5 + (kP.z > 0. ? .5 : 0.))).rgb;
        vec3 wS = fwidth(S), wT = fwidth(T), wE = fwidth(E);
        kGlass = step(.5, kK)*step(kK, 1.5); kTrim = step(1.5, kK);
        if (a.z > .62 && a.z > a.x && (kP.z > 1.98 || kP.z < -1.72) && n.y > -.3) { m = kCut(E, wE); w = 1; }
        else if (a.x > .55 && a.x > n.y*.9 && ax > .5) { m = kCut(S, wS); w = 1; }
        else if (n.y > .4 && kP.y > .42 && !(kP.z < -.92 && ax < .40)) { m = kCut(T, wT); w = 1; }
        float wd = min(length(vec2(kP.z-1.348, kP.y-.322)), length(vec2(kP.z+1.345, kP.y-.322))-.018); if (w == 0 && ((ax > .45 && wd < .40) || kP.y < .24 || (kP.z < -1.6 && kP.y < .80) || (kP.y > .80 && kP.z < -1.70 && ax < .60))) { kTrim = 1.; kGlass = 0.; }
        if (w == 1) { kGlass = m.r; kTrim = m.g; kGap = m.b; } }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      kFind(); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.0060,.0085,.012), kGlass); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.017,.018,.021), kTrim); diffuseColor.rgb *= 1.-kGap*.93;`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, .03, kGlass), .36, kTrim); roughnessFactor = mix(roughnessFactor, .9, kGap);')
    // Grass and trees would tint a light car strongly, so reflections of the ground lose most of their colour and get darker under the car
    .replace('#include <lights_fragment_maps>', CALM)
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(mix(metalnessFactor, 0., kGlass), .15, kTrim);')
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= (1.-kTrim*.75)*(1.-kGap);\n#endif\nmaterial.specularColor = mix(material.specularColor, vec3(.16), kGlass);');
  };
  return mat;
}
return { fuse, dress, calm };
})();
