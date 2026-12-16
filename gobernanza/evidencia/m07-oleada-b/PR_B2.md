# PR B2 — Postulación institucional (Oleada B)

**Rama:** `cursor/m07-oleada-b2-postulacion-6511`  
**Base:** `cursor/m07-oleada-b1-oferta-6511` (apilada)

## Resumen

Universidad inscribe estudiantes con consentimiento y postula en su nombre (`enrollmentId`). Empresa recibe 403 al postular. Migraciones **0131–0132** (tras renumerar; **0128** queda para D13).

## Criterios

| Criterio | Estado |
|---|---|
| Inscripción + consentimiento (D14 A / D19) | CUMPLE |
| Postula la universidad; empresa 403 | CUMPLE |
| OpenAPI `students` + `enrollmentId` | CUMPLE |
| RLS / SQL m07-estudiantes / quien-ve / cada-parte | CUMPLE |
| e2e ciclo B1+B2 + 403 empresa | **2/2** · `b2/E2E-m07.log` |

## Migraciones

- `0131_la_universidad_registra_a_su_estudiante_con_consentimiento.sql`
- `0132_postula_la_universidad_por_su_estudiante.sql`
- Hueco intencional en **0128** → `cursor/m07-d13-rls-participante`

## Notas de integración

- Trae merge de B1 con Oleada A (#473) ya resuelto.
- No force-push. Apilar tras merge de B1 a main.
