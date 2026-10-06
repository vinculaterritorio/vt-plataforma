#!/usr/bin/env bash
# uso: api.sh <plantilla sembrada vt_335_X_mod> <etiqueta> [fichero de lista]
# Corre el SUBCONJUNTO de ficheros de prueba del API de api-ficheros.txt (los que
# tocan necesidades o su historia), CADA UNO contra un clon propio y recién hecho
# de la plantilla, en un proceso de vitest propio y en serie.
#
# Por qué un clon por fichero: medido el 06-10 con los 41 en un solo proceso y
# una sola base, dos corridas seguidas sobre HEAD dieron 41/41 y 39/41 (el orden
# lo decide la caché de vitest y las pruebas se dejan filas unas a otras). Con
# una base por fichero, un rojo es del fichero y de la base, no del orden.
#
# No es la suite completa ni pasa por turbo. Las URL salen del .env de la raíz
# con el nombre de la base sustituido; la contraseña no se imprime.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
T="$1"; E="$2"; LISTA="${3:-$F2/api-ficheros.txt}"; solo335 "$T"
BASE="vt_335_api_$E"; solo335 "$BASE"
SAL="$SAL/api-$E"; rm -rf "$SAL"; mkdir -p "$SAL"

leer() { grep -E "^$1=" "$REPO/.env" | head -1 | cut -d= -f2- | tr -d '\r' | sed -E 's/^"(.*)"$/\1/'; }
cambiar_base() { echo "$1" | sed -E "s#^(postgres(ql)?://[^/]+)/[^?]*#\1/$BASE#"; }
export DATABASE_URL="$(cambiar_base "$(leer DATABASE_URL)")"
export DATABASE_MIGRATION_URL="$(cambiar_base "$(leer DATABASE_MIGRATION_URL)")"
export DATABASE_RUNTIME_ROLE="vt_app_runtime" PGSSLMODE="disable" NODE_ENV="test" AI_PROVIDER="mock" AUTH_DEV_LOGIN="false"
destino() { echo "$1" | sed -E 's#://[^@]*@#://(credenciales)@#'; }
echo "  plantilla $T · app→db $(destino "$DATABASE_URL") · mig→db $(destino "$DATABASE_MIGRATION_URL")"
case "$DATABASE_URL$DATABASE_MIGRATION_URL" in *":55432/$BASE"*":55432/$BASE"*) ;; *) echo "✗ las URL no apuntan a :55432/$BASE; no se corre nada"; exit 2;; esac

cuenta() { sup "$BASE" -tAc "$1" | tr -d '[:space:]'; }
: > "$SAL/resumen.txt"
cd "$REPO/apps/api"
mapfile -t FICHEROS < "$LISTA"
for f in "${FICHEROS[@]}"; do
  f="${f%$''}"
  [ -n "$f" ] || continue
  n=$(echo "$f" | tr '/' '_' | sed 's/\.test\.ts$//')
  clonar "$T" "$BASE" >/dev/null || { echo "✗ no clona para $f"; exit 1; }
  admin -qc "GRANT CONNECT ON DATABASE $BASE TO vt_app" >/dev/null
  npx vitest run "$f" --reporter=default --reporter=json --outputFile="$SAL/$n.json" > "$SAL/$n.log" 2>&1; rc=$?
  eventos=$(cuenta "SELECT count(*) FROM audit_event")
  huerfanas=$(cuenta "SELECT (SELECT count(*) FROM field_origin o WHERE o.subject_type = 'need' AND NOT EXISTS (SELECT 1 FROM need n WHERE n.id = o.subject_id))
                           + (SELECT count(*) FROM audit_event o WHERE o.subject_type = 'need' AND NOT EXISTS (SELECT 1 FROM need n WHERE n.id = o.subject_id))
                           + (SELECT count(*) FROM ai_interaction o WHERE o.subject_type = 'need' AND o.subject_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM need n WHERE n.id = o.subject_id))")
  quedan=$(cuenta "SELECT count(*) FROM need")
  ruido=$(grep -c -i "cleanup error\|permission denied\|violates foreign key\|no está al alcance de quien escribe\|se fija al crearlo" "$SAL/$n.log")
  node -e '
    const fs = require("fs"); const [json, f, rc, ev, hu, qu, ru] = process.argv.slice(1);
    let l;
    try { const r = JSON.parse(fs.readFileSync(json, "utf8"));
      l = `${r.numFailedTests === 0 && rc === "0" ? "ok  " : "ROJO"} ${f} · tests ${r.numFailedTests} failed | ${r.numPassedTests} passed | ${r.numPendingTests} skipped`;
      for (const t of r.testResults) for (const a of t.assertionResults.filter((x) => x.status === "failed"))
        l += `\n        · ${a.fullName.slice(0, 120)} → ${(a.failureMessages[0] || "").split("\n")[0].slice(0, 200)}`;
      for (const t of r.testResults) if (t.message) l += `\n        · (fichero) ${t.message.split("\n")[0].slice(0, 200)}`;
    } catch (e) { l = `ROJO ${f} · vitest salió con ${rc} y no dejó resultado`; }
    console.log(`${l}\n        = eventos ${ev} · referencias huérfanas a necesidad ${hu} · necesidades que quedan ${qu} · líneas de error en el registro ${ru}`);
  ' "$SAL/$n.json" "$f" "$rc" "$eventos" "$huerfanas" "$quedan" "$ruido" >> "$SAL/resumen.txt"
  borrar "$BASE"
done
cat "$SAL/resumen.txt"
node -e '
  const fs = require("fs"); const dir = process.argv[1]; let fa = 0, pa = 0, tf = 0, tp = 0, ts = 0;
  for (const j of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const r = JSON.parse(fs.readFileSync(dir + "/" + j, "utf8"));
    (r.numFailedTests > 0 || r.testResults.some((t) => t.status !== "passed")) ? fa++ : pa++;
    tf += r.numFailedTests; tp += r.numPassedTests; ts += r.numPendingTests;
  }
  console.log(`== ${process.argv[2]}: Ficheros ${fa} fallan | ${pa} pasan (de ${fa + pa}) · Tests ${tf} failed | ${tp} passed | ${ts} skipped`);
' "$SAL" "$E"
