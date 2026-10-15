# Concilio del 15-10-2026 — #335 §8 y la etapa 2.2 (segunda barrera de la necesidad)

**Preside:** Claude (Opus 5.5), sesión `claude/lucid-gates-58krcc-335`; preside y no opina.
**Opinan, por separado:** `backend` (OBSERVADO), `bi`, `qa` en CONTRA.
**Mandato:** orden del dueño en sesión: el concilio decide también las decisiones humanas («debes resolver… cambia esa regla y decide»). Regla del 07-10: una decisión interina es la opción más protectora y reversible, escrita con su reversa. Ninguna de estas interinas contesta P-04, P-32, P-03 ni P-16: las deja abiertas y sin cerrar puertas.

## 1. Decisiones interinas sobre las ocho preguntas de §8

Se las nombra I-20 a I-27.

| # | Pregunta | Interina | Reversa | Votos |
|---|---|---|---|---|
| I-20 | 1 · Retención de la historia | Se conserva todo; ninguna cascada. Los disparadores de SB-4 sólo actúan al escribir. **La clave real de `field_origin` no entra.** Si algún día entra, sólo la variante B (sin acción): la A, en cascada, borra filas de otra organización y no se puede deshacer (CONTRA) | Variante B, `DROP CONSTRAINT` | los tres |
| I-21 | 2 · Borrado de una necesidad | La aplicación no borra: `REVOKE DELETE` (SB-6). Una necesidad se retira por estado. El propietario sólo borra a mano, con recibo | `GRANT DELETE ON need TO vt_app_runtime` | los tres |
| I-22 | 3 · Rectificación y cancelación del texto | `original_text`, `title` y `description` quedan fuera del `UPDATE` de la aplicación por **privilegio de columna, nunca por disparador**: un disparador ataría también al propietario y bloquearía una cancelación legal (P-04) | `GRANT UPDATE (…)` | los tres |
| I-23 | 4 · Reconversión | **No se reconvierte.** Índice **incondicional**: un solo desafío por necesidad | `DROP INDEX` y crear el parcial de §4.2 | `backend` y `bi` a favor; `qa` en contra |
| I-24 | 5 · Original de una necesidad sin texto | Vale el del alta, aunque sea nulo. **No se rellena**: rellenar borra que nació vacía | Columna nueva con el primer texto con contenido | los tres |
| I-25 | 6 · Filas que ya violan en producción | El paso aborta y las nombra; no corrige, no retira, no usa `NOT VALID` + `VALIDATE` como `vt_migrator` (da verde sin mirar). **El paso 0 en sólo lectura se mide en producción antes de aplicar**, por orden del dueño | Guion versionado de corrección, declarado en las exclusiones de las métricas | los tres |
| I-26 | 7 · Publicar o compartir | `visibility` queda cerrada en `INSERT` y en `UPDATE`; el acto no existe. Si se crea, emite su evento en `audit_event` y ninguna cifra cruzada sin small-N (k = 5) | `GRANT UPDATE (visibility)` en la migración del acto (#328) | los tres |
| I-27 | 8 · Quién escribe la historia de una necesidad ajena | **La función compara siempre la organización** (forma de la mutación m3). Ninguna ruta escribe historia ajena hoy; aceptarla dejaba abierto por omisión lo que P-32 no decidió. Reemplaza la resolución del 06-10 («sigue aceptándose») | `CREATE OR REPLACE` con la rama `OR vt.alcance` | los tres |

**I-23, la única con disenso.** `qa` sostiene que el índice parcial es el reversible y que el incondicional cierra un caso legítimo si el dueño admite reconvertir. Gana el incondicional por tres razones medidas: (a) hoy el API no tiene camino para reconvertir (`need.service.ts:748-759`); (b) pasar del incondicional al parcial siempre aplica, y al revés falla en cuanto exista una necesidad con dos desafíos; (c) con dos desafíos por necesidad, M-06 mezcla en su mediana la primera conversión con la segunda (`snapshot.service.ts:229`). La objeción de `qa` queda como condición: si el dueño admite reconvertir, P-03 tiene que fijar primero que M-06 mide la primera conversión.

## 2. La etapa 2.2: se construye, partida en cuatro y retenida

Es XL: base, API y suites; migración con RLS y privilegios; puerta nueva (N-6); producción. Va en cuatro piezas, una detrás de otra y cada una con su CONTRA:

1. **L · SB-1 + SB-2** (0102, 0103): la clave compuesta de `challenge` hacia `need` y el índice de I-23. Incluye traducir `VT_NEED_ALREADY_CONVERTED` y la carrera con dos conexiones.
2. **M · SB-3** (0104).
3. **L · SB-4** (0105), con I-27, el caso `region` (0092) y `knowledge.service.ts` (`traducirRestricciones`).
4. **L · SB-6** (0106), con las suites que cambian (§5.2 más `necesidad-convertida-en-su-region.sql:322`) y la de la puerta; `stress.test.ts:170-200` y `apps/api/src/pruebas/partida-de-region.ts:176-190`, que se traga el error y tiene que fallar ruidosamente.

**Condiciones previas, de `qa` y `backend`, para que el verde no mienta:**

- Volver a ensayar sobre las **87 migraciones** (hasta la 0101), no sobre 71.
- La siembra del ensayo declara la misma región en A y B. F1.p = 1 en HEAD es una **precondición que aborta**: con la 0093, sin región, la universidad no lee nada y los contrastes desaparecen sin fallar.
- Cada RECHAZA esperado comprueba **SQLSTATE y nombre de restricción**. Un rechazo del disparador de la 0085 no cuenta como acierto.
- Las suites de la 0089, la 0095 y de la 0099 a la 0101 corren con los pasos aplicados. La invitada y la Secretaría Técnica siguen leyendo un desafío convertido (`challenge.service.ts:128`).
- La suite completa del API, con su trinquete.

**Numeración y producción.** `origin/main` llega a la 0098. La 0099, la 0100 y la 0101 están en la pila de PR #369, #370 y #372, retenidas. #335 toma de la 0102 a la 0106 sobre esa pila y **entra RETENIDA**: no se aplica en producción sin la orden del dueño, después de esas tres, con el paso 0 medido y en una ventana sin tráfico. `LOCK … ACCESS EXCLUSIVE` sobre `need` y `challenge` detiene las lecturas hasta 10 s. Tras aplicarla, todo guion de `scripts/datos/*` que escriba historia de una necesidad sin inquilino se rechaza.

## 3. Lo que queda abierto

**Del dueño:**
- ratificar I-20 a I-27;
- P-04 (matriz de retención);
- P-32 (lectura y escritura sobre lo ajeno);
- P-03 (fórmulas);
- el paso 0 en producción;
- la ventana.

**Hallazgo de BI, fuera de #335:** `GET /indicators/snapshot` calcula M-03, M-05 y M-06 en vivo sobre la OLTP (`snapshot.service.ts:174,194,229`). Cualquier corrección cambia hacia atrás meses ya publicados, contra VT-INT-BI-001. Falta una proyección con corte fijo.

**NO MEDIDO:** el ensayo sobre 87; propietarios y D1–D7 en producción; la duración del bloqueo con tráfico real.

## 4. CONTRA de la pieza 1 (0102 y 0103) — OBSERVADO, 15-10

- **H1, adoptado como condición de la pieza 4:** `vt_app_runtime` tiene `DELETE` sobre `challenge` (`0003_roles_rls.sql:28`). Medido: borrar el desafío y crear otro sobre la misma necesidad pasa por el motor, así que I-23 («una sola vez») no está completa hasta la 0106. Ninguna ruta del API borra desafíos; sólo lo hace el montaje de pruebas (`apps/api/src/pruebas/partida-de-region.ts:183`). **La 0106 añade `REVOKE DELETE ON challenge FROM vt_app_runtime`** junto al de `need`, con un caso F2 de «borrar y volver a crear» en `m03-el-desafio-es-de-su-necesidad.sql`, comprobado por SQLSTATE. Si el dueño admite borrar borradores, se cambia por un `BEFORE DELETE` que rechace cuando `need_id IS NOT NULL`. Las cinco migraciones van retenidas y se aplican juntas, así que no hay ventana en la que la 0103 esté sin la 0106.
- **H2, menor, para la pieza 4:** el caso de `m03-autorrevision` debe decir que el `UPDATE` lo frena el disparador de inmutabilidad, y el `INSERT`, la clave.
- **Resiste:** ninguna ruta, guion, semilla ni e2e da 500. La carrera HTTP es real (mutación sin índice: 201). Re-ensayo 27 de 27; 39 de 39 suites SQL; 25 ficheros del API, 507 en verde.

## 5. CONTRA de la pieza 2 (0104) — VALIDADO, 15-10

- **OBS-1, a la pieza 3:** la suite no mide el lado referenciado. Mover la necesidad, o el documento, de organización como superusuario entraba antes de la 0104 y ahora da 23503. Se añaden esos dos casos (como `vt_migrator` sin RLS o como superusuario), con la mutación m9 al día. Sin ellos, un `ON UPDATE CASCADE` pasaría sin que nadie lo viera.
- **OBS-2, al runbook en la pieza 4:** desde la 0102 y la 0104, mover una necesidad de organización exige una sola sentencia (CTE) o retirar las claves a mano.
- **H-X, fuera de #335:** el sujeto polimórfico de `file_asset` (desafío, reunión, proyecto, convenio, ítem de postulación) no tiene barrera en la base. Hoy no es alcanzable por HTTP. Abierta la issue #374.
- **Resiste:** ninguna ruta, semilla, guion ni e2e toca `file_asset.need_id` ni la organización. La clave aguanta a la aplicación, al propietario y al superusuario. La mutación «sin `needVisible`» da 500 genérico, sin oráculo. No hay análogo de H1 de la pieza 1.

## 6. CONTRA de la pieza 3 (0105) — OBSERVADO, corregido el 15-10

- **H1, corregido:** EMI-04 (m08) ya no medía la RLS de `audit_event`, porque el disparador rechazaba antes. Ahora EMI-04 exige `rechazado-rls`, con el disparador apagado sólo para ese caso dentro de la transacción. EMI-04b exige el 23503. El supervisor relajó la política (`WITH CHECK (true)`) y midió que pone EMI-04 en rojo (16 PASA, 2 FALLA).
- **H2, corregido:** la postcondición se engañaba con un WHEN cambiado, una rama de escape, texto dentro de un comentario o un `UPDATE OF` con otras columnas. Ahora compara en el catálogo valores exactos: `pg_get_triggerdef` y `md5(prosrc)`. Cada variante tiene su mutación y aborta. Si producción imprimiera distinto, aborta: falla del lado seguro.
- **H3, corregido:** grafías como `'Need'` o `'need '` esquivaban el disparador. El WHEN y el recuento normalizan mayúsculas, espacios y controles. Queda NO MEDIDO lo homoglifo (letras de otros alfabetos).
- **H4, corregido:** el re-ensayo siembra una violadora por cada tabla, el DETAIL nombra las cinco y se añadieron las mutaciones que faltaban: 45 de 45.
- **Resiste:** ninguna escritura legítima falla (76 ficheros del API, 1559 en verde). El disparador cuesta unos 60 µs por fila.

## 7. Rectificación de I-22 (D-1 del constructor de la pieza 4), 15-10

La tabla del §1 dice que I-22 cierra `original_text`, `title` y `description`. **Fue un error de redacción de quien preside.** La opinión de `backend` y el diseño (§4.5) sólo cierran `original_text`. El guardado de la necesidad (S-005, `PATCH /needs/{id}`, `need.service.ts:686-687`) escribe `title` y `description`: cerrarlos rompería la edición. **I-22 queda así:** `original_text` fuera del UPDATE de la aplicación, por privilegio de columna, nunca por disparador. La 0106 lo construye de esa forma y lo dice en su cabecera. La tabla del §1 no se reescribe; manda esta rectificación.

## 8. CONTRA de la pieza 4 (0106) — OBSERVADO, corregido el 15-10

- **H1, corregido:** el procedimiento OBS-2 del runbook, corrido «como propietario», daba `UPDATE 0` y luego `COMMIT`: un verde falso. Ahora vive en `docs/operaciones/mover-necesidad-de-organizacion.sql`, sólo para superusuario o un rol con BYPASSRLS, y aborta si un UPDATE no toca exactamente lo contado. Se midieron sus tres variantes y dos mutaciones.
- **H2, corregido:** con `GRANT vt_migrator TO vt_app` (A8), la suite y la postcondición seguían en verde, y el pool sigue usando el rol de login si falla `SET ROLE`. Ahora la 0106 aborta y nombra el rol, y la suite marca 336-P4 y 336-P6 en rojo. El supervisor lo reprodujo: 48 de 50, con la membresía revocada después. D6 del paso 0 lo detecta antes de la ventana.
- **Resiste:** ninguna escritura legítima da 42501 (43 ficheros del API, 930 en verde; semillas, guiones y e2e). Las suites cambiadas siguen midiendo lo mismo. El paso 0 es de sólo lectura.
