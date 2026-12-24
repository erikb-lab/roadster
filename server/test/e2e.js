// Two-browser end-to-end test with cdp.js: one player hosts, one joins by code, both drive, chat, and the
// screenshots of both sides are saved to shots/. Needs google-chrome and the built game file.
'use strict';
const path = require('path');
const { open, sleep } = require(path.join(__dirname, '..', '..', 'cdp.js'));
const { startServer } = require('./helpers.js');
const SHOTS = path.join(__dirname, '..', '..', 'shots');
// Software drawing by default: two browsers on one graphics chip can hang it. REAL_GPU=1 uses the chip.
const FLAGS = process.env.REAL_GPU ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
// E2E_RELAY=1: the guest has no WebRTC, so every packet goes through the server. E2E_SIZE=844x390: phone layout.
const RELAY = process.env.E2E_RELAY === '1', SIZE = process.env.E2E_SIZE || '1280x720', PHONE = SIZE === '844x390';
const MODE = process.env.E2E_MODE || 'drive'; // drive, race, tag, contact
const tag = (RELAY ? 'relay' : 'direct') + (MODE === 'drive' ? '' : '-' + MODE);

async function waitFor(page, expr, ms = 15000) {
  const t0 = Date.now();
  for (;;) {
    let v = null; try { v = await page.ev(expr); } catch {}
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error('timed out: ' + expr);
    await sleep(150);
  }
}
async function run() {
  const s = await startServer();
  const url = s.base + '/';
  const A = await open({ size: SIZE.replace('x', ','), flags: FLAGS }), B = await open({ size: SIZE.replace('x', ','), flags: FLAGS });
  const report = {};
  try {
    await A.goto(url); await B.goto(url);
    for (const p of [A, B]) await p.ev('(window.API = DBG.API, 1)');
    // In software the main view is not drawn: these tests read positions and messages, not pictures
    if (!process.env.REAL_GPU) for (const p of [A, B]) await p.ev('(() => { const R = API.R, o = R.render.bind(R); API.qual = 0; R.render = (...a) => { if (a[1] !== API.cam) o(...a); }; })(), 1');
    if (PHONE) for (const p of [A, B]) await p.ev("document.body.classList.add('tch'), 1");
    if (RELAY) await B.ev('delete window.RTCPeerConnection, 1');
    await B.ev("window.__ev = []; window.__go = null; window.__it = []; MOD.by.net.on((t, d) => { __ev.push(t); if (t === 'go') __go = d; if (t === 'it') __it.push(d); });");
    await A.ev('MOD.by.net.host()');
    const code = await waitFor(A, 'MOD.by.net.code');
    report.code = code;
    await A.ev('MOD.by.net.open()'); await sleep(300);
    await A.shot(path.join(SHOTS, `e2e-${tag}-${PHONE ? 'phone-' : ''}host-lobby.png`));
    await B.ev(`MOD.by.net.join(${JSON.stringify(url.replace(/\/$/, ''))}, ${JSON.stringify(code)})`);
    await waitFor(B, 'MOD.by.net.code === ' + JSON.stringify(code));
    await waitFor(A, 'MOD.by.net.players.length === 2');
    await B.ev('MOD.by.net.open()'); await sleep(300);
    await B.shot(path.join(SHOTS, `e2e-${tag}-${PHONE ? 'phone-' : ''}guest-lobby.png`));
    // host picks the track and mode, then starts
    await A.ev(`document.querySelector('[data-mode="${MODE === 'race' ? 'race' : MODE === 'tag' ? 'tag' : 'free'}"]').click(), document.querySelector('[data-track="proving"]').click(), document.querySelector('#netContact').checked = ${MODE === 'contact'}, document.querySelector('#netContact').dispatchEvent(new Event('change')), document.querySelector('#netStart').click()`);
    await waitFor(A, 'API.G.state === "drive"', 20000);
    await waitFor(B, 'API.G.state === "drive"', 20000);
    report.goSeenByGuest = await B.ev('__go');
    report.nopauseGuest = await B.ev('!!MOD.run("nopause")');
    if (MODE === 'race') {
      report.raceHost = await A.ev('[API.G.mode, API.G.count !== null]'); report.raceGuest = await B.ev('[API.G.mode, API.G.count !== null]');
    } else {
      // place the guest on the host's spot (tag and contact checks need them close)
      const hp = await A.ev('({ x: API.me.x, z: API.me.z, yaw: API.me.yaw })');
      await B.ev(`API.setCar(API.me, ${hp.x + 1.5}, ${hp.z}, ${hp.yaw})`);
    }
    await sleep(300);
    if (MODE !== 'tag') { await A.ev('API.K.KeyW = 1'); await B.ev('API.K.KeyW = 1'); } // tag: both stay still, the guest is placed next to the host
    await sleep(MODE === 'drive' ? 4000 : 2500);
    // The Tab list and a quick message from A: Tab held, digit 3 ("Good drift") sent, then B's listener sees it
    await A.key('Tab', true); await sleep(300);
    await A.shot(path.join(SHOTS, `e2e-${tag}-${PHONE ? 'phone-' : ''}host-tab.png`));
    await A.key('Digit3', true); await sleep(60); await A.key('Digit3', false);
    await A.key('Tab', false); await sleep(400);
    await A.shot(path.join(SHOTS, `e2e-${tag}-${PHONE ? 'phone-' : ''}host-drive.png`));
    await B.shot(path.join(SHOTS, `e2e-${tag}-${PHONE ? 'phone-' : ''}guest-drive.png`));
    const chat = await waitFor(B, '__ev.includes("chat") ? true : false', 4000).catch(() => false);
    report.chatSeenByGuest = !!chat;
    report.hostSees = await A.ev('MOD.by.net.cars.map(c => ({ n: c.name, age: +c.age.toFixed(3), ghost: c.ghost }))');
    report.guestSees = await B.ev('MOD.by.net.cars.map(c => ({ n: c.name, age: +c.age.toFixed(3), ghost: c.ghost }))');
    report.linkedHost = await A.ev('MOD.by.net.linked'); report.linkedGuest = await B.ev('MOD.by.net.linked');
    if (MODE === 'ghost') {
      // the guest goes back to the menu, so it stops sending: the host should see the car see-through after 0.5 s
      await B.ev('API.menu()'); await sleep(1000);
      report.ghostAt1s = await A.ev('MOD.by.net.cars.map(c => [+c.age.toFixed(2), c.ghost])');
      await sleep(3500);
      report.ghostAt45s = await A.ev('MOD.by.net.cars.map(c => [+c.age.toFixed(2), c.ghost])');
    }
    if (MODE === 'tag') {
      report.itBefore = await A.ev('MOD.by.net.it');
      await sleep(1500);
      report.itAfter = await A.ev('MOD.by.net.it');
      report.guestId = await B.ev('MOD.by.net.you');
      report.itEvents = await B.ev('__it');
      // the first tag moves it to the guest; a tag back is allowed only after the 3 s grace
      report.tagOk = report.itEvents[0] === report.guestId;
    }
    if (MODE === 'contact') { const d = await A.ev('MOD.by.net.cars[0] ? Math.hypot(MOD.by.net.cars[0].x - API.me.x, MOD.by.net.cars[0].z - API.me.z) : -1'); report.hostGuestGapM = +(+d).toFixed(2); }
    if (PHONE || MODE === 'drive') report.minimapDots = await A.ev('(() => { const c = document.querySelector(".netmap"); if (!c) return -1; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })()');
    report.pathsHost = await A.ev('MOD.by.net.paths'); report.pathsGuest = await B.ev('MOD.by.net.paths');
    // how far the drawn remote car is from the real car: guest's own position against the host's view of it
    const a = await A.ev('({ x: API.me.x, z: API.me.z })'), b = await B.ev('({ x: API.me.x, z: API.me.z })');
    const seen = (await A.ev('MOD.by.net.cars[0] ? { x: MOD.by.net.cars[0].x, z: MOD.by.net.cars[0].z } : null'));
    report.hostViewOfGuestMetres = seen ? +Math.hypot(seen.x - b.x, seen.z - b.z).toFixed(2) : 'no car';
    report.hostCarMetresAway = +Math.hypot(a.x - b.x, a.z - b.z).toFixed(1);
    report.pageErrors = { host: A.logs.slice(0, 60), guest: B.logs.slice(0, 60) };
    report.mode = tag + ' ' + SIZE;
  } finally {
    await A.close(); await B.close(); s.stop();
  }
  console.log(JSON.stringify(report, null, 2));
  const pathOk = RELAY ? report.pathsGuest.relay > 0 && report.pathsGuest.direct === 0 : report.pathsGuest.direct > 0;
  const modeOk = MODE === 'race' ? report.raceHost[0] === 'race' && report.raceGuest[0] === 'race' && report.raceGuest[1]
    : MODE === 'tag' ? report.tagOk : MODE === 'contact' ? report.hostGuestGapM > 1.5 : true;
  const dotsOk = !(PHONE || MODE === 'drive') || report.minimapDots > 0;
  const ghostOk = MODE !== 'ghost' || (report.ghostAt1s[0][1] === true && report.ghostAt45s.length === 1 && report.ghostAt45s[0][0] > 4);
  const ok = pathOk && modeOk && dotsOk && ghostOk && report.hostSees && report.hostSees.length === 1 && report.guestSees && report.guestSees.length === 1 &&
    report.pageErrors.host.length === 0 && report.pageErrors.guest.length === 0 && report.chatSeenByGuest;
  console.log(ok ? `e2e (${report.mode}): passed` : 'e2e: FAILED');
  process.exitCode = ok ? 0 : 1;
}
run().catch(e => { console.error('e2e failed:', e.message); process.exitCode = 1; });
