# Plan de corrección — suite de aceptación 1:1 (post-sesión 2026-10-16)

Origen: informe forense `gobernanza/evidencia/sesion-kimi-2026-10-16/INFORME.md`.
Encargo pendiente: 1 caso de aceptación por cada requisito `VT-*` de `definicion/` (367), archivo `reports/aceptacion-2026-10-15.md`, resumen de cobertura, commits al estilo del repo y PR por frente.

Estado verificado el 16-10-2026 (no solo el informe):

- Trinquete `node --test tests/aceptacion/cobertura.test.mjs`: **4/4 verde**, corrido de nuevo para este plan.
- Suite sin commit: `apps/api/src/aceptacion/` (25 ficheros), `apps/web/src/aceptacion/` (2), `tests/aceptacion/` (trinquete + `requisitos.json` 367 requisitos + `bloqueados.json`).
- `reports/aceptacion-2026-10-15.md` no existe.
- Recibos de vitest que faltan: ola IAM (agent-1), las dos pruebas web (agent-5), los tres ficheros `p1-*.test.ts` (agent-7). Nunca hubo una corrida única de `src/aceptacion` en API y web.
- `bloqueados.json`: 26 entradas = plantilla `VT-EXEMPLO-000` + 14×#348 + 5×#94 + 6 con `doc` (VT-REQ-GOV-001/002/006, VT-REQ-PRI-001, VT-REQ-BLD-001/002).
- `docs/architecture/09-api-endpoints.md`: diff de **contenido real** (reconciliación de universos de conteo 211→217 rutas tras #331/#344/#368), no de fin de línea.
- Ruido ajeno al encargo: **1.599 archivos modificados** por LF/CRLF (numstat simétrico añadidos=borrados en todo el repo). No versionarlos: commits path-scoped, nunca `git add -A`.
- Base de pruebas dedicada `vt_postgres_acep` (127.0.0.1:55433) sigue arriba. No tocar contenedores ajenos (`salman_pg_tmp`).

## Fase 0 — Cierre higiénico de la sesión vieja

1. Matar el proceso kimi-code de la sesión `session_5c098ab5…` (PID 6433 según el informe) y su bash zombi. Confirmar antes con `pgrep -af kimi-code` y matar solo ese PID; nunca `pkill` a ciegas (la sesión que ejecute este plan es también kimi-code).
2. Borrar `.tmp/diff-universos-rutas.mjs` y `.tmp/compose-acep.yml` (basura de sesión). Verificación hecha el 16-10 con `git grep` sobre lo trackeado + barrido de las rutas nuevas: **ningún archivo los referencia** — solo el INFORME y este plan los mencionan como artefactos. Los JSON de análisis en `.tmp/` son scratch: se dejan o se borran, no se versionan.
3. Fuera de alcance, no versionar aquí: `.claude/settings.local.json`, el PDF suelto en raíz, `reports/RADIOGRAFIA_2026-09-08.json` (modificado, ajeno al encargo).

Gate: `git status` muestra solo lo del encargo + el ruido EOL preexistente; trinquete verde.

## Fase 1 — Recibo único: una sola corrida de toda la suite

Antes de fiarse de los verdes por ola (o de escribir una línea más), una corrida completa hoy:

```bash
export PATH="$HOME/.local/bin:$PATH"
DBU=$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"')
DBM=$(grep '^DATABASE_MIGRATION_URL=' .env | cut -d= -f2- | tr -d '"')
export DATABASE_URL="${DBU/:55432/:55433}"
export DATABASE_MIGRATION_URL="${DBM/:55432/:55433}"
pnpm -C apps/api exec vitest run src/aceptacion    # 25 ficheros, una sola corrida
pnpm -C apps/web  exec vitest run src/aceptacion   # 2 ficheros; servicios doblados en el límite, no necesitan API
```

1. Guardar las salidas completas en `gobernanza/evidencia/sesion-kimi-2026-10-16/vitest-api-<fecha>.log` y `vitest-web-<fecha>.log`. Ese par de logs **es** el recibo que las olas agent-1, agent-5 y agent-7 no dejaron.
2. Reparar lo que aparezca al correr junto. Sospechosos conocidos por fallos intermedios históricos: VT-M01-RF-004, VT-M01-RF-006, VT-M12-RF-007, VT-NFR-RES-001, VT-NFR-OBS-004, VT-AI-10-001, VT-AI-03-001, VT-AI-SEC-003, VT-BPM-MATCH-001, VT-AI-BPM-001, VT-TST-DAT-001, VT-REQ-ARCH-003, VT-SEC-SECRET-001. Causas probables al unir ficheros: colisión de MARCA, estado compartido entre ficheros, workers en paralelo contra la misma base.

Gate: API y web verdes **en una sola pasada cada una**. Si una prueba es intrínsecamente inestable, estabilizarla o documentarla como xfail con issue; no se deja verde-por-ola.

## Fase 2 — El informe que el encargo pedía

1. Añadir `tests/aceptacion/generar-reporte.mjs` que importe `calcularCobertura` de `lib-cobertura.mjs` y emita `reports/aceptacion-2026-10-15.md` (se conserva el nombre del encargo): tabla requisito → prueba → estado para los 367, porcentaje ejecutable por prioridad, lista de xfail y de bloqueados con su issue. Generado, no copiado a mano: 367 filas manuales introducen errores.
2. Fecha de generación y corrida de la Fase 1 citadas dentro del reporte.

Gate: el resumen del reporte cuadra con el resumen que imprime el trinquete.

## Fase 3 — Lectura humana de `bloqueados.json`

1. Quitar la plantilla `VT-EXEMPLO-000`.
2. Revisar las 25 entradas reales una a una: ¿alguna usa #348/#94 para tapar un criterio que sí se puede probar en el repo? (Candidato a escrutinio: VT-SEC-VULN-001, que podría tener puerta `pnpm audit` en repo; las 6 con `doc` VT-REQ-GOV/PRI/BLD deben pasar a issue si existe.) Las que se puedan probar se convierten en prueba o en xfail con issue; las que no, quedan como justificadas con razón accionable e issue — el trinquete ya exige ambos.
3. El criterio de revisión: una entrada bloqueada debe señalar algo que este repositorio **no pueda** ejecutar ni simular (operación de despliegue, decisión humana, proceso de gobernanza).

Gate: trinquete verde tras el cambio y recuento de bloqueados coherente con el informe.

## Fase 4 — Revisión y commit del trabajo real

1. Revisar línea a línea `docs/architecture/09-api-endpoints.md`: verificar las cifras regeneradas contra `generated/INVENTARIO.md` y que `contrato-openapi.test.ts` sigue en distancia 0 (217 servidas = 216 producción + `POST /test/session` del arnés). Es cambio de contenido válido de la sesión; se versiona en su propio commit, separado de la suite.
2. Commits path-scoped, al estilo del repo, un commit por frente y PR por frente según el encargo:
   1. `apps/api/src/aceptacion/` + `apps/web/src/aceptacion/` (suite + arnés),
   2. `tests/aceptacion/` (trinquete, requisitos, bloqueados, generador de reporte),
   3. `reports/aceptacion-2026-10-15.md`,
   4. `docs/architecture/09-api-endpoints.md` (tras la revisión 1).
   Cada PR con el template `.github/pull_request_template.md` y el recibo de la Fase 1 adjunto.
3. Base: el main local tiene merges sin empujar (L-242..L-247). Acordar la base de las ramas (origin/main) antes de abrirlas; no empujar el main local a medias (ver skill `integrar-rama`).

Gate: PRs abiertos y enlazados; `git status` libre de todo lo del encargo.

## Fase 5 — Cerrar el encargo: 160 P1 y 4 P2 restantes

El 84 % del encargo sigue abierto. Reglas anti-repetición, nacidas de esta sesión:

1. Una ola por módulo, y **cada ola termina con su recibo de vitest en la misma tarea**. Ola sin recibo = ola no hecha (regla que habría atrapado a agent-1, agent-5 y agent-7).
2. Ventana de cuota: los 403 de «5-hour usage limit» cayeron a las 03:21 y 13:30 con el panel luego en 0 %. Olas cortas que quepan en la ventana; si la cuota rechaza, se hace checkpoint (commit) antes de reintentar, no se martillea.
3. Al declarar el cierre, extender el trinquete para que P1 (y luego P2) sin cobertura también lo pongan rojo — hoy solo fuerza P0/P0-P1.

Gate: 367/367 con demostración ejecutable o justificación escrita; encargo cerrado y PRs mergeados.

## Criterio de éxito del plan

- Una corrida única API+web verde con logs archivados (Fase 1).
- `reports/aceptacion-2026-10-15.md` existe y cuadra con el trinquete (Fase 2).
- `bloqueados.json` sin plantilla y revisado por humano (Fase 3).
- Suite, trinquete, reporte y doc 09 versionados en PRs con recibo (Fase 4).
- Plan de ataque escrito para los 164 requisitos restantes, con reglas de ola (Fase 5).

Orden de ejecución: 0 → 1 → 2 → 3 → 4 obligatorio y secuencial; 5 arranca en cuanto 4 deja libre el trinquete.
