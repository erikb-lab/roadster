# Joins src/ into one offline file: python3 build.py
import glob,os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
F=['three.min.js','mesh.js','island.js','sim.js','park.js','canyon.js','moonbase.js','skycity.js','sights.js','pilot.js','interior.js','skin.js','car.js','gas.js','post.js','surf.js','land.js','far.js','world.js','audio.js','mod.js']
F+=['mods/'+os.path.basename(f) for f in sorted(glob.glob('src/mods/*.js'))]+['game.js']
css=''.join(open(f).read() for f in sorted(glob.glob('src/mods/*.css')))
h=open('src/index.html').read().replace('</style>',css+'</style>',1)
s=''.join('<script>\n'+open('src/'+f).read().replace('</script','<\\/script')+'\n</script>\n' for f in F)
open('roadster.html','w').write(h.replace('<!--SCRIPTS-->',s)); print('roadster.html',round(len(h+s)/1e6,2),'MB')
