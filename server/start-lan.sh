#!/bin/sh
# Starts the game server for devices on the same Wi-Fi. Run from anywhere: ./start-lan.sh
# Prints the addresses to open on the other devices. Stop with Ctrl+C.
cd "$(dirname "$0")" || exit 1
if [ ! -f ../roadster.html ]; then
  echo "roadster.html is missing. Building it first (needs python3)..."
  (cd .. && python3 build.py) || { echo "Build failed. Run python3 build.py in the project folder."; exit 1; }
fi
command -v node >/dev/null 2>&1 || { echo "Node.js is not installed. Get it from https://nodejs.org"; exit 1; }
exec env PORT="${PORT:-8080}" node server.js
