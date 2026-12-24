#!/data/data/com.termux/files/usr/bin/bash
# Termux:Boot / auto-start script — keeps the lightweight Instagram DM worker running in Termux.
# Safe to call repeatedly (singleton check prevents duplicate workers).

termux-wake-lock >/dev/null 2>&1 || true

LOG_DIR="$HOME/.local/state/ig-agy-bridge"
mkdir -p "$LOG_DIR"

WORKER="/data/data/com.termux/files/usr/var/lib/proot-distro/containers/ubuntu/rootfs/root/ig-agy-bridge/worker/ig_worker.py"

if pgrep -f "worker/ig_worker\.py" >/dev/null 2>&1; then
  exit 0
fi

nohup bash -c '
  while true; do
    python3 "$1" >> "$2/worker.log" 2>&1
    sleep 5
  done
' _ "$WORKER" "$LOG_DIR" </dev/null >/dev/null 2>&1 &
