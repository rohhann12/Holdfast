#!/bin/sh
# Trusted Wi-Fi test with a physical phone: demo entitlement, plain HTTP, no .dev.vars, never for deployment.
set -eu
cd "$(dirname "$0")/.."
ip=$(ipconfig getifaddr "${LAN_INTERFACE:-en0}")
case "$ip" in
  10.*|192.168.*|172.1[6-9].*|172.2[0-9].*|172.3[01].*) ;;
  *) echo "refusing to bind non-private address: $ip" >&2; exit 1 ;;
esac
echo "Relay URL for this test: http://$ip:8789"
X_LOCAL_EXPLORER=false exec node_modules/.bin/wrangler dev --ip "$ip" --port 8789 --inspector-port 9789 \
  --persist-to .wrangler/lan --env-file /dev/null --var ENTITLEMENT_MODE:test
