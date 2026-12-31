#!/bin/sh
set -eu
cd -P "$(dirname "$0")"
if ! command -v python3 >/dev/null 2>&1; then
  printf '%s\n' "Install Python 3 from python.org, then open FrameAssay again."
  exit 1
fi
exec python3 -I -B serve.py --open
