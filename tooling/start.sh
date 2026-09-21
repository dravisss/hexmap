#!/usr/bin/env bash
cd "$(dirname "$0")/.."
PYTHONPATH=local python3 -m hexmap.static_server
