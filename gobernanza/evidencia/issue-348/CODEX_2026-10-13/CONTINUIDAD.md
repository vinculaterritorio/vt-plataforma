# Continuidad de #348 — 2026-10-13

Sesión: `348-smoke-roles-20261013`  
Worktree: `F:/Code/VT-codex-348-smoke`  
Rama: `codex/348-smoke-roles-20261013`  
Base evaluada: `5bcde05f80993d5498e373b21e5cbc3a3bec5228` (origin/main al crear el worktree)

## Alcance en curso

Criterios 1–3 de #348: denominador web, expectativas por cinco perfiles/contextos y una respuesta 404 indistinguible para recurso ajeno frente a inexistente por perfil. El criterio 4 exige cuenta de producción que sólo puede crear el dueño; queda NO MEDIDO y no se ejecutó.

## Medición estática reproducible en la base

`scripts/check-rutas-huerfanas.mjs` leyó el repositorio en el SHA base: 202 llamadas literales, 194 en servicios efectivamente usados, 186 operaciones únicas (método + plantilla de ruta), cero llamadas/decoradores ilegibles. `docs/api/smoke-prod-burp-set.json` tiene 28 filas, 28 operaciones únicas que intersectan ese universo; quedan 158 de 186 pendientes (15.1% cubierto). `node scripts/smoke-prod-burp-set.mjs --cobertura` enumera pendientes y devuelve 1 mientras existan; no es un verde de cierre.

No se interpreta este conteo como autorización probada ni como corridas por rol. Las 186 rutas son el denominador estático observado; rutas resueltas en runtime/contexto y datos de respuesta siguen requiriendo corroboración.

## Hallazgo y cambio en curso

El runner aceptaba 401 si una fila lo incluía (la fila de reemplazo admitía `[400,401,403,409]`). Una sesión inválida podía aparecer verde. Ahora `juzgar` rechaza 401 siempre con resultado NO MEDIDO. Se añadió medición de cobertura deduplicada y salida 1 mientras haya rutas pendientes. El set ahora declara cinco perfiles con contexto esperado y política esperada para cada una de las 28 filas existentes; el runner requiere `SMOKE_PROFILE`, valida `GET /session` contra tipo/rol/plataforma esperados y obtiene la cookie de `VT_SID_FILE_<PERFIL>` (o la variable genérica sólo para la invocación explícita). Las expectativas de esas filas se basan en `policy.guard` y pruebas HTTP existentes, revisadas por backend.

Verificación enfocada tras las correcciones de QA: `node --test scripts/pruebas/smoke-prod-burp-set.test.mjs` — 12/12; JSON parseable; `git diff --check` — limpio. QA revisó el flujo del agregador estáticamente; no ejecutó pruebas ni HTTP (NO MEDIDO). No se ejecutaron suites amplias, navegador, Docker, API, base de datos ni producción.

Guardia de matriz medida sin secretos: `SMOKE_PROFILE=all` sin los cinco archivos externos informó los nombres faltantes y devolvió 2 antes de cualquier request. Con las 158 operaciones pendientes, el output registra cobertura incompleta y un runner normal devuelve 1 incluso si las 28 filas pasan.

El inventario exacto de esas 158 operaciones se conserva en `OPERACIONES_PENDIENTES.txt` junto a este registro, generado por `--cobertura` (exit 1). Cada ruta allí es plantilla estática; requiere ruta real y fixture/contexto antes de agregar expectativa HTTP.

## Pendiente / NO MEDIDO

- Extender las operaciones del set hasta las 186 detectadas, sin asignar expectativas HTTP especulativas; ficha/edición de capacidades, desafíos, invitaciones, exportaciones y documentos están entre las faltantes.
- Ejecutar el humo con las cinco sesiones/contextos, entradas válidas y recursos desechables, sin compartir cookies/bases.
- Correr sesiones independientes con entradas válidas y recursos desechables, sin compartir cookies/bases.
- Comparar por perfil recurso ajeno existente con ID inexistente, saneando sólo valores de correlación y demostrando 404 indistinguible.
- El runner permite `SMOKE_PROFILE=all` y exige los cinco archivos `VT_SID_FILE_<PERFIL>`; invoca secuencialmente cada perfil en un proceso aislado y no hereda `VT_SID` genérico. Prueba unitaria cubre el requisito, pero la matriz HTTP queda NO MEDIDO porque no se proporcionaron sesiones externas.
- QA detectó que el agregador admitía un set reducido y podía dar exit 0 con las 158 operaciones pendientes. Corregido: valida exactamente los cinco IDs y cada invocación devuelve 1 con cobertura incompleta. Tests agregados para set truncado y códigos 1/2 de un hijo.
- Criterio 4: el dueño debe crear la cuenta dedicada; no se ha accedido a producción ni se guarda cookie.
- Reconciliar `origin/main` antes de integrar; no se integró ni publicó esta rama.

## Dictamen hasta este punto

No cerrar #348 ni presentar la entrega parcial como terminada. El set cubre 28/186 (criterio 1 incompleto); la matriz escrita para esas filas y la validación de perfil no sustituyen las cinco corridas HTTP ni el criterio de aislamiento 404 (criterios 2–3 NO MEDIDO). Criterio 4 sigue bloqueado por la cuenta del dueño.

## Project oficial y concilio

Tras medir 186 operaciones únicas frente a sólo 28 entradas actuales y revisar el producto cartesiano de roles/aislamiento, Project oficial actualizado por API a `Priority=P1`, `Size=XL`, `Status=In progress`, `Estado=En curso`. El ítem sigue abierto. El comentario de avance está publicado en #348 (`6156580576`), sin datos sensibles.

Dictámenes recibidos: backend mapeó expectativas explícitas para las 28 filas actuales y advierte que deben usarse recursos válidos y contexto activo; BI exige deduplicar método+ruta y no inferir small-N desde estados; frontend detecta operaciones faltantes en capacidades, desafíos/invitaciones, exportaciones y documentos; QA/CONTRA encontró falsos verdes del agregador, que se corrigieron, y confirma que el resultado sigue NO MEDIDO por revisión estática. El runner exige cinco sesiones, perfil exacto y cobertura íntegra para devolver 0. UI/UX confirma N/A porque no cambia interfaz. No hay gate UI.

El código de `--cobertura` devuelve 1 si quedan operaciones. Medido: `operaciones_web=186 set=28 cubiertas=28 pendientes=158`, exit 1 y 158 líneas `PENDIENTE`. Prueba enfocada actual: 12/12; `git diff --check` limpio.
