#!/usr/bin/env bash
# Local development only. A channel ID is public. Each merchant adds a token inside Studio.
set -eu
cd "$(dirname "$0")/.."
if ! command -v bun >/dev/null; then echo 'Instala Bun desde https://bun.sh/ y vuelve a intentarlo.' >&2; exit 1; fi
if [[ -z "${ISYMARKET_CODIA_TRIGGER_ID:-}" ]]; then
  read -r -p 'ID público del canal de CoDiA (agtch_…, sin token personal): ' ISYMARKET_CODIA_TRIGGER_ID
fi
if [[ ! "$ISYMARKET_CODIA_TRIGGER_ID" =~ ^agtch_[a-zA-Z0-9_-]{1,128}$ ]]; then
  echo 'Falta un identificador de canal válido.' >&2
  exit 1
fi
umask 077
export ISYMARKET_CODIA_TRIGGER_ID
export ISYMARKET_DB="${XDG_DATA_HOME:-$HOME/.local/share}/isymarket/codia-local/studio.sqlite"
export HOST=127.0.0.1 PORT=18837 ISYMARKET_DEV_SIGNUP=1 PEY_MODE=fixture
echo 'Studio local de prueba en http://127.0.0.1:18837/studio'
exec bun --no-env-file run src/api/main.ts
