# ANTES / DESPUÉS — M07 Oleada B · B1

| Caso | ANTES | DESPUÉS (medido) |
|---|---|---|
| `GET /internships/programs` | 404 | 200 |
| Empresa intenta crear una carrera | (no existía) | 403 |
| Empresa lee cupos en borrador de una universidad | (no existía) | 0 filas |
| Empresa lee cupo publicado | (no existía) | rango min–max |
| Cambiar carreras de oportunidad publicada | (no existía) | 409 |
| FK cupo con carrera ajena | (no existía) | 23503 (suite SQL) |

Suite HTTP: `apps/api/src/practicas-oferta-b1-http.test.ts` → **4/4**.
Suite SQL: `db/tests/m07-oferta-universitaria-aislamiento.sql` → veredictos `pasa = t`.
