#!/usr/bin/env bash
# Builds the map here and puts it on the home server over SSH, where it runs in Docker.
#   deploy/deploy.sh [user@host]        default: dev@192.168.10.87
# The server only needs Docker: the container is the stock node image with ~/gta6-map/dist and
# ~/gta6-map/server mounted (deploy/server-compose.yml). Your save, ~/gta6-map/data, is never touched.
set -euo pipefail
HOST="${1:-dev@192.168.10.87}"
cd "$(dirname "$0")/.."

if command -v pnpm >/dev/null; then pnpm build; else npx -y pnpm@12.21.0 build; fi
echo "Copying to $HOST:~/gta6-map ..."
tar cf - dist server -C deploy server-compose.yml | ssh -o ServerAliveInterval=15 "$HOST" '
  set -e
  mkdir -p ~/gta6-map/data && cd ~/gta6-map
  rm -rf new && mkdir new && tar xf - -C new
  rm -rf dist server && mv new/dist new/server . && mv new/server-compose.yml docker-compose.yml && rmdir new
  sudo docker compose up -d
  sudo docker restart gta6-map >/dev/null
'
echo "Done: http://${HOST#*@}:8686"
