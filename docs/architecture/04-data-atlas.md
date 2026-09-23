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

## CUENTA (VERIFIED_DB, `vt_dev`, 23-09-2026)

| Objeto | Cantidad |
|---|---|
| Esquemas de producto | 1 (`public`) |
| Tablas | 73 |
| Vistas | 3: `active_membership`, `active_role_grant`, `organization_cobertura_comuna` |
| Vistas materializadas | 0 |
| Columnas | 670 |
| Claves foráneas | 155 (65 nulables; 2 uno a uno: `vt_identity.person_id`, `platform_admin.vt_identity_id`) |
| Índices | 210 (109 únicos) |
| CHECK | 205 |
| Funciones propias (sin las de extensiones) | 15 (3 `SECURITY DEFINER`) |
| Triggers | 13 |
| Tablas con RLS | 47, todas FORCE |
| Políticas | 58 |

## LOS 12 CLÚSTERES

| Clúster | Tablas | FK internas / salientes | RLS FORCE | Qué agrupa |
|---|---|---|---|---|
| D01 Identidad y tenencia | 11 | 19 / 1 | 2 | persona, identidad, credencial, organización, membresía, unidades, plataforma |
| D02 Sesión y acceso | 5 | 0 / 8 | 0 | sesión BFF, transacción de login, eventos de acceso |
| D03 Necesidad y desafío | 3 | 2 / 9 | 3 | el slice VS-01 |
| D04 Proyectos | 6 | 5 / 9 | 6 | proyecto, miembros, organizaciones, hitos, entregables, riesgos |
| D05 Capacidades y matching | 4 | 4 / 11 | 3 | capacidad, taxonomía, candidato, invitación |
| D06 Convenios y reuniones | 7 | 5 / 11 | 7 | convenio y sus partes; reunión, acta, acuerdo, participante |
| D07 Financiamiento | 8 | 7 / 10 | 5 | catálogo común de fondos + precalificación y postulación |
| D08 Formación y prácticas | 11 | 9 / 18 | 11 | ofertas, brechas, matrículas; prácticas y tesis |
| D09 Conocimiento e indicadores | 4 | 2 / 7 | 3 | activos y lecciones; definiciones y mediciones |
| D10 Territorio | 3 | 3 / 1 | 1 | región, comuna, cobertura |
| D11 IA y origen del dato | 4 | 1 / 5 | 3 | agentes, interacciones, sugerencias, origen de campo |
| D12 Plataforma | 7 | 0 / 8 | 3 | auditoría, archivos, privacidad, incidentes, idempotencia, límite, recibos |

**Dependencias que importan** (matriz completa en D-FK): 106 de las 155 FK apuntan a D01 (19 de ellas internas); es el centro de gravedad. Fuera de D01, las cadenas de negocio son D03 ← D04 (proyecto de un desafío), D03 ← D05 (candidato de un desafío), D04 ← D06 y D04 ← D07 (convenio y postulación de un proyecto). D01 y D10 se apuntan mutuamente (domicilio de la organización ↔ cobertura de la organización).

**FUENTE:** `generated/ATLAS.md` · `docs/architecture/clusters.json` · `generated/fk-inventory.json`

## EVOLUCIÓN (migraciones)

El cuerpo del atlas describe el estado **actual**. La historia, corta:

| Medida | Valor | Evidencia |
|---|---|---|
| Archivos de migración | 58, de `0001` a `0064` | `db/migrations/` |
| Números repetidos | `0004` ×2, `0005` ×2 | `summary.migrations.duplicated_numbers` |
| Números que no existen | 0006, 0026–0031, 0034 | `summary.migrations.missing_numbers` |
| Tablas creadas alguna vez | 73 | reproducción estática |
| Tablas retiradas o renombradas | **0** | ídem |
| Tablas esperadas tras reproducir todo | 73 = las 73 de `vt_dev` | ídem |
| Objetos esperados que faltan en `vt_dev` | 0 (hasta el 23-09 faltaban los 4 de `0064_audit_membership_triggers.sql`) | `objects_expected_missing_in_db` (DD-009) |
| Objetos en `vt_dev` que ninguna migración crea | 0 | `objects_in_db_not_in_migrations` |
| Recibos en `schema_migration` | 58 de 58 en `vt_dev` (0 antes de reconstruirla) | DD-010 |
| Migraciones con SQL dinámico (invisible a la reproducción estática) | `0036_ciclo_del_desafio.sql` | `with_dynamic_sql` |

Cambios que conviene conocer (de la tabla por archivo en `generated/INVENTARIO.md` → «Migraciones»): `0049` pasa `vt_current_org()` de STABLE a VOLATILE; `0062` recrea sus propias políticas (DROP + CREATE en el mismo archivo); `0063` añade un CHECK de rol equivalente a uno de `0004` (DD-014). La migración `0011_context_table.sql` de una rama antigua **no existe** en el árbol (rechazada según `CLAUDE.md`).
