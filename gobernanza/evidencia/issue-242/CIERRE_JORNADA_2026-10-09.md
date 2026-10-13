# Cierre de jornada — 09-10-2026

Sesión principal (Claude, orquestador y supervisor). Asientos: LEDGER L-201
(de Agy, rectificado), L-202 y L-203. Lecciones: LEARN-065 y LEARN-066.
Estado declarado: `.claude/orquestacion.json`.

**Resumen en una línea:** se cerraron #67 y la épica #307. #343 quedó con base,
API y contrato medidos y la pantalla a medias; #330 y #344 punto 2 están en
`main` con los arreglos del CONTRA integrados y la suite completa del API en
verde, a falta de navegador y de desplegar el API; de hoy, en producción sólo
está la web. **La sección 10 corrige a las anteriores donde difieran**: se
escribió después del primer empuje.

---

## 1. Qué pasó, en orden

| Hora | Hecho |
|---|---|
| 10:14 | Se retoma #343. El agente backend había dejado 7 commits y una mezcla de `main` sin confirmar en su árbol; se confirma (`c47b564`). |
| 10:20 | El stack de Docker llevaba 16 h caído. Se levanta. La CPU oscila entre 76 % y 100 % todo el día por otro proyecto de la máquina (Agents Learning Loops: contenedores `aal-ensayo-nucleo-*`, `pytest`, dos scrapers). |
| 10:30 | Paso 1 de #343 medido con corrida enfocada (22 ficheros, 555 en verde, 5 omitidas) y marcado hecho (`f56bc38`). |
| 10:45 | El dueño pregunta por `agy/344`: llevaba 19 h entregada sin integrar. Primera nota a Agy, mal planteada (le devolvía la mezcla y la re-medición). |
| 10:50 | Ensayo de la 0089 sobre copia del respaldo de producción: limpio. |
| 11:01 | El dueño corrige: el fallo es del orquestador. Segundo encargo a Agy (#337) y mezcla de `main` sobre su trabajo en `integracion/agy-344` (`f8e5fa7`). |
| 11:05–11:22 | Entre las dos notas, la sesión de Agy mezcla esa rama en `main` (`f17f1c7`) y escribe L-201, `SESSION_STATE.json` y la orquestación (`14acc01`), declarando completo el paso 2 de #343. |
| 11:10 | Suite completa del API sobre #343: 2 rojos de 2485. Uno real (trinquete del contrato). |
| 11:40 | L-202 rectifica L-201. Se lanza el CONTRA independiente de #330 y #344 punto 2. |
| 12:00 | CONTRA: aprobar con arreglos (5 altos, 9 medios, 8 bajos). Encargo de arreglos a Agy, con las interinas I-13 a I-16. |
| 12:20 | El dueño ordena retirar la rama de CI. Se borra `ci/238-verify-yml` (local, árbol y remoto). |
| 12:35 | El agente backend entrega el arreglo del trinquete (`7d87a20`, `ba6050d`). Segunda corrida completa: trinquete en verde, 3 rojos de reloj con la CPU al 100 %. |
| 12:40 | Se lanza el agente frontend para la pantalla de la invitada. |
| 13:00 | LEARN-065 y LEARN-066. Se quita `bloqueada` de #327, #331 y #332. |
| 13:10 | `pnpm verify:quick` sobre `main`: rojo en «tokens existen» (hallazgo A5, ahora medido) y, arreglado eso, 2 rojos de 1597 en la web. Los dos venían de la mezcla de capacidades. Se arreglan (`1bd672d`, `58ceb5a`) y la rápida pasa entera. |
| cierre | Se ordena la raíz, se documenta y se empuja `main` y la rama de #343. |

---

## 2. Estado de cada pieza

### #343 — la universidad invitada ve el desafío y responde

Rama `worktree-agent-a1b78bf702931b18a`, árbol
`.claude/worktrees/agent-a1b78bf702931b18a`. **Sin integrar en `main`.**
Empujada como respaldo a `origin/claude/343`.

| Paso | Estado | Con qué se midió |
|---|---|---|
| 1. Base, API y contrato, migración 0089 | Hecho | 77 migraciones sobre base vacía; suite SQL `m04-la-invitada-lee-y-responde.sql` 76 PASA, 0 FALLA; tipos y lint del API; contrato válido; fronteras 12 de 12 |
| 2. Re-medir y ensayo | Hecho **con reserva** | Ver abajo |
| 3. Web: pantalla de la invitada | **A medias** | Ver §2.1 |
| 4. CONTRA y navegador | Sin empezar | — |
| 5. Producción y cierre | Sin empezar | Necesita autorización específica del dueño |

**Ensayo de la 0089 (paso 2), limpio:**

- Copia `vt_ensayo_0089`, restaurada sin `--no-owner` desde
  `~/.vinculaterritorio/respaldos/vt-prod-antes-de-0087-0088-20261008-b.dump` y
  llevada a la 0088 con `migrar.mjs` como `vt_migrator`.
- Dueños como documenta el runbook para producción: `schema_migration` es del
  superusuario; el migrador lee y apunta, no borra.
- 0089 aplicada con `VT_DESTINO=copia:vt_ensayo_0089` y
  `PSQL_BIN="node scripts/psql-como-migrador.mjs"`: pasa, «Al día», 77 recibos.
- Huella por tabla (filas y md5 de todas las filas, 74 tablas) idéntica antes y
  después, salvo `schema_migration`.
- RLS forzada repuesta en `collaboration_invitation`, `match_candidate`,
  `capability` y `challenge`.
- **La copia de producción trae 0 invitaciones, 0 candidatos y 7 desafíos, todos
  en borrador.** El relleno de filas existentes se probó aparte: base
  `vt_b343_relleno` a la 0088, con 4 invitaciones creadas por
  `matching-http.test.ts` de `main` (con la limpieza de la prueba impedida por
  un disparador temporal). Tras la 0089: 4 de 4 selladas con la organización,
  el desafío y la capacidad correctos.
- El respaldo es del 08-10 a las 14:30. **Antes de migrar producción se toma
  uno nuevo** y se corre `docs/operaciones/consulta-invitaciones-vivas.sql`.

**Suite completa del API (paso 2), la reserva:**

| Corrida | SHA | Resultado |
|---|---|---|
| 1ª | `c47b564` | 163 ficheros; 2482 en verde, 1 omitida, **2 rojos**: trinquete de cobertura del contrato (real, de #343) y `datos-personales-http` (`ECONNRESET`) |
| 2ª | `ba6050d` | 163 ficheros; 2481 en verde, 1 omitida, **3 rojos de reloj** con la CPU al 100 %: `context-audit`, `territorio-de-necesidad-http`, `stress`. A solas: 40 de 40 |

- El trinquete quedó en verde en la 2ª (7 de 7, 0 «sólo vacías») sin tocar su
  cifra ni sus listas de excepción. Causa y regla: LEARN-066.
- `datos-personales-http`: 10 de 10 a solas; la rama no toca ese camino. Causa
  del `ECONNRESET`: **NO MEDIDA**.
- **NO MEDIDO: una corrida completa del API sin rojos sobre la rama.** La
  arbitra `pnpm verify` sobre el candidato integrado, con la máquina libre.

### 2.1 Pantalla de la invitada (paso 3)

El agente frontend trabajó hasta el cierre sin confirmar nada: esperaba a que
bajara la CPU para correr pruebas. El supervisor lo detuvo y guardó su trabajo
en un commit marcado **WIP**, `dc25f79`, empujado en `origin/claude/343`.

Lo que hay (16 ficheros, 2213 líneas añadidas):

- servicios web: `bandeja.ts`, `challenges.ts`, `matching.ts`;
- «Mi trabajo»: `WorkQueue.tsx` y su prueba;
- listado: `ChallengesList.tsx`, su CSS y sus pruebas;
- ficha: `challenges/[id]/page.tsx`, `InvitacionesRecibidas.tsx`,
  `ConfirmarRechazoDeInvitacion.tsx`, y `page.invitada.test.tsx`;
- un spec e2e nuevo, `apps/web/e2e/m04-invitada.spec.ts`, **sin correr**.

Medido por el supervisor sobre `dc25f79`: tipos de la web, salida 0;
`check-tokens-existen`, cero referencias rotas; 5 ficheros de prueba de
desafíos, listado y bandeja, 101 en verde.

**NO MEDIDO:** lint de la web, la suite completa de la web, `axe` y teclado,
el spec e2e y el navegador. **El agente no entregó informe por criterio**: hay
que revisar el código contra los ocho criterios del encargo antes de quitar el
WIP. Una cosa que el encargo exige y hay que comprobar: `receivedInvitations`
viene ausente para la dueña; la pantalla decide por `access`.

El encargo del agente no quedó en ningún fichero; sus ocho criterios eran: (1) Mi trabajo muestra la invitación con plazo y
enlaza a la ficha; (2) el listado distingue con texto lo invitado de lo propio,
con vacío, carga y error distinguibles; (3) ficha de sólo lectura, lo que se
puede hacer llega del servidor; (4) responder con nota opcional, diciendo quién
verá la respuesta, confirmación sólo al rechazar, revalidar después y no enviar
dos veces; (5) errores que dicen qué pasó y qué hacer, 404 indistinguible;
(6) sólo tokens, teclado, 44 px, 1440/1024/390; (7) cliente tipado con
`@vt/contracts`; (8) pruebas de invitada, dueña y 404, con `axe` y teclado.

### #330 y #344 punto 2 — capacidades

- En `main` desde `f17f1c7` (mezcla hecha por la sesión de Agy).
- Medido por quien construyó, sólo enfocado: guard 18 de 18, HTTP de
  capacidades 24 de 24, web 61 de 61, tipos, lint, contrato, fronteras.
- **CONTRA independiente: APROBAR CON ARREGLOS.** Los cinco altos:
  - A1: la cifra del trinquete del contrato (199) no se subió con
    `updateCapability`; lectura de código, no corrida.
  - A2: editar una capacidad validada no invalida la validación.
  - A3: sin autor (`created_by IS NULL`) la segregación no aplica.
  - A4: la regla del tipo de organización no se prueba por HTTP.
  - A5: el modal usa cuatro tokens que no existen.
- Encargo de arreglos: `.claude/encargos/agy-344-arreglos.md`, rama
  `agy/344-arreglos` en `F:/Code/VT-agy`. **Al cierre Agy no había confirmado
  ningún commit**; tenía trabajo sin confirmar en su árbol (13 ficheros, la
  página `/capabilities/[id]/editar` nueva y el modal retirado). No se tocó.
- **`pnpm verify:quick` sobre `main` salía en rojo por esta mezcla** y nadie la
  había corrido: cuatro tokens inexistentes en el modal (A5) y dos pruebas
  transversales de la web (`cambiar-contexto-no-desmonta`,
  `cambiar-contexto-revalida`) cuyo doble de sesión no servía
  `useOptionalSession`. Arreglado por el supervisor en `1bd672d` y `58ceb5a`.
  Sobre `58ceb5a`: lint, tipos, fronteras, contraste, tokens, pruebas de
  guiones, **web 1597 de 1597 en 110 ficheros**, `@vt/ui` 523 de 523.
  `1bd672d` toca un fichero que Agy borra en su rama (I-16): al integrarla, se
  toma el borrado.
- **Ninguna de las dos issues se puede cerrar.** #344 tiene además siete
  puntos: el punto 2 no la cierra.
- **Efecto de haber empujado `main` así:** la web de producción ofrece editar
  una capacidad y el API de producción no tiene `PATCH /capabilities/:id`
  hasta que se despliegue. Editar falla allí con un error; crear y listar no
  cambian.

### #337 — última membresía, no última organización

Encargada a Agy para después de los arreglos (`.claude/encargos/agy-337.md`).
Migración **0090** reservada por si necesita columna. Sin empezar.

### Resto de la cola

#327, #331 y #332 ya no llevan `bloqueada` (las interinas I-5, I-6, I-10 e
I-11 las desbloquean). #329 depende de #327. #335 etapa 2.2 renumera sus
borradores: la siguiente migración libre es la **0091**. #314 grupos 2 a 4 y
#344 punto 1, sin empezar.

---

## 3. Decisiones interinas tomadas hoy (a ratificar por el dueño)

En `gobernanza/DECISIONES_INTERINAS_2026-10-07.md`:

| # | Decisión |
|---|---|
| I-13 | Editar el contenido de una capacidad validada o rechazada la devuelve a «declarada» |
| I-14 | Una capacidad sin autor no se valida desde la aplicación (en la copia de producción: 6 capacidades, ninguna sin autor) |
| I-15 | La autora puede pedir revisión de su capacidad; no validarla ni rechazarla. Pendiente del dueño: qué hace una universidad con un solo gestor |
| I-16 | Editar una capacidad es una página, no un modal |

Y una regla de orquestación (L-202, LEARN-065): integrar en `main`, el LEDGER,
`SESSION_STATE.json` y `.claude/orquestacion.json` los escribe sólo la sesión
principal.

---

## 4. Ramas

Medido con `git rev-list` y `git cherry` contra `main`.

- **Retirada hoy por orden del dueño:** `ci/238-verify-yml` (local, árbol
  `pr-262` y remota). Queda la etiqueta local `rescate/ci-238-20261009`.
- **Ya absorbidas en `main`** (73, entre ellas `agy/344`, `agy/344-arreglos`
  al crearse, `integracion/agy-344`): no se vuelven a mezclar. No se borraron.
- **Con cambios propios:**

| Rama | Commits sin equivalente en `main` | Qué es |
|---|---|---|
| `worktree-agent-a1b78bf702931b18a` (= `origin/claude/343`) | los de #343 | En curso |
| `rescate/agy-311-20261008` | 2 | Rescate de Agy del 08-10 |
| `integracion/2026-10-02-tarde` | 23 | Corte del 02-10; sin clasificar por contenido |
| `fix/e2e-2026-10-02` | 4 | Corte del 02-10; sin clasificar |
| `worktree-agent-a0c1a34c…`, `a0c5d387…`, `a4899817…`, `a98442d8…` | 4, 7, 2, 6 | Agentes del 02-10; sin clasificar |
| `agents/plataforma-mejora-y-auditoria` (local y remota) | 38 | Del 08-09 |
| `origin/reconciliacion/main-2026-09-17` | 2 | Del 19-09 |

Las del 02-10 no están «superadas» por haberse dicho: falta comparar su
contenido con `main`. Decidir rescatar o descartar es del dueño.

- **Stash:** 5 entradas, sin tocar. Las dos «On main» son variantes de Agy del
  01-10 sin confirmar.
- **Árboles de trabajo:** siguen los ~45 de `.claude/worktrees/` y los de
  `F:/Code/VT.worktrees/`. Se añadió `integra-agy344` (ya absorbido: se puede
  retirar con `git worktree remove`).

---

## 5. Bases locales creadas hoy (`vt_postgres`, `localhost:55432`)

| Base | Para qué | Se puede borrar |
|---|---|---|
| `vt_b343_sup`, `vt_b343_sup_modulos` | Base propia de #343 (77 migraciones + semilla). La usan las corridas del API de la rama | Cuando #343 esté integrada |
| `vt_ensayo_0089` | Copia del respaldo de producción con la 0089 aplicada | Sí, tras guardar esta evidencia |
| `vt_ensayo_0089_datos` | Clon de la copia a la 0088; no se llegó a usar | Sí |
| `vt_b343_relleno` | Prueba del relleno con 4 invitaciones | Sí |

`vt` y `vt_dev` locales se pusieron al día con la 0087 y la 0088 (iban en la
0086) y se reinició `vt_api`.

Ayudante para correr pruebas en un árbol de agente con el `.env` raíz, sin
`NODE_ENV` y contra una base dada: `/tmp/con-env-343.mjs` (fuera del
repositorio; se pierde al limpiar `/tmp`). Con `MSYS_NO_PATHCONV=1` la ruta
`/tmp/…` se rompe: se pasa con `cygpath -w`.

---

## 6. Orden documental

- Cinco informes sueltos de la raíz (24/25-09) pasaron a
  `gobernanza/historico/2026-09/`.
- Ocho guiones sueltos que nada llama pasaron a `scripts/legado/`, con un
  `README.md` que dice qué hacía cada uno y qué se usa hoy.
- En la raíz quedan sólo los ficheros que algo usa. `cli.jsonl` y `cli.md`
  (6 MB, ignorados por git) siguen ahí: son locales y no se versionan.
- Fuera del repositorio, en `F:/Code/`: `qa-supervision-20260929.md` y
  `2026-G02-main.zip`. No son de esta sesión; no se tocaron.
- `docs:check`, trazabilidad (0 sin trazar) y `check-secretos`, en verde
  después de mover.

---

## 7. Cómo retomar

1. `git fetch` y `git status` en `F:/Code/VT`; `git worktree list`;
   `docker ps`. Si el stack está caído: `docker start vt_postgres vt_api vt_web`.
2. `pnpm preflight`. Si la CPU no está en ✓, mirar qué la ocupa antes de
   correr nada (hoy fue el otro proyecto).
3. **Agy:** mirar `git -C F:/Code/VT-agy status` y `git log agy/344-arreglos`.
   Si confirmó: re-medir sobre su SHA (tipos, lint, pruebas de capacidades del
   API y de la web, `check-tokens-existen`), integrar con
   `scripts/integrar-rama.sh` y subir la cifra del trinquete con lo que
   imprima la corrida completa.
4. **#343:** terminar la pantalla (§2.1), recorrerla en navegador como
   invitada, dueña y no invitada, CONTRA en sólo lectura, integrar, y
   `pnpm verify` sobre el candidato.
5. Con las dos piezas verificadas: `pnpm gate` y `pnpm e2e`, una a la vez.
6. Producción, con autorización específica del dueño y en este orden:
   respaldo nuevo → `consulta-invitaciones-vivas.sql` → ensayo → 0089 →
   `bash scripts/desplegar-api.sh` → `pnpm vigilar`.
7. Cierre de cada issue con tabla de criterios y `## Evidencia`.

## 8. Del dueño

- Autorizar migrar la 0089 y desplegar el API cuando #343 esté verificada.
- Ratificar I-13 a I-16, y decidir qué hace una universidad con un solo gestor
  institucional para validar sus capacidades.
- Las ramas del 02-10 y el stash de `main`: rescatar o descartar.
- Si el otro proyecto puede no correr sus ensayos mientras VT corre suites.
- Lo que ya esperaba: la cuenta de prueba de producción (#67),
  `GEMINI_TIER=paid` (#5), y D-4 de #320.

## 9. NO MEDIDO hoy

- `pnpm verify` completo, `pnpm gate` y `pnpm e2e` sobre el `main` de hoy. Sí se
  midió `pnpm verify:quick` (todo pasa, sobre `58ceb5a`); la rápida no corre la
  suite del API, la auditoría, el contrato ni los builds.
- Una corrida completa del API sin rojos, ni en `main` ni en la rama de #343.
- Navegador: ni #343 ni #330 ni #344 punto 2.
- Las cifras de las pruebas enfocadas de Agy no se repitieron.
- Producción: no se consultó ni se tocó la base. La copia usada es del 08-10.

---

## 10. Después del primer empuje (manda sobre lo de arriba)

El primer empuje del día fue `94e4f86`. Después llegó la entrega de Agy y la
orden de resolver la épica #307.

### 10.1 Arreglos de Agy, integrados

- Rama `agy/344-arreglos`, `8677bb1`, cuatro commits pequeños, árbol limpio.
  Mezclada en `main` por la sesión principal: `9d0bc33`.
- Conflicto único y previsto: `EditarCapacidadModal.module.css` (su rama lo
  borra; `1bd672d` lo había tocado). Se tomó el borrado.
- **Un fallo que su informe no traía:** el dato de prueba de
  `capabilities/[id]/editar/page.test.tsx` no cumplía el tipo `Capability`
  y rompía `tsc` de la web. Corregido dentro de la mezcla.
- Medido por el supervisor sobre la mezcla: `pnpm verify:quick`, todo pasa
  (web 1604 de 1604 en 111 ficheros, `@vt/ui` 523 de 523); contrato válido;
  pruebas del API de capacidades en base limpia, 73 de 73 (servicio 26, guard
  18, HTTP 29), las cifras de Agy.
- Sobre `vt_dev` tres pruebas HTTP antiguas de capacidades fallan: esa base
  acumula 166 capacidades y la lista corta a 100. Es de la base, no de la rama.
  **Pendiente:** limpiar o reconstruir `vt_dev`.

### 10.2 La suite completa del API sobre `main`, por fin medida

| Corrida | SHA | Base | Resultado |
|---|---|---|---|
| 1ª | `9d0bc33` | `vt_main_completa` (limpia) | 163 ficheros; 2478 en verde, 1 omitida, **2 rojos reales** |
| 2ª | `c08a51a` | `vt_main_completa` (limpia, reconstruida) | **163 de 163 ficheros; 2480 en verde, 1 omitida, 0 rojos; salida 0; 446 s** |

Los dos rojos de la 1ª venían de la mezcla de capacidades y **estuvieron en
`origin/main` desde el primer empuje** (`verify:quick` no corre la suite del
API):

- `e2e-flujo-principal.test.ts`: la empresa registraba la capacidad que luego
  proponía como candidata, y #330 lo prohíbe. Ahora el recorrido afirma ese
  403, la registra una gestora institucional de una universidad, la comparte
  con el ecosistema y la empresa la propone.
- Trinquete de cobertura del contrato: 200 validadas contra 199 fijadas
  (hallazgo A1 del CONTRA, ahora medido). Sube a 200 con su línea de historial:
  de 210 operaciones, 200 validadas con filas + 6 sin esquema + 4 excluidas.

Arreglo: `c08a51a`. Ninguno de los rojos de esta sección fue de reloj: con la
base limpia y la CPU dentro del tope, la suite completa pasa entera.

### 10.3 #67 y la épica #307

- `scripts/smoke-prod-burp-set.mjs` reescrito (`c0bb9f2`): corre contra
  producción o contra el stack local (`SMOKE_BASE`), lee la cookie de un
  fichero fuera del repositorio (`VT_SID_FILE`, se niega si está dentro),
  falla ante «Cannot <VERBO>» o HTML aunque el set los espere, nombra un 401
  general como sesión caducada y sale con 2 cuando no pudo medir.
- El set apuntaba a `www.vinculaterritorio.cl`, que hoy es sólo marketing;
  pasa a `plataforma.vinculaterritorio.cl`.
- Pruebas del guion: 8 de 8 (`scripts/pruebas/smoke-prod-burp-set.test.mjs`).
- Medido en local contra el stack de Docker (base `vt`), con sesiones acuñadas
  de dos gestoras institucionales de universidades distintas: 28 filas, 0
  fallos, 22×200 y 6×403 cada una. Con una cookie falsa: 27 fallos de 28.
- **Producción: NO MEDIDO.** Falta la cuenta de prueba (decisión D-3 del
  06-10). El procedimiento está en `docs/api/GUARDAR_VT_SID.md`.
- #67 se cierra por su criterio del 28-09 (guion listo y probado en local;
  producción, evidencia pendiente). Con ella cierra la épica #307.
- Las sesiones locales acuñadas quedaron en `F:/Code/VT-backups/`
  (`vt_sid_local_maria.txt`, `vt_sid_local_carla.txt`): son del stack local,
  caducan solas y no sirven en producción.

### 10.4 Estado final de #330 y #344 punto 2

En `main` y empujadas, con los arreglos del CONTRA dentro. **Siguen abiertas**
porque falta: recorrido en navegador (1440 y 390; teclado; la página de
editar), y desplegar el API, que necesita autorización específica. Mientras el
API no se despliegue, la web de producción ofrece editar una capacidad contra
un API que no tiene esa ruta. #344 tiene siete puntos.

Agy pasó a #337 en `agy/337`.

### 10.5 Lo que cambia en «NO MEDIDO»

- **Ya medido:** suite completa del API sobre `main` (`c08a51a`), sin rojos.
- **Sigue sin medir:** `pnpm verify` completo (auditoría y builds), `pnpm gate`,
  `pnpm e2e`, navegador, y el humo autenticado en producción.

---

## 11. Alerta de las 14:37 y clasificación de ramas y stash (concilio, P7: clasificar antes de tocar)

Medido en sólo lectura sobre `main` = `origin/main` = `b84dadc`. **No se borró ni
se mezcló nada.**

### 11.1 Producción corre `37b8883` y `origin/main` va por delante (ALTA)

Es cierto y es deliberado. Entre los dos cambian 9 ficheros desplegables, todos
de capacidades (`policy.guard.ts`, `capability.service.ts`, su controlador, sus
pruebas y `tipo-de-organizacion.ts`). El concilio del 09-10 (P5, 5 de 5)
recomienda **no desplegar el API** hasta cerrar los huecos de segregación y
recorrer en navegador; el arreglo está en construcción (pasos de #344 en
`.claude/orquestacion.json`). La web ya no ofrece «Editar» contra un API que no
sabe editar. La alerta seguirá en rojo hasta que el dueño autorice el
despliegue.

### 11.2 Migración 0090 reservada sin fichero

Reservada para #337 «sólo si necesita columna nueva». Agy no ha empezado #337:
no existe la rama `agy/337` y su árbol sigue en `agy/344-arreglos`, limpio. El
concilio puso #337 tercera en el orden. La reserva se mantiene.

### 11.3 Ramas con cambios propios

`git merge-tree` contra `main` y asunto de cada commit contra `git log main`:

| Rama | Commits propios | Mezclarla hoy | Qué contiene |
|---|---|---|---|
| `rescate/agy-311-20261008` | 2 | no cambia nada | **Absorbida en contenido** |
| `integracion/2026-10-02-tarde` | 23 | conflicto en 38 ficheros | Suma de las cuatro ramas de agente de abajo |
| `worktree-agent-a0c1a34c…` | 4 | conflicto en 9 | #316 (bloqueo optimista, tipos contra contrato) |
| `worktree-agent-a4899817…` | 2 | conflicto en 16 | #312 (cobertura del contrato, cifras del 02-10) |
| `worktree-agent-a98442d8…` | 6 | conflicto en 9 | #311 y #289 (estados de carga, e2e) |
| `worktree-agent-a0c5d387…` | 7 | conflicto en 1 | **`pnpm informe`**: 19 ficheros que `main` no tiene |
| `fix/e2e-2026-10-02` | 4 | conflicto en 3 | #292, #299 y tres arreglos de la web |
| `agents/plataforma-mejora-y-auditoria` | 38 | conflicto en 781 | Del 08-09, anterior al aplanado del monorepo |

- Ningún commit de estas ramas tiene un commit con el mismo asunto en `main`,
  pero **las issues que tratan (#316, #312, #311, #289, #292, #299) están todas
  cerradas y con commits propios en `main`** (13, 7, 15, 6, 3 y 3): ese trabajo
  se rehízo o se continuó en `main` entre el 05-10 y el 08-10. Lo de las ramas
  son versiones anteriores de lo mismo. **No comprobado fichero a fichero.**
- Lo único que no está en `main` por ningún camino es **`pnpm informe`** (7
  commits, 19 ficheros: lectores de sesiones, git y GitHub, salidas en Markdown
  y HTML). Después de esa fecha el dueño pidió extender el mod `consumo` en vez
  de crear otro (memoria del 08-10); si `pnpm informe` quedó sustituido por
  `/consumo avance` no está escrito en ningún sitio.

### 11.4 Stash

| Entrada | De cuándo | Qué es | Frente a `main` |
|---|---|---|---|
| `stash@{1}` «On main» | 01-10 | `gemini.adapter.ts`, variante de Agy que rompía `ai.test.ts` (L-174) | difiere: 12 líneas más, 108 menos |
| `stash@{2}` «On main» | 01-10 | `postgres-init`, variante previa a `02a290c` | difiere: 10 líneas más en cada fichero |
| `stash@{0}` | 08-10 | de `agy/311`, 4 ficheros de la web | no clasificada |
| `stash@{3}`, `stash@{4}` | 22-09 | `SELLOS.txt` y `docker-compose.yml` de ramas viejas | no clasificadas |

### 11.5 Para el próximo concilio (no lo decide el orquestador)

1. Con la clasificación hecha: ¿se convierten ramas y stash en etiquetas
   `rescate/…` y se retiran (no pierde nada), o se dejan?
2. `pnpm informe`: ¿se integra, o se declara sustituido por el mod `consumo`?
3. ¿Agy construye #337 en paralelo, o espera su turno como fijó el orden?
