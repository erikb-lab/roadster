// Runs every test and prints one summary. Needs: a built game file (python3 build.py, or node build-for-render.js
// in the project root) and google-chrome for the browser tests. Set SKIP_BROWSER=1 to run only the Node tests.
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');
const here = __dirname;
const results = [];
function run(label, file, env = {}) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(here, file)], { env: { ...process.env, ...env }, encoding: 'utf8', timeout: 240000 });
  const out = (r.stdout || '') + (r.stderr || '');
  results.push({ label, ok: r.status === 0, s: ((Date.now() - t0) / 1000).toFixed(0) });
  console.log(`\n=== ${label} (${r.status === 0 ? 'ok' : 'FAILED'}) ===`);
  console.log(out.trim());
}
run('network estimator at 20-200 ms, 100 and 300 mph', 'netsim.js');
run('server protocol tests', 'server.test.js');
run('8-player load', 'load.js');
if (process.env.SKIP_BROWSER !== '1') {
  const modes = [{}, { E2E_MODE: 'race' }, { E2E_MODE: 'tag' }, { E2E_MODE: 'contact' }, { E2E_MODE: 'ghost' }, { E2E_RELAY: '1' }, { E2E_SIZE: '844x390' }];
  for (const env of modes) run('two browsers ' + JSON.stringify(env), 'e2e.js', env);
}
const failed = results.filter(r => !r.ok);
console.log('\nSummary:');
for (const r of results) console.log(`  ${r.ok ? 'ok    ' : 'FAILED'} ${r.label} (${r.s} s)`);
console.log(failed.length ? `${failed.length} failed` : 'all passed');
process.exitCode = failed.length ? 1 : 0;
