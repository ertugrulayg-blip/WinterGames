#!/bin/sh
# Serve the game locally: http://localhost:8123
cd "$(dirname "$0")/.." && exec python3 -m http.server 8123
