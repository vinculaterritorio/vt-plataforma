# 04 — Atlas de datos: entrada

La base se lee por clústeres, no como un único diagrama de 73 tablas. Este documento explica la partición y la evolución; los diagramas físicos se **generan**:

| Quiero ver… | Dónde | Tipo |
|---|---|---|
| los bloques de la base y sus dependencias (D00) | [`generated/ATLAS.md` § D00](generated/ATLAS.md) | generado |
| cuántas FK van de un clúster a otro (D-FK) | [`generated/ATLAS.md` § D-FK](generated/ATLAS.md) | generado |
| el MR, las aristas y la ficha de cada tabla (lienzos B, C, D) | [`generated/ATLAS.md` § D01…D12](generated/ATLAS.md) | generado |
| el MER conceptual de cada clúster (lienzo A) | [05](05-clusters-core.md) · [06](06-clusters-domain.md) | curado |
| quién ve qué (D-RLS) | [07](07-rls-security.md) | curado |
| columnas, tipos, defaults, CHECK, índices únicos | `generated/db-inventory.json` | generado |

Regenerar: `node scripts/inventario-arquitectura.mjs` (necesita el contenedor `vt_postgres`; para otra base, `VT_INV_PSQL="psql <url> -At"`). Comprobar: `node scripts/check-docs-arquitectura.mjs`.

## PREGUNTA

¿De qué bloques está hecha la base, cuánto pesa cada uno y de cuál depende?

## CÓMO LEERLO

La asignación de tabla a clúster es el único dato curado del atlas (`clusters.json`); se derivó de las FK reales, no del nombre de las migraciones. Todo lo demás lo calcula el generador. Una tabla nueva sin clúster hace fallar la puerta.

## CUENTA (VERIFIED_DB, base local)

Tres cortes. La columna que vale como estado actual es la última; las otras dos se conservan porque otros documentos las citan. Producción **no** está en esta tabla: no se consultó en ninguno de los tres cortes.

| Objeto | 23-09-2026 · `vt_dev` · 58 migraciones | 03-10-2026 · auditoría #298 · `e0afd12` · 67 migraciones | **05-10-2026 · `vt_dev` · `93d44b0` · 71 migraciones** |
|---|---|---|---|
| Esquemas de producto | 1 (`public`) | 1 | **1** |
| Tablas | 73 | 73 | **73** |
| Vistas | 3 | 3 | **3**: `active_membership`, `active_role_grant`, `organization_cobertura_comuna` |
| Vistas materializadas | 0 | 0 | **0** |
| Columnas | 670 | 675 | **676** (`challenge.submitted_at`, de `0082`) |
| Claves foráneas | 155 (65 nulables) | 159 (69 nulables) | **159** (69 nulables; 2 uno a uno: `vt_identity.person_id`, `platform_admin.vt_identity_id`) |
| Índices | 210 (109 únicos) | 210 (109 únicos) | **210** (109 únicos) |
| CHECK | 205 | 209 | **210** |
| Funciones propias (sin las de extensiones) | 15 (3 `SECURITY DEFINER`) | 16 (1) | **24** (1 `SECURITY DEFINER`: `membership_reactivada_cierra_sustitucion`) |
| Triggers | 13 | 11 | **13** |
| Tablas con RLS | 47, todas FORCE | 48, todas FORCE | **51, todas FORCE** |
| Políticas | 58 | 65 | **84** |

Cómo se midió cada corte: el del 23-09 es el inventario de ese día; el del 03-10 es `docs/datos/MODELO_REAL_2026-10-03/` (Q01 y Q02 de `salida-consultas.txt`, sobre una base vacía con las 67 migraciones; `RECIBO.md`) y **no se reescribe**; el del 05-10 es `generated/summary.json` → `db`, `rls`, `migrations`, regenerado con `VT_INV_PSQL="docker exec -i vt_postgres psql -U postgres -d vt_dev -At" pnpm docs:inventario` sobre `vt_dev`, que tiene 71 recibos de 71 archivos. El del 23-09 y el del 05-10 salen del mismo generador; el del 03-10, de consultas propias de la auditoría.

Qué movió las cifras entre el 03-10 y el 05-10, las cuatro migraciones que entraron: `0079` da RLS forzada a `security_incident`, `capability_taxonomy` e `indicator_definition` (48 → 51 tablas; 4 políticas cada una); `0081`, `0082` y `0083` añaden políticas de lectura cruzada sobre `need` y `challenge`, sus funciones de apoyo, dos triggers en `challenge` y la columna `challenge.submitted_at`.

## LOS 12 CLÚSTERES

Cifras del 05-10-2026 (`generated/ATLAS.md` § D00). Respecto del 23-09 cambian las FK de D01, D02 y D03 y la columna RLS de D01, D05, D09 y D12.

| Clúster | Tablas | FK internas / salientes | RLS FORCE | Qué agrupa |
|---|---|---|---|---|
| D01 Identidad y tenencia | 11 | 21 / 1 | 3 | persona, identidad, credencial, organización, membresía, unidades, plataforma |
| D02 Sesión y acceso | 5 | 0 / 9 | 0 | sesión BFF, transacción de login, eventos de acceso |
| D03 Necesidad y desafío | 3 | 2 / 10 | 3 | el slice VS-01 |
| D04 Proyectos | 6 | 5 / 9 | 6 | proyecto, miembros, organizaciones, hitos, entregables, riesgos |
| D05 Capacidades y matching | 4 | 4 / 11 | 4 | capacidad, taxonomía, candidato, invitación |
| D06 Convenios y reuniones | 7 | 5 / 11 | 7 | convenio y sus partes; reunión, acta, acuerdo, participante |
| D07 Financiamiento | 8 | 7 / 10 | 5 | catálogo común de fondos + precalificación y postulación |
| D08 Formación y prácticas | 11 | 9 / 18 | 11 | ofertas, brechas, matrículas; prácticas y tesis |
| D09 Conocimiento e indicadores | 4 | 2 / 7 | 4 | activos y lecciones; definiciones y mediciones |
| D10 Territorio | 3 | 3 / 1 | 1 | región, comuna, cobertura |
| D11 IA y origen del dato | 4 | 1 / 5 | 3 | agentes, interacciones, sugerencias, origen de campo |
| D12 Plataforma | 7 | 0 / 8 | 4 | auditoría, archivos, privacidad, incidentes, idempotencia, límite, recibos |

**Dependencias que importan** (matriz completa en D-FK): 109 de las 159 FK apuntan a D01 (21 de ellas internas; el 23-09 eran 106 de 155); es el centro de gravedad. Fuera de D01, las cadenas de negocio son D03 ← D04 (proyecto de un desafío), D03 ← D05 (candidato de un desafío), D04 ← D06 y D04 ← D07 (convenio y postulación de un proyecto). D01 y D10 se apuntan mutuamente (domicilio de la organización ↔ cobertura de la organización).

**FUENTE:** `generated/ATLAS.md` · `docs/architecture/clusters.json` · `generated/fk-inventory.json`

## EVOLUCIÓN (migraciones)

El cuerpo del atlas describe el estado **actual**. La historia, corta:

| Medida | Valor | Evidencia |
|---|---|---|
| Archivos de migración | 71, de `0001` a `0083` (05-10; eran 58 el 23-09 y 67 el 03-10) | `db/migrations/` |
| Números repetidos | `0004` ×2, `0005` ×2 | `summary.migrations.duplicated_numbers` |
| Números que no existen | 0006, 0026–0031, 0034, 0066–0068, 0077, 0078, 0080 | `summary.migrations.missing_numbers` |
| Tablas creadas alguna vez | 73 | reproducción estática |
| Tablas retiradas o renombradas | **0** | ídem |
| Tablas esperadas tras reproducir todo | 73 = las 73 de `vt_dev` | ídem |
| Objetos esperados que faltan en `vt_dev` | 0 (hasta el 23-09 faltaban los 4 de `0064_audit_membership_triggers.sql`, que `0071` retiró después) | `objects_expected_missing_in_db` (DD-009) |
| Objetos en `vt_dev` que ninguna migración crea | 0 | `objects_in_db_not_in_migrations` |
| Recibos en `schema_migration` | 71 de 71 en `vt_dev` el 05-10 (58 de 58 el 23-09; 0 antes de reconstruirla) | DD-010 · `files_without_receipt` |
| Migraciones con SQL dinámico (invisible a la reproducción estática) | `0036_ciclo_del_desafio.sql` | `with_dynamic_sql` |

Cambios que conviene conocer (de la tabla por archivo en `generated/INVENTARIO.md` → «Migraciones»): `0049` pasa `vt_current_org()` de STABLE a VOLATILE; `0062` recrea sus propias políticas (DROP + CREATE en el mismo archivo); `0063` añade un CHECK de rol equivalente a uno de `0004` (DD-014); `0071` retira los triggers de auditoría de `0064`; `0073` y `0075` dan RLS a `membership`; `0079` la da a las tres tablas de plataforma; `0081`–`0083` abren lecturas cruzadas de `need` y `challenge` por política. La migración `0011_context_table.sql` de una rama antigua **no existe** en el árbol (rechazada según `CLAUDE.md`).
