// Space: the climb past the sky to orbit, zero-g flight with a station, ring course, asteroids and a satellite,
// the Moon gate, re-entry, and the Roadster R1, a drivable car.
(() => {
const ORBIT_H = 100e3, SKY_A = 2e3, SKY_B = 40e3, RE_T = 20, RP = 6371e3, SPACE_FAR = 4e6;
const SUN = new THREE.Vector3(-.6, .35, .72).normalize(), BLACK = new THREE.Color(0, 0, 0), DAYSKY = new THREE.Color(0x7fb2e8), skyCol = new THREE.Color();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { const t = clamp((v - a)/(b - a), 0, 1); return t*t*(3 - 2*t); };
let seed = 7; const rnd = () => (seed = (seed*16807) % 2147483647) / 2147483647;
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ctex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const fwd = (yaw, pitch) => [Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch)];
const ONE = new THREE.Vector3(1, 1, 1), QI = new THREE.Quaternion(), Y_UP = new THREE.Vector3(0, 1, 0), Z_AX = new THREE.Vector3(0, 0, 1);
const MATS = {};
const mat = (k, f) => MATS[k] || (MATS[k] = f());

let g = null;                  // game API, set in init
let SKY = null, O = null, GL = null, swapped = null, r1Geo = null;
let phase = null;              // null | 'orbit' | 'reentry'
let FL = null, RE = null, LEFT = null, pendingTrack = null, worldBase = null, worldHid = false;
let animT = 0, bumpT = 0, glowK = 0;
const RC = { i: 0, t: 0, on: false, best: null };
const RINGS = 8, CAM_WANT = new THREE.Vector3(), CAM_OFF = new THREE.Vector3(), FW = [0, 0, 0];

// The 8 km track map seen from above, with a soft edge so it melts into the planet
function mapCard(T) {
  const W = 8000, n = 1024, c = cv(n, n), x = c.getContext('2d'), s = n/W, X = v => (v + W/2)*s;
  const TONE = { island: ['#5f9a4e','#e2cf9d'], coast: ['#71904f','#9b9a72'], gold: ['#a08f58','#7f8a4a'], forest: ['#3f7340','#5c8a4a'], alpine: ['#7c8578','#5d7a55'], city: ['#4d5560','#6b7480'], moon: ['#77777b','#9a9a9e'], canyon: ['#a8583a','#c98058'], sky: ['#e8eef6','#ffffff'] }[T.def.theme] || ['#b9894f','#e2be8c']; x.fillStyle = TONE[0]; x.fillRect(0, 0, n, n);
  for (let i = 0; i < 700; i++) { x.globalAlpha = .22; x.fillStyle = rnd() < .45 ? '#2a2f2a' : TONE[1]; x.beginPath(); x.ellipse(rnd()*n, rnd()*n, 2 + rnd()*15, 1.5 + rnd()*9, rnd()*3, 0, 7); x.fill(); }
  x.globalAlpha = 1; x.fillStyle = '#4a4c52'; for (const p of T.def.pads || []) { if (p.t === 'r') x.fillRect(X(p.x0), X(p.z0), (p.x1 - p.x0)*s, (p.z1 - p.z0)*s); else { x.beginPath(); x.arc(X(p.x), X(p.z), p.r*s, 0, 7); x.fill(); } }
  x.strokeStyle = '#1d1e22'; x.lineWidth = Math.max(4, T.half*2*s); x.beginPath(); for (let i = 0; i < T.N; i += 4) x.lineTo(X(T.X[i]), X(T.Z[i])); x.closePath(); x.stroke();
  x.globalCompositeOperation = 'destination-in'; const gr = x.createRadialGradient(n/2, n/2, n*.3, n/2, n/2, n/2); gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, n, n);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, W).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ map: ctex(c), transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  m.position.y = .5; m.renderOrder = -999; return m;
}

/* ---------- sky ----------
   One dome around the camera draws everything far away: planet, clouds, city lights, air glow, stars, Milky Way, sun.
   Each pixel intersects its view ray with the planet, so the horizon is exact at any height. Lengths are in planet radii. */
const NOISE = `float h3(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p, int n){ float a = .5, s = 0., w = 0.; for (int i = 0; i < 6; i++) { if (i >= n) break; s += a*n3(p); w += a; a *= .52; p = p.yzx*2.03 + 17.1; } return s/w; }\n`;
const DOME_VS = 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix*vec4(mat3(viewMatrix)*position, 1.); gl_Position = p.xyww*vec4(1.,1.,.99999,1.); }';
const DOME_FS = NOISE + `uniform vec3 oc, sun; uniform float c, a, k, t, alt; varying vec3 d;
vec3 rot(vec3 p){ return vec3(p.x, p.y*.42 - p.z*.907, p.y*.907 + p.z*.42) + vec3(3.7, 9.2, 5.1); }
void main(){ vec3 v = normalize(d); float b = dot(oc, v), q = b*b - c, sd = dot(v, sun); vec3 col = vec3(0.); float al = a;
  if (b < 0. && q > 0.) { float s = -b - sqrt(q); vec3 n = normalize(oc + v*s), p = rot(n); float day = dot(n, sun), lit = smoothstep(-.10, .22, day), px = s*.0016/max(.05, -dot(n, v));
    float base = fb(p*2.1, OCT), fine = 0., w = .5, f = 38.; for (int i = 0; i < DET; i++) { float vis = 1. - smoothstep(.15, .6, px*f); if (vis > 0.) fine += w*(n3(p.zxy*f) - .5)*vis; f *= 3.1; w *= .74; }
    float e = base + fine*.075, land = smoothstep(.505, .513, e), dry = fb(p*3.3 + 40., 3) + fine*.12, high = smoothstep(.56, .70, e + fine*.10), lat = abs(n.x*.35 + n.z*.8);
    vec3 g = mix(vec3(.045,.115,.030), vec3(.42,.28,.13), smoothstep(.46, .60, dry)); g = mix(g, vec3(.20,.16,.12), high*.8); g = mix(g, vec3(.80,.84,.88), smoothstep(.93, .99, lat + high*.2 + fine*.2)); g *= .72 + fine*1.5 + .28;
    vec3 sea = mix(vec3(.008,.040,.115), vec3(.03,.22,.27), smoothstep(.44, .506, e)); vec3 h = normalize(sun - v); float gl = pow(max(dot(n, h), 0.), 220.)*1.3 + pow(max(dot(n, h), 0.), 24.)*.10; col = mix(sea + gl*vec3(1.,.86,.66), g, land);
    vec3 wp = p*3.4 + vec3(t*.0016, 0., t*.0009); float w1 = fb(wp + 2.2*fb(wp*1.4, 2), OCT), cd = smoothstep(.52, .70, w1 + fine*.16); vec3 sp = p + (sun - n*day)*.004; cd *= smoothstep(20., 45., alt);
    col *= 1. - .5*cd; col = mix(col, vec3(.93,.95,.98), cd*.92); col *= lit*(.30 + .80*max(day, 0.)) + .012;
    float city = land*(1. - high)*smoothstep(.55, .78, n3(p*30.))*smoothstep(.50, .80, n3(p*340.) + .25*n3(p*1100.)); col += vec3(1.,.62,.24)*city*1.5*(1. - smoothstep(-.12, .06, day))*(1. - cd*.8);
    col = mix(col, col*vec3(1.25,.72,.42), (1. - smoothstep(.0, .26, day))*lit*.7);
    float rim = pow(1. - clamp(-dot(n, v), 0., 1.), 3.2); col += vec3(.18,.42,.95)*(rim*1.05 + .055)*lit; col = mix(col, vec3(.80,1.05,1.35)*lit, pow(1. - clamp(-dot(n, v), 0., 1.), 14.)*.8);
    col = mix(col, vec3(.55,.75,1.)*(.35 + .65*lit), (1. - exp(-s*45.))*(1. - smoothstep(30., 90., alt))); }
  else { vec3 cp = oc - v*min(b, 0.); float r2 = length(cp) - 1., day = dot(normalize(cp), sun), lit = smoothstep(-.22, .25, day), path = .5*(1. - b/sqrt(b*b + .0104)), air = exp(-max(r2, 0.)/.0052)*path;
    float band = dot(v, normalize(vec3(.42,.72,-.55))), mw = exp(-band*band*22.); if (mw > .02) { float m = fb(v*5. + 7., OCT), dust = smoothstep(.40, .66, fb(v*9. + 21., OCT) + (.10 - abs(band))*.9); col += mix(vec3(.26,.30,.46), vec3(.62,.50,.42), smoothstep(.45, .7, m))*mw*(.15 + .85*m)*(1. - .82*dust)*.42; }
    for (int i = 0; i < 2; i++) { float g = i == 0 ? 60. : 135.; vec3 p = v*g, id = floor(p); float r = h3(id + 3.1); if (r > .91) { vec3 o = vec3(h3(id + 11.), h3(id + 23.), h3(id + 37.))*.5 + .25, q3 = normalize(id + o); float mg = pow((r - .91)*11., 4.), dd = acos(clamp(dot(q3, v), -1., 1.)), sz = .0009 + .0013*mg; col += mix(vec3(1.,.80,.62), vec3(.70,.84,1.), h3(id + 51.))*(.30 + 2.6*mg)*(1. - smoothstep(sz*.25, sz, dd))*k; } }
    float an = acos(clamp(sd, -1., 1.)); col += vec3(1.,.96,.88)*((1. - smoothstep(.024, .030, an))*8. + .55*exp(-an*11.) + .16*exp(-an*3.2)); col *= k; col += (vec3(.16,.42,1.)*air*1.25 + vec3(.75,.88,1.)*exp(-max(r2, 0.)/.0013)*path*.8)*lit*k + vec3(1.,.42,.12)*air*exp(-day*day*34.)*.55*k; al = max(a*k, 0.); }
  gl_FragColor = vec4(col, al);
#include <colorspace_fragment>
}`;
function buildSky() {
  const q = clamp(g.qual | 0, 0, 2), u = { oc: { value: new THREE.Vector3() }, sun: { value: SUN }, c: { value: 0 }, a: { value: 0 }, k: { value: 0 }, t: { value: 0 }, alt: { value: 0 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, blending: THREE.CustomBlending, depthWrite: false, depthTest: false, fog: false, defines: { OCT: [3, 4, 6][q], DET: [2, 4, 6][q] }, uniforms: u, vertexShader: DOME_VS, fragmentShader: DOME_FS }));
  dome.frustumCulled = false; dome.renderOrder = -1000; const s = { g: new THREE.Group(), dome, u, card: null, cardTrack: null }; s.g.add(dome); s.g.visible = false; return s;
}
// Rebuilt when the track changes, from the track's own data
function cardFor(id, T) {
  if (SKY.cardTrack === id) return;
  if (SKY.card) { SKY.g.remove(SKY.card); SKY.card.geometry.dispose(); SKY.card.material.map.dispose(); }
  SKY.card = mapCard(T); SKY.cardTrack = id; SKY.g.add(SKY.card);
}

/* ---------- the first Roadster: a small open two-seater ----------
   Half sections from the sill, up the side, over the wing crest to the centre line. Curves run through them both ways. */
const R1S = [[1.97,.30,.28,.34,.36,.33,.44,.28,.48,.15,.49,.495],[1.82,.62,.20,.68,.34,.66,.46,.55,.525,.28,.525,.535],[1.55,.76,.17,.83,.36,.82,.55,.68,.65,.36,.595,.595],[1.2,.80,.16,.875,.38,.865,.62,.72,.745,.40,.66,.655],[.82,.80,.16,.86,.36,.84,.61,.74,.745,.46,.735,.735],[.45,.80,.16,.84,.36,.80,.59,.75,.745,.54,.80,.815],[0,.80,.16,.83,.36,.785,.57,.75,.755,.62,.785,.79],[-.45,.81,.16,.85,.36,.82,.60,.77,.79,.60,.85,.86],[-.78,.82,.17,.885,.38,.88,.65,.77,.83,.46,.93,.89],[-1.15,.84,.18,.93,.40,.915,.68,.77,.835,.44,.905,.86],[-1.6,.80,.22,.885,.42,.87,.67,.73,.80,.40,.845,.83],[-1.9,.71,.28,.805,.44,.785,.65,.66,.765,.36,.795,.795],[-1.99,.66,.31,.75,.44,.73,.62,.62,.725,.34,.755,.755]];
const cat = (p0, p1, p2, p3, t) => .5*(2*p1 + (p2-p0)*t + (2*p0-5*p1+4*p2-p3)*t*t + (3*p1-p0-3*p2+p3)*t*t*t);
function r1Row(z) { let j = 0; while (j < R1S.length - 2 && z < R1S[j+1][0]) j++; const a = R1S[Math.max(0, j-1)], b = R1S[j], c = R1S[j+1], d = R1S[Math.min(R1S.length-1, j+2)], t = (b[0]-z)/(b[0]-c[0]); return b.map((_, i) => i ? cat(a[i], b[i], c[i], d[i], t) : z); }
function r1Loft() {
  const N = 72, H = 22, P = [], I = [], row = [];
  for (let i = 0; i < N; i++) { const z = 1.97 - 3.96*i/(N-1), r = r1Row(z), pt = [[r[1]*.8, r[2]], [r[1], r[2]], [r[3], r[4]], [r[5], r[6]], [r[7], r[8]], [r[9], r[10]], [0, r[11]]], half = []; for (let k = 0; k <= H; k++) { const u = k/H*6, j = Math.min(5, Math.floor(u)), t = u - j, g = q => q > 6 ? [-pt[5][0], pt[5][1]] : pt[Math.max(0, q)]; half.push([cat(g(j-1)[0], g(j)[0], g(j+1)[0], g(j+2)[0], t), cat(g(j-1)[1], g(j)[1], g(j+1)[1], g(j+2)[1], t)]); } row.push(half); for (let k = 0; k <= 2*H; k++) { const m = k <= H, q = half[m ? k : 2*H - k]; P.push(m ? q[0] : -q[0], q[1], z); } }
  const M = 2*H + 1; for (let i = 0; i < N-1; i++) for (let k = 0; k < M; k++) { const a = i*M + k, b = i*M + (k+1)%M, c = a + M, d = b + M; I.push(a, c, b, b, c, d); }
  for (const [i, f] of [[0, 1], [N-1, -1]]) { const c = P.length/3, z = 1.97 - 3.96*i/(N-1); P.push(0, i ? .52 : .40, z + f*.02); const s = P.length/3; for (let k = 0; k < M; k++) P.push(P[(i*M+k)*3], P[(i*M+k)*3+1], z); for (let k = 0; k < M; k++) f > 0 ? I.push(c, s + k, s + (k+1)%M) : I.push(c, s + (k+1)%M, s + k); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setIndex(I); G.computeVertexNormals(); return G;
}
const V3 = p => new THREE.Vector3(...p);
function limb(a, b, r, c, r2 = r) { const A = V3(a), B = V3(b), d = B.clone().sub(A), len = d.length(), m = new THREE.Matrix4().compose(A.add(B).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(Y_UP, d.normalize()), ONE); return [new THREE.CylinderGeometry(r2, r, len, 14), m, c]; }
function ball(p, r, c, s = [1, 1, 1]) { return [new THREE.SphereGeometry(r, 18, 14), new THREE.Matrix4().compose(V3(p), new THREE.Quaternion(), V3(s)), c]; }
const FW1 = 1.2, RW1 = -1.15;
function r1Geometry() {
  if (r1Geo) return r1Geo;
  const SUIT = 0xe9ebee, GREY = 0x8f959d, TRIM = 0x17181b, TAN = 0x1f2024, CH = 0xc9ced6, bx = CAR.box, mt = CAR.mat4, disc = (r, x, y, z, c, ry = 0, sx = 1, sy = 1) => [new THREE.CylinderGeometry(r, r, .03, 24).rotateX(Math.PI/2), mt(x, y, z, 0, ry, 0, sx, sy, 1), c];
  const L = []; // tub, seats, dash, wheel houses, trim
  L.push(bx(0, .24, -.05, 1.24, .05, 1.16, TRIM), bx(0, .50, -.64, 1.26, .56, .06, TRIM), bx(0, .48, .50, 1.26, .50, .06, TRIM), bx(.62, .48, -.05, .05, .52, 1.14, TRIM), bx(-.62, .48, -.05, .05, .52, 1.14, TRIM), bx(0, .36, -.1, .20, .20, .95, 0x26282d));
  for (const s of [1, -1]) { L.push(bx(s*.36, .36, -.12, .44, .12, .50, TAN), bx(s*.36, .62, -.48, .44, .56, .11, TAN, -.22), bx(s*.36, .93, -.57, .26, .15, .09, TAN, -.22), bx(s*.52, .63, -.44, .07, .46, .16, 0x2a2c31, -.22), bx(s*.20, .63, -.44, .07, .46, .16, 0x2a2c31, -.22));
    for (const z of [FW1, RW1]) L.push([new THREE.CylinderGeometry(.372, .372, .32, 26, 1, true, -.25, Math.PI + .5).rotateZ(Math.PI/2), mt(s*.71, .325, z), 0x0a0a0c], [new THREE.CircleGeometry(.372, 26, -.25, Math.PI + .5).rotateY(s*Math.PI/2), mt(s*.56, .325, z), 0x0a0a0c]);
    // mirrors, side intakes, sills, headrest fairings
    L.push(limb([s*.78, .75, .36], [s*.90, .84, .33], .018, TRIM), ball([s*.95, .87, .32], .075, 0xb30c18, [1.15, .72, .62]), [new THREE.CylinderGeometry(.052, .052, .01, 18).rotateX(Math.PI/2), mt(s*.95, .87, .272), 0xaebccb], bx(s*.875, .60, -.60, .03, .20, .20, 0x060607, .25), bx(s*.815, .18, .02, .05, .07, 1.5, TRIM)); }
  L.push(bx(0, .74, .42, 1.22, .10, .22, 0x202227, .15), limb([.33, .66, .40], [.33, .78, .20], .022, TRIM), [new THREE.TorusGeometry(.165, .016, 8, 30), new THREE.Matrix4().compose(V3([.33, .80, .18]), new THREE.Quaternion().setFromEuler(new THREE.Euler(.42, 0, 0)), ONE), TRIM], bx(.33, .80, .18, .29, .025, .02, 0x3a3d43, .42));
  // windscreen frame and roll hoop
  const wa = [.62, .80, .50], wb = [.53, 1.10, .06]; for (const s of [1, -1]) L.push(limb([s*wa[0], wa[1], wa[2]], [s*wb[0], wb[1], wb[2]], .022, TRIM), limb([s*.55, .80, -.62], [s*.47, 1.09, -.64], .028, TRIM)); L.push(limb([-wb[0], wb[1], wb[2]], [wb[0], wb[1], wb[2]], .021, TRIM), limb([-.47, 1.09, -.64], [.47, 1.09, -.64], .028, TRIM));
  // nose mouth, front lip, rear panel and diffuser
  L.push(bx(0, .34, 1.945, .74, .115, .10, 0x070708), bx(0, .185, 1.80, 1.16, .03, .22, TRIM), bx(0, .43, -1.985, 1.02, .16, .05, 0x101114), bx(0, .27, -1.90, 1.24, .10, .18, 0x0c0d0f), bx(0, .435, -2.016, .42, .11, .012, 0xe9ebee)); for (const x of [-.36, -.18, 0, .18, .36]) L.push(bx(x, .25, -1.95, .015, .12, .14, 0x26282d));
  for (const s of [1, -1]) L.push(disc(.082, s*.56, .60, -1.985, 0x0b0b0d), disc(.066, s*.385, .625, -1.99, 0x0b0b0d));
  // astronaut: left hand on the wheel, the other arm on the door
  const D = L, X = .36; D.push(limb([X, .42, -.32], [X, .82, -.44], .155, SUIT, .185), ball([X, .84, -.44], .185, SUIT, [1.12, .72, .85]), ball([X, .42, -.30], .17, SUIT, [1.1, .8, 1.1]), limb([X, .92, -.45], [X, .97, -.46], .105, GREY), ball([X, 1.10, -.45], .158, SUIT), bx(X, .74, -.255, .16, .11, .05, GREY, -.2));
  for (const s of [1, -1]) D.push(limb([X+s*.09, .42, -.22], [X+s*.10, .52, .14], .088, SUIT, .076), ball([X+s*.10, .52, .14], .08, SUIT), limb([X+s*.10, .52, .14], [X+s*.09, .32, .40], .072, SUIT, .06));
  D.push(ball([X-.20, .86, -.42], .088, SUIT), limb([X-.20, .86, -.42], [X-.21, .66, -.16], .072, SUIT, .058), ball([X-.21, .66, -.16], .06, SUIT), limb([X-.21, .66, -.16], [X-.13, .83, .13], .056, SUIT, .046), ball([X-.13, .84, .15], .055, GREY), ball([X+.20, .86, -.42], .088, SUIT), limb([X+.20, .86, -.42], [X+.40, .87, -.18], .072, SUIT, .058), ball([X+.40, .87, -.18], .06, SUIT), limb([X+.40, .87, -.18], [X+.43, .83, .10], .056, SUIT, .046), ball([X+.43, .82, .14], .055, GREY));
  const wind = new THREE.BufferGeometry(), wp = [], wi = [], n = 10; for (let i = 0; i <= n; i++) { const u = i/n*2 - 1, c = 1 - u*u; wp.push(u*wa[0], wa[1] + .012, wa[2] + c*.10, u*wb[0], wb[1], wb[2] + c*.07); if (i) { const v = i*2; wi.push(v-2, v, v-1, v-1, v, v+1); } } wind.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wind.setIndex(wi); wind.computeVertexNormals();
  const lamps = []; for (const s of [1, -1]) lamps.push([new THREE.SphereGeometry(1, 16, 10), mt(s*.585, .580, 1.60, -.30, s*.26, 0, .055, .040, .09), 0xfff3d8], [new THREE.SphereGeometry(1, 14, 8), mt(s*.65, .612, 1.42, -.30, s*.26, 0, .045, .030, .07), 0xfff3d8], disc(.070, s*.56, .60, -1.996, 0xff1a1e), disc(.054, s*.385, .625, -2.0, 0xff1a1e));
  const pods = []; for (const s of [1, -1]) pods.push([new THREE.SphereGeometry(1, 20, 12), mt(s*.625, .572, 1.52, -.30, s*.26, 0, .105, .062, .23), 0xffffff]);
  r1Geo = { shell: r1Loft(), body: CAR.merge(L), wheel: r1WheelGeometry(), lights: CAR.merge(lamps), glass: wind, pods: CAR.merge(pods), visor: new THREE.SphereGeometry(.150, 24, 16, Math.PI*.12, Math.PI*.76, Math.PI*.26, Math.PI*.44).translate(X, 1.10, -.435) };
  return r1Geo;
}
// Silver wheel on the x axis, seven twin spokes, tyre radius 0.325 m
function r1WheelGeometry() {
  const prof = [[.205,-.105],[.225,-.115],[.300,-.112],[.320,-.085],[.325,-.04],[.325,.04],[.320,.085],[.300,.112],[.225,.115],[.205,.105]].map(p => new THREE.Vector2(...p));
  const L = [[new THREE.LatheGeometry(prof, 36).rotateZ(-Math.PI/2), new THREE.Matrix4(), 0x141517], [new THREE.CylinderGeometry(.214, .214, .20, 30, 1, true).rotateZ(Math.PI/2).scale(-1, 1, 1), new THREE.Matrix4(), 0x5c6067], [new THREE.CylinderGeometry(.155, .155, .03, 26).rotateZ(Math.PI/2), new THREE.Matrix4(), 0x787d84]];
  for (const s of [1, -1]) { L.push([new THREE.TorusGeometry(.213, .011, 8, 36).rotateY(Math.PI/2), CAR.mat4(s*.106, 0, 0), 0xe2e5ea], [new THREE.CylinderGeometry(.040, .048, .03, 16).rotateZ(s*-Math.PI/2), CAR.mat4(s*.098, 0, 0), 0xe2e5ea]); for (let i = 0; i < 14; i++) { const a = (i >> 1)/7*Math.PI*2 + (i%2 ? .13 : -.13); L.push(CAR.box(s*.094, Math.cos(a)*.122, Math.sin(a)*.122, .022, .185, .020, 0xd3d7dd, a)); } }
  return CAR.merge(L);
}
let r1Mats = null;
function r1Materials() {
  if (r1Mats) return r1Mats;
  const c = cv(256, 128), x = c.getContext('2d'); x.fillStyle = '#04060a'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#ffffff'; x.font = '700 42px Arial, sans-serif'; x.textAlign = 'center'; x.fillText("DON'T", 128, 56); x.fillText('PANIC!', 128, 104);
  // Paint: wheel arches and the cockpit are cut out per pixel, door and lid gaps are drawn in
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x8e0712, roughness: .32, metalness: .25, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1.1 });
  paint.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL; float gap(float d){ float w = max(fwidth(d), .004); return 1. - smoothstep(w*.4, w*1.3, abs(d)); }')
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ vec3 p = vL; float ax = abs(p.x), fw = length(p.yz - vec2(.325, ${FW1.toFixed(2)})), rw = length(p.yz - vec2(.325, ${RW1.toFixed(2)})); if (ax > .5 && min(fw, rw) < .372) discard;
      vec2 q = vec2(ax/.60, (p.z + .06)/.56); if (p.y > .60 && pow(q.x, 5.) + pow(abs(q.y), 5.) < 1.) discard;
      float g = 0.; if (ax > .55 && p.y < .80 && p.y > .24) g = max(gap(p.z - .47 + (p.y-.5)*.08), gap(p.z + .53 + (p.y-.5)*.16)); if (ax > .6 && p.z < .47 && p.z > -.53) g = max(g, gap(p.y - .24));
      if (p.y > .56 && p.z > .62) g = max(g, max(gap(ax - .50 + (1.5-p.z)*.02)*step(p.z, 1.62), gap(p.z - 1.62)*step(ax, .5))); if (p.y > .70 && p.z < -.72) g = max(g, max(gap(ax - .60)*step(-1.86, p.z), gap(p.z + 1.86)*step(ax, .6)));
      if (p.z < -.95 && p.z > -1.5 && ax < .36 && p.y > .7) g = max(g, step(.5, fract(p.z*14.))*.85); diffuseColor.rgb *= 1. - .93*g; diffuseColor.rgb *= smoothstep(.10, .34, p.y)*.45 + .55; }`); };
  r1Mats = { paint, car: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .1, side: THREE.DoubleSide }), wheel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .45 }), lit: new THREE.MeshBasicMaterial({ vertexColors: true }), screen: new THREE.MeshBasicMaterial({ map: ctex(c) }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fb4c4, transparent: true, opacity: .20, roughness: .04, metalness: .6, side: THREE.DoubleSide, depthWrite: false }), pod: new THREE.MeshStandardMaterial({ color: 0x9aa7b3, transparent: true, opacity: .34, roughness: .05, metalness: .7, depthWrite: false }), visor: new THREE.MeshStandardMaterial({ color: 0x0a0c12, roughness: .06, metalness: .9, envMapIntensity: 1.6 }) };
  return r1Mats;
}
function makeR1() {
  const k = r1Geometry(), m = r1Materials(), g = new THREE.Group(), wheels = [];
  g.add(new THREE.Mesh(k.shell, m.paint), new THREE.Mesh(k.body, m.car), new THREE.Mesh(k.lights, m.lit), new THREE.Mesh(k.visor, m.visor), new THREE.Mesh(k.pods, m.pod), new THREE.Mesh(k.glass, m.glass)); for (const o of g.children) o.castShadow = o.material !== m.glass && o.material !== m.pod;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(.19, .10), m.screen); scr.position.set(0, .72, .30); scr.rotation.set(.35, Math.PI, 0, 'YXZ'); g.add(scr);
  for (const [x, z] of [[.755, FW1], [-.755, FW1], [.775, RW1], [-.775, RW1]]) { const st = new THREE.Group(), sp = new THREE.Group(), w = new THREE.Mesh(k.wheel, m.wheel); w.castShadow = true; st.position.set(x, .325, z); sp.add(w); st.add(sp); g.add(st); wheels.push({ st, sp, r: .325 }); }
  g.userData.wheels = wheels; return g;
}

/* ---------- orbit jobs: the deck, the hangar, the big ring, the Roadster tow, ducks, a rock that breaks ---------- */
const DUCKN = 10, SHN = 24, DECK_Y = 12.3, DECK = { x: 14, z: 36, r: 12.5 }, HG = { x: 9.5, y0: -2.5, y1: 9, z0: -69, z1: -43 };
const EU = new THREE.Euler(), QC = new THREE.Quaternion(), VC = new THREE.Vector3();
const TK = { docked: false, cable: false, stow: false, ducks: 0, passes: 0, hangars: 0, hin: 0, endSide: 0, dzp: 0, pick: -1 };
const SH = { p: new Float64Array(SHN*3), v: new Float64Array(SHN*3), t: new Float64Array(SHN) }, ST = [0, 0, 0], ZERO = new THREE.Vector3();
const QN = new THREE.Quaternion(), VS = new THREE.Vector3(), VQ = new THREE.Vector3(), TM = new THREE.Matrix4(), NV = [0, 1, 2, 3].map(() => new THREE.Vector3());
let NAV = null;
const NAV_CSS = '<style>#spnav .on{color:#ff4a50}#spnav i{display:inline-block;width:0;height:0;margin-left:6px;vertical-align:middle;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:9px solid #e0242c}</style>';
// Station frame from the props frame flyStep works in (the station's own offset and turn), and back
function toSt(x, y, z) { const s = O.station, t = s.position, c = Math.cos(s.rotation.y), k = Math.sin(s.rotation.y), dx = x - t.x, dz = z - t.z; ST[0] = dx*c - dz*k; ST[1] = y - t.y; ST[2] = dx*k + dz*c; return ST; }
function toProps(x, y, z, out) { const s = O.station, t = s.position, c = Math.cos(s.rotation.y), k = Math.sin(s.rotation.y); return out.set(x*c + z*k + t.x, y + t.y, -x*k + z*c + t.z); }
// Sets one instance without allocating
function inst(im, i, x, y, z, sc, ry) { QN.setFromAxisAngle(Y_UP, ry); VS.setScalar(sc); im.setMatrixAt(i, TM.compose(VQ.set(x, y, z), QN, VS)); }
function inBox(st) { return Math.abs(st[0]) < HG.x && st[1] > HG.y0 && st[1] < HG.y1 && st[2] > HG.z0 && st[2] < HG.z1; }
function breakRock(r) {
  r.gone = true; inst(O.rockMesh, r.i, 0, 0, 0, 0, 0); O.rockMesh.instanceMatrix.needsUpdate = true;
  let n = 0; for (let k = 0; k < SHN && n < 9; k++) { if (SH.t[k] > 0) continue; n++; const j = k*3;
    SH.p[j] = r.c.x + (rnd()-.5)*r.r; SH.p[j+1] = r.c.y + (rnd()-.5)*r.r; SH.p[j+2] = r.c.z + (rnd()-.5)*r.r;
    SH.v[j] = (rnd()-.5)*12; SH.v[j+1] = (rnd()-.5)*12; SH.v[j+2] = (rnd()-.5)*12; SH.t[k] = 6 + rnd()*5; }
  AUDIO.hit(6); g.say('Rock broken', 'Hit too fast, it split', 2);
}
function dock(p, v, f) {
  TK.docked = true; v[0] = v[1] = v[2] = 0; f.set = 0; p[1] = O.E.y + DECK_Y + O.station.position.y + .25;
  g.me.tank = 1; g.say('Docked', 'Gas refilled. W to undock', 3); AUDIO.beep(660, .3, .08, 'sine');
  if (MOD.by.missions && MOD.by.missions.event) MOD.by.missions.event('dock');
}
// Runs once per flight step, after the ship has moved. lx, ly, lz: ship in props frame
function orbitTasks(dt, p, v, f, lx, ly, lz, thr, lift) {
  const E = O.E, st = toSt(lx, ly, lz), sx = st[0], sy = st[1], sz = st[2];
  f.lx = lx; f.ly = ly; f.lz = lz;
  if (TK.docked) { if (thr || lift) { TK.docked = false; v[1] = 2; } else { v[0] = v[1] = v[2] = 0; f.set = 0; } }
  else if (Math.abs(sx) < DECK.x && Math.abs(sz - DECK.z) < DECK.r && sy > DECK_Y - .8 && sy < DECK_Y + 1.2 && v[1] < 0) {
    if (Math.hypot(v[0], v[1], v[2]) < 3.5) dock(p, v, f);
    else { p[1] = E.y + DECK_Y + O.station.position.y + 1.2; v[1] = .35*-v[1] + .3; g.say('Too fast', 'Slow down before the deck', 1.4); }
  }
  // Hangar: count flying in one end and out the other
  if (inBox(st)) TK.hin = 1;
  if (sz > HG.z1) { if (TK.hin && TK.endSide < 0) { TK.hangars++; g.say('Through the hangar', '', 2); } TK.endSide = 1; TK.hin = 0; }
  else if (sz < HG.z0) { if (TK.hin && TK.endSide > 0) { TK.hangars++; g.say('Through the hangar', '', 2); } TK.endSide = -1; TK.hin = 0; }
  // Big ring: each pass through its hole counts, three passes is a slalom
  const dz = sz + 38, rad = Math.hypot(sx, sy);
  if (Math.abs(dz) > 30) TK.armed = true; // fly clear of the ring before the next pass counts
  if (TK.armed && TK.dzp !== 0 && Math.sign(dz) !== Math.sign(TK.dzp) && rad < 23.5) {
    TK.armed = false; TK.passes++; AUDIO.beep(1320, .12, .07, 'sine');
    g.say(TK.passes >= 3 ? 'Slalom done' : 'Ring pass', TK.passes + ' of 3', 1.2);
  }
  TK.dzp = dz;
  // Ducks
  for (let i = 0; i < DUCKN; i++) { if (O.duckGot[i]) continue; const P = O.duckP[i], dx = lx - P.x, dy = ly - P.y, dq = lz - P.z;
    if (dx*dx + dy*dy + dq*dq < 16) { O.duckGot[i] = 1; TK.ducks++; inst(O.duckIM, i, 0, 0, 0, 0, 0); O.duckIM.instanceMatrix.needsUpdate = true;
      AUDIO.beep(880, .12, .1, 'triangle'); g.say('Duck ' + TK.ducks + ' of ' + DUCKN, TK.ducks === DUCKN ? 'All ducks. Quack' : '', 1.1); } }
  // The tow cable: a spring from the ship to the Roadster, which pulls back a little on the ship
  const D = O.drift.position, dv = O.dv;
  if (TK.cable) {
    const th = O.g.rotation.y, ct = Math.cos(th), sn = Math.sin(th), fx = FW[0]*ct - FW[2]*sn, fz = FW[0]*sn + FW[2]*ct; // the nose direction in the props' own frame
    const tx = lx - fx*3.5, ty = ly - FW[1]*3.5, tz = lz - fz*3.5;
    dv.x += ((tx - D.x)*1.6 - dv.x*1.4)*dt; dv.y += ((ty - D.y)*1.6 - dv.y*1.4)*dt; dv.z += ((tz - D.z)*1.6 - dv.z*1.4)*dt;
    D.x += dv.x*dt; D.y += dv.y*dt; D.z += dv.z*dt; v[0] -= (dv.x*ct + dv.z*sn)*.25*dt; v[1] -= dv.y*.25*dt; v[2] -= (dv.z*ct - dv.x*sn)*.25*dt;
  }
  if (!TK.stow && inBox(toSt(D.x, D.y, D.z))) { TK.stow = true; TK.cable = false; dv.set(0, 0, 0); g.say('Roadster stowed', 'In the hangar', 3); }
}
function cableToggle() {
  if (TK.stow) return; const D = O.drift.position, f = FL;
  if (!TK.cable && Math.hypot(f.lx - D.x, f.ly - D.y, f.lz - D.z) > 9) { g.say('Too far', 'Get within 9 m of the Roadster', 1.6); return; }
  TK.cable = !TK.cable; g.say(TK.cable ? 'Cable on' : 'Cable off', TK.cable ? 'Tow it into the hangar' : '', 1.6);
}
// Ducks bob, shards fly and fall away
function animTasks(dt) {
  for (let i = 0; i < DUCKN; i++) { if (O.duckGot[i]) continue; const P = O.duckP[i]; inst(O.duckIM, i, P.x, P.y + Math.sin(animT*1.3 + i)*.6, P.z, 1.4, animT*.4 + i); }
  O.duckIM.instanceMatrix.needsUpdate = true;
  let any = false;
  for (let k = 0; k < SHN; k++) { if (SH.t[k] <= 0) continue; any = true; const j = k*3; SH.t[k] -= dt;
    if (SH.t[k] <= 0) { inst(O.shardIM, k, 0, 0, 0, 0, 0); continue; }
    SH.p[j] += SH.v[j]*dt; SH.p[j+1] += SH.v[j+1]*dt; SH.p[j+2] += SH.v[j+2]*dt; inst(O.shardIM, k, SH.p[j], SH.p[j+1], SH.p[j+2], .7, animT + k); }
  if (any) O.shardIM.instanceMatrix.needsUpdate = true;
}
// Nav list in the corner: four targets, distance to each; key 1 to 4 picks one, otherwise the nearest is shown
function navStep() {
  if (!NAV || !FL || phase !== 'orbit') return;
  const f = FL, names = ['Deck', 'Big ring', 'Duck', 'Roadster'];
  toProps(0, DECK_Y + 1.5, DECK.z, NV[0]); toProps(0, 0, -38, NV[1]);
  let bd = 1e18, bi = -1; for (let i = 0; i < DUCKN; i++) { if (O.duckGot[i]) continue; const P = O.duckP[i], d = Math.hypot(P.x - f.lx, P.y - f.ly, P.z - f.lz); if (d < bd) { bd = d; bi = i; } }
  if (bi >= 0) NV[2].copy(O.duckP[bi]); else NV[2].set(1e6, 1e6, 1e6);
  NV[3].copy(O.drift.position);
  const d = NV.map(q => Math.hypot(q.x - f.lx, q.y - f.ly, q.z - f.lz)); let near = 0; for (let i = 1; i < 4; i++) if (d[i] < d[near]) near = i;
  const sel = TK.pick >= 0 ? TK.pick : near, sn = Math.sin(f.yaw), cs = Math.cos(f.yaw);
  let h = ''; for (let i = 0; i < 4; i++) {
    const q = NV[i], dx = q.x - f.lx, dz = q.z - f.lz, fwd = dx*sn + dz*cs, rt = dx*cs - dz*sn, a = Math.atan2(rt, fwd)*180/Math.PI;
    const txt = i === 0 && TK.docked ? 'Docked' : d[i] > 1e5 ? 'none' : d[i] < 1000 ? Math.round(d[i]) + ' m' : (d[i]/1000).toFixed(1) + ' km';
    h += `<div class="${i === sel ? 'on' : ''}">${i + 1} ${names[i]} <b>${txt}</b>${i === sel && d[i] < 1e5 ? `<i style="transform:rotate(${a.toFixed(0)}deg)"></i>` : ''}</div>`;
  }
  NAV.innerHTML = NAV_CSS + h;
}

/* ---------- orbit scene ---------- */
function buildOrbit() {
  const grp = new THREE.Group(), E = new THREE.Vector3(); grp.visible = false;
  const hull = mat('hull', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .5 }));
  const lit = mat('lit', () => new THREE.MeshBasicMaterial({ vertexColors: true }));
  const B = (w, h, d, x, y, z, c, rx = 0, ry = 0, rz = 0) => CAR.box(x, y, z, w, h, d, c, rx, ry, rz);
  // Station: truss, white modules with bands and lit windows, gold solar wings, radiators, landing deck, hangar
  const parts = [], litParts = [], cyl = (r, l, x, y, z, c, ax = 'z', r2 = r) => { const G = new THREE.CylinderGeometry(r2, r, l, 26); ax === 'z' ? G.rotateX(Math.PI/2) : ax === 'x' ? G.rotateZ(Math.PI/2) : 0; return [G, CAR.mat4(x, y, z), c]; };
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) parts.push(B(.22, .22, 76, x, y, 0, 0xaab1bb)); for (let i = 0; i < 26; i++) { const z = -37 + i*2.95; parts.push(B(2.2, .12, .12, 0, 1, z, 0x8a929d), B(2.2, .12, .12, 0, -1, z, 0x8a929d), B(.12, 2.9, .12, 1, 0, z, 0x8a929d, i%2 ? .8 : -.8), B(.12, 2.9, .12, -1, 0, z, 0x8a929d, i%2 ? -.8 : .8)); }
  for (const [y, z, l] of [[-5, -20, 15], [-5, -2, 17], [5, 8, 15], [-5, 17, 13]]) { parts.push(cyl(3.2, l, 0, y, z, 0xe8eaee), cyl(3.2, 1.4, 0, y, z + l/2 + .7, 0xb9bfc8, 'z', 2.1), cyl(2.1, 1.4, 0, y, z - l/2 - .7, 0xb9bfc8, 'z', 3.2), cyl(1.2, 3, 0, y*.6, z, 0x9aa2ad, 'y')); for (const k of [-.36, -.12, .12, .36]) parts.push(cyl(3.26, .32, 0, y, z + k*l, 0x9299a3)); parts.push(cyl(3.24, .9, 0, y, z, 0xc22030)); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) litParts.push(B(.12, .7, .9, s*3.17, y + .5, z - l*.3 + i*l*.15, 0xffdf9e)); }
  for (const s of [-1, 1]) { for (const z of [-30, 30]) { parts.push(cyl(.22, 40, s*21, 0, z, 0xcdd2d9, 'x')); for (const k of [-1, 1]) for (let i = 0; i < 9; i++) { parts.push(B(3.7, .07, 6.6, s*(5 + i*4), 0, z + k*4.2, i%2 ? 0x17307a : 0x1b3a8e)); parts.push(B(.09, .10, 6.6, s*(3.05 + i*4), .02, z + k*4.2, 0xc99a3f)); if (i < 3) parts.push(B(35, .10, .08, s*21, .03, z + k*(2.2 + i*2), 0xc99a3f)); } } for (let i = 0; i < 4; i++) parts.push(B(6, 5.5, .1, s*5.4, 5.4, -12 + i*2.6 - 14, 0xf1f3f5)); }
  parts.push(B(30, .6, 26, 0, 12, 36, 0x565c66), B(3, 9, 3, 0, 7, 36, 0x9aa2ad), B(20, .5, 26, 0, -3, -56, 0x737a85), B(20, .5, 26, 0, 9.5, -56, 0xd3d8de), B(.5, 12.5, 26, -10, 3.2, -56, 0xd3d8de), B(.5, 12.5, 26, 10, 3.2, -56, 0xd3d8de)); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) litParts.push(B(.9, .12, .9, s*13.6, 12.35, 25 + i*5.5, 0x55e0ff), B(.2, .2, 4, s*9.6, 9, -66 + i*5, 0xfff4d6)); litParts.push(B(12, .05, .9, 0, 12.34, 36, 0xffd23a), B(.9, .05, 12, 0, 12.34, 36, 0xffd23a), B(.7, .7, .7, 0, 2, 38.4, 0xff4050), B(.7, .7, .7, 0, 2, -38.4, 0x66ffcc), B(20.4, .3, .3, 0, 9.8, -69, 0xff3040), B(20.4, .3, .3, 0, -3, -69, 0xff3040));
  const station = new THREE.Group(); station.position.set(-62, -2, 60); station.rotation.y = .75; station.add(new THREE.Mesh(CAR.merge(parts), hull), new THREE.Mesh(CAR.merge(litParts), lit));
  // Slow ring, spun by the frame hook
  const ringParts = [[new THREE.TorusGeometry(26, 2.1, 14, 72), new THREE.Matrix4(), 0xe4e7eb], [new THREE.TorusGeometry(26, 2.18, 6, 72).scale(1, 1, .28), new THREE.Matrix4(), 0xb71c2a]];
  for (let i = 0; i < 4; i++) ringParts.push(B(52, .5, .5, 0, 0, 0, 0xaab3be, 0, 0, i*Math.PI/4)); const wins = []; for (let i = 0; i < 48; i++) { const a = i/48*Math.PI*2; wins.push(B(.9, .7, .1, Math.cos(a)*26, Math.sin(a)*26, 2.1, 0xffdf9e, 0, 0, a), B(.9, .7, .1, Math.cos(a)*26, Math.sin(a)*26, -2.1, 0xffdf9e, 0, 0, a)); }
  const ring = new THREE.Mesh(CAR.merge(ringParts), hull); ring.add(new THREE.Mesh(CAR.merge(wins), lit)); ring.position.z = -38; station.add(ring); O = { station, ring };
  grp.add(station);
  // Ring course: eight glowing rings around the entry point
  O.ringP = []; O.ringD = [];
  for (let i = 0; i < RINGS; i++) { const a = i/RINGS*Math.PI*2; O.ringP.push(new THREE.Vector3(160*Math.cos(a), 18*Math.sin(a*2), 160*Math.sin(a) - 40)); }
  for (let i = 0; i < RINGS; i++) O.ringD.push(O.ringP[(i + 1)%RINGS].clone().sub(O.ringP[i]).normalize());
  const rp = [];
  for (let i = 0; i < RINGS; i++) rp.push([new THREE.TorusGeometry(9, .45, 10, 48), new THREE.Matrix4().compose(O.ringP[i], QI.setFromUnitVectors(Z_AX, O.ringD[i]), ONE), i ? 0xbff4ff : 0xffffff]);
  grp.add(new THREE.Mesh(CAR.merge(rp), lit));
  // Moon, far enough to fly to
  O.moonP = new THREE.Vector3(1700, 300, -2600);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(420, 64, 48), new THREE.ShaderMaterial({ uniforms: { sun: { value: SUN } }, vertexShader: 'varying vec3 n, w; void main(){ n = normal; w = mat3(modelMatrix)*normal; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: NOISE + `uniform vec3 sun; varying vec3 n, w; float cr(vec3 p){ vec3 i = floor(p); float h = 0.; for (int a = -1; a < 2; a++) for (int b = -1; b < 2; b++) for (int c = -1; c < 2; c++) { vec3 k = i + vec3(a,b,c); float r = .16 + .34*h3(k + 5.); vec3 o = k + .3 + .4*vec3(h3(k), h3(k + 9.), h3(k + 17.)); float d = length(p - o)/r; h += (smoothstep(.55, 1., d)*(1. - smoothstep(1., 1.5, d))*.5 - (1. - smoothstep(.5, 1., d))*.7)*r; } return h; } float H(vec3 p){ return cr(p*3.)*.34 + cr(p*8.)*.12 + cr(p*21.)*.045 + fb(p*9., 4)*.05; }
void main(){ vec3 p = normalize(n), N = normalize(w); float e = .006, h = H(p); vec3 g = vec3(H(p + vec3(e,0,0)), H(p + vec3(0,e,0)), H(p + vec3(0,0,e))) - h; g /= e; g -= p*dot(g, p); float l = max(0., dot(normalize(N - (mat3(1.)*g)*.55), sun)); float m = smoothstep(.42, .62, fb(p*2.2 + 3., 4)); vec3 c = mix(vec3(.56,.55,.53), vec3(.26,.26,.28), m)*(.85 + h*1.5); gl_FragColor = vec4(c*(l*1.5 + .015), 1.);\n#include <colorspace_fragment>\n}` })); moon.position.copy(O.moonP); grp.add(moon);
  // Asteroids, kept clear of the ring course, the station and the moon
  O.rocks = []; const rg = new THREE.IcosahedronGeometry(1, 6), rp2 = rg.attributes.position;
  const nz = (x, y, z) => Math.sin(x*2.1 + 1)*Math.cos(y*2.7 + z)*.20 + Math.sin(y*5.3 + x*3)*Math.sin(z*4.7)*.09 + Math.sin(x*11 + z*7)*Math.cos(y*12)*.035, pits = [...Array(9)].map(() => { const a = rnd()*6.28, u = rnd()*2 - 1, w = Math.sqrt(1 - u*u); return [Math.cos(a)*w, u, Math.sin(a)*w, .22 + rnd()*.34]; });
  for (let i = 0; i < rp2.count; i++) { const x = rp2.getX(i), y = rp2.getY(i), z = rp2.getZ(i); let k = 1 + nz(x, y, z); for (const p of pits) { const d = Math.hypot(x-p[0], y-p[1], z-p[2])/p[3]; if (d < 1.4) k += p[3]*(d < 1 ? -.34*(1 - d*d) : .09*(1.4 - d)); } rp2.setXYZ(i, x*k*1.15, y*k*.85, z*k); }
  { const P = rp2, m = new Map(), key = i => [P.getX(i), P.getY(i), P.getZ(i)].map(v => v.toFixed(4)).join(), nn = new Float32Array(P.count*3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); for (let i = 0; i < P.count; i += 3) { a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i+1).sub(a); c.fromBufferAttribute(P, i+2).sub(a); b.cross(c); for (let k = 0; k < 3; k++) { const q = key(i+k), v = m.get(q) || [0,0,0]; v[0] += b.x; v[1] += b.y; v[2] += b.z; m.set(q, v); } } for (let i = 0; i < P.count; i++) { const v = m.get(key(i)), l = Math.hypot(...v); nn.set(v.map(e => e/l), i*3); } rg.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); }
  let tries = 0;
  while (O.rocks.length < 70 && tries++ < 900) {
    const p = new THREE.Vector3((rnd()-.5)*900, (rnd()-.5)*240, (rnd()-.5)*900), r = 2 + rnd()*rnd()*14;
    if (p.length() < 45 || p.distanceTo(station.position) < 90 || p.distanceTo(O.moonP) < 520 || p.distanceTo(new THREE.Vector3(120, 26, -110)) < 40) continue;
    if (O.ringP.some(q => q.distanceTo(p) < 40)) continue;
    O.rocks.push({ c: p, r, i: O.rocks.length, brk: false, gone: false });
  }
  O.rockMesh = new THREE.InstancedMesh(rg, new THREE.MeshStandardMaterial({ color: 0x7a736b, roughness: 1 }), O.rocks.length);
  const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Vector3(), SC = new THREE.Vector3();
  O.rocks.forEach((r, i) => { q.setFromEuler(new THREE.Euler(rnd()*6, rnd()*6, rnd()*6)); M4.compose(r.c, q, SC.setScalar(r.r)); O.rockMesh.setMatrixAt(i, M4); });
  O.rockMesh.instanceMatrix.needsUpdate = true; grp.add(O.rockMesh);
  { const big = O.rocks.find(r => r.r > 5); if (big) big.brk = true; }
  // Satellite to nudge
  O.satP = new THREE.Vector3(120, 26, -110); O.satV = new THREE.Vector3();
  O.sat = new THREE.Mesh(CAR.merge([B(2.2, 2.2, 3, 0, 0, 0, 0xc9a24a), B(6, .06, 2.2, -4.2, 0, 0, 0x243a6e), B(6, .06, 2.2, 4.2, 0, 0, 0x243a6e), B(.2, .2, 3.8, 0, 0, 0, 0xcfd4dc)]), hull); grp.add(O.sat);
  // Roadster drifting with an astronaut at the wheel
  O.drift = makeR1(); O.drift.position.set(10, 1, 30); grp.add(O.drift); O.dv = new THREE.Vector3();
  // Rubber ducks (one instanced draw) and the shards of a broken rock (one more)
  O.duckP = []; O.duckGot = new Uint8Array(DUCKN);
  for (let i = 0; i < DUCKN; i++) O.duckP.push(new THREE.Vector3((rnd()-.5)*260, (rnd()-.5)*40, (rnd()-.5)*260));
  O.duckIM = new THREE.InstancedMesh(CAR.merge([[new THREE.SphereGeometry(1, 16, 12), CAR.mat4(0, 0, 0, 0, 0, 0, 1.2, .8, 1), 0xffd21a], [new THREE.SphereGeometry(.55, 14, 10), CAR.mat4(0, .85, .35), 0xffd21a], [new THREE.ConeGeometry(.16, .42, 10).rotateX(Math.PI/2), CAR.mat4(0, .72, .86), 0xff7a10]]), hull, DUCKN);
  for (let i = 0; i < DUCKN; i++) inst(O.duckIM, i, O.duckP[i].x, O.duckP[i].y, O.duckP[i].z, 1.4, i);
  O.duckIM.instanceMatrix.needsUpdate = true; grp.add(O.duckIM);
  O.shardIM = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x7a736b, roughness: 1 }), SHN);
  for (let k = 0; k < SHN; k++) inst(O.shardIM, k, 0, 0, 0, 0, 0);
  O.shardIM.instanceMatrix.needsUpdate = true; grp.add(O.shardIM);
  O.g = grp; O.E = E;
  // Re-entry glow: plasma on the shell and a tail of flame above the car
  const gl = new THREE.Group();
  const shellMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, t: { value: 0 } },
    vertexShader: 'varying vec3 n, v, l; void main(){ l = position; vec4 p = modelViewMatrix*vec4(position,1.); n = normalize(normalMatrix*normal); v = normalize(-p.xyz); gl_Position = projectionMatrix*p; }',
    // Soft on its outline and thin in the middle, so it reads as fire streaming past the car and not as a glass egg
    fragmentShader: NOISE + 'uniform float k, t; varying vec3 n, v, l; void main(){ float f = abs(dot(normalize(n), normalize(v))), soft = smoothstep(0., .55, f)*(1. - .82*smoothstep(.45, .95, f)); vec2 d = normalize(l.xy + 1e-4); float s = n3(vec3(d*7., l.z*1.6 + t*9.))*.6 + n3(vec3(d*19., l.z*2.6 + t*17.))*.4; s = smoothstep(.28, .85, s); float nose = smoothstep(-1., .9, l.z); vec3 c = mix(vec3(1.,.16,.02), vec3(1.,.66,.22), s*.7 + nose*.4); c = mix(c, vec3(.75,.45,1.), .22*(1. - nose)); float a = k*soft*(.22 + 1.15*s)*(.45 + .75*nose); gl_FragColor = vec4(c*a, a); }' });
  const tailMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float k; varying vec2 u; void main(){ float a = k*pow(u.y, 1.1)*(.75 + .25*sin(u.x*70.)); gl_FragColor = vec4(vec3(1., .5, .12)*a*1.6, a*1.6); }' });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), shellMat); shell.scale.set(2.2, 1.8, 3.6);
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(.6, 3.2, 26, 24, 1, true), tailMat); tail.position.set(0, 14, 0);
  gl.add(shell, tail); gl.visible = false; gl.userData.mats = [shellMat, tailMat]; GL = gl;
  return O;
}

/* ---------- switches between sky, orbit and the world ---------- */
function attach() {
  const W = g.W.scene;
  if (SKY.g.parent !== W) W.add(SKY.g);
  if (O.g.parent !== W) W.add(O.g);
  if (GL.parent !== W) W.add(GL);
}
function detach() {
  for (const o of [SKY && SKY.g, O && O.g, GL]) if (o && o.parent) o.parent.remove(o);
  worldHid = false;
}
// Hides the ground and track while high up. Lights, cars and the effects stay. Each hidden object keeps its own
// visibility in userData, so the world's later tile updates still come back when we restore.
function setWorld(hide) {
  if (!g.W || (!hide && !worldHid)) return; worldHid = hide;
  const cars = g.G.cars.map(c => c.body), keep = o => o === SKY.g || o === O.g || o === GL || o.isLight || o === g.FX.puffs || o === g.FX.skid || (MOD.by.walk && o === MOD.by.walk.figure) || cars.some(b => b.root === o || b.blob === o);
  for (const o of g.W.scene.children) {
    if (keep(o)) continue;
    if (hide) { if (o.userData.spVis === undefined) o.userData.spVis = o.visible; o.visible = false; }
    else if (o.userData.spVis !== undefined) { o.visible = o.userData.spVis; delete o.userData.spVis; }
  }
}
function applySky(h) {
  const W = g.W, cam = g.cam, on = h > SKY_A;
  if (!SKY || !W) return;
  if (on) {
    attach(); cardFor(g.G.track, g.T); SKY.g.visible = true;
    const k = smooth(SKY_A, SKY_B, h), fade = smooth(SKY_A, SKY_A + 6e3, h);
    const u = SKY.u, vis = (h + 4.6e5*smooth(5e4, ORBIT_H, h))/RP, py = 1 + vis; u.oc.value.set(0, py, 0); u.c.value = vis*(2 + vis); u.a.value = fade; u.k.value = k; u.alt.value = h/1000; u.t.value = animT; SKY.dome.position.copy(cam.position);
    SKY.card.visible = h < 45e3; SKY.card.material.opacity = (1 - smooth(16e3, 45e3, h))*fade;
    setWorld(true);
    W.scene.background = k > 0 ? skyCol.copy(worldBase && worldBase.bg && worldBase.bg.isColor ? worldBase.bg : DAYSKY).lerp(BLACK, k) : worldBase && worldBase.bg;
    const f = worldBase && worldBase.fog; if (f) { if (f.isFog) { f.near = k > 0 ? 1e9 : worldBase.near; f.far = k > 0 ? 2e9 : worldBase.far; } else f.density = k > 0 ? 0 : worldBase.density; }
    const far = SPACE_FAR; const near = document.body.classList.contains('cock') ? .06 : .4; if (cam.near !== near || cam.far !== far) { cam.near = near; cam.far = far; cam.updateProjectionMatrix(); }
  } else if (SKY.g.visible) {
    SKY.g.visible = false; setWorld(false);
    W.scene.background = worldBase && worldBase.bg; const f = worldBase && worldBase.fog; if (f) { if (f.isFog) { f.near = worldBase.near; f.far = worldBase.far; } else f.density = worldBase.density; }
    cam.near = document.body.classList.contains('cock') ? .06 : .4; cam.far = W.far || 9000; cam.updateProjectionMatrix();
  }
}
function loadTrack(id) { g.cfg.track = id; g.save(); g.show(); }
function fade() {
  const ov = document.getElementById('spfade'); if (!ov) return;
  ov.style.transition = 'opacity .16s'; ov.style.opacity = '1'; setTimeout(() => { ov.style.transition = 'opacity .42s'; ov.style.opacity = '0'; }, 170);
}
function enterOrbit() {
  Object.assign(TK, { docked: false, cable: false, hin: 0, endSide: 0, dzp: 0, armed: true }); // nothing left over from the last visit
  const me = g.me; phase = 'orbit';
  LEFT = { track: g.G.track, x: me.x, z: me.z, yaw: me.yaw };
  // The props turn to the heading the car entered with, so the station and the Moon start ahead
  O.E.set(me.x, ORBIT_H, me.z); O.g.position.copy(O.E); O.g.rotation.y = me.yaw;
  const f = fwd(me.yaw, 0), wx = Math.sin(me.yaw)*me.vx + Math.cos(me.yaw)*me.vy, wz = Math.cos(me.yaw)*me.vx - Math.sin(me.yaw)*me.vy;
  FL = { p: [me.x, ORBIT_H, me.z], v: [wx, me.vh || 0, wz], yaw: me.yaw, pitch: 0, roll: 0, wy: 0, wp: 0, set: Math.max(0, wx*f[0] + wz*f[2]), down: 0 };
  RC.i = 0; RC.t = 0; RC.on = false;
  attach(); fade(); g.say('In orbit', document.body.classList.contains('tch') ? 'The stick turns and tilts' : '1 to 4 pick a target, E is the tow cable, C the camera', 3.4);
  if (MOD.by.missions && MOD.by.missions.event) MOD.by.missions.event('orbit');
}
function resetFlight() {
  if (!FL) return;
  FL.p = [O.E.x, O.E.y, O.E.z]; FL.v = [0, 0, 0]; FL.set = 0; FL.yaw = 0; FL.pitch = 0; FL.roll = 0; FL.wy = 0; FL.wp = 0;
  RC.i = 0; RC.t = 0; RC.on = false; g.say('Back to the start', '', 1.2);
}
function startReentry() {
  const me = g.me; phase = 'reentry'; TK.docked = false; TK.cable = false; if (O.drift) O.dv.set(0, 0, 0);
  RE = { t: 0, y0: me.y, x0: me.x, z0: me.z, x1: LEFT.x, z1: LEFT.z, yaw: LEFT.yaw, track: LEFT.track, reload: g.G.track !== LEFT.track };
  g.say('Re-entry', 'Hold on. The map is below', 2.4);
}
function reentryStep(dt) {
  const me = g.me; RE.t += dt; const u = clamp(RE.t/RE_T, 0, 1), s = u*u*(3 - 2*u);
  const vy = -RE.y0*6*u*(1 - u)/RE_T, y = RE.y0*(1 - s);
  me.x = RE.x0 + (RE.x1 - RE.x0)*s; me.z = RE.z0 + (RE.z1 - RE.z0)*s; me.y = y; me.vh = vy; me.vx = -vy; me.vy = 0;
  me.pitch = -1.25*(1 - smooth(.85, 1, u)); me.roll = 0; me.yaw = RE.yaw; me.air = true; me.hgt = y;
  glowK = smooth(96e3, 72e3, y)*smooth(2.5e3, 14e3, y); // heat builds in the thin air and is gone before the map is close
  if (u < 1) return true;
  phase = null; glowK = 0;
  // Put the car on the road nearest the spot it left, the game's own onTrack sets height and heading
  Object.assign(me, { y: 0, vh: 0, vx: 0, air: false, pitch: 0, hgt: 0 }); g.onTrack(me, g.T.near(RE.x1, RE.z1, -1));
  g.say('Back on the map', '', 2); return false;
}

/* ---------- zero-g flight ---------- */
// Scalar maths only: this runs 240 times a second
function flyStep(dt, I) {
  const f = FL, E = O.E, rocks = O.rocks;
  const yawIn = I.steer || 0, pitchIn = I.ty || 0, away = !!(MOD.by.walk && MOD.by.walk.on), thr = away ? 0 : (I.thr ? 1 : 0) - (I.brk ? 1 : 0), lift = (I.hover ? 1 : 0) - (I.down ? 1 : 0), boost = I.boost ? 1 : 0;
  f.wy += clamp(yawIn*1.1 - f.wy, -4*dt, 4*dt); f.wp += clamp(pitchIn*.9 - f.wp, -4*dt, 4*dt);
  f.yaw += f.wy*dt; f.pitch = clamp(f.pitch + f.wp*dt, -1.45, 1.45); f.roll += (-f.wy*.35 - f.roll)*Math.min(1, dt*4);
  const cp = Math.cos(f.pitch); FW[0] = Math.sin(f.yaw)*cp; FW[1] = Math.sin(f.pitch); FW[2] = Math.cos(f.yaw)*cp;
  // Thrust sets a cruise speed that holds when released. Assist damps sideways and vertical drift.
  if (away) f.set = 0; // nobody inside: the car stops and waits
  const top = boost ? 150 : 60; f.set = clamp(f.set + thr*(boost ? 40 : 16)*dt, -25, top);
  const v = f.v, along = v[0]*FW[0] + v[1]*FW[1] + v[2]*FW[2];
  const ex = FW[0]*(f.set - along) - (v[0] - FW[0]*along), ey = FW[1]*(f.set - along) - (v[1] - FW[1]*along) + lift*8, ez = FW[2]*(f.set - along) - (v[2] - FW[2]*along);
  const n = Math.hypot(ex, ey, ez); if (n > 1e-6) { const a = Math.min(n*3, 22)*dt/n; v[0] += ex*a; v[1] += ey*a; v[2] += ez*a; }
  const p = f.p; p[0] += v[0]*dt; p[1] += v[1]*dt; p[2] += v[2]*dt;
  // Props are in their own frame, turned by the entry heading: convert the ship into it
  const th = O.g.rotation.y, ct = Math.cos(th), st = Math.sin(th), ddx = p[0] - E.x, ddz = p[2] - E.z;
  const lx = ddx*ct - ddz*st, ly = p[1] - E.y, lz = ddx*st + ddz*ct;
  // Satellite drifts, and the ship nudges it
  O.satP.addScaledVector(O.satV, dt); O.satV.multiplyScalar(Math.exp(-.2*dt));
  const sx = lx - O.satP.x, sy = ly - O.satP.y, sz = lz - O.satP.z, sl = Math.hypot(sx, sy, sz);
  if (sl < 7 && sl > 1e-3) { const ux = sx/sl, uy = sy/sl, uz = sz/sl, k = Math.min(1, dt*20); O.satV.x += ux*2.5*k; O.satV.y += uy*2.5*k; O.satV.z += uz*2.5*k; const wx = ux*ct + uz*st, wz = -ux*st + uz*ct; v[0] -= wx*.6*k; v[1] -= uy*.6*k; v[2] -= wz*.6*k; }
  // Asteroids bounce the ship off
  for (const r of rocks) {
    const dx = lx - r.c.x, dy = ly - r.c.y, dz = lz - r.c.z, L = Math.hypot(dx, dy, dz), R = r.r + 1.8;
    if (!r.gone && L < R && L > 1e-3) {
      const ux = dx/L, uy = dy/L, uz = dz/L, wx = ux*ct + uz*st, wz = -ux*st + uz*ct; // normal in world space
      p[0] += wx*(R - L); p[1] += uy*(R - L); p[2] += wz*(R - L);
      const vn = v[0]*wx + v[1]*uy + v[2]*wz; if (r.brk && -vn > 9) breakRock(r); if (vn < 0) { v[0] -= wx*vn*1.6; v[1] -= uy*vn*1.6; v[2] -= wz*vn*1.6; }
      if (animT - bumpT > 1) { bumpT = animT; g.say('Bump', 'Asteroid', .8); }
      break;
    }
  }
  orbitTasks(dt, p, v, f, lx, ly, lz, thr, lift);
  // The moon gate
  if (!pendingTrack && Math.hypot(lx - O.moonP.x, ly - O.moonP.y, lz - O.moonP.z) < 445) pendingTrack = 'moon';
  // Ring course: rings in order, the timer runs from the first one
  if (RC.on) RC.t += dt;
  const P = O.ringP[RC.i], D = O.ringD[RC.i], qx = lx - P.x, qy = ly - P.y, qz = lz - P.z, along2 = qx*D.x + qy*D.y + qz*D.z;
  const perp = Math.hypot(qx - D.x*along2, qy - D.y*along2, qz - D.z*along2);
  if (Math.abs(along2) < 3 && perp < 9.5) {
    if (RC.i === 0) { RC.on = true; RC.t = 0; }
    RC.i++; AUDIO.beep(1320, .12, .07, 'sine');
    if (RC.i === RINGS) {
      const t = RC.t, best = g.store.get('space.ring', null), nb = best === null || t < best;
      RC.on = false; RC.i = 0;
      if (nb) g.store.set('space.ring', t); RC.best = nb ? t : best;
      RC.lap = { t, n: (RC.lap ? RC.lap.n : 0) + 1 };
      g.say(g.fmt(t), nb ? (best === null ? 'First course time' : 'New best') : 'Best ' + g.fmt(best), 3);
    } else g.say('Ring ' + RC.i, '', .6);
  }
  // Nose down for a while: re-enter
  f.down = FW[1] < -.8 ? f.down + dt : 0;
  if (f.down > 1.2) { startReentry(); return; }
  // The car state the rest of the game reads
  const me = g.me;
  Object.assign(me, { x: p[0], y: p[1], z: p[2], yaw: f.yaw, pitch: f.pitch, roll: f.roll, vx: along, vy: 0, vh: v[1], air: true, hgt: p[1], fan: 0, delta: 0, wheel: 0, power: thr, liftN: lift*4e4, hovering: lift > 0 ? 1 : 0, boosting: thr > 0 && boost ? 1 : thr < 0 ? -1 : 0 });
}
function ringLine() {
  const best = RC.best !== null ? RC.best : g.store.get('space.ring', null);
  return `Ring ${RC.i + 1} of ${RINGS}, ${RC.on ? g.fmt(RC.t) : 'fly through ring 1 to start'}${best !== null ? ' &middot; best ' + g.fmt(best) : ''}`;
}

/* ---------- menu: car choice ---------- */
function ensureMenu() {
  const m = document.querySelector('#menu'), go = m && m.querySelector('#go'); if (!go || m.querySelector('[data-k="car"]')) return;
  const on = (g.cfg.car || 'new');
  const sec = document.createElement('section');
  sec.innerHTML = '<h2>Car</h2><div class="seg" data-k="car">' + [['new', 'Current car'], ['r1', 'Roadster R1']].map(([v, t]) => `<button data-v="${v}" class="${on === v ? 'on' : ''}" aria-pressed="${on === v}">${t}</button>`).join('') + '</div>';
  go.parentNode.insertBefore(sec, go);
}

/* ---------- plug-in ---------- */
function useR1(on) {
  const b = g.body; if (!b) return;
  if (on) {
    if (!swapped) {
      const r1 = makeR1(), vis = [];
      for (const o of b.shell.children) if (o !== b.spill) { vis.push([o, o.visible]); o.visible = false; }
      const orig = b.wheels.slice(); for (const w of orig) b.tilt.remove(w.st);
      b.wheels.splice(0, b.wheels.length, ...r1.userData.wheels); b.shell.add(r1); for (const w of r1.userData.wheels) b.tilt.add(w.st);
      swapped = { r1, vis, orig };
    }
  } else if (swapped) {
    const { r1, vis, orig } = swapped; for (const [o, v] of vis) o.visible = v;
    b.shell.remove(r1); for (const w of r1.userData.wheels) b.tilt.remove(w.st); b.wheels.splice(0, b.wheels.length, ...orig); for (const w of orig) b.tilt.add(w.st);
    swapped = null;
  }
  g.cfg.car = on ? 'r1' : 'new'; g.save();
}

const SP = {
  name: 'space',
  makeR1,
  useR1,
  pauseButtons: { spHome: [() => phase === 'orbit' ? 'Back to Earth' : '', () => { g.resume(); if (MOD.by.walk && MOD.by.walk.on) MOD.by.walk.recall(); SP.leave(); }, true] },
  get active() { return phase === 'orbit'; },
  get pos() { return g && g.me ? { x: g.me.x, y: g.me.y, z: g.me.z } : null; },
  get onRing() { return RC.on; },
  get lastLap() { return RC.lap || null; },
  get flight() { return FL; }, // test hook: lets the test set the heading directly
  get jobs() { return { O, rocks: O && O.rocks ? O.rocks.length : 0 }; }, // test hook: job state (rocks in the belt)
  get station() { return O && O.station ? O.station.getWorldPosition(new THREE.Vector3()) : null; },
  enter() { if (g && g.G.state === 'drive' && !phase) g.me.y = Math.max(g.me.y, ORBIT_H); },
  leave(id) {
    if (phase !== 'orbit') return;
    if (id && id !== g.G.track) loadTrack(id); // show() puts the car at the track start
    const me = g.me; me.y = ORBIT_H; FL.p = [me.x, ORBIT_H, me.z];
    LEFT = { track: g.G.track, x: me.x, z: me.z, yaw: me.yaw }; startReentry();
  },
  init() {
    g = this.g; SKY = buildSky(); buildOrbit();
    const ov = document.createElement('div'); ov.id = 'spfade'; ov.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:50';
    document.body.append(ov);
    NAV = document.createElement('div'); NAV.id = 'spnav'; NAV.style.cssText = 'display:none;position:fixed;right:14px;top:112px;z-index:20;font:600 12px/1.6 system-ui,sans-serif;color:#eaeaea;background:rgba(0,0,0,.55);border-left:2px solid #e0242c;padding:6px 10px;pointer-events:none';
    document.body.append(NAV);
    const menu = document.querySelector('#menu'); if (menu) new MutationObserver(ensureMenu).observe(menu, { childList: true }); ensureMenu();
  },
  load() {
    worldBase = { bg: g.W.scene.background, fog: g.W.scene.fog, near: g.W.scene.fog ? g.W.scene.fog.near : 0, far: g.W.scene.fog ? g.W.scene.fog.far : 0, density: g.W.scene.fog ? g.W.scene.fog.density : 0, kids: new Map(g.W.scene.children.map(o => [o, o.visible])) };
    worldHid = false;
  },
  unload() { detach(); },
  start() { phase = null; FL = null; detach(); applySky(0); },
  stop() { document.body.classList.remove('highup'); phase = null; FL = null; detach(); applySky(0); },
  act(k) {
    if (phase !== 'orbit' || (MOD.by.walk && MOD.by.walk.on)) return false; // the astronaut has their own keys
    if (k === 'KeyR') { resetFlight(); return true; }
    if (/^Digit[1-4]$/.test(k)) { TK.pick = +k[5] - 1; return true; }
    if (k === 'KeyE') { cableToggle(); return true; }
    return ['KeyG', 'KeyB', 'KeyN', 'KeyJ', 'KeyH', 'KeyV', 'KeyZ', 'KeyT', 'KeyF', 'KeyU', 'KeyO', 'Space', 'KeyX'].includes(k);
  },
  input(I) {
    if (phase !== 'orbit') return;
    const K = g.K, up = K.ArrowUp ? 1 : 0, dn = K.ArrowDown ? 1 : 0;
    if (up && !K.KeyW) I.thr = 0; if (dn && !K.KeyS) I.brk = 0;
    I.ty = (I.ty || 0) + up - dn;
  },
  step(dt, I) {
    if (!phase && g.G.mode === 'free' && g.G.state === 'drive' && g.me.y >= ORBIT_H) enterOrbit();
    if (phase === 'orbit') { flyStep(dt, I); return true; }
    if (phase === 'reentry') return reentryStep(dt);
    return false;
  },
  cam(dt) {
    if (phase !== 'orbit' && phase !== 'reentry') return false;
    if (MOD.by.walk && MOD.by.walk.jet) return false; // the astronaut on a jet pack has the camera
    const me = g.me, f = fwd(me.yaw, me.pitch), cam = g.cam;
    if (g.camMode === 3) { // from the driver's seat, with the car's own up
      EU.set(-me.pitch, me.yaw, me.roll, 'YXZ'); QC.setFromEuler(EU); const y = INTERIOR.r1 ? 1.10 : 1.06, z = INTERIOR.r1 ? -.40 : -.42;
      VC.set(.36, y - .45, z).applyQuaternion(QC); cam.position.set(me.x + VC.x, me.y + .45 + VC.y, me.z + VC.z); cam.up.set(0, 1, 0).applyQuaternion(QC); VC.set(.324, y - 1.2, 14).applyQuaternion(QC); cam.lookAt(me.x + VC.x, me.y + .45 + VC.y, me.z + VC.z); cam.fov = 60; CAM_OFF.on = 0; return 'cock';
    }
    cam.fov = 60;
    const D = phase === 'reentry' ? 5.5 : 8.5; CAM_WANT.set(-f[0]*D, 2.6 - f[1]*D, -f[2]*D); if (!CAM_OFF.on) { CAM_OFF.copy(CAM_WANT); CAM_OFF.on = 1; } CAM_OFF.lerp(CAM_WANT, 1 - Math.exp(-dt*5)); const sh = glowK*.10; cam.position.set(me.x + CAM_OFF.x + (Math.random()-.5)*sh, me.y + CAM_OFF.y + (Math.random()-.5)*sh, me.z + CAM_OFF.z); cam.up.set(0, 1, 0); cam.lookAt(me.x + f[0]*4, me.y + f[1]*4 - .3, me.z + f[2]*4); return true;
  },
  frame(dt) {
    if (!g || !g.W || !SKY) return;
    const G = g.G, me = g.me;
    if (!!swapped !== (g.cfg.car === 'r1')) useR1(g.cfg.car === 'r1');
    if (pendingTrack) { const id = pendingTrack; pendingTrack = null; phase = null; g.say('Moon Base', 'Landing on the Moon', 2.4); loadTrack(id); }
    if (phase === 'reentry' && RE && RE.reload) { RE.reload = false; loadTrack(RE.track); }
    animT += dt;
    const h = G.state === 'menu' ? 0 : me.y;
    if (phase === 'orbit' || phase === 'reentry') attach();
    O.g.visible = phase === 'orbit' || (phase === 'reentry' && h > SKY_A);
    if (phase === 'orbit') {
      O.sat.position.copy(O.satP); O.ring.rotation.z = animT*.06;
      O.drift.rotation.set(.12*Math.sin(animT*.5), animT*.05, .15*Math.sin(animT*.35)); if (!TK.cable && !TK.stow) O.drift.position.y = 1 + .8*Math.sin(animT*.4);
      animTasks(dt);
    }
    if (me.body && me.body.blob) me.body.blob.visible = h < SKY_A;
    // Re-entry plasma around the car
    const glowOn = phase === 'reentry' && glowK > .02 && GL.parent;
    GL.visible = !!glowOn;
    if (glowOn) { GL.position.set(me.x, me.y, me.z); GL.rotation.set(-me.pitch, me.yaw, 0, 'YXZ'); for (const m of GL.userData.mats) { m.uniforms.k.value = glowK; if (m.uniforms.t) m.uniforms.t.value = animT; } { const f = .92 + Math.random()*.16; GL.children[0].scale.set(2.5*f, 2.1*f, 4.4); } }
  },
  // After the world's own update, so its fog and visibility do not undo the sky
  draw(dt) {
    if (!g || !g.W || !SKY) return;
    applySky(g.G.state === 'menu' ? 0 : g.me.y);
  },
  info() {
    if (MOD.by.walk && MOD.by.walk.jet) return false;
    if (phase === 'orbit') return `<b>${(g.me.y/1000).toFixed(1)} km</b>Orbit, zero g${document.body.classList.contains('tch') ? '<small>Pause, then Back to Earth takes you home</small>' : '<small>W S thrust, A D turn, arrows tilt, Space X up and down</small><small>To go home: hold the down arrow, or Esc and Back to Earth</small>'}<small>${ringLine()}</small><small>Ducks ${TK.ducks}/${DUCKN} &middot; Slalom ${TK.passes}/3 &middot; Hangar ${TK.hangars}${TK.stow ? ' &middot; Roadster stowed' : ''}${TK.docked ? ' &middot; Docked' : ''}</small>`;
    if (phase === 'reentry') return `<b>${Math.max(0, g.me.y/1000).toFixed(1)} km</b>Re-entry`;
    if (g.me.y > 1000) return `<b>${(g.me.y/1000).toFixed(1)} km</b>Altitude`;
  },
  hud() {
    if (NAV) NAV.style.display = phase === 'orbit' && !(MOD.by.walk && MOD.by.walk.on) ? '' : 'none';
    if (MOD.by.walk && MOD.by.walk.jet) return false;
    const h = g.me.y, a = document.getElementById('alt');
    const hn = document.getElementById('hint'); if (hn) hn.style.bottom = h > 1000 ? '19%' : ''; const sp = document.getElementById('spd'), big = phase === 'reentry'; if (sp && sp.classList.contains('big5') !== big) sp.classList.toggle('big5', big);
    document.body.classList.toggle('highup', h > 1000); // the road map means nothing up here
    navStep();
  },
};
MOD.add(SP);
})();
