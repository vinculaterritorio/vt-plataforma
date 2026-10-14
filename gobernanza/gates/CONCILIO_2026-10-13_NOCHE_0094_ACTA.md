# Concilio del 13-10-2026 (noche) · la 0094 y los falsos verdes de #343 — acta

> Esa misma noche otra sesión celebró otro concilio, sobre #350 y #329: su acta es `CONCILIO_2026-10-13_NOCHE_ACTA.md` (L-216). Ésta es la de `cc/343-relleno` (L-217).

**Qué se decide:** integrar en `origin/main` la rama `cc/343-relleno` (arreglos del CONTRA de #343: migración 0094, suites SQL `m04` y `rf004`, el juez de suites, runbook y consulta de operaciones), con qué condiciones, y si la 0094 está lista para pedirle al dueño su aplicación en producción.

**Método (LEARN-067):** tres etapas. Preside la sesión principal, que no opina: mide y sintetiza.

- **Etapa 1, opiniones independientes** sobre el candidato `3db4e6d2` (`origin/main` `5bcde05f` + la rama en `2cdcf46c`): `qa` como CONTRA (midió en bases propias, antes y después), `backend` como SPEC y REVIEW (no lo construyó), `bi`, y `frontend` (opinión dada por el agente `bi` en bloque separado; el cambio no toca `apps/`). `ui-ux` no se convocó: **no toca interfaz** (el diff son 9 ficheros en `db/`, `docs/`, `scripts/` y `gobernanza/`).
- **Etapa 2, revisión cruzada anónima** de las cuatro opiniones (A–D), por `qa` y `backend` en sesiones nuevas.
- **Etapa 3, síntesis**, esta acta.

## Hechos medidos por quien preside

| Medición | Resultado | SHA |
|---|---|---|
| `pnpm gate` | «Todo pasa»: 81 migraciones sobre base vacía; 33 suites SQL en verde; 81 selladas; API 2706 en verde y 1 omitida (169 ficheros); web 2205 (129); ui 524 (26); guiones 468 en verde, 0 fallos, 6 omitidas (474); trazabilidad 367 requisitos, 0 sin trazar | `3db4e6d2` |
| `pnpm e2e m04-invitada.spec.ts`, `preflight --e2e` LISTO | 13 de 13, 2,7 min | `3db4e6d2` |
| Ensayo de la 0094 sobre copia de producción | respaldo de las 22:21 UTC (sha256 `256192e8f444bd4e91c5a5baf57495617eb940d91b0bbe9407c5663040753960`), copia con `OWNER vt_migrator` y los propietarios de producción (73 tablas del migrador, 1 del superusuario); como `vt_migrator` con `--como-produccion`: «Faltan 1», la 0092 retenida, `✓ 0094`, 80 recibos, sello del recibo `ffebe117…`; mismos conteos antes y después (3 organizaciones, 6 identidades, 15 membresías, 17 necesidades, 9 desafíos, 0 invitaciones, 542 eventos) y misma huella md5 de `need`; la función es de `vt_migrator` antes y después; los dos disparadores siguen encendidos | `3db4e6d2` |

Dos corridas no midieron nada y no cuentan: una de la puerta y una del e2e se negaron con `preflight` NO LISTO (CPU al 94 % y al 97 %).

**La prueba omitida del API** es `apps/api/src/indicadores-m10-http.test.ts:657`, un `it.skip` de una función no implementada (RF-007: comparar dos organizaciones con umbral configurado). Las 6 omitidas de los guiones son anteriores a esta rama; cuáles son, NO MEDIDO.

## Votación

| | Pregunta | Resultado |
|---|---|---|
| P1 | ¿Se integra? | **Sí, 6 de 6** (cuatro opiniones y dos revisores). |
| P2 | ¿Con qué condiciones previas? | (i) Los arreglos del CONTRA entran con la mutación a la vista; (ii) el runbook dice que el ensayo consta y cómo se revierte; (iii) **se vuelve a medir sobre el HEAD final** lo que esos arreglos tocan. |
| P3 | ¿Está la 0094 lista para pedir su aplicación en producción? | **No hasta que el runbook traiga la vuelta atrás** (quién, el `COMMENT`, el recibo). El ensayo ya consta. Es acto del dueño, con su propia autorización (D-13.10). |
| P4 | ¿Qué queda fuera? | Lo de la tabla «Fuera de esta pieza». |

Orden de solidez de las opiniones, coincidente en los dos revisores: CONTRA, REVIEW de backend, frontend, BI.

## Objeción del CONTRA (textual)

Etapa 1:

> La 0094 hace lo que dice y no debilita la 0089: sobre 80 migraciones reproduje Q-5 y sobre 81 los 22 ataques a la hora que debían cambiar acaban en `23514 collaboration_invitation_respuesta_con_su_hora`. Los 53 ataques de atribución de mi pasada anterior resisten igual; sólo cambian u6 y u8. Objeto tres cosas. Primera: el plan de vuelta atrás no está en el runbook, sólo en la cabecera de la migración, y la receta medida deja el `COMMENT` de la función diciendo «0094» y no dice qué hacer con el recibo; no se aplica en producción sin escribirlo. Segunda: las suites no fijan la regla que la 0094 añade. Con la función cambiada a una tolerancia de ±1 hora, o a «entre `now()` y el reloj», `m04` da 119 de 119 y `rf004` 16 de 16; sólo atacan ±30 días y NULL. Tercera: el mínimo del juez cuenta líneas, no casos: quité INV-21b, dupliqué otro veredicto y dio verde. Ninguna de las tres toca el sello.

Etapa 2, objeción que mantiene:

> Que los puntos (1) a (5) de D estén encargados no los hace medidos. Primero: el `pnpm gate` acredita `3db4e6d2`; el HEAD que resulte de esos arreglos es otro candidato y no se integra sin volver a medir lo que tocan. Segundo: D(2) y D(3) sólo se dan por cerrados con la mutación a la vista: la función con tolerancia de ±1 hora tiene que poner roja a `m04`, y la suite con un caso quitado y otro duplicado tiene que poner rojo al juez. Tercero: D(5) no se puede cerrar sin tocar la migración sellada; lo que se encargue es una comprobación de comportamiento fuera de ella, y el acta debe decirlo así, no "arreglada". Cuarto: mientras `RUNBOOK_MIGRACIONES_PRODUCCION.md:368-370` diga que el ensayo no consta y no traiga la vuelta atrás con su recibo, la 0094 no se le presenta al dueño.

## Resolución de la objeción

El constructor entregó cuatro commits sobre `2cdcf46c` (`origin/cc/343-relleno` en `e7dc3e23`), sin tocar la 0094 ni su sello (`ffebe117…`, comprobado en el índice y en `SELLOS.txt`; `db/migrations` es idéntico al del candidato anterior). Sobre esa entrega el candidato fue `b1e56f56`; al entrar #329 y #350 en `origin/main` (`c55baafe`) se rehízo, y el candidato final es `0c8424a8`. Quien preside repitió cada mutación; ninguna se da por buena con el informe del constructor.

| Objeción | Arreglo | Antes (medido por quien preside) | Después (medido por quien preside) |
|---|---|---|---|
| Las suites no fijan la regla de la 0094 | `8297d4a0`: casos INV-21h a INV-21k (`clock_timestamp()` y `now() - interval '1 microsecond'`, al responder y al nacer respondida), cada uno nombrando `23514 collaboration_invitation_respuesta_con_su_hora`; mínimo declarado 123 | la suite de `2cdcf46c` contra la función con tolerancia de ±1 hora: 119 PASA, 0 FALLA, verde | la misma función: 119 PASA y 4 FALLA (INV-21h, i, j, k), rojo. Tolerancia de un día al nacer: 2 FALLA (j, k). «Entre `now()` y el reloj»: 2 FALLA (h, j). Sin mutar: 123 PASA, 0 FALLA |
| El mínimo del juez cuenta líneas | `6e1f5a42`: cuenta identificadores distintos; un veredicto repetido es un problema | salida real de `m04` sin el veredicto de INV-21b y con el de INV-21a repetido, ante el juez de `2cdcf46c`: «123 PASA, 0 FALLA», salida 0 | la misma entrada: «INV-21a salió 2 veces» y «sólo salieron 122 veredicto(s) distintos: faltan 1», salida 1 |
| La errata en la declaración no se ve | `77991ff4` | `-- juez al menos 123 PASA` y la salida cortada a 31 veredictos, ante el juez de `2cdcf46c`: salida 0 | «línea 46: parece la declaración del mínimo y no lo es», salida 1 |
| El runbook no trae la vuelta atrás y dice que el ensayo no consta | `e7dc3e23`: apartado «Cómo se revierte la 0094» (las dos sentencias, función y `COMMENT`, sacadas de la 0089; las ejecuta `vt_migrator`; el recibo lo borra el superusuario; se comprueba con el bloque (5); si la vuelta atrás ha de durar, la 0094 se retiene en `RETENIDAS.txt`), y el ensayo consta con su respaldo | — | leído por quien preside. La receta la ejecutó el constructor sobre una base desechable con `schema_migration` a nombre del superusuario; **quien preside no la repitió** y en producción no se ha ejecutado |
| La postcondición de la 0094 es textual | **No se arregla: la migración está sellada.** El runbook dice ahora que la postcondición comprueba que la regla está escrita y dónde, no que actúe; que actúa lo miden INV-21a a INV-21k en la puerta | — | — |

La prueba del juez pasa de 30 a 48 casos, 48 en verde.

**Medición sobre el candidato final `0c8424a8`:** `pnpm gate` «Todo pasa» con `preflight` LISTO: 81 migraciones sobre base vacía; 33 suites SQL en verde; 81 selladas; guiones 486 en verde, 0 fallos, 6 omitidas (492); API 2763 en verde y 1 omitida (172 ficheros); web 2302 (137); ui 524 (26); trazabilidad 367 requisitos, 0 sin trazar.

Los mutantes se repitieron también sobre `0c8424a8`, con el mismo resultado; de seis restricciones de `collaboration_invitation` retiradas una a una, cuatro ponen roja a `m04` y las otras dos (`invitable`, `vence_despues`) a `rf004`.

**Lo que no salió limpio y se dice.** Sobre `b1e56f56` la puerta corrió tres veces y ninguna dio «Todo pasa»: en las tres, todo en verde salvo «tests, tipos y lint», que cayó cada vez por una prueba distinta y ajena al cambio (web, dos de cambio de contexto; web, `CoberturaTerritorial`; API, `T-STRESS-L1`, 50 GET en paralelo que tardaron 11,5 s con tope de 5). Las de la web pasan a solas 3 de 3; `T-STRESS-L1` a solas, NO MEDIDO. La máquina estaba entre el 88 % y el 100 % de CPU por procesos ajenos. No se empujó sobre esas corridas.

**Decisión de quien preside, fuera del concilio:** la 0094 entra **retenida** en `db/migrations/RETENIDAS.txt`. Mientras se medía, otra sesión liberó la 0092 y la aplicó en producción (L-216); con el fichero vacío, la siguiente corrida de `migrar.mjs --aplicar` en producción habría aplicado la 0094 sin la orden que D-13.10 exige. Es la opción más protectora y se deshace quitando una línea. El ensayo se repitió sobre una copia fresca de producción que ya tiene la 0092 (respaldo sha256 `6857881815eb08794c3584dd33290bb678f4a89f59dfe4b2ed7c828daaf1d8d8`): como producción, «Al día salvo 1 retenida» y no se aplica; liberada, se aplica de una vez, 81 recibos, sello `ffebe117…`, mismos conteos y misma huella de `need`, y el texto de la función es idéntico al del primer ensayo.

Con eso se cumplen las tres condiciones de P2. Sobre P3: el runbook ya trae la vuelta atrás con su recibo, así que la 0094 puede presentársele al dueño con su plan; aplicarla sigue siendo acto suyo.

**Lo que el CONTRA dejó señalado y no entró**, porque no estaba en lo encargado (va a la issue del juez): un `\echo` que dice «PASA algo» cuenta como veredicto; un `NOTICE` con «PASA x» cuenta en el modo de una sola entrada; un `FATAL` a media suite sin declaración da verde; un PASA cuyo texto contiene « FALLA » se lee como FALLA. Y un precio del arreglo de la errata: un comentario en prosa que diga «al menos 3 PASA» se toma por declaración mal escrita (fijado en una prueba).

## Correcciones de la revisión cruzada a las opiniones

- «Una declaración de mínimo mal escrita se ignora en silencio» era exagerado: el juez ya la trata como problema; sólo no veía la errata en la palabra clave.
- «32 de 34 suites no declaran mínimo»: son 31 de 33 (`seed-test-tenants.sql` no es una suite).
- «Las citas `VT-M04-RF-003/006/007` no aparecen en texto»: sí están citadas en la migración y en las dos suites, y el paso de trazabilidad de la puerta, que lee el registro ANX-01 y recorre `db/`, da 0 sin trazar.
- «Producción no está lista por falta de ensayo»: superado, el ensayo consta.

## Lo que no había visto ninguna opinión

- La regla de la hora alcanza a quien escribe **sin inquilino**: una reparación futura que feche respuestas históricas será rechazada y exigirá apagar el disparador. No está escrito en ningún sitio más que aquí.
- Tras una vuelta atrás manual el recibo de la 0094 sigue: `migrar.mjs` y `preflight` dirían «al día» con la función vieja. Sólo lo delata el bloque (5) de `docs/operaciones/consulta-invitaciones-vivas.sql`.
- `origin/main` quedará por delante del SHA que anuncia el API de producción sin que cambie nada desplegable.
- Las bases locales `vt` y `vt_dev` quedan una migración por detrás al integrar.

## Fuera de esta pieza, y dónde vive

| Qué | Dónde |
|---|---|
| El plazo no se le exige a quien invita (anota «aceptada» una vencida); una respuesta puede quedar anterior al envío (no hay CHECK `responded_at >= sent_at`) | #357 (decisión del dueño) |
| La restricción `collaboration_invitation_respuesta_con_su_hora` no tiene traducción en `match.service.ts` | issue nueva, al integrar |
| El juez no reconoce `FATAL`; 31 de 33 suites no declaran mínimo; dos suites ajenas con bloques «debe fallar» y veredictos mezclados | issue nueva, al integrar |
| Tiempo de respuesta y tasa de aceptación de invitaciones | `[VACÍO]`: no hay M-xx. Una métrica futura sobre `responded_at` excluye lo anterior a la 0094 o lo cuenta antes; «aceptada» no es «aceptada en plazo» mientras #357 siga abierta |
| #351 (la Secretaría Técnica escribe invitaciones) | debe partir del texto de la función de la **0094**, no de la 0089 |
| Aplicar la 0094 en producción | autorización específica del dueño (D-13.10), con el plan del runbook |
