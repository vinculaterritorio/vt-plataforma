# ANTES / DESPUÉS — B2 (postulación institucional)

| Caso | ANTES (I-30) | DESPUÉS (D14 A) |
|---|---|---|
| Universidad postula a su estudiante con consentimiento (`enrollmentId`) | 403 | 201 |
| Universidad postula sin consentimiento / inscripción retirada | 403 | 409 |
| Empresa postula | 403 | 403 |
| `applicantPersonId` en el cuerpo | 403 (guarda) | 400 (#364) |
| e2e del ciclo sin siembra SQL de postulación | imposible | HTTP 4/4 + SQL 8/8; e2e Playwright NO MEDIDO en esta corrida (stack web e2e) |

Medido: `practicas-postulacion-b2-http.test.ts` 4/4; `m07-estudiantes-postulacion-aislamiento.sql` 8/8.
