# Cierre de jornada — 05-10-2026

Para quien retome (persona o agente). Lo medido lleva su orden y su SHA; lo que
no se midió lo dice. Asientos: `gobernanza/LEDGER.md` L-177 a L-180.
Coordinación en GitHub: issue #242 (orquestación) y Project n.º 1.

## 1. Estado en una pantalla

| Qué | Valor |
|---|---|
| `main` local | 130 commits por delante de `origin/main` (`1d6bb1c`) y 0 por detrás. **Nada empujado.** |
| Producción | **Sin tocar y sin medir hoy.** Corre un commit anterior a todo lo de esta jornada. |
| `pnpm verify --seguir` | sobre `004ceea`: 17 de 18 pasos. Único rojo: «auditoría dependencias» (#319). |
| `pnpm gate` | sobre `004ceea`: «Todo pasa», exit 0. |
| `pnpm e2e` a solas | sobre `004ceea`: **266 de 266**, árbol limpio tras la corrida. |
| `pnpm verify:quick` | sobre `67aaf2b`: todo pasa (12 pasos). |
| Después de `004ceea` | sólo documentación y gobernanza (diseño de #335, estado de sesión, este cierre). |
| Issues | 209: **72 abiertas**, 137 cerradas. **Ninguna cerrada hoy.** |
| Tablero | 295 ítems (165 issues, 130 PR). |
| Supervisor independiente | Agy (Gemini) desde la tarde; antes Codex, que se quedó sin cuota. Revisa en sólo lectura y dictamina; no ejecuta suites ni cierra. |

Corridas completas de e2e del día, todas a solas: 237 de 246 · 255 de 256 ·
256 de 256 · 265 de 265 · 266 de 266. La intermitente de la segunda
(`m07-practicas.spec.ts:85`) no volvió y **sigue sin causa demostrada**.

## 2. Por dónde seguir (en este orden)

1. **#335, fase 2 — es la única tarea técnica activa (WIP = 1).** Agy dio
   APPROVE_WITH_FINDINGS a la fase 1 (diseño más objeción de QA, `9e94626`) y
   autorizó la fase 2. Se abrió y **se detuvo al cerrar la jornada, antes de
   escribir ninguna migración**: `db/migrations/` sigue en 71 ficheros (hasta
   la 0083). Qué hay y qué falta, en §4.
2. **#337** (la auto-activación abre la última organización, no la última
   membresía): en «Listo», sin abrir. Peso L; toca sesión, API y web.
3. **#311**: le falta la medición en navegador a 1440 y 390 con axe.
4. **#339**: alcance de la validación ciega sobre las migraciones 0037 y 0046,
   regla y control en la puerta.
5. **Decisiones del dueño**, que se presentan juntas y no se construyen: §5.

## 3. Lo que cambió hoy

Detalle con evidencia en L-177, L-178 y L-179. En corto:

- **Regla de operación** en `CLAUDE.md` («Operación del backlog»): cinco
  clases de issue, peso por puntos, el esfuerzo como dial. Un commit que nombra
  una issue la hace candidata a verificación, no cierre.
- **Verificación criterio por criterio** de las 22 issues que tenían commits:
  7 no cumplían y volvieron a construcción.
- **Defectos reales encontrados al medir, arreglados en `main` local:**
  al cambiar de contexto la vista no se revalidaba (#321, regresión de #311);
  la sesión aceptaba respuestas tardías, y una lectura vieja que volvía como
  401 expulsaba al inicio de sesión; el buscador de la barra conservaba
  resultados del contexto anterior; el foco caía a `body` tras elegir
  contexto, al desmontarse un diálogo abierto (#324) y mientras se guarda
  (#338); carrera en el bloqueo optimista de necesidades y desafíos (#316);
  nueve respuestas del API a un recurso inexistente que no eran 404 (#323);
  una fecha sin forma daba 500 en tres rutas de indicadores; crear una
  necesidad «con el asistente» podía crear dos; el rol recortado en
  `/admin/users` (#289).
- **Contrato (#312):** de 190 de 211 operaciones validadas a 201 + 6 sin
  esquema que comparar + 4 excluidas por nombre = 211.
- **Modelo de datos (EP-3, #306):** reconciliación de las diez brechas de #298
  contra el HEAD (una cambió, nueve siguen igual); documentos de arquitectura
  al día; regla de permisos por actor escrita en `data/roles.md` §8 (#334).
- **Puerta:** el paso de pruebas corre de tres en tres tareas (`8edcc4d`); las
  capturas de e2e ya no ensucian carpetas versionadas (`83fc635`, `004ceea`).
- **Lecciones:** LEARN-057 a LEARN-060.

## 4. #335 en detalle, porque es lo que queda a medias

Documento: `docs/datos/MODELO_REAL_2026-10-03/DISENO_335_SEGUNDA_BARRERA.md`.
El §13 es la objeción de QA en modo CONTRA y la respuesta técnica.

**Lo acordado y todavía no hecho (fase 2):**

- **Etapa 2.1:** reescribir §4 a §7 con las nueve condiciones de §13.5. Hoy el
  §13 las enumera y el cuerpo aún dice lo del borrador. El agente se detuvo sin tocarlo y dejó
  lo decidido en `DISENO_335_CONSOLIDACION_EN_CURSO.md` (`b1022c2`), con el
  orden para retomar. **Nada de ese borrador está ensayado.**
- **Etapa 2.2:** migraciones en local (una por paso, con transacción propia,
  postcondición que aborta y selladas), suites SQL de ataque en `db/tests/`,
  arreglo de `apps/api/src/stress.test.ts:189` y traducción de la violación
  del índice único a un 409.

**Lo que el borrador propone, para revisar antes de seguirlo:** seis
migraciones, de la 0084 a la 0089 (clave compuesta e inmutabilidad en
`challenge`; índice único; clave en `file_asset`; disparadores en las cinco
tablas polimórficas; privilegios de `need`; y, la última, clave real en
`field_origin`). Tres decisiones provisionales, cada una con su reversa
escrita: el índice único sólo entre desafíos no cerrados (pregunta 4); se
sigue aceptando que quien revisa escriba historia (pregunta 8); y **borrado en
cascada en `field_origin`** (pregunta 1), que el propio autor marca como la
más discutible porque toca la retención. En `vt_dev` la 0089 abortaría: 4.495
de 4.743 orígenes de campo nombran una necesidad que ya no existe.

**Tres condiciones innegociables del supervisor:** consolidar el texto antes
de sellar; `challenge.need_id` inmutable tras el alta; postcondiciones de
privilegios que aborten.

**Lo que nadie debe decidir por omisión:**

- Si quien revisa la admisibilidad puede escribir historia sobre la necesidad
  ajena que lee (pregunta 8 del diseño, P-32). La restricción no debe cambiar
  lo que hoy se acepta.
- Las ocho preguntas de §8 del diseño. Donde el DDL dependa de una, se elige
  la forma más fácil de revertir y se escribe como provisional.
- Borrar datos de `vt_dev`: las pruebas han dejado miles de referencias
  huérfanas (706 eventos de bitácora, 115 usos de IA, 4.495 orígenes de campo).

**El hallazgo que sale de aquí y afecta a todo el repositorio (#339):** bajo
RLS forzada, una clave foránea añadida por `vt_migrator` queda dada por válida
sin que el motor haya mirado las filas. De las 159 claves existentes, una
puede haber quedado así: `match_candidate_desafio_enviado`, de la 0037. Agy
corrió `consulta-fk-violadas.sql` sobre `vt` y `vt_dev` locales con un rol que
lo ve todo y reporta **cero violaciones** (medición suya; no la repetí).
**Producción: NO MEDIDO**; la consulta es de sólo lectura y la corre el dueño.

## 5. Lo que espera al dueño

| Dónde | Qué |
|---|---|
| sin issue | **Quién da el visto bueno final para cerrar.** El supervisor revisa pero no ejecuta; hay 28 issues en «Evidencia pendiente» y ninguna cerrada. |
| #319 | Aviso alto en `braces` sin versión parcheada: bloquea el empuje de `main`. No se arregla con un override. Opciones en la issue. |
| #320 | Decisiones D-1 a D-14 sacadas de issues donde sólo constaban en comentarios de código. |
| #325 | Permisos por actor (P-32): ocho preguntas, más seis que faltan y qué significa el «—» de la regla. |
| #335 §8 | Ocho preguntas sobre retención, borrado e inmutabilidad de la necesidad. |
| #339 | Correr la consulta de claves violadas en producción (sólo lectura). |
| #302 | La orden exacta de conexión por `ssh vt-pg` sigue sin escribir; exige conectarse a producción. |

**Orden de despliegue cuando toque:** migraciones → API → web. La web nueva
tolera un API anterior (respaldo de relectura en #316), pero el aviso de
conflicto de versión sale completo sólo con el API nuevo.

## 6. Tablero al cierre (issues abiertas, por `Estado`)

- **En curso (1 técnica):** #335. Y las épicas #304 a #308.
- **Evidencia pendiente (28):** #242 #270 #272 #273 #274 #276 #277 #279 #280
  #289 #290 #296 #297 #301 #302 #310 #312 #313 #315 #316 #317 #321 #322 #323
  #324 #334 #336 #338.
- **Listo (5):** #311 #329 #330 #337 #339. (#329 depende de #327 y #328; #330
  necesita elegir si el permiso se ata al rol o al tipo de organización.)
- **Bloqueada (18):** #4 #5 #281 #282 #287 #291 #300 #303 #314 #319 #320 #325
  #326 #327 #328 #331 #332 #333.
- **Backlog (14):** #6 #7 #8 #9 #10 #11 #13 #14 #15 #16 #17 #67 #238 #243.
- **Sin estado:** #283.

## 7. NO MEDIDO al cierre

- Producción: ni `pnpm vigilar`, ni esquema, ni datos, ni si las migraciones
  0079 a 0083 están aplicadas.
- `pnpm verify` completo, `gate` y `e2e` después de `004ceea` (sólo entró
  documentación; `verify:quick` sí, sobre `67aaf2b`).
- #338 en Firefox y Safari, y unos veinte botones que se deshabilitan sin usar
  el estado de carga y siguen soltando el foco.
- El respaldo de #316 sin motivo de conflicto en la ficha de desafío por e2e.
- La causa de la intermitente de `m07-practicas.spec.ts:85`.
- Qué esfuerzo corre de verdad un agente convocado.
- Las cifras A/B/C del acta: el acta no define cómo se puntúan.

## 8. Entorno al cierre

- Stack de Docker arriba (`vt_postgres`, `vt_api`, `vt_web`); `pnpm preflight`
  dio LISTO en cada corrida del día. Por la mañana llevaba dos días detenido.
- Sin candado de suites tomado. Sin bases desechables de agentes.
- Sesiones vecinas vistas por la mañana: `agents-learning-loops-94` y
  `maci-58`. No se les pidió nada.
- Quedan unos 40 worktrees de agente antiguos en `.claude/worktrees/` y cuatro
  ramas locales del 02-10 sin integrar. No se tocaron.
