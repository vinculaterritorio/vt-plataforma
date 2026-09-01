# Gate G-R-2 — Mantenedor de membresías (backend)

**Fecha:** 2026-09-01 · Working tree sin commit · **Rector:** OBJETIVO_SAAS R-2 (orden del dueño: «manejo de diferentes roles») · **BoundedLoop 2/3.**
**Concilio:** backend CODE · CONTRA-bi (sondas SQL/HTTP propias, solo lectura) · orquestador (iteración 2 + resolución de evidencia).

## Veredicto: **APPROVE_WITH_FINDINGS**

Primera capacidad de administración real de roles del SaaS: `/admin/memberships` opera SOLO sobre la organización del contexto — listar (con estado y persona), alta con rol del catálogo, **revocar = UPDATE, jamás DELETE** (grant 0005 sin DELETE, probado), reactivar. Cada mutación audita **en la misma transacción** (CB3-1 aplicado desde el diseño) con `detail` solo-IDs. Policy `membership.manage`: solo `gestor_institucional|gestor_regional` (Rodrigo → 403 probado en vivo). 404 indistinguible cross-org (mismo mensaje que id fantasma). Migración `0005` aplicada. OpenAPI válido con los paths `/admin/*`. **38 tests passed | 6 skipped** (8 HTTP nuevos de R-2, con SELECT en PG y limpieza filtrada por ids propios).

## Iteración 2 (orquestador, respuesta a CONTRA)

- **CBR2-1 (MEDIA) resuelto por bloqueo**: la auto-elevación queda imposible — `POST` con el propio `vtIdentityId` → 409 «No puedes otorgarte membresías a ti mismo. Pídeselo a otra persona administradora.» (más seguro que declararla; el dueño puede relajarlo al ratificar la matriz). Re-verificado: tsc 0, suite admin 8/8.
- **CBR2-4 (INFO) aplicado**: `MembershipCreated.detail` incluye el código de rol otorgado (admisible per privacidad.md §2.2).
- **CBR2-2 (MEDIA) resuelto con hallazgo valioso — R2-F1**: los eventos `Membership*` «ausentes» SIEMPRE existieron (6+6 en PG). El CONTRA y el orquestador consultamos como `vt_migrator`, que **también está bajo FORCE RLS**: sin `set_config`, el fallo-seguro devuelve 0 filas — la defensa cegó a sus propios auditores. Evidencia definitiva vía `postgres` (BYPASSRLS): 28 needs / 13 challenges / **184 audit_event**. Lección operativa documentada en DEPLOY_LOCAL: la inspección administrativa usa `postgres` o fija contexto; ninguna «tabla vacía» se declara sin bypass. (De paso: la «pérdida de datos» investigada esta franja fue esta misma ilusión — cero filas perdidas; los borradores manuales del dueño están intactos.)
- **CBR2-3 (BAJA)**: `identityExists` confirma uuids cross-org — constancia añadida a la PROPUESTA CB3-2 (directorio global).

## PROPUESTAS que el dueño ratifica (ninguna es P-05)

1. `membership.manage` = `gestor_institucional|gestor_regional` (representante NO administra). 2. Directorio global `/admin/persons` (solo id+fullName, LIMIT 10, LIKE-escape probado) — alternativa: invitación por email en R-3/T-10. 3. `full_name` visible para administradores de la propia org. 4. Alta sobre revocada del mismo rol = reactivación (misma fila, `valid_from` original). 5. Auto-otorgamiento bloqueado (CBR2-1).

## CONTRA textual (resumen)
«El aislamiento contractual, los grants y la auditoría en-tx están correctos y probados, pero CBR2-1 debe declararse o cerrarse y CBR2-2 exige ejecución con evidencia» — ambas exigencias cumplidas arriba. Verificó a favor: cero tenant-hop (WHERE org en TODAS las queries, INSERT sin org del body), lock-out del último gestor imposible vía esta API, grants acotados (persona/identidad solo SELECT), LIKE-injection cerrada, afterAll incapaz de tocar datos ajenos.

## Abiertos
H-2 de CODE (filtro mapearía VT_CONFLICT de DomainError a 403 — informativo, se usó ConflictException) → T-05 · H-3: membership sin RLS (barrera = guard+WHERE; endurecimiento futuro con policy propia) · R-2-UI (pantalla admin) pendiente — siguiente en cadena tras T-QA2.
