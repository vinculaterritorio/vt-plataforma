# #343 — verificación independiente del cierre (13-10-2026)

Sesión Codex 343-evidencia-20261013. Worktree propio F:/Code/VT-codex-343-evidencia. Base integrada evaluada: f2ecad02a2aaa50e36c3f974128369f9753ffa39, descendiente del merge de PR #349 (66ddff124621395798726c7fb3482726d37243f6).

Project oficial confirmado por API: PVT_kwHOEwV7jM4Biv8r, nº 1 de vinculaterritorio, URL real https://github.com/users/vinculaterritorio/projects/1. organization(login:vinculaterritorio) devuelve NOT_FOUND; no se creó tablero alternativo. Ítem #343: PVTI_lAHOEwV7jM4Biv8rzg_LMSk, Status Done; al inicio Estado En curso (desfase). Issue cerrada. Alcance publicado y coordinación solicitada en #343/#350.

## Criterios medidos

- Invitada encuentra pendiente, abre desafío sólo lectura: HTTP y navegador.
- Aceptar/rechazar invitaciones distintas: 51/51 HTTP (dos ficheros) y 13/13 navegador, cero reintentos. Auditoría reforzada exige organization_id, actor_identity, subject_type y detail exactos, sin evento en empresa cuando responde la invitada.
- No invitada: 404 indistinguible por HTTP y pantalla no disponible sin insinuar invitación.
- Empresa lee estado y lado permitido, sin identidad personal: HTTP y navegador; no se amplió exposición.
- Visibilidad describe lectores reales: navegador ficha/listado; sin Ecosistema como promesa de alcance.
- Punta a punta: desafío admisible sembrado, empresa PUBLICA con Enviar a matching por UI; propone/lista corta/invita; universidad responde; empresa relee atribución.
- Concurrencia: petición concreta exige 409, fila se refresca sin recargar página; respuesta original y auditoría intactas.

## Comparación con evidencia anterior

EVIDENCIA_2026-10-13.md informa 17 fallos/34 verdes con API anterior contra 0089 final y luego 51/51. La cabecera de 0089 informa otro contexto de 14 errores 500/23514. No se igualan esas cifras ni se afirma haber reejecutado el API antiguo. En este corte final: 51/51, no 500/23514. La cobertura nueva añade oráculos estrictos, no cambia implementación de producto ni el número de casos. Navegador anterior publicado: 8/8 sobre rama previa; este corte final: 13/13 y publicación UI, 409 de red y auditoría exacta.

## Entorno y comandos

.env raíz F:/Code/VT/.env cargado en memoria por node --env-file; no copiado ni otro .env. Runner externo temporal vt-codex343-run.mjs deriva host/puerto/clave de DATABASE_URL; descubre PostgreSQL por docker compose ps. Base propia vt_e2e_codex343_20261013 (80 migraciones,73 tablas,80 recibos), puertos propios 33140/33141/33142; ninguna base/servicio ajeno reconstruido. Candado común F:/Code/VT/.vt-suite.lock; suites en serie. Logs URI sanitizados.

Comandos efectivos en raíz propia:
- node scripts/candado-suite.mjs codex343-base -- node scripts/e2e.mjs --solo-base
- node scripts/candado-suite.mjs codex343-http -- node <pnpm-cli> --dir apps/api exec vitest run src/m04-la-invitada-lee-y-responde-http.test.ts src/matching-http.test.ts
- node scripts/candado-suite.mjs codex343-navegador -- node scripts/e2e.mjs --sin-reconstruir e2e/m04-invitada.spec.ts

## Vigía y producción

vigilar.log: exit1. API 3f0fcdaf vs main f2ecad02; 20 archivos API sin desplegar. Vercel success del HEAD; portada307, sesión401; 51 rutas servidas; 93 cierres con Evidencia.
Clasificación: comprobación sha-api FALLA por desfase, causa operativa = despliegue pendiente de autorización específica. No es aprobación de producción. 0089/0092/0093 no se aplicaron ni se desplegó API por esta sesión. Aplicación efectiva de migraciones de producción: NO MEDIDO aquí.

## Concilio

SPEC: criterios actuales #343, S-004/S-008/S-009; VT-M04-RF-006/007, VT-SEC-AUD-001 y aislamiento.
CODE: sólo refuerzo de pruebas y evidencia; HTTP/navegador ejecutados por orquestador.
REVIEW backend: el API final escribe lado/identidad exigidos por trigger, preserva privacidad; tipos TS ReceivedInvitation omiten respondedBy aunque OpenAPI lo declara y web extiende tipo (brecha preexistente, no fallo funcional demostrado; no se toman contratos activos de #350).
BI: linaje desde sesión, nota fuera auditoría, conteo de lectores operativo y distinto de KPI; sin identidad personal en respuesta.
Frontend/UI-UX: no diff de interfaz de producto; validación limitada a controles existentes. 390px/axe crítico-grave cubiertos; temas/densidades y teclado global NO MEDIDO. Espaciado literal preexistente de ChallengeMatching no corregido fuera de alcance.
CONTRA textual: «Un desafío publicado por SQL y un aviso que parezca conflicto podían dar falso verde. El refuerzo exige publicar por pantalla, HTTP409 de la petición exacta y evento con actor/lado correctos para aceptar y rechazar». QA revisó diff en sólo lectura; orquestador ejecutó.

No defecto de producto reproducido. No se reabre artificialmente la issue. Producción no acreditada. Dictamen independiente no sustituye Agy.
## Avance concurrente y baseline recuperado

Mientras esta medición corría, origin/main avanzó a c207e5aa (sólo .claude/incidentes.tsv, .claude/orquestacion.json y LEDGER). L-213 aporta baseline EJECUTADO POR LA SESIÓN PRINCIPAL sobre f2ecad02: gate todo pasa,33 suites SQL,API2706+1 omitida/169 ficheros,web2205/129,ui524/26,landing14/3,build; e2e13/13. No lo confundimos con ejecución propia ni repetimos el baseline sin necesidad.

Vigilar posterior propio: exit0; API f2ecad02, main c207e5aa, Vercel success y sin cambio de código API entre ambos. El desfase inicial es HISTÓRICO, resuelto por despliegue de otra sesión. L-213 informa respaldo, ensayo y aplicación de0089/0093 con79 recibos y0092 retenida. Sus recibos SQL de producción NO se reejecutaron aquí; recorrido autenticado real de producción NO MEDIDO.

verify:quick propio: exit0, web2205/129,ui524/26,guiones438 pasan/444 totales (0 fallos). Para el check de sesión, se adaptó temporalmente sólo SESSION_STATE.rama a la rama propia y se restauró exactamente al finalizar; no se debilitó el guard ni se publicará metadata de worktree como estado main.
## Gate final propio (2026-10-13)

`pnpm gate` terminó EXIT 0 sobre SHA de código `fba891b085b8d98b53ae0402986b1fd40df44702` (9m33.559s; runner cerró 20:11:31Z). Resultado completo en `gate.log`: 80 migraciones; 73 tablas y 3 vistas; huella RLS sin cambios; 33 suites SQL verdes; fronteras, OpenAPI, seguridad, contraste, tokens, credenciales, trazabilidad y demás controles estáticos verdes; scripts 438/444, cero fallos; API 2706/2707 con 1 omitida en 169 archivos; web 2205/2205 en 129 archivos; UI 524/524 en 26 archivos; landing 14/14 en 3 archivos; 465 eventos nuevos al verificar contra la base propia; build front EXIT 0 en 24.52s. El baseline L-213 recuperado de la sesión principal sobre el mismo SHA `f2ecad02` reportaba los mismos conteos y gate verde. Nuestro gate es medición independiente; el baseline se atribuye a su sesión. No apareció diferencia que requiera nueva corrida.

La fuente de código probado por gate es `fba891b0`; `1b2bb8ac` añade el checkpoint documental mientras el gate corría y no cambia archivos de código ni pruebas. `gate.log` conserva el inicio/SHA y el resultado sanitizado. El candado compartido quedó libre al finalizar.

El SHA remoto observado tras `git fetch` es `c207e5aad04984dbc440463323b0608e0e0eefc5`. Respecto a `f2ecad02`, sólo avanzaron `.claude/incidentes.tsv`, `.claude/orquestacion.json` y `gobernanza/LEDGER.md`; se incorporará esa punta antes de integrar y se revisará el delta.

## Cierre de la verificación complementaria

- **Pruebas HTTP enfocadas:** 51/51 en base propia; incluye rechazo con organización/actor/lado exactos y sin auditoría duplicada en la empresa. La cifra histórica de 14 errores 500/23514 pertenece a la cabecera de otra corrida; no se afirmó que fuera ésta.
- **Navegador:** 13/13, un worker, cero reintentos. Universidad invitada lee el desafío; empresa publica desde la UI, invita a dos universidades distintas y observa la atribución permitida; la invitada acepta y rechaza; no invitada recibe 404; la petición concurrente exacta devuelve 409 y la fila/auditoría se conservan. 390 px y axe critical/serious están en el recorrido. Temas, densidades y teclado global permanecen NO MEDIDO.
- **verify:quick:** EXIT 0 sobre el código propio: web 2205/129 archivos, UI 524/26, guiones 438/444, cero fallos.
- **pnpm gate:** EXIT 0 en `fba891b0`: API 2706/2707 (1 omitida) en 169 archivos, web 2205/2205, UI 524/524, landing 14/14, 33 suites SQL, build front correcto y controles estáticos verdes.
- **Integración:** `integrar-rama.sh --empujar` creó merge limpio `460c44ef7fdd89a9766cb750053b61ab60bbb7ce` sobre `a808a60e`; tipos web/API verdes y suite web 2205/2205. El propio integrador marca las pruebas API como NO MEDIDO; para API se conserva el gate y HTTP medidos arriba. Sin migraciones ni cambios de API de producto en esta rama.
- **vigilar posterior al push:** `pnpm vigilar` EXIT 0 a las 21:05:18Z: Vercel success para `460c44ef`, portada 307 a `/login`, sesión sin autenticar 401 vía proxy, API `f2ecad02`; entre API y main no cambió código de API; 51 rutas y 93 issues readiness-v1 con `## Evidencia`. El 401 es sólo respuesta sin sesión, no prueba un recorrido autenticado de la invitada. Producción de invitada autenticada: NO MEDIDO. No desplegué API ni ejecuté migraciones de producción. La aplicación 0089/0093 y retención 0092 se atribuyen al registro L-213 de la sesión principal; sus recibos no se consultaron de nuevo aquí.
- **Project oficial #1:** lectura posterior del ítem #343: `Status=Done`, `Estado=Hecho`. Issue permanece `CLOSED` (cerrada el 2026-10-13 19:23:32Z). No se reabrió: faltaba evidencia, y los criterios medidos no reprodujeron defecto.

El último `vigilar.log` añade la corrida posterior al push. El resultado de integración se confirmó por `git ls-remote origin refs/heads/main` y por el resumen del integrador.
