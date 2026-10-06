#!/usr/bin/env bash
# uso: preparar.sh <plantilla migrada vt_335_X0> <prefijo vt_335_X>
# Crea <prefijo>_ten (plantilla + seed-test-tenants, como superusuario) y
# <prefijo>_mod (plantilla + seed-dev como vt_migrator + indicadores como
# superusuario): lo mismo que `preparar_bases_de_suites` en la puerta.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
T="$1"; P="$2"; solo335 "$T"; solo335 "$P"; cd "$REPO"
clonar "$T" "${P}_ten" || exit 1
sup "${P}_ten" -v ON_ERROR_STOP=1 -q -f - < db/tests/seed-test-tenants.sql >/dev/null || { echo "✗ seed-test-tenants en ${P}_ten"; exit 1; }
clonar "$T" "${P}_mod" || exit 1
mig "${P}_mod" -q -f - < db/seed-dev.sql >/dev/null || { echo "✗ seed-dev en ${P}_mod"; exit 1; }
sup "${P}_mod" -v ON_ERROR_STOP=1 -q -f - < db/seeds/indicadores-propuestos.sql >/dev/null || { echo "✗ indicadores en ${P}_mod"; exit 1; }
echo "✓ ${P}_ten y ${P}_mod listas (plantilla $T)"
