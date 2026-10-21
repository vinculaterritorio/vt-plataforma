#!/usr/bin/env bash
# gh sobre vinculaterritorio con la credencial del dueño (LEARN-049).
#
# Regla de oro del dueño: GitHub se opera con GITHUB_TOKEN_CLASIC del .env raíz,
# nunca con la cuenta activa de `gh`, que es estado del equipo y cualquiera la
# cambia. El 29-09 se declaró «tablero NO MEDIDO» y se cerraron issues con otra
# cuenta porque nadie leyó la regla. Este envoltorio la aplica sin depender de
# recordarla: exporta GH_TOKEN desde GITHUB_TOKEN_CLASIC, comprueba la identidad
# y, si no es la esperada, PARA. Un GH_TOKEN ya presente en el proceso no gana:
# esa variable es la vía por la que entra la cuenta personal. El valor del token
# nunca se imprime.
#
# Uso:  bash scripts/gh-vt.sh issue list --repo vinculaterritorio/vt-plataforma
#       bash scripts/gh-vt.sh project view 1 --owner vinculaterritorio
set -euo pipefail
raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
esperada="vinculaterritorio"

[ -f "$raiz/.env" ] || { echo "gh-vt: no existe $raiz/.env (única fuente de variables)" >&2; exit 2; }
GH_TOKEN="$(grep -m1 '^GITHUB_TOKEN_CLASIC=' "$raiz/.env" | cut -d= -f2- | tr -d '\r"' || true)"
[ -n "$GH_TOKEN" ] || { echo "gh-vt: GITHUB_TOKEN_CLASIC no está en .env" >&2; exit 2; }
export GH_TOKEN

identidad="$(gh api user --jq .login 2>/dev/null || true)"
if [ "$identidad" != "$esperada" ]; then
  echo "gh-vt: la credencial identifica a «${identidad:-nadie}», no a «$esperada». No se ejecuta nada." >&2
  exit 3
fi

exec gh "$@"
