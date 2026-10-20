# Informe forense — sesión Kimi en VinculaTerritorio

Fecha del informe: 16 de octubre de 2026, 22:40 hora de Chile.
Sesión: `session_5c098ab5-6783-4082-b2b2-20f4fa1d0ee8`.
Directorio: `/mnt/f/Code/VT`. Modelo: K2.8 Preview. CLI 2.2.0. Modo: Never Ask.
Plan de la cuenta, leído en el panel ese mismo día: Ultra.

La sesión sigue abierta y en reposo. La última respuesta del modelo terminó a las **21:31**. A las 22:34 el proceso `kimi-code` 6433 seguía vivo, sin CPU, con un `bash` hijo en estado zombi desde hacía una hora. La terminal que se ve en Cursor está congelada en un tramo anterior (el diff de rutas). Ese texto no es el final del trabajo.

## 1. Qué se le pidió

El encargo, guardado como título de la sesión, pedía tres entregas:

1. Una suite de aceptación, un caso por cada requisito `VT-*` de `definicion/` (367: primero los 156 P0 y mixtos, después P1, después P2).
2. El archivo `reports/aceptacion-2026-10-15.md`, con la tabla requisito → prueba → estado.
3. Un resumen con el porcentaje de requisitos que tienen prueba ejecutable, la lista de xfail y lo bloqueado.

También pedía commits al estilo del repositorio y un pull request por frente. Nada de eso se hizo. El último mensaje humano registrado en la sesión es `continuar`, a las 20:52 del 16.

## 2. Qué logró

Construyó, sin commit, una suite de aceptación y un trinquete que la mide. El trinquete se volvió a correr para este informe (`node --test tests/aceptacion/cobertura.test.mjs`, 16 de octubre, 22:40). **4 pruebas, 4 en verde, 0,8 s.**

| Prioridad | Total | Verde | Vía test ya existente | Xfail | Bloqueado | Sin cobertura | Ejecutable |
|---|---:|---:|---:|---:|---:|---:|---:|
| P0 | 152 | 112 | 7 | 9 | 24 | 0 | 78,3 % |
| P0/P1 | 4 | 3 | 0 | 0 | 1 | 0 | 75,0 % |
| P1 | 207 | 21 | 12 | 0 | 0 | 160 | 15,9 % |
| P2 | 4 | 0 | 0 | 0 | 0 | 4 | 0,0 % |

«Ejecutable» es verde más vía-existente, tal como lo define `tests/aceptacion/README.md`. Los 156 P0 y mixtos suman 152 + 4. De esos 156, **122 tienen una prueba que corre** (78,2 %) y **34 quedan justificados** (9 xfail y 25 bloqueados). Ningún P0 queda en blanco: el trinquete se pone rojo si falta uno, y hoy no falta.

Eso no es la meta del encargo. El encargo pedía el porcentaje sobre los 367. Con esta medición, los P1 siguen en 160 sin cobertura y los 4 P2 no tienen nada.

### Árbol que dejó, sin commit

`git status` de estas rutas, medido para este informe:

- `?? apps/api/src/aceptacion/` — arnés y 25 ficheros `*.test.ts`.
- `?? apps/web/src/aceptacion/` — 2 ficheros `*.test.tsx`.
- `?? tests/aceptacion/` — `requisitos.json`, `lib-cobertura.mjs`, `cobertura.test.mjs`, `bloqueados.json`, `README.md`.
- `M docs/architecture/09-api-endpoints.md` — 63 líneas añadidas y 53 quitadas. Git avisa de que el fichero de trabajo cambiará LF por CRLF; parte de ese diff puede ser de formato, no de contenido. No se revisó línea a línea en este informe.

No existe `reports/aceptacion-2026-10-15.md`. No existe `apps/web/e2e/aceptacion/`. `apps/api/diag-funding.mjs`, que la sesión escribió a las 09:15, ya no está en el árbol.

Los `it` dedicados que hay hoy en esos ficheros: 163 en la API y 28 en la web. El trinquete cuenta el identificador `VT-*` dentro del nombre del `it`, no el número de `it`.

### Olas y recibo de vitest

Ocho subagentes `coder`, más el agente principal. Las horas son de Chile. El recibo es la **última** corrida de vitest guardada en el log de esa ola, no una corrida nueva de este informe.

| Ola | Ventana | Qué escribió | Último recibo de vitest |
|---|---|---|---|
| Principal | 15 oct 23:02 – 16 oct 00:54 | Esqueleto de la suite, `.tmp/diff-universos-rutas.mjs`, `.tmp/compose-acep.yml`, toque a `09-api-endpoints.md` | Un `grep` de 10 minutos terminó por tiempo (`exit -1`). Otro `grep` terminó en 0 |
| agent-0 | 01:08 – 02:02 | Seis pruebas de seguridad | 6 ficheros en verde |
| agent-1 | 02:04 – 03:05 | IAM, privilegios, datos y ámbito de IA | Sin recibo de vitest en las tareas |
| agent-2 | 03:07 – 03:21, y de nuevo 07:38 – 09:39 | Tres pruebas de IA (orquestación, HITL, fomento) | La primera vida murió con el 403 de las 03:21. La segunda cerró con 3 ficheros en verde, después de varios rojos intermedios |
| agent-3 | 09:44 – 10:48 | Integraciones y NFR | 3 ficheros en verde en la corrida tardía; antes hubo tandas con 5 y 9 fallos |
| agent-4 | 10:50 – 11:42 | BPM, sondas QA y gobierno | 3 ficheros en verde en la quinta corrida; las cuatro anteriores fallaron |
| agent-5 | 11:44 – 11:59 | Las dos pruebas web de UX | Sin recibo de vitest |
| agent-6 | 11:44 – 12:20 | M01 y M03/M04/M11/M12/M13 | 2 ficheros en verde en el tercer intento. El primero: 3 fallos. El segundo: 1 fallo |
| agent-7 | 12:21 – 13:30, y de nuevo 21:01 – 21:31 | Tres ficheros P1 (IAM, datos, BPM) | La primera vida terminó en `subagent.failed` a las 13:30, con el 403 de cuota. La reanudación de las 21:01 no tiene cierre ni recibo de vitest |

Los fallos que aparecen en los logs intermedios, y que las corridas finales de esas olas dejaron atrás, tocaban entre otros: `VT-M01-RF-004`, `VT-M01-RF-006`, `VT-M12-RF-007`, `VT-NFR-RES-001`, `VT-NFR-OBS-004`, `VT-AI-10-001`, `VT-AI-03-001`, `VT-AI-SEC-003`, `VT-BPM-MATCH-001`, `VT-AI-BPM-001`, `VT-TST-DAT-001`, `VT-REQ-ARCH-003`, `VT-SEC-SECRET-001`. Que la última corrida de una ola haya quedado verde no sustituye una corrida única de toda `src/aceptacion/` hecha ahora. Esa corrida única no se hizo para este informe: es una suite con base de datos y el candado del repositorio admite una sola suite pesada.

### Bloqueados

`tests/aceptacion/bloqueados.json` cierra requisitos como justificados, no como verdes. El grueso cita `#348` (cuenta de prueba y humo de producción: MFA en el IdP, respaldos, restauración, TLS del despliegue, RPO/RTO) o `#94` (canalización: GitHub Actions bloqueado por facturación). Unos pocos apuntan a un documento de gobernanza (`LEDGER.md`, `gobernanza/gates/`) en vez de a una issue. Hay una entrada plantilla, `VT-EXEMPLO-000`, que no es un requisito del baseline.

## 3. Contabilidad de la sesión

Del log `kimi-code.log`, de las 23:02 del 15 a las 21:31 del 16:

- 1.360 peticiones al modelo y 1.348 respuestas.
- 972.509 tokens de salida sumados en esas respuestas. Es lo que el cliente anotó por llamada, no la factura de Ultra.
- 9 rechazos con el texto de la ventana de 5 horas (23:17, 23:19, 23:24 y 23:28 del 15; 03:21 tres veces; 13:30 y 13:31 del 16).
- 3 cortes de conexión (`APIConnectionError`), a las 00:41, 00:47 y 08:59 del 16.
- Dos subagentes marcados `failed` en el mismo segundo que un 403: agent-2 a las 03:21 y agent-7 a las 13:30. En ambos casos otra petición de la misma cuenta fue aceptada enseguida. El panel de Ultra, visto a las 15:21, mostraba el mes al 7,94 % y la ventana de 5 horas de Code al 0 %.

## 4. Qué hay que mejorar

1. **Falta el informe que el encargo pedía.** Las cifras de la tabla de arriba pueden copiarse a `reports/aceptacion-2026-10-15.md`. Hoy ese archivo no existe, así que la sesión no tiene un cierre legible dentro del repositorio.
2. **P1 y P2 siguen abiertos.** 160 requisitos P1 y los 4 P2 están en `sin-cobertura`. La reanudación de las 20:52 iba por ahí (agent-7 y los tres ficheros `p1-*.test.ts`) y se detuvo sin recibo.
3. **Hay olas sin recibo verde.** agent-1 (IAM y datos) y agent-5 (las dos pruebas web) no dejaron un vitest en las tareas. agent-7 escribió los P1 y murió en el 403.
4. **El trinquete verde no es la suite de comportamiento.** `cobertura.test.mjs` solo mira nombres de `it`, xfail e issues. Los comportamientos viven en vitest, contra una base, y su último verde está repartido en olas. Antes de fiarse, una sola corrida de `apps/api/src/aceptacion` y de `apps/web/src/aceptacion`.
5. **Los bloqueados piden una lectura humana.** Varios son de verdad operación o decisión (respaldo, MFA en el IdP, canalización). Conviene mirar si alguno usa `#348` o `#94` para tapar un criterio que sí se puede probar en el repositorio. La plantilla `VT-EXEMPLO-000` no debería quedarse.
6. **Basura de la sesión.** `.tmp/diff-universos-rutas.mjs` y `.tmp/compose-acep.yml` están fuera de git. El contenedor local `vt_postgres_acep` (puerto 55433) lo levantó esta misma sesión para las pruebas; no es un despliegue. `09-api-endpoints.md` quedó modificado y hay que decidir si el cambio es de contenido o de fin de línea antes de versionarlo.
7. **Nada está en git.** Ni commit ni pull request. El encargo los pedía; el modo Never Ask los habría podido abrir solo. No lo hizo. Integrar esto es una decisión aparte: la suite es trabajo real, y también arrastra el documento de arquitectura y los bloqueados sin revisar.
8. **La sesión no va a terminar sola.** Desde las 21:31 no hay otra petición. El proceso sigue en primer plano con un bash zombi. Para sacar algo más de agent-7 hay que cortar ese proceso y retomar en una sesión nueva, con un encargo de una sola ola: los P1 que ya tienen fichero y aún no tienen recibo.

## 5. Qué se puede reportar

Sobre el producto, el resultado usable es este: la suite existe, el trinquete P0 pasa, el 78 % de los P0 y mixtos tiene prueba ejecutable, y el informe markdown del encargo no se escribió.

Sobre Kimi, el hecho para el reporte de cuota es otro: con plan Ultra, el CLI cortó dos subagentes con «5-hour usage limit» (03:21 y 13:30, hora de Chile) mientras la misma cuenta seguía aceptando peticiones, y horas después el panel mostraba esa ventana en 0 % y el mes en 7,94 %. El detalle de esa medición está en la sesión de diagnóstico del mismo día; este informe no lo repite como si la suite lo hubiera medido.
