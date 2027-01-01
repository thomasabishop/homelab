#!/usr/bin/env bash
set -euo pipefail

scp ${HOME}/repos/homelab/services/caddy/Caddyfile \
  root@${CADDY_CTR}:/etc/caddy/

ssh root@${CADDY_CTR} 'systemctl restart caddy'
