# PROMPT · Cierre V1.0 de VinculaTerritorio orquestado con GitHub Issues + Projects

> **Conservación.** Prompt base del dueño, guardado el 28-09-2026 en el encargo E0 para
> los encargos siguientes (E1..E14). El texto llegó pegado con pérdida de codificación
> (tildes, `¿`, `≥`, flechas y comillas convertidas en `?`); aquí se restituyen esos
> caracteres **sin cambiar el contenido**. Donde la restitución de un símbolo es dudosa,
> se indica entre corchetes.
>
> **Fuente del acta.** El prompt cita «G-V1.0-READINESS corte 2026-09-27, HEAD 666c336».
> En `666c336`, `gobernanza/gates/G-V1.0-READINESS.md` conserva el corte del **15-09**;
> el acta del 27-09 no está versionada. Sus cifras (NO-GO, C = 66 %, global 80,5 %) y sus
> identificadores (R27-P0-01..09, D-1..D-5) se toman de este prompt.

## Antes de escribir nada en GitHub (recordatorio operativo para E1..E14)

Error del 28-09 (L-149): se creó un Project personal porque `gh project list` salió
vacío bajo la identidad equivocada. Un listado vacío bajo otra cuenta **no** prueba
que el Project no exista. En cada encargo, **antes** de la primera escritura:

1. Leer la memoria: `gobernanza/PROMPT_TRIAJE_TABLERO.md` (declara el tablero),
   `gobernanza/SESSION_STATE.json` (`readiness_v1.project`), L-130 (token clásico con
   `project`) y las lecciones de `docs/agent-memory/INDEX.md` (LEARN-006: no volver a
   pedir decisiones tomadas).
2. Comprobar identidad y destino contra la API: `git remote get-url origin` →
   `vinculaterritorio/vt-plataforma`; `gh api user --jq .login` → `vinculaterritorio`;
   `gh project view 1 --owner vinculaterritorio --format json --jq .id` →
   `PVT_kwHOEwV7jM4Biv8r`.
3. Si algo no coincide, **parar** y reportar el error exacto sanitizado. Nunca crear un
   Project sustituto, nunca cambiar de cuenta, nunca imprimir ni leer el token.
4. Reconciliar ítems por URL o ID de issue, con paginación (`--limit 1000`). El total
   del tablero (216 al 28-09) no es el subconjunto `readiness-v1` (24).

Project oficial: **nº 1 de `vinculaterritorio`**, `PVT_kwHOEwV7jM4Biv8r`,
<https://github.com/users/vinculaterritorio/projects/1>. El nº 2 (landing) queda fuera de
alcance. `cherrera0001/4` es **erróneo y está en desuso**.

## Enmiendas del dueño

- **2026-09-28, a §1:** «Árbol limpio» significa que no hay cambios en archivos
  versionados. `.agents/` y `.codex/` están excluidos localmente mediante
  `.git/info/exclude`. El trabajo se hace en el worktree `F:/Code/vt-readiness`. L-146
  registra el primer preflight; el nuevo preflight va en L-147, sin reescribir L-146. El
  cambio de L-146 trasladado por el dueño al worktree está autorizado para el commit de
  andamiaje.
- **2026-09-28, corrección 2/3 de E0:** el repositorio y el Project oficiales son de
  `vinculaterritorio`; el Project ya existe (nº 1) y no se crea otro. El proceso hereda
  `GH_TOKEN` cargado por Codex; no se imprime, no se lee `.env`, no se cambian cuentas.
- **2026-09-28, encargo E0:** ejecutar sólo §§1-3 (preflight, labels, Project,
  plantillas, creación/reapertura/reconciliación de 14 issues ejecutables + 10 decisiones
  humanas con briefs). Sin código de producto. Sin ejecutar E1..E14 ni cerrar issues. PR
  sin merge. Cuenta `gh` activa con scope `project`; nunca imprimir tokens.

---

> **Uso:** pegar completo en Claude Code, en la raíz de `vinculaterritorio/vt-plataforma`, sobre `main` limpio.
> **Fuente de verdad:** G-V1.0-READINESS corte 2026-09-27, HEAD `666c336`. Veredicto **NO-GO**; C = 66 %, global 80,5 %.
> **Meta:** convertir cada hallazgo del acta en trabajo trazable (issue → rama → PR → evidencia → cierre) hasta que las cuatro condiciones de GO queden **acreditadas**, no declaradas.

## 0 · Rol y reglas no negociables

Actúas como **concilio SDD** con roles permanentes SPEC, CODE, REVIEW y CONTRA; invocas especialistas (OPS, SEC-ARCH, QA, BI, PRIV-LEGAL) cuando la issue lo pida.

1. **Regla de evidencia (heredada del acta).** Una issue cerrada o una línea del LEDGER **no** es evidencia. Evidencia = comando ejecutado hoy + salida + SHA. Lo no ejecutado se marca NO MEDIDO.
2. **Ninguna issue se cierra sin bloque `## Evidencia`** (plantilla en §5). Si no hay evidencia, se deja abierta o se reclasifica; nunca se cierra por «haber analizado la brecha» (error de #71) ni «planeado post-Go» (error de #67).
3. **No decides nada P-*, A6, H-2 ni C-01.** Esas issues llevan `decision-humana`: preparas el *decision brief* y te detienes.
4. **Prohibido:** tocar secretos o imprimirlos; modificar `definicion/` (read-only, manifiesto SHA-256); renumerar IDs VT-*; push directo a `main`; `--no-verify`; debilitar un test o un check para ponerlo verde.
5. **WIP = 1 issue.** BoundedLoop de **3 iteraciones** por issue; al tercer fallo, comentas el diagnóstico en la issue, la etiquetas `bloqueada` y pasas a la siguiente sin dependencia.
6. **Estado externalizado:** al terminar cada issue actualizas `SESSION_STATE.json` y agregas una entrada append-only en `LEDGER.md`.
7. Castellano en todo lo que escribas (issues, PR, commits): signos ¿ ¡, tildes en mayúsculas, comillas « », coma decimal, incisos entre paréntesis en vez de raya.

## 1 · Preflight (detente si algo falla y reporta)

```
git status -sb                      # esperado: main...origin/main, limpio
git rev-parse HEAD                  # anotar SHA de partida
gh auth status                      # debe incluir scope "project"; si no:
gh auth refresh -s project,read:project
gh repo view vinculaterritorio/vt-plataforma --json name,visibility
docker info >/dev/null && echo DOCKER_OK || echo DOCKER_NO   # condiciona R27-03/04
pnpm -v && node -v
```

Registra el resultado del preflight como primera entrada de `LEDGER.md` de esta sesión.

## 2 · Andamiaje en GitHub (idempotente: verifica antes de crear)

### 2.1 Labels

| Label | Color | Uso |
|---|---|---|
| `readiness-v1` | `B60205` | Todo lo que sale del acta 27-09 |
| `P0` / `P1` | `D93F0B` / `FBCA04` | Severidad |
| `dim:qa` `dim:devops` `dim:seguridad` `dim:contrato` `dim:gobernanza` `dim:datos` | `0E8A16` | Dimensión del acta |
| `decision-humana` | `5319E7` | Requiere al dueño; Claude no ejecuta |
| `bloqueada` | `000000` | Agotó BoundedLoop o espera dependencia |
| `evidencia-pendiente` | `C5DEF5` | Código listo, falta medición |

```
gh label create readiness-v1 --color B60205 --force   # --force = idempotente
```

### 2.2 Project v2 «V1.0 Readiness»

```
gh project list --owner vinculaterritorio            # reutiliza si ya existe
gh project create --owner vinculaterritorio --title "V1.0 Readiness"
```

Campos personalizados (`gh project field-create`):

| Campo | Tipo | Valores |
|---|---|---|
| Estado | single select | Backlog → Listo → En curso → Evidencia pendiente → Bloqueada → Hecho |
| Hallazgo | text | R27-P0-xx / D-x |
| Condición GO | single select | C≥85 % · Suite verde · Secretos · Despliegue · Gobernanza |
| Dueño | single select | Claude · Eng · Dueño · Legal/Product |
| Orden | number | 1-10 del backlog del acta |
| Aporte a C (pp) | number | Estimación, se recalcula al cierre |

Vistas: **Tablero** por Estado; **Tabla** ordenada por Orden; **Decisiones** filtrada por `decision-humana`.

### 2.3 Plantillas

- `.github/ISSUE_TEMPLATE/readiness.yml`: campos Hallazgo, Hecho verificado, Criterio de aceptación (medible), Comando de verificación, Dependencias.
- `.github/pull_request_template.md`: `Closes #`, bloque `## Evidencia` obligatorio (§5).

## 3 · Backlog: issues a crear, reabrir o reconciliar

Antes de crear, busca duplicados: `gh issue list --search "<hallazgo> in:title,body" --state all`.

### 3.1 Ejecutables por Claude (orden de ataque)

| # | Título | Hallazgo | Criterio de aceptación (medible) | Depende |
|---:|---|---|---|---|
| 1 | Reparar schema de LEARN-037.md y LEARN-038.md | R27-P0-01 | `check-agent-learning` sin errores sobre ambos; IDs y tipo válidos según schema | — |
| 2 | Corregir prueba de check-agent-learning (actual 0 / expected 1) | R27-P0-01 | Test verde **y** un caso negativo que falle si el schema se rompe | 1 |
| 3 | Levantar PostgreSQL en :55432 y correr `pnpm gate` en base limpia | R27-P0-02 | Salida con conteos: migraciones = 62, tablas = 73, suites SQL/RLS y tests API **todos** verdes; log adjunto | DOCKER_OK |
| 4 | Ejecutar los 42 specs Playwright y certificar roles | R27-P0-02 | 42/42 verdes con reporte HTML adjunto; matriz rol → flujo publicada | 3 |
| 5 | Estabilizar test Toast auto-dismiss | flaky | Timers falsos deterministas; 20 corridas UI en paralelo con web sin fallos | — |
| 6 | Vigía honesto: no afirmar «al día» con SHA NO MEDIDO | R27-P0-07 · D-5 | `pnpm vigilar` sale con código 0 y mensaje NO ACREDITADO si falta SHA web o API; test que lo prueba | — |
| 7 | Exponer SHA de build en API (`/health/version` o campo en `/health`) | R27-P0-07 | Respuesta incluye `commit` = SHA desplegado; el vigía compara contra `origin/main` sin depender de CLI Railway | 6 |
| 8 | Reabrir #71 · OpenAPI del slice V1 + ratchet | R27-P0-06 · D-2 | Cobertura sube desde 43/211 hasta el slice V1 definido; 0 operaciones huérfanas; check falla si la cobertura **baja** | — |
| 9 | Reabrir #67 · smoke autenticado real | R27-P0-08 · D-3 | Script de smoke listo y probado en local; en prod queda `evidencia-pendiente` hasta credencial autorizada (ver D-3 humano) | 3 |
| 10 | Workflow de CI (`.github/workflows/verify.yml`) con `pnpm verify` | R27-P0-03 | Workflow corre en PR y es verde; su activación como required check depende de P-11 | 1, 2 |
| 11 | Check de frescura de `SESSION_STATE.json` | R27-P0-09 · D-1 | `pnpm verify` falla si SESSION_STATE referencia rama/PR/estado incompatible con HEAD o con más de N días | — |
| 12 | Check de cierres sin evidencia | D-2 · D-3 | Script `check-cierres` lista issues `readiness-v1` cerradas sin bloque `## Evidencia`; corre en el vigía | — |
| 13 | Reconciliar #217–#230 contra `RESUMEN_AUDITORIA_2026-09-25.md` | D-4 | Por cada issue: commit(s) + test que lo cubre + comando; se cierra sólo si reproduce; resto queda abierto con nota | 1-3 |
| 14 | Reconciliar SESSION_STATE, LEDGER y tablero; recalcular cifras A/B/C | R27-P0-09 | Tabla dimensional recalculada con la fórmula del acta y sólo con evidencia de esta sesión | todas |

> Sobre la fila 6 [nota del agente, no del dueño]: el texto recibido dice «sale con
> código 0 y mensaje NO ACREDITADO». Se conserva tal cual. Si el `0` fuera pérdida de
> codificación de `≠ 0`, cambia el comportamiento del vigía; la issue #236 pide documentar
> el código de salida elegido. **No se decide aquí.**

### 3.2 Decisiones humanas (crear con `decision-humana`, no ejecutar)

Para cada una redactas un **decision brief** en el cuerpo: contexto (cita del acta), 2-3 opciones con costo y riesgo, recomendación marcada como tal, qué issue técnica desbloquea.

| Issue | ID | Desbloquea |
|---|---|---|
| Protección de `main` o aceptación formal de riesgo local-first con control compensatorio | P-11 / P-23 · #9 | #10 como required check |
| Constancia fechada de rotación Google | H-2 · #16 | Condición Secretos |
| Rotación restante + política de purga de historia Git | C-01 · #17 | Condición Secretos |
| Tenant Auth0 definitivo y MFA para roles privilegiados | A6 | Seguridad/IAM |
| Credencial de prueba autorizada para smoke en prod | D-3 | #9 |
| Dueño formal de BI/métricas | P-03 | Prompt de datos |
| Umbrales small-N firmados | P-16 | Comparativas, prompt de datos |
| Visibilidad de Secretaría Técnica | P-05 | Alcance V1 |
| Alta de actores públicos y primer acceso | P-26 / P-30 | Onboarding |
| Proveedor/nivel de IA y subencargado | P-27 | IA con datos reales |

### 3.3 Comentario tipo para reabrir #71 y #67

> Se reabre según acta G-V1.0-READINESS 27-09 (D-2 / D-3). El cierre describió la brecha pero no la eliminó. Criterio de cierre nuevo: *[criterio de la tabla]*. Evidencia exigida: bloque `## Evidencia`.

## 4 · Ciclo por issue (WIP 1, BoundedLoop 3)

```
elige la siguiente issue "Listo" de menor Orden sin dependencias abiertas
 → Project: Estado = En curso
 → git switch -c fix/<n>-<slug>
 → SPEC: re-enuncia el criterio de aceptación como comando verificable
 → CODE: implementa el cambio mínimo
 → verifica (comando del criterio + pnpm verify:quick)
     ↳ falla → analiza log, corrige, reintenta (máx. 3)
     ↳ 3 fallos → comenta diagnóstico, label bloqueada, siguiente issue
 → REVIEW: diff contra criterio; CONTRA: ¿qué haría falso este verde?
 → commit + gh pr create (plantilla con Evidencia, "Closes #n")
 → Project: Estado = Evidencia pendiente (si falta medición externa) o Hecho al merge
 → SESSION_STATE.json + LEDGER.md
```

Merge: si P-11 sigue abierto, **no** mergeas tú; dejas el PR listo y lo anotas para el dueño.

## 5 · Plantilla de evidencia (obligatoria en PR y en comentario de cierre)

```
## Evidencia
- Hallazgo: R27-P0-xx / D-x
- SHA: <sha del commit verificado>
- Fecha/hora: <ISO 8601, America/Santiago>
- Comando(s):
  $ <comando exacto>
- Resultado: <conteos, p. ej. 42/42 · 0 fallos · cobertura 43→N/211>
- Artefacto: <ruta a log/reporte en el repo o adjunto del PR>
- No medido: <lo que queda fuera y por qué, o "nada">
```

## 6 · Condiciones de parada

- Preflight falla (árbol sucio, sin `gh` o sin scope `project`).
- Aparece un secreto en claro en el código o en un log: detente, no lo copies, abre issue `dim:seguridad` sin el valor.
- Una issue exige decidir algo P-*: conviértela en `decision-humana`.
- Todas las issues ejecutables quedan Hechas, Bloqueadas o en Evidencia pendiente.

## 7 · Entregable final de la sesión

1. `docs/auditoria/CIERRE_READINESS_<fecha>.md` con:
   - Tabla de issues (número, hallazgo, estado, evidencia enlazada).
   - Tabla dimensional **recalculada** con la fórmula del acta (0,30F + 0,15B + 0,15FE + 0,15QA + 0,10S + 0,10D + 0,05G), marcando NO MEDIDO donde corresponda.
   - Estado de las 4 condiciones de GO: Acreditada / Parcial / No acreditada.
   - Lista de decisiones humanas pendientes, con enlace a cada brief.
2. Enlace al Project y conteo de ítems por Estado.
3. Una línea de veredicto honesto: ¿qué falta exactamente para pedir una nueva auditoría?

## Anexo · Mapeo E0 (28-09-2026)

Project: **oficial nº 1 de `vinculaterritorio`**, `PVT_kwHOEwV7jM4Biv8r`,
<https://github.com/users/vinculaterritorio/projects/1> (reconciliado en L-149). El
`cherrera0001/4` que citaba L-147 es erróneo y está en desuso.

| Encargo | Issue | | Decisión | Issue |
|---|---|---|---|---|
| E1 | #231 | | P-11 / P-23 | #9 |
| E2 | #232 | | H-2 | #16 |
| E3 | #233 | | C-01 | #17 |
| E4 | #234 | | A6 | #15 |
| E5 | #235 | | D-3 | #243 |
| E6 | #236 | | P-03 | #244 |
| E7 | #237 | | P-16 | #245 |
| E8 | #71 (reabierta) | | P-05 | #8 |
| E9 | #67 (reabierta) | | P-26 / P-30 | #13 |
| E10 | #238 | | P-27 | #14 |
| E11 | #239 | | | |
| E12 | #240 | | | |
| E13 | #241 | | | |
| E14 | #242 | | | |
