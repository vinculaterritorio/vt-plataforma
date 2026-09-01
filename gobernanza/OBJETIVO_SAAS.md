# Objetivo rector (orden del dueño, 2026-09-01)

**«Lograr que esta plataforma sea realmente SaaS, y tenga manejo de diferentes roles.»**
**Para qué (un prompt, no un ticket):** `gobernanza/PROMPT_NUBLE.md`. Cita el destil ya existente (C1 Brief L35–37, `data/roles.md`): la industria **registra** la necesidad; universidad estructura; ST contexto. Un login mock no cierra. Encadena hasta A6 y hasta que eso ocurra de verdad — si un paso está BLOQUEADO_POR_DECISION, déjalo escrito y sigue el siguiente desbloqueado.

Ejecución encadenada sin pausas: cada módulo abre al cerrar el anterior (o en paralelo si los árboles no chocan). El dueño no autoriza detenerse a preguntar salvo P-* humanas o acciones destructivas. No inventar orgs CORFO/SERCOTEC/GORE ni roles `corfo` hasta **P-26**.

## Backlog R (roles/SaaS) + deuda T — orden de ejecución

| # | Módulo | Alcance | Estado |
|---|---|---|---|
| G-T-04 | CONTRA formal rutas/pantallas (deuda L-057) | frontend+ui-ux sobre el diff; fixes; acta; L-060-T04 | **Cerrado** APPROVE_WITH_FINDINGS |
| R-1 | **Autorización real por rol** (T-07) | Migración 0004: CHECK `membership.role` (catálogo roles.md §1) + GRANT `active_membership` formalizado + `security_invoker=true` (T03-F1/CB3-3). PolicyGuard DEJA de ser decorativo: `@UseGuards` real; `need.create/view` exigen contexto con membresía activa (regla honesta roles.md §2 — diferenciación ST/admin sigue P-05, NO se inventa matriz) | **Cerrado** G-T-07 / L-062 |
| R-2 | **Mantenedor de membresías** (nuevo alcance por orden del dueño) | API CRUD membresías de la org del contexto (asignar rol del catálogo, revocar, reactivar) + pantalla admin; auditoría de cada cambio; política de quién administra = PROPUESTA en acta (ratifica dueño, no bloquea dev) | **EN CURSO** (backend; no chocar) |
| R-3 | **Alta de organizaciones + provisioning** (T-10 parcial) | Callback crea person+vt_identity+authentication_identity (S-002, UNIQUE provider/subject, sin merge email); alta de organización = función de operador de plataforma (PROPUESTA: flag en seed hasta P-05) | tras R-2 |
| T-05 | Tests honestos | Purga expect(true) restantes + e2e org-andes (CB2-2) + suites muertas + packages/ui deps | tras R-2 (paralelizable en apps/web) |
| T-08/T-09 | Panel IA HITL + conversión/historial UI | Pantallas sobre endpoints ya probados | siguientes |
| T-11/T-12 | Tanda 1 cierre + higiene/CI/vercel.json | Badge, axe, gitignore artefactos, check-boundaries win32, CI (gate cross-tenant BLOQUEADO P-11/P-12) | T-11 entregado (127/127, CONTRA en curso); T-12 parcial en curso |
| R-4 | **Login institucional real (A6-prep)** | Lo construible SIN tenant Auth0: verificación de firma vía JWKS (jwks_uri del discovery; el mock ya lo expone), config fail-loud (CB-4: staging mal configurado NO acepta tokens sin firma), retiro de skipValidation fuera de dev estricto. El alta del tenant Auth0 DV y sus credenciales = HUMANO (A6). Sin esto el «login institucional real» de PROMPT_NUBLE no cierra | tras R-2 |

## Lo que NO se inventa (sigue siendo humano)
P-05 (matriz de permisos ST/admin — R-1/R-2 usan la regla honesta documentada y dejan la diferenciación como PROPUESTA) · **P-26** (cómo entran GORE/CORFO/SERCOTEC) · A6 (Auth0 real) · P-25 (host PG prod; store sesión durable sin Redis) · H-2 (rotar secret Google).
