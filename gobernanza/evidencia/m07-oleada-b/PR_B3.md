# M07 Oleada B · B3 — plantillas, rúbricas e informes

**Rama:** `cursor/m07-oleada-b3-informes-6511`  
**Base:** `cursor/m07-oleada-b2-postulacion-6511` (apilada)

## Orden de merge

Tras **#473**, **D13 (0128)**, **B1 (0129–0130)** y **B2 (0131–0132)** en `main`, entonces B3 (0133–0134).

## Qué entrega

- Plantillas y rúbricas versionadas por universidad (D21: vigente inmutable → nueva versión).
- Informe ligado a la asignación, con firma, nota oficial 1,0–7,0 (D20) y asistencia como horas (D22).
- Policies `internship.templates.manage` y `internship.reports.write` (D25).
- UI: pestaña **Plantillas** y redacción/firma/recibo de informes en **Asignaciones**.
- Migraciones **0133–0134** con RLS FORCE; `TABLAS_ESPERADAS=88`.

## Tabla de verificaciones

| Comando | Resultado |
|---|---|
| Suite SQL `m07-plantillas-informes-aislamiento.sql` | **7 PASA, 0 FALLA · 9/9 bloques** |
| `pnpm docs:check` | REVIEWABLE · **api_fuera_de_openapi=0** · Fallos duros 0 |
| HTTP `practicas-informes-b3-http.test.ts` | **3/3 passed** (cobertura real, no smoke; medido en punta B5 `eed03bc3`) |
| OpenAPI | paths templates/reports + schemas |
| e2e navegador + capturas | **2/2 passed** · capturas `b3-*` (medido `eb5e6795`) |
| `pnpm gate` (punta B5) | pendiente de esta vuelta |

## Criterios B3

| Criterio | Estado |
|---|---|
| Universidad crea/publica plantilla; empresa 403 | CUMPLE (HTTP) |
| Vigente no se edita (D21) | CUMPLE (SQL + HTTP 409); nueva versión → 201 |
| Informe con nota oficial y asistencia | CUMPLE (HTTP; nota 1,0–7,0) |
| Fuera de rango / empresa pone nota | CUMPLE (HTTP 400 / 400\|404) |
| Contraparte acusa recibo | CUMPLE (HTTP) |
| Org ajena 0 filas (UBB) | CUMPLE (SQL + HTTP) |

## Notas

- No force-push. No merge a main desde este agente.
- IA borrador → B4. Puente colaborativo → B5.
