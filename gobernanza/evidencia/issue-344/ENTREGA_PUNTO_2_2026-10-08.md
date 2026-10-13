# QA medio: Punto 2 de #344 — Edición de capacidades y segregación maker-checker

Refs #344 (Punto 2). Rama `agy/344` en `F:/Code/VT-agy`.

## Alcance del Punto 2
1. **Edición de capacidades desde su fila:**
   - La fila permite editar la capacidad propia abriendo un diálogo accesible (`EditarCapacidadModal`).
   - El API implementa `PATCH /capabilities/:id` bajo la política `capability.update` (conforme a #330: sólo `gestor_institucional` de una `universidad`).
   - El contrato `specs/001-vs01/contracts/openapi.yaml` documenta `patch /capabilities/{id}` (`updateCapability`) con `x-vt-policy: capability.update`.
   - Se respeta la restricción CHECK `capability_sujeto_coherente` de PostgreSQL asegurando que `subject_person_id` y `subject_unit` se coordinen con `subject_type`.
   - Se emite evento de auditoría `CapabilityUpdated`.

2. **Segregación de funciones (Maker-Checker):**
   - Quien registró la capacidad (`created_by`) no puede validarla ella misma.
   - El API (`validarCapacidad`) rechaza la auto-validación con HTTP 400 `VT_VALIDATION_FAILED` y mensaje explicativo.
   - El frontend (`CapabilitiesSearch`) deshabilita el botón «Validar» si la identidad activa coincide con `c.createdBy`, con tooltip accesible explicando la regla.
   - Para no filtrar identificadores internos a terceros (CL-2), `createdBy` sólo se proyecta si la capacidad es propia (`propia === true`).

---

## Resultados medidos

| Componente | Fichero o prueba | Resultado medido |
| --- | --- | --- |
| API / Dominio | `apps/api/src/modules/capabilities/capability.service.ts` | `actualizarCapacidad` y chequeo maker-checker en `validarCapacidad`. Auditoría `CapabilityUpdated`. Proyección segura de `createdBy`. |
| API / Controller | `apps/api/src/controllers/capabilities.controller.ts` | Ruta `@Patch(':id')` decorada con `@RequirePolicy('capability.update')`. |
| API / Contrato | `specs/001-vs01/contracts/openapi.yaml` | Operación `patch /capabilities/{id}` (`updateCapability`), esquema `Capability.createdBy` (uuid nullable). |
| API / Pruebas HTTP | `apps/api/src/capacidades-http.test.ts` | **24/24 pasan** sobre base `vt_agy330`. Incluye 4 pruebas de `PATCH /capabilities/:id` y prueba de auto-validación rechazada vs validación por revisor distinto (`SID_UNACH_REVISOR`). |
| Web / Modal | `apps/web/src/components/EditarCapacidadModal.tsx` | Diálogo accesible con `@vt/ui` (`Dialog`, `Input`, `Textarea`, `Select`, `Button`) para editar título, descripción, tipo de sujeto, unidad y taxonomía. |
| Web / Estilos | `apps/web/src/components/EditarCapacidadModal.module.css` | Estilos semánticos con tokens de diseño del sistema. |
| Web / Listado | `apps/web/src/components/CapabilitiesSearch.tsx` | Acción «Editar» en fila propia y en título; validación deshabilitada si `c.createdBy === identityActiva`. Refresco reactivo. |
| Web / Servicios | `apps/web/src/services/capabilities.ts`, `SessionContext.tsx` | `updateCapability(id, input)`, tipado `createdBy`, helper `useOptionalSession`. |
| Web / Pruebas | `apps/web/src/components/CapabilitiesSearch.test.tsx` | **11/11 pasan**. Pruebas de modal de edición y deshabilitación por segregación. |
| Web / Páginas | `apps/web/src/app/(protected)/capabilities/page.test.tsx` | **14/14 pasan** (listado y creación). |
| Tipos estáticos | `pnpm --filter @vt/api typecheck` | **0 errores** (salida 0). |
| Tipos estáticos | `pnpm --filter @vt/web typecheck` | **0 errores** (salida 0). |
| Linting | `pnpm --filter @vt/web lint` | **0 errores** (salida 0). |

---

## NO MEDIDO
- Punto 1 de #344 (necesidades ajenas convertidas / #327 / #329).
- Suites completas `pnpm verify`, `pnpm gate` ni `pnpm e2e` (reservadas a la sesión principal según L4).
- Despliegue en producción.
