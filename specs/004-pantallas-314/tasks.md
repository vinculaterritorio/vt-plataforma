# Tareas 004

Una tarea por requisito. El encargo que lee el agente está en `encargos/`, y es el cuerpo de la issue. Ninguna se construye hasta que la anterior del plan esté verificada (WIP=1).

| Tarea | Requisito | Issue | Hecho cuando |
|---|---|---|---|
| T-013 | S-013 | #422 | El control ya no cuenta `GET /auth/logout` ni `GET /auth/status` como espera de #314 |
| T-012 | S-012 | #421 | La vista de historial llama a `GET /audit/:subjectType/:subjectId/times` |
| T-017 | S-017 | #426 | `/knowledge/[id]` llama a GET y, con permiso, a PATCH |
| T-018 | S-018 | #427 | `/funding` llama a `PATCH /funding/sources/:id` |
| T-019 | S-019 | #428 | La ficha de reunión llama a `POST /meetings/:id/participants` |
| T-014 | S-014 | #423 | `/admin/taxonomia` llama a POST y a PATCH `…/parent` |
| T-015 | S-015 | #424 | `/indicators` llama a `…/series`; la comparación sólo en la superficie territorial |
| T-016 | S-016 | #425 | Prácticas llama a las cinco rutas de asignación, hito y cierre |
