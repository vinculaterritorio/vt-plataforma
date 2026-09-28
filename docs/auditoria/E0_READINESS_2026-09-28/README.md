# Evidencia E0 · cierre V1.0 readiness (28-09-2026)

Salidas conservadas de los comandos del encargo E0 (andamiaje GitHub, §§1-3 de
`gobernanza/PROMPT_CIERRE_V1.0_GITHUB.md`). Cada fichero empieza por el comando
exacto (`$ …`) y sigue con su salida. **Sanitizado:** las líneas de token de
`gh auth status` se filtran con `grep -vi token`; sólo se conservan los nombres de
los scopes. No hay valores de secreto.

Capturado el 28-09-2026 sobre la rama `chore/readiness-andamiaje`
(`HEAD` = `4e42137` + los cambios de esta corrección; base `origin/main` =
`666c33654f4eb5f2a69e548e17740d61eb9f1641`).

## Estado de E0: **NO APROBADO** (evidencia pendiente)

Rechazado por Codex (correcciones 1/3 y 2/3). Estado de los dos criterios globales
tras la corrección 2/3:

| Criterio | Estado | Por qué |
|---|---|---|
| Project oficial de `vinculaterritorio` | **Reconciliado (corrección 2/3)** | Se reutiliza el Project **oficial nº 1** `PVT_kwHOEwV7jM4Biv8r`, «VinculaTerritorio Plataforma Backlog (2026-09-07)», que ya existía (`07-…antes.log`, `08-…despues.log`). No se creó otro. Pendiente de verificación independiente de Codex. |
| `pnpm verify:quick` verde | **No cumplido** | `EXIT=1` (`06-verify-quick.log`). Fallan «memoria de aprendizaje» (LEARN-037/038) y «pruebas de los guiones» (`actual 0 / expected 1`). Es R27-P0-01, preexistente en `666c336` y asignado a E1 #231 y E2 #232. Este encargo no toca producto ni checks. |

### Corrección de una afirmación falsa (corrección 2/3)

`01-preflight.log` y `03-project.log` se capturaron con la identidad **`cherrera0001`**.
Bajo esa identidad, `gh project list --owner vinculaterritorio` devolvió 0 y
`gh project create --owner vinculaterritorio` fue rechazado. **Eso no demostraba que
el Project no existiera:** los Projects privados de un usuario no se listan para otra
cuenta. El Project oficial nº 1 existía desde el 07-09, estaba declarado en
`gobernanza/PROMPT_TRIAJE_TABLERO.md` y L-130 documentaba el token clásico con
`project`. **El Project `cherrera0001/4` es incorrecto y ya no se usa.** No se borra
(no hay autorización) ni se modifica (habría que cambiar de cuenta). `03-project.log`
se conserva como registro de ese error, no como evidencia del tablero.

## Ficheros

| Fichero | Qué acredita |
|---|---|
| `01-preflight.log` | `origin/main` y base de la rama = `666c336`; cuenta activa `cherrera0001` con scope `project`; `vinculaterritorio` es `User`; repo `PRIVATE`; DOCKER_OK; pnpm 9.12.0, node v24.19.0 |
| `02-labels.log` | 12 labels del §2.1 con color y descripción. `P0`/`P1` figuran como `p0`/`p1`: ya existían y GitHub no distingue mayúsculas |
| `03-project.log` | **Project erróneo** `cherrera0001/4` (ya no se usa), capturado bajo la identidad equivocada; su `gh project list --owner vinculaterritorio` → 0 **no** prueba inexistencia |
| `04-issues.log` | 24 issues `readiness-v1`, 24 abiertas, 10 con `decision-humana`; 0 títulos duplicados en el repositorio |
| `05-reabiertas.log` | #71 y #67 abiertas con el comentario de reapertura §3.3; 1 brief en cada una de las 10 decisiones; #238 corregida |
| `06-verify-quick.log` | `pnpm verify:quick` y la variante `--seguir`, ambas `EXIT=1`, con la lista de pasos |
| `07-project-oficial-antes.log` | Identidad `vinculaterritorio`; Projects nº 1 (201 ítems) y nº 2 (landing, fuera de alcance); 19 campos y 5 vistas del nº 1; 9 de las 24 issues ya presentes (faltaban #231..#245); Status/Priority previos de esas 9 |
| `08-project-oficial-despues.log` | nº 1 con 216 ítems (201 + 15), 0 duplicados por URL, 24/24 del subconjunto con Estado; 6 campos nuevos; 5 vistas previas intactas + 3 «Readiness ·»; 192 ítems ajenos sin campos readiness |

## Lectura de los conteos

- **Duplicados.** `04-issues.log` busca títulos repetidos en todo el repositorio: ninguno. La segunda comprobación agrupa por hallazgo y devuelve `R27-P0-01: 231,232` y `R27-P0-02: 233,234`. **No son duplicados:** la tabla 3.1 del prompt asigna dos issues distintas a cada uno de esos hallazgos (esquema y prueba; `gate` y Playwright).
- **`bloque_evidencia=true` en #71 y #67** significa que el comentario de reapertura **exige** el bloque `## Evidencia` para cerrar. No hay evidencia de cierre todavía: E8 y E9 no se han ejecutado.
- **Vistas (nº 1).** «Readiness · Tablero» agrupa por el `Status` nativo, no por Estado; «Readiness · Tabla» no tiene orden. `createProjectV2View`/`updateProjectV2View` aceptan nombre, layout, filtro y campos visibles, pero no agrupación ni orden. Pendiente manual en la interfaz. No se afirma que estén configuradas.
- **Campos reutilizados (nº 1).** `Status` (Todo/In progress/Done) y `Priority` (P0/P1/P2) ya existían y se reutilizan: los 15 ítems nuevos quedan en `Todo` con su prioridad; #67 y #71 pasan de `Done` a `Todo` porque se reabrieron. La prioridad de las 9 issues preexistentes **no se tocó**, aunque en 6 de ellas difiere de la label `p0`/`p1` de readiness (Priority frente a label: #8 P0/p1, #9 P1/p0, #13 P0/p1, #15 P0/p1, #67 P1/p0, #71 P2/p0; ver `04-issues.log` y `08-…despues.log`). Estado, Hallazgo, Condición GO, Dueño, Orden y Aporte a C no tenían equivalente y se crearon.
- **«Aporte a C (pp)»** está vacío a propósito: el acta no da cifras por issue.

## Mapeo (24 issues)

| Encargo | Issue | Hallazgo | | Decisión | Issue |
|---|---|---|---|---|---|
| E1 | #231 | R27-P0-01 | | P-11 / P-23 | #9 |
| E2 | #232 | R27-P0-01 | | H-2 | #16 |
| E3 | #233 | R27-P0-02 | | C-01 | #17 |
| E4 | #234 | R27-P0-02 | | A6 | #15 |
| E5 | #235 | flaky | | D-3 | #243 |
| E6 | #236 | R27-P0-07 / D-5 | | P-03 | #244 |
| E7 | #237 | R27-P0-07 | | P-16 | #245 |
| E8 | #71 (reabierta) | R27-P0-06 / D-2 | | P-05 | #8 |
| E9 | #67 (reabierta) | R27-P0-08 / D-3 | | P-26 / P-30 | #13 |
| E10 | #238 | R27-P0-03 | | P-27 | #14 |
| E11 | #239 | R27-P0-09 / D-1 | | | |
| E12 | #240 | D-2 / D-3 | | | |
| E13 | #241 | D-4 | | | |
| E14 | #242 | R27-P0-09 | | | |

## Fuente del acta

`gobernanza/gates/G-V1.0-READINESS.md` en `666c336` es el **corte del 15-09**. El
acta del 27-09 no está versionada; sus cifras e identificadores salen del prompt.
