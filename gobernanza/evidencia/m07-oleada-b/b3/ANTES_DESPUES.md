# B3 — ANTES / DESPUÉS

| Caso | ANTES | DESPUÉS |
|---|---|---|
| GET /internships/templates | 404 | 200 |
| POST plantilla (univ.) | — | 201 borrador |
| POST plantilla (empresa) | — | 403 |
| Publicar + editar vigente | — | 200 / 409 |
| Informe con nota 1–7 y horas | — | 201 → firmar → recibir |
| Org ajena lee informe | — | 0 filas (RLS) |
