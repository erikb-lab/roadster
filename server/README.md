# Roadster multiplayer server

Up to 10 people drive in one room. The server has no dependencies and needs Node.js 18 or newer (https://nodejs.org).

## Play on one school or home network (no internet needed)

1. Open a terminal in this `server` folder.
2. Start it: `./start-lan.sh` on Mac or Linux, or double-click `start-lan.bat` on Windows.
   The first run builds the game file (`roadster.html`) with Python 3. Without Python, run `node ../build-for-render.js` once from the project root.
3. The window prints addresses such as `http://192.168.1.20:8080/`.
4. Open the first address on the computer that runs the server. On other devices on the same Wi-Fi, open the address with the same first numbers.
5. One player presses Host a drive. Others press Join and type the 4 letter code, or open the invite link.

If other devices cannot connect, allow Node.js through the firewall for private networks. Stop the server with Ctrl+C.
To use another port: `PORT=9000 node server.js`.

## Put it on the internet (Render free tier)

1. Put the whole project in a Git repository on GitHub.
2. On https://render.com, make a new Web Service from that repository. The `render.yaml` in the project root fills in the settings. By hand, use:
   - Build command: `node build-for-render.js`
   - Start command: `node server/server.js`
   - Health check path: `/health`
3. Wait for the first deploy. The address looks like `https://your-name.onrender.com`.
4. Open that address on every device. Free servers sleep after about 15 minutes without visitors. The game shows "Waking the server, up to a minute" and retries until it answers.

Public servers default to relay only (see the direct link switch below).

## Use the game from GitHub Pages with a server address

GitHub Pages can host the game file for free, but Pages cannot run the server. So:

1. Run the server on Render (above), or on a computer on your network.
2. Publish `roadster.html` as a GitHub Pages site.
3. Open the Pages address. Because the page is not served by the server, the Multiplayer tab shows a "Server address" box.
4. Type the server address, for example `https://your-name.onrender.com`, then press Host a drive or Join. The address is saved on that device.

A Pages site is https, so the server must be https too. Render gives https automatically. Do not type `/ws` at the end: the game adds it.

## Direct links and privacy

When players can connect directly (WebRTC), players in the same room can see each other's network address. Relay only keeps every packet on the server, and no player sees another's address.

The host chooses this in the lobby with the "Direct links" switch. It is on by default for a home or school server and off for a public server such as Render. Turn it off for public rooms with strangers.

## Settings (environment variables)

| Name | Default | What it does |
| --- | --- | --- |
| `PORT` | 8080 | Port to listen on. Render sets this. |
| `HOST` | 0.0.0.0 | Address to listen on. |
| `GAME_FILE` | `../roadster.html` | Game file to serve at `/`. |
| `STUN_URLS` | `stun:stun.l.google.com:19302` | STUN server for direct links. Comma separated. Used only when players connect directly. |
| `RENDER` | unset | Set on Render. The server then reads the real client address from the proxy header, and direct links are off by default. |

## Endpoints

- `/` the game (gzip, with an ETag, so repeat visits get a 304)
- `/health` JSON with room and player counts, for uptime checks
- `/ws` the WebSocket for multiplayer

## Limits

- 10 players per room, 200 rooms, 1000 connections in all, 120 per address (a whole class can share one school address).
- A connection that never joins a room is closed after 30 seconds.
- A dropped player keeps the seat for 20 seconds and can take it back with the same token.
- If the host leaves, the lowest-numbered connected player becomes host.
- Names are cut to 16 characters. Only letters, numbers, spaces and `_ . - '` are kept.
- Each connection may send 75 packets and 40 text messages a second. Extra messages are dropped. Frames over 16 KB close the connection. So does 20 seconds of silence.

## Tests

From this folder, run `node test/run-all.js`. It runs the network estimator simulation, 11 protocol tests, an 8 player load test, and two-browser tests with google-chrome (drive, race, stunt tag, contact, ghost, relay only, phone size). Set `SKIP_BROWSER=1` to skip the browser tests. Screenshots go to `../shots/`.
