# Comentario para Issue #22 H-01 (GUC leak en auditoría)

## Resumen de cierre

Se cerró completamente el quiebre de fuga de contexto de tenant (GUC) en `registrarEventoSesion` (ADR-042). La vulnerabilidad permitía que tras COMMIT, una conexión reutilizada del pool conservara el tenant de la sesión anterior, causando RLS fail-open.

## Cambios ejecutados

### 1. Arreglo del quiebre (apps/api/src/modules/audit/audit.service.ts)
- **Antes:** Línea 79 usaba `set_config('vt.organization_id', $1, false)` → LOCAL a sesión, no a transacción
- **Después:** Refactorizado con `withTenantContext(tx, minimalCtx, async fn)` → usa `true` → LOCAL a transacción
- **Justificación:** ADR-042 requiere fail-closed: sin GUC, RLS deniega todas las filas

### 2. Prueba de no-fuga (apps/api/src/audit-guc-leak.test.ts)
Implementadas 4 pruebas que verifican el criterio de la issue:
```
✓ registrarEventoSesion fija GUC LOCAL; COMMIT lo limpia
✓ segunda transacción sin set_config ve 0 filas (RLS fail-closed)
✓ segunda transacción CON set_config ve las filas correctas
✓ audit_event INSERT bajo RLS requiere GUC valido
```

**Resultado:** 4/4 tests ✅ (4/4 en verde)

### 3. Verificación de runtime (grep)
```bash
cd vinculaterritorio-repo/
# Búsqueda: ¿hay más set_config(..., false) en código de producto?
rg "set_config\('vt\.organization_id'.*false" apps/api/src packages --glob '!*.test.ts'
# Resultado: 0 coincidencias ✅
```

### 4. Validación de no-regresión
```bash
pnpm --dir apps/api test src/audit-guc-leak.test.ts
# Resultado: Test Files 1 passed | Tests 4 passed ✅

pnpm --dir apps/api test src/spec-acceptance.test.ts
# Resultado: Test Files 1 passed | Tests 30 passed ✅ (S-001..S-009 completo)

pnpm run boundaries
# Resultado: ADR-001 verificado: 8 módulo(s) revisado(s), sin cruces de frontera. ✅
```

### 5. Verificación de privacidad (detail de SessionStarted)
- **Contenido actual:** `{ provider: "mock"|"google", timestamp: "ISO-8601" }`
- **PII:** ❌ Sin email, nombres, sub-OIDC, títulos
- **Estado:** ✅ Cumple data/privacidad.md §2.2

## Contrato cumplido

| Requisito | Resultado |
|-----------|-----------|
| Toda escritura a audit_event dentro de withTx | ✅ registrarEventoSesion usa withTenantContext |
| GUC fijado con true (LOCAL a tx) | ✅ Refactorizado |
| Tras COMMIT, GUC no persiste en la conexión | ✅ Prueba #1 verifica (vacío o NULL) |
| Sin contexto, RLS deniega todo (fail-closed) | ✅ Prueba #2 verifica (0 filas) |
| Sin PII en detail de auditoría | ✅ SessionStarted solo {provider, timestamp} |
| Cero set_config(..., false) en runtime | ✅ grep: 0 coincidencias |

## Estado de blockers
- **A6 (Auth0):** No afectado — issue #22 H-01 es seguridad de BD, no de auth
- **OpenAPI orgs (#23 H-02):** Independiente — agente Agy no leyó audit.service.ts ni db-context.ts
- **Siguiente (#24 H-03):** Suite API rest (14+ endpoints) bloqueada por A6

## Evidencia disponible
- **Commits:** No fué pusheado (orden del dueño: "no push salvo pedido")
- **LEDGER:** L-038 (este cierre)
- **SESSION_STATE:** Actualizado con "H-01 #22 GUC leak cierre L-038"
- **Test file:** `apps/api/src/audit-guc-leak.test.ts` (4 tests, 4/4 verdes)
- **Código:** `apps/api/src/modules/audit/audit.service.ts` (refactorizado, ADR-042 cumplido)

## Próximos pasos
1. El dueño revisa este comentario y los cambios locales
2. Si aprueba: `git add . && git commit -m "fix(security): #22 H-01 GUC leak en auditoría — withTenantContext true" && git push` (orden del dueño con flag)
3. Siguiente issue (si #23 sigue abierto): respetar WIP de Agy, no abrir
4. Cola de backlog: #24 H-03 (suite API)
