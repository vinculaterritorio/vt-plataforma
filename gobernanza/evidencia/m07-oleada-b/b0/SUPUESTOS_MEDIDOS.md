# Supuestos [S] medidos — M07 Oleada B (antes de B1/B2)

**Fecha:** 2026-12-15. **Base:** `origin/main` `470e6e15` + Postgres local
recién inicializado (114 recibos hasta `0127`).

| # | Supuesto del diseño §12 | Resultado | Impacto en B1/B2 |
|---|---|---|---|
| 1 | Cómo se actualiza el cable trampa de `0111` al redefinir su función (precedente `0081`→`0082`) | **MEDIDO.** `0082` reescribe funciones con `CREATE OR REPLACE` **sin** cable `md5(prosrc)`. `0111` sí fija `md5(prosrc)='c54374474dd4822ba0365e3ccfdc9474'` (verificado en vivo: mismo hash). Precedente útil de redefinición con postcondición de catálogo: `0098`/`0120` (comprueban disparador/función, no md5). **B2 (0131):** reemplazar el cuerpo, actualizar el md5 en la postcondición de 0131 y documentar el hash nuevo. | Diseño intacto; 0131 debe escribir el md5 nuevo de forma explícita |
| 2 | Si `0111` fija política o columnas de `internship_opportunity` | **MEDIDO. No.** Sólo exige FORCE RLS sobre `internship_opportunity` (junto a application y membership). Las columnas medidas son las de `internship_application` (trece). Las políticas de oportunidad no se tocan en postcondición. | `0129` puede añadir `host_area` y `unit_id` sin chocar con 0111 |
| 3 | Si `vt_app_runtime` tiene INSERT sobre `person` | **MEDIDO. Sí** (`has_table_privilege` → `t`). Grants en `0004`/`0008`; UPDATE en `0009`. Alta de persona en API: `identity.repository.ts` (`INSERT INTO person (full_name) …`). | Diseño intacto |
| 4 | Si `vt_need_la_registra_una_empresa` es de invocador y lee `organization.kind` | **MEDIDO.** `prosecdef = false` (INVOKER) con `search_path` fijo (`proconfig` no nulo). Lee `organization.kind` de la fila por `NEW.organization_id`. Patrón válido para `vt_organizacion_es_universidad()`. | Diseño intacto |
| 5 | CHECK de `ai_interaction.subject_type` / `purpose` | **MEDIDO.** No hay CHECK sobre `subject_type`. `purpose` está catalogado AI-01…AI-11 (`ai_interaction_purpose_catalogado`, NOT VALID). | Sólo afecta B4 (D23-a cabe sin migración de subject_type) |
| 6 | Si `collaboration_invitation` admite origen en una práctica | **MEDIDO. No sin migración.** Exige `candidate_id` (shortlist), `challenge_id`+`organization_id`, `capability_id`. No hay columna de origen de práctica. | Sólo B5 → camino D24-c o ampliar 0014; **no cambia B1/B2** |
| 7 | FK correcta hacia `file_asset` para evidencia de consentimiento | **MEDIDO.** `file_asset` admite `subject_type` ∈ {meeting, project, challenge, agreement, funding_application_item} (0107). **No** incluye `student_enrollment`. Cable de 0107 fija ese CHECK. | **Ajuste mínimo B2:** `consent_evidence_file_id uuid` **sin FK** en 0130 (opcional); ampliar `file_asset` queda para cuando M09 lo pida. No se toca 0107 en B2 |
| 8 | Contenido de runbook y `docs/gemini-setup.md` | **MEDIDO.** Ambos existen. Runbook: ensayo sobre copia fiel + `migrar.mjs` como `vt_migrator` (citado L-252/L-253). Gemini: configuración existente; B4 no crea secretos. | Sin cambio de diseño; producción fuera de alcance |
| 9 | Postulaciones previas a I-30 en producción | **NO MEDIDO aquí** (sin tocar producción, orden del dueño). Diseño: 0131 exige inscripción sólo en INSERT → filas viejas intactas. Contarlas queda para el runbook cuando el dueño ordene migrar. | Sin cambio de diseño |

## Columnas actuales de `internship_opportunity` (antes de 0129)

`id,organization_id,kind,title,description,subject_type,subject_id,vacancies,starts_on,ends_on,applications_close_on,status,created_by,created_at,updated_at,busqueda`

## Decisión sobre lista de carreras en oportunidad publicada

El diseño marcaba [S] si el 409 al cambiar carreras de una publicada va en servicio o disparador. **B1:** se aplica en **servicio** (409), coherente con otros 409 de M07; no se añade disparador a `internship_opportunity` más allá de lo ya existente.

## Conclusión

Ningún supuesto medido obliga a cambiar el modelo de B1/B2. Único ajuste mínimo: evidencia de consentimiento sin FK a `file_asset` hasta que se amplíe el CHECK de M09.
