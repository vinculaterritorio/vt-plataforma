# #242 · Reconciliación de SESSION_STATE, LEDGER y tablero — 02-10-2026

Medido el 02-10-2026 desde un worktree de `main` en `698c4c5`. Sólo lectura sobre
GitHub y producción. Cada cifra lleva la orden que la produjo; lo que no se
midió dice **NO MEDIDO** y por qué.

## 1 · Árbol

| Qué | Valor | Orden |
|---|---|---|
| Commit de partida | `698c4c52bfbe194379e658c81c3ffcc015c162f2` | `git rev-parse HEAD` (antes de los commits de este encargo) |
| `origin/main` | `e0afd12338f1008060dc4723dffef198041477c6` (01-10 19:48 -03) | `git rev-parse origin/main` |
| `698c4c5` frente a `origin/main` | 8 por delante, 0 por detrás | `git rev-list --count origin/main..HEAD` y al revés |
| `main` local al terminar | `3c7e17d`, **11** por delante de `origin/main` | `git rev-list --count origin/main..main` |
| Qué añade `main` sobre `698c4c5` | 3 commits: `5630b4d`, `f674087`, `3c7e17d` (#276 y T-05 de #4); no tocan `gobernanza/`, `CLAUDE.md` ni la memoria | `git log --oneline 698c4c5..main` · `git diff --stat 698c4c5 main -- gobernanza CLAUDE.md docs/agent-memory` |
| `pnpm verify` sobre `698c4c5` | exit 0, 16 de 16 pasos | medido hoy por el supervisor; **no** lo corrió este encargo (prohibido aquí) |
| `pnpm verify` sobre `3c7e17d` | **NO MEDIDO** | — |
| `pnpm gate` | **NO MEDIDO hoy.** Último: 28/28 en L-175, sobre un commit anterior a `698c4c5` | — |
| `pnpm e2e` | **NO MEDIDO** en limpio (#301 abierta) | — |
| Pruebas de los guiones | 338 pruebas: 331 pasan, 0 fallan, 6 omitidas, 1 pendiente; exit 0 | `node --test "scripts/pruebas/**/*.test.mjs"` |
| Documentos de arquitectura | exit 0; 212 rutas del API, 0 fuera del contrato, **1 operación del contrato sin implementación**, 73 tablas | `node scripts/check-docs-arquitectura.mjs` |
| Ficheros versionados | 67 migraciones · 33 `*.controller.ts` · 33 `page.tsx` · 45 specs de e2e · 27 ADR | `git ls-files` con cada patrón |

Hay trabajo sin integrar: `git branch --no-merged` lista `ci/238-verify-yml`,
`agents/plataforma-mejora-y-auditoria` y tres ramas de worktree.

## 2 · Producción

`node scripts/vigilar-produccion.mjs` → **exit 0**:

```
portada=307            ✓ la raíz lleva a entrar (/login)
sesion=401             ✓ el API responde por el proxy del front
main=e0afd123…  vercel=success
api=e0afd123  main=e0afd123   ✓ el API corre el HEAD de main
✓ producción sirve las 52 rutas que main declara
✓ las 37 issues readiness-v1 cerradas traen «## Evidencia»
```

Tres cosas que esa salida no dice sola:

1. **«main» es el del remoto.** El API corre `e0afd12`, que es `origin/main`. El
   `main` local va 11 commits por delante y **no está desplegado ni empujado**.
2. **El LEDGER no tiene asiento de ese despliegue.** El último despliegue
   registrado es `5802c85` (L-174), y `SESSION_STATE.json` decía «Producción en
   dc299bd hasta desplegar». Alguien desplegó `e0afd12` después de L-175 y no lo
   anotó. Quién y cuándo: **NO MEDIDO** (no hay rastro en el repositorio).
3. **La migración `0076` en producción: NO MEDIDO.** L-174 la dejó «pendiente:
   aplicar la 0076 en producción y desplegar». El API de `e0afd12` ya lleva el
   código que la usa. Que `/health` responda no prueba que esté aplicada: sólo
   mira siete tablas mínimas. Comprobarlo exige credenciales de producción, que
   este encargo no usa.

## 3 · Issues

`gh issue list --repo vinculaterritorio/vt-plataforma --state all --limit 1000 --json number,state,title,labels,closedAt,milestone`
(por `scripts/gh-vt.sh`, identidad `vinculaterritorio`).

| Conjunto | Total | Abiertas | Cerradas |
|---|---|---|---|
| Todas las issues | 188 | 52 | 136 |
| `readiness-v1` | 83 | 46 | 37 |
| Con `decision-humana` o `type:decision` | 27 | 19 | 8 |

Por dimensión del acta (etiquetas `dim:*`, abiertas / cerradas): contrato 2 / 3 ·
datos 8 / 12 · QA 4 / 9 · seguridad 6 / 11 · gobernanza 5 / 4 · devops 4 / 2.

Por sprint (hitos): Sprint 1, 3 abiertas y 5 cerradas · Sprint 2, 12 y 0 ·
Sprint 3, 11 y 0 · Sprint 4, 13 y 0 · «M0 · Decisiones del dueño», 10 y 0.

## 4 · Tablero (Project nº 1 de `vinculaterritorio`)

`gh project item-list 1 --owner vinculaterritorio --limit 500 --format json`

| Qué | Valor |
|---|---|
| Ítems | **273**: 144 issues y 129 PR (`SESSION_STATE.json` decía 226, del 29-09) |
| `Status` | Done 220 · In progress 8 · Todo 45 |
| `Estado` | Hecho 67 · Listo 17 · Backlog 26 · En curso 8 · Bloqueada 7 · vacío 148 |
| Las 52 abiertas, por `Estado` | Backlog 15 · vacío 14 · Listo 12 · Bloqueada 6 · En curso 5 |
| `Estado = Bloqueada` | #4, #5, #291, #300, #303, #314 (abiertas) y #233 (cerrada) |
| `Estado = En curso` (abiertas) | las cinco épicas #304…#308 |
| `Estado = Listo` (abiertas) | #296 #297 #298 #301 #302 #310 #311 #312 #313 #315 #316 #317 |

Las épicas **#4 y #5** están con `Status = In progress` y `Estado = Bloqueada`,
como indicó el supervisor.

Lo que el tablero y GitHub **no** dicen igual. Nada de esto se corrigió: este
encargo no escribe en GitHub.

- `Status` sí es coherente: ninguna issue cerrada con `Status` distinto de Done,
  ninguna abierta en Done.
- **`Estado` no lo es.** 20 issues cerradas conservan un `Estado` que no es
  Hecho: #3 #21 #178 #234 #237 #241 #244 #245 #253 #254 #255 (Backlog), #71 #240
  #292 #295 #299 (Listo), #239 #293 #294 (En curso) y #233 (Bloqueada).
- 14 issues abiertas no tienen `Estado`: #270 #272 #273 #274 #276 #277 #279 #280
  #281 #282 #283 #287 #289 #290.
- 44 issues cerradas no están en el tablero; 14 son `readiness-v1`: #257 #258
  #263 #264 #265 #266 #267 #271 #275 #278 #284 #285 #286 #288. Todas las
  abiertas sí están.
- El PR #262 (`verify.yml`) sigue en `Todo`. Es el único PR abierto
  (`gh pr list --state open`).
- **Trabajo hecho que GitHub no ve.** #310, #311, #312, #313 y #315 están
  abiertas y en «Listo», pero su arreglo ya está mezclado en el `main` local
  (`8ce19e9`, `37ceac5`, `0dbc336`, `9bd7b21` y sus merges), sin empujar. Lo mismo
  #276 (`5630b4d`). Cerrarlas pide empujar, medir y poner `## Evidencia`.

## 5 · LEDGER

- Última entrada antes de este encargo: **L-175**. Este encargo añade **L-176**.
- La numeración no es monótona y hay IDs repetidos; es un hecho del fichero y,
  por ser de sólo añadir, **no se corrige**:
  `… L-145, L-050, L-051, L-052, L-053, L-054, L-059, L-146 …` y
  `L-156, L-157, L-156, L-156, L-157, L-158` (lo segundo ya lo explica L-158).
  Orden: `grep -o` de los encabezados `**L-nnn**` y `L-nnn:` del fichero.
- Lo que el LEDGER afirmaba y hoy no vale: «producción hasta desplegar» (L-175)
  y «pendiente: aplicar la 0076 en producción y desplegar» (L-174). Ver §2.

## 6 · Cifras A/B/C y tabla dimensional

### Qué se puede recalcular y qué no

La fórmula del acta es `0,30F + 0,15B + 0,15FE + 0,15QA + 0,10S + 0,10D + 0,05G`.
Combina siete porcentajes de avance. **El acta no define cómo se obtiene cada
porcentaje**: en el corte del 15-09 (`gobernanza/gates/G-V1.0-READINESS.md`) y
en la auditoría del 27-09 (`gobernanza/evidencia/AUDITORIA_AVANCE_2026-09-27.md`,
«Estimo ≈74 %») son el juicio de quien audita, apoyado en evidencia. No hay
regla que convierta «16 de 16» o «52 abiertas» en un «86».

Poner hoy un porcentaje por dimensión sería inventar la cifra. Así que:

- la **evidencia** de cada dimensión se midió hoy y va abajo, con su orden;
- el **porcentaje** de cada dimensión es **NO MEDIDO**;
- el **global** y las tres cifras A/B/C son **NO MEDIDO**.

La fórmula sí se comprobó contra el último corte que tiene desglose versionado
(27-09): `0,30×83 + 0,15×86 + 0,15×78 + 0,15×70 + 0,10×60 + 0,10×55 + 0,05×58 =
24,9 + 12,9 + 11,7 + 10,5 + 6,0 + 5,5 + 2,9 = 74,4`, que es el «≈74» de esa
auditoría. El «C = 66 %, global 80,5 %» que cita la issue viene del prompt de
cierre y **no tiene desglose en el repositorio**: no se puede reproducir ni
comparar celda a celda.

### Tabla dimensional

| Dimensión | Peso | 15-09 | 27-09 | Hoy | Evidencia medida hoy |
|---|---|---|---|---|---|
| Funcionalidad / producto E2E (F) | 30 % | 82 | 83 | **NO MEDIDO** | 212 rutas del API y 1 operación del contrato sin implementar (`check-docs-arquitectura.mjs`); 33 `page.tsx`. El recorrido de punta a punta no se midió: sin `pnpm e2e` limpio (#301) |
| Backend, arquitectura y datos (B) | 15 % | 86 | 86 | **NO MEDIDO** | 67 migraciones versionadas; 73 tablas, 0 rutas fuera del contrato (`check-docs-arquitectura.mjs`). `pnpm gate` (migraciones sobre base vacía, suites SQL) no se corrió hoy |
| Frontend, UX y diseño (FE) | 15 % | 76 | 78 | **NO MEDIDO** | Sprint 4 (formularios y accesibilidad): 13 abiertas, 0 cerradas. Contraste y axe no se corrieron en este encargo |
| Pruebas y QA (QA) | 15 % | 55 | 70 | **NO MEDIDO** | `pnpm verify` exit 0, 16 de 16 sobre `698c4c5` (supervisor, hoy); guiones 331 de 338 pasan y 0 fallan. Sin medir hoy: `pnpm gate`, `pnpm e2e`. Sin CI: #238 abierta, PR #262 sin mezclar |
| Seguridad, IAM y privacidad (S) | 10 % | 50 | 60 | **NO MEDIDO** | `dim:seguridad`: 6 abiertas, 11 cerradas. Abiertas del dueño: #15 (Auth0), #16 y #17 (rotar credenciales), #291 (texto de necesidades al nivel gratuito de Gemini) |
| DevOps, despliegue y operación (D) | 10 % | 30 | 55 | **NO MEDIDO** | `pnpm vigilar` exit 0: API y web en `origin/main`. El último despliegue no tiene asiento; si es manual o automático hoy, NO MEDIDO (#70 cerrada el 23-09). `main` local, 11 commits sin empujar. Runbook de migraciones nuevo (#302) |
| Gobernanza y trazabilidad (G) | 5 % | 78 | 58 | **NO MEDIDO** | 37 de 37 cierres `readiness-v1` con `## Evidencia` (vigía). En contra: 20 cerradas con `Estado` viejo, 14 abiertas sin `Estado`, un despliegue sin asiento, numeración del LEDGER no monótona |
| **Global** | 100 % | ≈69 | ≈74 | **NO MEDIDO** | La fórmula necesita los siete porcentajes |

Columnas 15-09 y 27-09: copiadas de las dos actas citadas, no medidas hoy.

### Las tres cifras

| Cifra | 15-09 | 27-09 | Hoy | Lo medido hoy que la sostiene o la limita |
|---|---|---|---|---|
| **A · Construcción técnica** | 85 % | ~86 % | **NO MEDIDO** | 211 de las 212 operaciones del contrato tienen implementación (212 rutas, 1 sin implementar); 67 migraciones; 73 tablas; 33 pantallas |
| **B · Demostrado por pruebas** | 55 % | ~60 % | **NO MEDIDO** | `pnpm verify` 16 de 16 (supervisor); guiones 331 pasan, 0 fallan. Falta `pnpm gate` sobre el commit de hoy y un `pnpm e2e` limpio. No hay CI |
| **C · Preparación go-live** | 38 % | ~50 % (el prompt de cierre dice 66 %) | **NO MEDIDO** | Las cuatro condiciones de GO, abajo |

Los cocientes que sí se midieron (211 de 212; 16 de 16; 331 de 338; 37 de 83
`readiness-v1` cerradas, un 44,6 %) son eso, cocientes. Ninguno es A, B ni C.

### Las cuatro condiciones de GO

| Condición | Estado hoy | Evidencia |
|---|---|---|
| C ≥ 85 % | **No acreditada** | C es NO MEDIDO: no hay regla para calcularla |
| Suite autoritativa verde | **Parcial** | `pnpm verify` 16 de 16 sobre `698c4c5`. `pnpm gate` sin medir sobre ese commit; `pnpm e2e` sin corrida limpia (#301); nada corre en CI (#238) |
| Secretos rotados acreditados | **No acreditada** | #16 y #17 abiertas. #95 está cerrada, pero la auditoría del 27-09 dejó escrito que su evidencia no era cierta |
| Despliegue reproducible | **Parcial** | `desplegar-api.sh` y el vigía funcionan (exit 0 hoy). Los despliegues registrados del 01-10 fueron a mano (L-171, L-174); el último no quedó registrado y la 0076 en producción no está comprobada. #70 (Railway desde git) está cerrada desde el 23-09, en la tanda de cierres que la auditoría del 27-09 cuestionó: si Railway sigue hoy a `main` es **NO MEDIDO** |

## 7 · Qué falta para pedir una nueva auditoría

Que el dueño, o quien audite, **fije la regla** con la que se puntúa cada
dimensión, o vuelva a puntuar a mano con la evidencia de §6. Y antes de eso:
empujar `main`, correr `pnpm gate` y `pnpm e2e` limpios sobre ese commit,
comprobar la 0076 en producción y anotar el despliegue de `e0afd12`.

## 8 · No medido, y por qué

- `pnpm verify` (este encargo), `pnpm gate`, `pnpm e2e`: prohibidos en este encargo.
- Recibos, dueños y migración 0076 en producción: exige credenciales de producción.
- Quién desplegó `e0afd12` y cuándo: no hay rastro en el repositorio.
- Porcentajes por dimensión, global y A/B/C: sin regla reproducible en el acta.
- `node scripts/check-session-state.mjs` en verde: en el worktree da FAIL sólo por
  la rama (`rama main incompatible con HEAD (worktree-agent-…)`), antes y después
  del cambio. Se podrá medir cuando esto esté en `main`.
