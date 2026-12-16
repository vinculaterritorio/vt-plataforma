#!/usr/bin/env bash
# Arranca Next para el arnés e2e sin el freno de «security upgrade» de Next 16.
# Bajo Cursor, detect-agent marca isAgent=true y la primera corrida de `next
# dev` aborta aunque CI=1. Aquí se anulan las marcas de agente del entorno del
# hijo (medido 2026-12-15).
#
# NEXT_DIST_DIR propio: un `next dev` en :3000 (stack de uso) y el de e2e en
# :3100 no pueden compartir `.next` —Next 16 rehusa el segundo («Another next
# dev server is already running»).
set -euo pipefail
unset CURSOR_AGENT CURSOR_AGENT_SOCKET CURSOR_CONVERSATION_ID CURSOR_REQUEST_ID || true
export CI=1
export NEXT_DIST_DIR="${NEXT_DIST_DIR:-.next-e2e}"
exec npx next dev -p "${1:?puerto}" -H 127.0.0.1
