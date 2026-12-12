#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
exec "${HS_NODE:-node}" --experimental-websocket "$SCRIPT_DIR/scripts/install/agent-config.cjs" doubao "$@"
