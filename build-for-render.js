// Node version of build.py for hosts without Python (Render). Writes roadster.html.
'use strict';
const fs = require('fs'), path = require('path');
const root = __dirname, src = p => fs.readFileSync(path.join(root, 'src', p), 'utf8');
const mods = fs.readdirSync(path.join(root, 'src', 'mods')).filter(f => f.endsWith('.js')).sort();
// The file list lives in build.py only, so both builds always hold the same files
const first = fs.readFileSync(path.join(root, 'build.py'), 'utf8').match(/^F=\[(.*?)\]/m)[1].match(/[\w.]+\.js/g);
const order = [...first, ...mods.map(f => 'mods/' + f), 'game.js'];
const css = fs.readdirSync(path.join(root, 'src', 'mods')).filter(f => f.endsWith('.css')).sort().map(f => fs.readFileSync(path.join(root, 'src', 'mods', f), 'utf8')).join('');
const head = src('index.html').replace('</style>', css + '</style>');
const scripts = order.map(f => '<script>\n' + src(f).replace(/<\/script/g, '<\\/script') + '\n</script>\n').join('');
const out = head.replace('<!--SCRIPTS-->', () => scripts);
fs.writeFileSync(path.join(root, 'roadster.html'), out);
console.log('roadster.html', (out.length / 1e6).toFixed(2), 'MB');
