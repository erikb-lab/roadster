# Roadster

**Play it now: https://erikb-lab.github.io/roadster/**

Roadster is a car game you play in a web browser. You drive on race tracks, do challenges, and drive with friends in the same room.

The whole game is one file, `roadster.html`. You can open it on your own computer, share it on a network, or put it on the internet.

## Make the game file

You only need to do this once, and again after the code changes.

1. Get the project onto your computer. Download it from GitHub, or clone it with Git.
2. Make the game file. Pick one:
   - With Python 3: run `python3 build.py` in the project folder.
   - With Node.js: run `node build-for-render.js` in the project folder.
3. You now have `roadster.html` in the project folder.

## Play alone

1. Double-click `roadster.html`. It opens in your browser.
2. Pick a track, or press Free drive.
3. Drive with W A S D or the arrow keys. Shift gives a boost. Space hops. C changes the camera. Esc pauses.
4. Press I for missions, U for the build bar, K for photo mode.

Everything works offline. You do not need a server to play alone.

## Play with friends on your home or school network (LAN)

A LAN is the Wi-Fi or wired network in one building. Your friends do not need the internet for this.

1. Go into the `server` folder.
2. Start the server. On Mac or Linux, run `./start-lan.sh`. On Windows, double-click `start-lan.bat`. You need Node.js 18 or newer from https://nodejs.org.
3. The window shows addresses such as `http://192.168.1.20:8080/`.
4. On the computer running the server, open the first address. On other devices on the same Wi-Fi, open the address with the same first numbers.
5. One player presses Host a drive. The others press Join and type the 4 letter code. You can also open the invite link.
6. Stop the server with Ctrl+C.

If other devices cannot connect, let Node.js through the firewall for private networks.

## Play with friends over the internet on Render

Render runs the server for you. Its free plan is enough for a few friends.

1. Put the project in a GitHub repository.
2. On https://render.com, make a new Web Service from that repository. The file `render.yaml` in the project fills in the settings.
3. Wait for the first deploy. You get an address such as `https://your-name.onrender.com`.
4. Share that address. Free servers sleep after about 15 minutes with no visitors. The game says "Waking the server" and tries again until it wakes up.

## Play from GitHub Pages with the server address typed in

GitHub Pages can show the game file for free, but it cannot run the server. So the server runs somewhere else, such as Render or your own computer.

1. Run the server (Render, or the LAN steps above).
2. Publish `roadster.html` as a GitHub Pages site.
3. Open the Pages address. Go to the Multiplayer tab and type the server address in the "Server address" box, for example `https://your-name.onrender.com`. Do not add `/ws` at the end.
4. Press Host a drive or Join. The address is saved on that device.

Pages is https, so the server must be https too. Render gives you https.

## Privacy: direct links

Players can connect straight to each other (a direct link). When they do, players in the same room can see each other's network address. With relay only, every packet goes through the server, and nobody sees anybody's address.

The host chooses this in the lobby with the "Direct links" switch. It is on for a home or school server and off for a public server like Render. Turn it off if you play with strangers.

## More detail

The server's own notes, with all its settings, are in `server/README.md`.

## Tests

- Server tests: run `node server/test/run-all.js` in the `server` folder. Add `SKIP_BROWSER=1` to skip the browser tests.
- Play-through and state tests: `node tests/playthrough.js`, `node tests/states.js`, and `node tests/frames.js` in the project folder. They need a browser (Chrome) and `roadster.html`.

## Credits

The car shape is based on "Tesla Roadster" from Printables, released as Creative Commons public domain (CC0): https://www.printables.com/model/1879256-tesla-roadster
