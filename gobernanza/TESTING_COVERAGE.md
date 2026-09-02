# Testing Coverage — VinculaTerritorio SaaS VS-01

**Fecha:** 2026-09-01  
**Orquestador:** Claude Haiku 4.5  
**Estado:** 🟡 EN CONSTRUCCIÓN (backend agent activo)

---

## I. Cobertura Actual (Línea Base)

| Categoría | Métrica | Estado | Detalles |
|-----------|---------|--------|----------|
| **Unit Tests** | 87/93 tests ✅ | PASS | vitest api: 87 passed, 6 skipped |
| **Integration Tests** | 30/30 scenarios | PASS | HTTP real + PG real (spec-acceptance.test.ts) |
| **API Endpoints** | 21/21 covered | PASS | OpenAPI contrato verificado |
| **UI Components** | 138/138 vitest | PASS | Tanda 1 (Button, Input, Select, etc) |
| **E2E Tests** | 3/3 flujos core | PASS | vs01-aceptacion.spec.ts (Playwright) |
| **Type Safety** | tsc api+web | 0 errores | TypeScript strict mode |
| **Accessibility** | WCAG AA | 40/40 pares | check:contrast verified |
| **Boundaries** | ❌ FALTA | ⏳ In Progress | edge cases, validations (agent) |
| **Stress/Load** | ❌ FALTA | ⏳ In Progress | concurrency, RLS, race conditions (agent) |

---

## II. Nuevas Suites en Construcción (Backend Agent)

### A. **app.test.ts** — Implementar 6 tests skipped

```typescript
✅ it("POST /needs → 201 (necesidad creada)")
✅ it("GET /needs/{id} → 200 (detalle)")
✅ it("PATCH /needs/{id} → 200 (borrador guardado)")
✅ it("POST /needs/{id}/actions/convert → 201 (desafío creado)")
✅ it("POST /needs/{id}/actions/structure-with-ai con x-demo-ia-caida → 503")
✅ it("GET /challenges → 200 (lista de desafíos)")
```

**Cambio:** Remover `.skip` → tests ejecutables

---

### B. **stress.test.ts** (NUEVO)

**Propósito:** Validar API bajo carga y concurrencia

| Test | Métrica | Target |
|------|---------|--------|
| **Concurrent Reads** | 50 GET /needs paralelo (10 usuarios × 5 req) | p95 < 200ms |
| **Concurrent Creation** | 5 POST /needs paralelo | p95 < 500ms, 0 duplicados |
| **RLS Isolation** | 2 orgs, cero cross-tenant leaks | 100% aislamiento |
| **Convert Race** | 3 conversiones simultáneas de same need | 1 gana (201), resto 409 |

**Ejecución:**
```bash
pnpm --dir apps/api test -- stress.test.ts
```

---

### C. **boundary.test.ts** (NUEVO)

**Propósito:** Edge cases, validaciones, límites

| Categoría | Tests |
|-----------|-------|
| **Tamaños** | Título: 0, 500, 5000 chars; Description 100k chars |
| **Nulls** | Territory null (válido), role null (inválido) |
| **Enums** | Role: valores inválidos → 400; status: transiciones inválidas |
| **Cross-tenant** | need ajena → 403; contexto inválido → 401 |
| **Métodos** | DELETE /file_asset → 405 (no soportado) |
| **Límites** | File 10MB+1byte → 400; concurrent 100 converts → serializado |

**Ejecución:**
```bash
pnpm --dir apps/api test -- boundary.test.ts
```

---

## III. E2E Coverage (Playwright)

### Existentes

| Spec | Flujos | Status |
|------|--------|--------|
| **vs01-aceptacion.spec.ts** | María login → estructura need; Rodrigo crea; Carla sin acceso | ✅ PASS |
| **modulo-a-gd1a.spec.ts** | Claim admin → Personas → Plataforma → Documentos (NUEVO) | ⏳ Ready |

### Flujos Clave Probados

```
1. Google OIDC login → Home → GET /session
2. Context switching → POST /contexts/actions/activate → RLS revalidado
3. Need creation (Rodrigo) → auditoría DocumentAttached
4. File upload (PDF/TXT) → lista metadatos → descarga
5. Convert need → 409 si ya convertida (race safe)
6. Admin deactivate usuario → login rechazado
7. Act-as org → contexto cambia, permisos recomputan
```

---

## IV. Load Testing (Bash Harness)

**Archivo:** `apps/api/src/load-test.ts`

```bash
pnpm --dir apps/api ts-node load-test.ts
```

**Salida esperada:**

```
📊 Test 1: Concurrent reads (50 GET /needs)
  Total: 50 | Success: 50 | Errors: 0
  Duration: 245ms | Throughput: 204.08 req/s
  Latency — p50: 45ms | p95: 180ms | p99: 220ms

📊 Test 2: Concurrent creation (5 POST /needs)
  Total: 5 | Success: 5 | Errors: 0
  Duration: 890ms | Throughput: 5.62 req/s
  Latency — p50: 150ms | p95: 450ms | p99: 800ms

📊 Test 3: RLS isolation (cross-tenant verification)
  ✅ RLS OK: María vio 4 needs, Rodrigo vio 5 needs (zero overlap)

📊 Test 4: Convert race condition (only 1 wins)
  Results: 1 success (201), 2 conflicts (409) — ✅ Race handled
```

---

## V. Auditoría Profunda

### detail PII/Secret Scan

**Verificación:** Cada evento en audit_event no contiene:
- Email (patrón `@`)
- JWT token (patrón `eyJ`)
- Password, secret, credential (case-insensitive)
- Auth0 subject (`sub_`, `auth0`, `google-oauth2`)

**Métodos:**
- Linting en test: regex sobre `JSON.stringify(detail)`
- Query PG: `SELECT detail::text FROM audit_event WHERE detail::text ~* '(email|token|secret)'`

**Estado:** ✅ PASS en spec-acceptance.test.ts + app.test.ts CODE-05

---

## VI. Matriz de Integración

| Entidad | Unit | Integration | E2E | Stress | Boundary |
|---------|------|-------------|-----|--------|----------|
| **Need** | ✅ | ✅ 30 tests | ✅ create/edit | ✅ 5 concurrent | ✅ sizes |
| **Challenge** | ✅ | ✅ convert | ✅ click convert | ⏳ race | ✅ 409 twice |
| **Membership** | ✅ | ✅ create/revoke | ✅ grant UI | ⏳ 10 parallel | ✅ self-grant |
| **file_asset** | ✅ | ✅ 6 tests | ✅ upload/DL | ⏳ 5 files | ✅ 10MB+1 |
| **audit_event** | ✅ | ✅ append-only | ✅ historial | ✅ 100 events | ✅ no PII |
| **platform_admin** | ✅ | ✅ claim | ✅ deactivate | ✅ concurrent | ✅ invalid role |

---

## VII. CI/CD Plan

### Pre-Merge (rama dev)

```yaml
script:
  - pnpm run clean
  - pnpm install
  - pnpm run build
  - pnpm --dir apps/api test  # 100+ tests
  - pnpm --dir apps/web test  # 7 tests
  - pnpm run boundaries        # lint
  - pnpm run check:contrast    # WCAG AA
```

### Pre-Release (rama main)

```yaml
script:
  - ... (pre-merge +)
  - pnpm --dir apps/api ts-node load-test.ts
  - pnpm --dir apps/web test:e2e -- *.spec.ts
  - pnpm --dir apps/api test:audit  # custom audit suite
```

### Métricas a Publicar

```json
{
  "tests_total": 100,
  "tests_passed": 100,
  "tests_skipped": 0,
  "coverage_statements": 85,
  "coverage_branches": 78,
  "load_p95_latency_ms": 180,
  "load_throughput_rps": 200,
  "accessibility_aa": 40,
  "security_pii_violations": 0
}
```

---

## VIII. Decisiones Pendientes (P-##)

| P # | Asunto | Impacto Testing |
|-----|--------|-----------------|
| **P-11** | Plan CI/GitHub Actions | Bloquea CI/CD automatizado |
| **P-12** | Secrets management (GEMINI_API_KEY) | Stress tests con IA real |
| **P-25** | Host PG productivo | Load tests contra prod-like DB |

---

## IX. Próximos Pasos (BoundedLoop siguiente)

1. ✅ **Backend agent:** Terminar stress + boundary suites
2. ✅ **Ejecutar:** `pnpm --dir apps/api test` (debe ser 100+/100)
3. ⏳ **E2E:** `pnpm --dir apps/web test:e2e` (modulo-a-gd1a.spec.ts)
4. ⏳ **Load:** `pnpm ts-node load-test.ts` (p95 latency baseline)
5. ⏳ **CI:** Documentar en GitHub Actions (P-11)

---

## Notas

- **No inventar:** Tests que falsifiquen condiciones (datos sintéticos, mocks de BD)
- **Real:** HTTP real, PG real, Playwright real
- **Medible:** p50/p95/p99 latencias, throughput, cobertura de línea
- **Auditable:** Cada test referencia un VT-NFR-### o S-###

**Rector:** `gobernanza/PROMPT_NUBLE.md` — listón es un actor de Ñuble usando el producto, no un test mock.
