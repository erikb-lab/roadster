// Node version of build.py for hosts without Python (Render). Writes roadster.html.
'use strict';
const fs = require('fs'), path = require('path');
const root = __dirname, src = p => fs.readFileSync(path.join(root, 'src', p), 'utf8');
const mods = fs.readdirSync(path.join(root, 'src', 'mods')).filter(f => f.endsWith('.js')).sort();
const order = ['three.min.js', 'mesh.js', 'sim.js', 'park.js', 'pilot.js', 'interior.js', 'car.js', 'gas.js', 'post.js', 'land.js', 'far.js', 'world.js', 'audio.js', 'mod.js',
  ...mods.map(f => 'mods/' + f), 'game.js'];
const css = fs.readdirSync(path.join(root, 'src', 'mods')).filter(f => f.endsWith('.css')).sort().map(f => fs.readFileSync(path.join(root, 'src', 'mods', f), 'utf8')).join('');
const head = src('index.html').replace('</style>', css + '</style>');
const scripts = order.map(f => '<script>\n' + src(f).replace(/<\/script/g, '<\\/script') + '\n</script>\n').join('');
const out = head.replace('<!--SCRIPTS-->', () => scripts);
fs.writeFileSync(path.join(root, 'roadster.html'), out);
console.log('roadster.html', (out.length / 1e6).toFixed(2), 'MB');
