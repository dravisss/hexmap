#!/usr/bin/env bash
cd "$(dirname "$0")/.."
PYTHONPATH=local python3 -m hexmap.static_server &
PID=$!
sleep 1
open http://127.0.0.1:8123
wait $PID
