#!/usr/bin/env bash
# Push device/ to the Pi and (re)install the agent, from a dev PC with the deploy key.
#   bash device/deploy.sh                 # copy + install + restart
#   bash device/deploy.sh --copy-only     # just copy (e.g. to run a tool in device/tools)
# Uses the ssh host alias "paperframe" (~/.ssh/config: HostName, User pi, IdentityFile paperframe_ed25519).
# A tar stream over ssh keeps exec bits and folder permissions intact (scp from Windows doesn't).
set -euo pipefail
HOST="${PAPERFRAME_HOST:-paperframe}"
URL="${PAPERFRAME_URL:-https://paperframe-ten.vercel.app}"
cd "$(dirname "$0")/.."
tar --exclude='__pycache__' --exclude='.pytest_cache' --exclude='.state' --exclude='frames' -cf - device \
  | ssh "$HOST" 'rm -rf ~/device.new && mkdir ~/device.new && tar -xf - -C ~/device.new && rm -rf ~/device && mv ~/device.new/device ~/device && rmdir ~/device.new'
echo "copied device/ to $HOST:~/device"
[[ "${1:-}" == "--copy-only" ]] && exit 0
ssh "$HOST" "cd ~/device && sudo bash install.sh $URL >/tmp/paperframe-install.log 2>&1 || { tail -30 /tmp/paperframe-install.log; exit 1; }; tail -3 /tmp/paperframe-install.log"
sleep 6
ssh "$HOST" 'systemctl is-active paperframe && journalctl -u paperframe -n 4 --no-pager -o cat'
