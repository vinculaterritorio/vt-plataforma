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

Rechazado por Codex en la verificación independiente (corrección 1/3). Dos
criterios globales siguen sin cumplirse; no se declaran cumplidos:

| Criterio | Estado | Por qué |
|---|---|---|
| Project «V1.0 Readiness» de `vinculaterritorio` | **No cumplido** | Existe como nº 4 de `cherrera0001` (`03-project.log`). `vinculaterritorio` es cuenta de **usuario** (`01-preflight.log`) y la cuenta activa no puede crearle Projects. Pendiente: acceso o decisión del propietario, consultada por Codex. No se crean más Projects, no se cambia de cuenta, no se borra el nº 4. |
| `pnpm verify:quick` verde | **No cumplido** | `EXIT=1` (`06-verify-quick.log`). Fallan «memoria de aprendizaje» (LEARN-037/038) y «pruebas de los guiones» (`actual 0 / expected 1`). Es R27-P0-01, preexistente en `666c336` y asignado a E1 #231 y E2 #232. Este encargo no toca producto ni checks. |

## Ficheros

| Fichero | Qué acredita |
|---|---|
| `01-preflight.log` | `origin/main` y base de la rama = `666c336`; cuenta activa `cherrera0001` con scope `project`; `vinculaterritorio` es `User`; repo `PRIVATE`; DOCKER_OK; pnpm 9.12.0, node v24.19.0 |
| `02-labels.log` | 12 labels del §2.1 con color y descripción. `P0`/`P1` figuran como `p0`/`p1`: ya existían y GitHub no distingue mayúsculas |
| `03-project.log` | Project nº 4: 24 ítems, 6 campos propios con sus opciones, 3 vistas; `gh project list --owner vinculaterritorio` → 0 |
| `04-issues.log` | 24 issues `readiness-v1`, 24 abiertas, 10 con `decision-humana`; 0 títulos duplicados en el repositorio |
| `05-reabiertas.log` | #71 y #67 abiertas con el comentario de reapertura §3.3; 1 brief en cada una de las 10 decisiones; #238 corregida |
| `06-verify-quick.log` | `pnpm verify:quick` y la variante `--seguir`, ambas `EXIT=1`, con la lista de pasos |

## Lectura de los conteos

- **Duplicados.** `04-issues.log` busca títulos repetidos en todo el repositorio: ninguno. La segunda comprobación agrupa por hallazgo y devuelve `R27-P0-01: 231,232` y `R27-P0-02: 233,234`. **No son duplicados:** la tabla 3.1 del prompt asigna dos issues distintas a cada uno de esos hallazgos (esquema y prueba; `gate` y Playwright).
- **`bloque_evidencia=true` en #71 y #67** significa que el comentario de reapertura **exige** el bloque `## Evidencia` para cerrar. No hay evidencia de cierre todavía: E8 y E9 no se han ejecutado.
- **Vistas.** Tablero agrupa por el `Status` nativo, no por Estado; Tabla no tiene orden. La mutación `createProjectV2View`/`updateProjectV2View` acepta nombre, layout, filtro y campos visibles, pero no agrupación ni orden. Pendiente manual en la interfaz. No se afirma que estén configuradas.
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
