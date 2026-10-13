## Evidencia

### 1. Resumen de Cierre
- **Issue:** #337 ([P2] La auto-activación abre la última organización, no la última membresía: se entra con otro rol sin haberlo elegido)
- **Commit entregado:** `569ddba5789a4857a5c43abe6fbef8a38e270a5e`
- **Merge integrado en `origin/main`:** `e72f9b053c295fe67568c744014ff3d2fca9c18a` (vía `scripts/integrar-rama.sh --empujar`)
- **Despliegue Vercel:** Exitoso en `main=e72f9b053c295fe67568c744014ff3d2fca9c18a` (`pnpm vigilar`).

### 2. Resultados de Verificación
- **Navegador E2E (`apps/web/e2e/auto-activate-last-context.spec.ts` en Chromium con oráculo de base de datos):**
  - Caso 1: Quien nunca activó un contexto elige sin autoactivación espuria (PASS).
  - Caso 2: Persona con dos membresías en la UnACh sale como gestora institucional y vuelve como gestora institucional (PASS).
  - Caso 3: Misma persona sale como representante empresarial y vuelve como representante empresarial (PASS).
  - Caso 4: Revocada la última membresía utilizada, la aplicación no activa ninguna otra de la misma organización, muestra el aviso y permite elegir con teclado (PASS).
  - Caso 5: Aviso se cierra con teclado, foco no cae al body y mantiene a11y (PASS).
  - Caso 6: Pérdida de contexto a mitad de sesión no activa otro contexto silenciosamente (PASS).
  - Total: **6 de 6 passed** (1.2m).
- **HTTP API (`apps/api/src/ultima-membresia-http.test.ts`):**
  - **15 de 15 passed** (19.31s).
- **Pruebas de Componentes y Contexto:**
  - `apps/web/src/__tests__/ultimo-contexto.test.tsx` + `AvisoDeUltimoContexto.test.tsx`: **45 de 45 passed** (4.40s).
- **Librería de Componentes (`packages/ui`):**
  - **524 de 524 passed** (26 archivos).
- **Tipos y Contratos:**
  - `tsc --noEmit` en `apps/web`, `apps/api`, `packages/ui`: 0 errores.
  - OpenAPI (`specs/001-vs01/contracts/openapi.yaml`): Válido según `@apidevtools/swagger-cli`.
  - Fronteras arquitectónicas (`scripts/check-boundaries.mjs`): 25 módulos, 12 de 12 aristas ADR-001 conformes.
  - Regla de `.env` único (`scripts/check-env-unico.mjs`): Conforme.
  - Medición en árbol aislado de integración (`scripts/integrar-rama.sh`): tipos y 1649 tests de web + 524 tests de UI pasan (EXIT 0).

### 3. Concilio y Objeción CONTRA
- **SPEC:** Contrato fijado bajo S-001, B-04, VT-INT-API-001, VT-AUT-ROL-001. La autoactivación recuerda la membresía exacta (`lastMembershipId`), expone `lastMembershipAvailable` en `/session` y `lastUsed` en `/contexts`. Si está revocada o no disponible, no selecciona un sustituto arbitrario. En empates descarta preferencia arbitraria.
- **CODE:** Cambios mínimos en `session.store.ts` (CTE `ULTIMA_MEMBRESIA_USADA`), `session.controller.ts`, `support.ts`, `context.controller.ts`, `SessionContext.tsx`, `AvisoDeUltimoContexto.tsx` (`headingLevel="none"`). Sin migraciones DDL adicionales (reserva 0090 no requerida).
- **REVIEW:** Cumplimiento de cero hardcoding, .env único, y tipos limpios.
- **CONTRA (Objeción y resolución):**
  - *Objeción:* Riesgo de condición de carrera si el usuario interactúa manualmente en el selector o si otra pestaña activa un contexto mientras `getContexts()` viaja por la red.
  - *Resolución:* Implementación de `escriturasPedidas.current` y `sesionAlDia.current` en `SessionContext.tsx` que abortan la activación si el contexto ya cambió o si hay una petición voluntaria en vuelo. Acreditado por pruebas unitarias de mutación y prueba E2E caso 6.
- **Especialistas convocados:** backend, frontend, ui-ux (a11y verificado con axe, foco y jerarquía h1), bi (cero impacto analítico o small-N), qa (matriz e2e y suites de regresión ejecutadas y acreditadas).
