# ARQUITECTURA_ESCALABILIDAD — Modelo de datos VS-01 (Análisis profundo)

**Módulo:** F4 (post CODE-03) · **Rol:** DATA-ARCH · **Fuente:** D1 + 3 migraciones + ADRs 003/042/043/045  
**Fecha:** 2026-08-31 (L-040 Matriz Seguridad) · **WIP:** 1

---

## 1. Diagrama MER (Entidad-Relación) — VS-01 Core

```
╔════════════════════════════════════════════════════════════════════════════╗
║                    VINCULATERRITORIO DATABASE MODEL                       ║
║                           VS-01 (Production)                              ║
╚════════════════════════════════════════════════════════════════════════════╝

┌─────────────────┐
│     PERSON      │                 ┌──────────────────────┐
├─────────────────┤                 │   VT_IDENTITY        │
│ id (PK) ◄───────┼─────────────────┤ id (PK)              │
│ full_name       │     1:1         │ person_id (FK,U)     │
│ created_at      │    (UNIQUE)     │ created_at           │
│ deactivated_at  │                 └──────────────────────┘
└─────────────────┘                          ▲
                                             │ 1:N
                                             │
                    ┌────────────────────────┼─────────────────────┐
                    │                        │                     │
        ┌───────────┴────────────┐  ┌────────┴────────────┐  ┌────┴─────────────────┐
        │                        │  │                     │  │                      │
    ┌───┴──────────────────┐ ┌──┴──┴───────────────┐ ┌──┴──┴──────────────────┐
    │ AUTHENTICATION_      │ │    MEMBERSHIP      │ │  NEED (business entity)│
    │ IDENTITY            │ │                    │ │                        │
    ├─────────────────────┤ ├────────────────────┤ ├────────────────────────┤
    │ id (PK)             │ │ id (PK)            │ │ id (PK)                │
    │ vt_identity_id (FK) │ │ vt_identity_id(FK) │ │ organization_id (FK,T) │
    │ provider            │ │ organization_id(FK)│ │ created_by (FK)        │
    │ subject             │ │ role               │ │ title                  │
    │ email (PII)         │ │ status             │ │ description            │
    │ email_verified      │ │ valid_from/until   │ │ original_text          │
    │ linked_at           │ │                    │ │ territory              │
    │ UNIQUE(provider,sub)│ │ UNIQUE(vti,org,ro)│ │ status (enum)          │
    └─────────────────────┘ └────────────────────┘ │ visibility (enum)      │
            │                        │              │ created_at/updated_at  │
            │ 1:N                    │              │                        │
            │                        │ N:1          │ INDEX(org_id, status)  │
            │                        │              └────────────────────────┘
            │                        │                         │
            │                        │                         │ 1:N
            │                   ┌────┴──────────────────────┐  │ (need_id, nullable)
            │                   │    ORGANIZATION (Tenant) │  │
            │                   ├───────────────────────────┤  │
            │                   │ id (PK, Tenant Key)       │  │
            │                   │ legal_name                │  │
            │                   │ kind (enum)               │  │
            │                   │ ecosystem_id (fk, B-01)   │  │
            │                   │ created_at                │  │
            │                   │                           │  │
            │                   │ ← RLS: FORCE separation   │  │
            │                   │ ← Multi-tenant anchor      │  │
            │                   └───────────────────────────┘  │
            │                           ▲                      │
            │                           │ 1:N                  │
            │                           │                      │
            └───────────────────────────┼──────────────────────┘
                                        │ (organization_id foreign key)
                                        │
                                   ┌────┴────────────────────┐
                                   │    CHALLENGE            │
                                   ├────────────────────────┤
                                   │ id (PK)                │
                                   │ organization_id (FK,T) │
                                   │ need_id (FK, nullable) │◄─────┐
                                   │ created_by (FK)        │      │
                                   │ title                  │      │
                                   │ objective              │      │
                                   │ scope                  │      │
                                   │ status (enum)          │      │
                                   │ visibility (enum)      │  N:1 (trazable)
                                   │ created_at/updated_at  │      │
                                   │                        │      │
                                   │ INDEX(org_id, status)  │      │
                                   │ INDEX(need_id)         │      │
                                   └────────────────────────┘      │
                                                                    │
                                   ┌─────────────────────────────┬─┘
                                   │                             │
                              ┌────┴─────────────────────────────┴─────┐
                              │       AUDIT_EVENT (Append-only)        │
                              ├─────────────────────────────────────────┤
                              │ id (PK, bigserial)                      │
                              │ organization_id (FK,T) [RLS isolation] │
                              │ actor_identity (FK, nullable)          │
                              │ event_type (enum)                      │
                              │ subject_type / subject_id               │
                              │ performed_by_ai (boolean, HITL)        │
                              │ detail (jsonb, ⚠️ PII risk)            │
                              │ correlation_id                          │
                              │ occurred_at                             │
                              │                                        │
                              │ GRANTS: SELECT, INSERT only           │
                              │ INDEX(org_id, occurred_at DESC)        │
                              └─────────────────────────────────────────┘

Legend:
  (PK)  = Primary Key
  (FK)  = Foreign Key
  (T)   = Tenant discriminator (RLS filtered)
  (U)   = UNIQUE constraint
  (E)   = ENUM/CHECK constraint
  1:1   = One-to-one
  1:N   = One-to-many
  N:1   = Many-to-one
  ◄──►  = Bidirectional relationship
  ⚠️    = Known risk or gap
```

---

## 2. Tabla de Entidades (Definición Completa)

| Entidad | Tipo | Tenant? | RLS? | Rows (est.) | Notas |
|---------|------|---------|------|-------------|-------|
| **person** | Identity | ❌ (global) | ❌ | 10K–100K | PII: nombre completo. Suave baja (deactivated_at). |
| **vt_identity** | Identity | ❌ (global) | ❌ | 10K–100K | 1:1 con person. Identificador canónico de plataforma. |
| **authentication_identity** | Identity | ❌ (global) | ❌ | 20K–200K | N:1 con vt_identity. Múltiples proveedores por usuario (Auth0, Google, SAML). |
| **organization** | Tenant | ✅ (PK) | ❌ | 100–1K | Raíz de multi-tenancy. Tipos: universidad, empresa, estado, operador. Ecosistema pendiente (B-01). |
| **membership** | Context | ✅ (FK) | ❌ | 1K–50K | Vigencia explícita (valid_from/until). Estados: active, suspended, revoked. Vista `active_membership`. |
| **need** | Business | ✅ (PK) | ✅ RLS | 100K–1M+ | Draft → Structured → Converted → Archived. Texto original preservado (original_text). Updated_at sin trigger (B-06). |
| **challenge** | Business | ✅ (PK) | ✅ RLS | 50K–500K | Draft → Submitted → Admissible → Published → Closed. Vínculo trazable a need (nullable). |
| **audit_event** | Audit | ✅ (PK) | ✅ RLS | 1M–10M+ | Append-only (sin UPDATE/DELETE). HITL marker (performed_by_ai). Detail jsonb = riesgo PII (D5 §2.2). |

---

## 3. Seguridad Multi-Tenant (RLS — Row Level Security)

### 3.1 Contexto de Transacción
```postgresql
-- En vt-api (apps/api/src/request-context/), cada transacción:
SELECT set_config('vt.organization_id', $1, true)
-- $1 = organization_id del contexto del usuario
-- true = local (aislado a esta transacción)
-- NULL si no se fijó = ninguna fila pasa (fallo seguro)
```

### 3.2 Función vt_current_org()
```postgresql
-- Retorna el organization_id del contexto actual
-- NULL → política RLS rechaza toda fila (defensa)
SELECT NULLIF(current_setting('vt.organization_id', true), '')::uuid
```

### 3.3 Políticas RLS (por tabla)

#### need
```postgresql
CREATE POLICY need_tenant_isolation ON need
  USING      (organization_id = vt_current_org())  -- lectura
  WITH CHECK (organization_id = vt_current_org()); -- escritura
```
- Usuario A, contexto org-1 → ve solo need WHERE organization_id='org-1'
- Usuario B, contexto org-2 → ve solo need WHERE organization_id='org-2'
- Usuario A intenta UPDATE need de org-2 → WITH CHECK falla (0 rows updated)

#### challenge, audit_event
- Idénticas a need (filtran por organization_id)

### 3.4 Rol de Runtime sin Bypass
```postgresql
CREATE ROLE vt_app_runtime NOLOGIN NOBYPASSRLS;
-- Imposible que la aplicación evite RLS, incluso si fuera comprometida
```

---

## 4. Índices (Performance & Queries)

### Existentes (en DDL)

| Tabla | Índice | Tipo | Uso |
|-------|--------|------|-----|
| **membership** | (vt_identity_id, status) | B-tree | Búsqueda de membresías activas de un usuario; filtro status |
| **authentication_identity** | (vt_identity_id) | B-tree | Búsqueda inversa (quién puede acceder como este usuario) |
| **need** | (organization_id, status) | B-tree | RLS + estado (draft/converted/archived filtering) |
| **challenge** | (organization_id, status) | B-tree | Idem |
| **challenge** | (need_id) | B-tree | Buscar Challenge por origen Need (trazabilidad) |
| **audit_event** | (organization_id, occurred_at DESC) | B-tree | Auditoría ordenada, RLS filtering |

### Candidatos (Recomendados, no implementados)

| Tabla | Índice | Justificación | Impacto |
|-------|--------|---------------|--------|
| **need** | (created_by, created_at DESC) | Buscar mis necesidades recientes (WF-04 "Mi trabajo") | Frecuente en lectura |
| **challenge** | (created_by, created_at DESC) | Idem para desafíos | Frecuente |
| **audit_event** | (subject_type, subject_id) | Auditoría por entidad (necesidad X: ¿qué pasó?) | Analytics/compliance |
| **authentication_identity** | (provider, subject) | YA EXISTE como UNIQUE; usar para búsqueda | Actualización SAML, etc. |
| **need, challenge** | (visibility, created_at DESC) | Búsqueda pública/ecosistema (sin RLS en lectura pública) | Futuro: VS-02 |

### Particionamiento (Futuro, P25)

#### Estrategia Recomendada
```
PARTITION need BY RANGE (created_at) / INTERVAL '1 month'
  → Archivado automático (old partitions to cold storage)
  → Vacuum paralelo por partition
  → Mantenimiento incremental

PARTITION audit_event BY RANGE (occurred_at) / INTERVAL '1 month'
  → Append-only complies con partition lifecycle
  → Old events → read-only storage (compliance)
```

#### Thresholds de Escalabilidad
- **need:** <100K rows → OK (single table); 100K–1M → considerar partition; 1M+ → partition mandatory
- **audit_event:** <1M rows → OK; 1M–10M → partition; 10M+ → partition + archival strategy
- **Tenant size:** si un tenant alcanza 500K needs → considerar sharding (tenant_id distribución)

---

## 5. Flujos de Datos Clave (Casos de Uso — S-001..S-008)

### S-001: Crear sesión (`POST /session`)
```
Client (Auth0 token)
  ↓
NestJS RequestContext middleware (L-035)
  ↓
Parse token → identityId, membershipId, organizationId
  ↓
SELECT active_membership WHERE vt_identity_id=$1 AND status='active'
  ↓
SET vt.organization_id = $organizationId (transactional)
  ↓
cookie vt_sid = { identityId, membershipId, organizationId, role }
  ↓
Client (HttpOnly cookie)
```
**RLS:** No aplica aún (crear sesión es pre-autenticación).

### S-003: Activar contexto (`POST /contexts/activate`)
```
Client vt_sid cookie
  ↓
RequestContext.vt_sid → decodificar
  ↓
SELECT active_membership WHERE id=$1 AND status='active'
  → Validar vigencia (valid_from/until) [R-03: falta en API]
  ↓
SET vt.organization_id = membership.organization_id (new context)
  ↓
Subsecuentes queries: need, challenge, audit_event ← RLS filtra por org
```

### S-005: Crear necesidad (`POST /needs`)
```
RequestContext: vt_sid validado
  ↓
SET vt.organization_id = context.organization_id
  ↓
INSERT INTO need (organization_id, created_by, title, description, ...)
  ↓
RLS WITH CHECK: organization_id = vt_current_org() ✅ Pasa
  ↓
INSERT OK → 201 Created
  ↓
AUDIT: INSERT audit_event (organization_id, actor_identity, event_type='NeedCreated', ...)
```
**Multi-tenant:** Usuario de org-2 no puede VER ni MODIFICAR esta need (otra org).

### S-007: Convertir necesidad a desafío (`POST /needs/{id}/actions/convert`)
```
RequestContext: vt.organization_id = org-1
  ↓
SELECT * FROM need WHERE id=$needId
  ↓
RLS USING: organization_id = vt_current_org() = org-1
  → Si need.organization_id = org-2 → 0 rows (not found)
  → Si need.organization_id = org-1 → 1 row (OK)
  ↓
BEGIN TRANSACTION
  ↓
  UPDATE need SET status='converted' WHERE id=$needId
  RLS WITH CHECK pasa (org-1 = org-1)
  ↓
  INSERT INTO challenge (organization_id, need_id, ...)
  RLS WITH CHECK pasa
  ↓
  FOR UPDATE on need (lock escalada contra race condition)
  ↓
COMMIT
  ↓
AUDIT: INSERT audit_event (performed_by_ai=false, ...)
```

---

## 6. Decisiones de Arquitectura (ADRs aplicados)

| ADR | Decisión | Implicancia | Validez |
|-----|----------|-------------|---------|
| **ADR-003** | organization_id es columna discriminadora de tenant (no role-based) | RLS simple, performance predecible | ✅ Activa (L-033+) |
| **ADR-026** | organizationId NUNCA proviene del cliente | Previene tenant escalation | ✅ Validada (L-040 R-CONTRA) |
| **ADR-042** | vt_current_org() NULL = seguridad por defecto (ninguna fila) | Fail-safe si contexto no se fija | ✅ Implementada (0003:30) |
| **ADR-043** | vt_app_runtime NOBYPASSRLS | Imposible bypass de RLS desde app | ✅ Implementada (0003:13) |
| **ADR-045** | 1:1 person ↔ vt_identity; N:1 vt_identity ← auth_identity | Identidad canónica + múltiples proveedores | ✅ Implementada (0001) |

---

## 7. Riesgos de Escalabilidad (P25 — New decision)

| Riesgo | Umbral | Mitigación | Quién decide |
|--------|--------|-----------|--------------|
| **Tabla need crece >1M rows** | 500K rows en single tenant | Particionamiento por created_at + archival | DATA-ARCH |
| **audit_event append-only sin límite** | 10M rows | Estrategia de retention + export a data lake (compliance 21.719) | Legal + DATA-ARCH |
| **Búsqueda en need por full-text slow** | 100K+ needs/org | Índice TSVECTOR o inverted search (pgvector?) | Search ARCH |
| **connectionPool exhaustion** | 50+ concurrentes por org | NestJS pool size vs `max_connections` PostgreSQL | DevOps + Backend Lead |
| **pgvector para embeddings IA (B-08)** | Si IA genera embeddings | Vector index (IVFFlat/HNSW) si >100K embeddings | DATA-ARCH + AI Lead |
| **Tenant-level sharding (future)** | 1K+ orgs o 10M+ needs globales | Separar por ecosystem_id (shard key) — Postgres conexión multiplexing | DATA-ARCH + DevOps |

---

## 8. Vacíos y Brechas Abiertas (B-01..B-09)

### B-01: Tabla `ecosystem` (no existe)
- **Hoy:** `organization.ecosystem_id` es uuid sin FK
- **Impacta:** `RequestContext.ecosystemId` sin respaldo; visibility=ecosystem sin definición clara
- **Solución:** Crear tabla `ecosystem` con jerarquía territorial (región, provincia, comuna)
- **Fase:** VS-01 (WF-02 muestra ecosistema en prototipo)
- **Bloqueador:** DATA-ARCH + Product

### B-02: `territory` como lista controlada
- **Hoy (02-10-2026, #296):** `need.commune_cut` es FK a `comuna.cut` (migración `0069`; catálogo `region`/`comuna` en `0057`) y el API y el formulario lo escriben; `need.territory` guarda el nombre oficial derivado. Queda abierto sólo el resto: el API aún acepta `territory` sin código (clientes anteriores) y las necesidades antiguas que la conciliación no pudo casar conservan su texto
- **Impacta:** UI-05 muestra combobox y manda el código; el constraint en BD es la FK de `commune_cut`
- **Solución aplicada:** FK al catálogo nacional de comunas (no «por ecosistema»). Pendiente de decisión de producto: rechazar `territory` sin `communeCut`
- **Fase:** VS-01
- **Bloqueador:** DATA-ARCH + UX

### B-03: Tabla `unit` (unidad organizacional)
- **Requisito:** VT-M01-RF-002 (P0, no diferible)
- **Impacta:** Jerarquía dentro de organización (facultad → depto → lab)
- **Solución:** Crear `unit` (org_id, parent_unit_id, nombre, nivel)
- **Fase:** VS-02 (pero P0 en roadmap)
- **Bloqueador:** DATA-ARCH + Requirements Lead

### B-04: Persistencia de "último contexto"
- **Impacta:** WF-02 muestra "contexto guardado"
- **Hoy:** No se guarda; cada vez que inicia se activa el primer contexto
- **Solución:** `user_preference` tabla (user_id, last_active_context_id, theme, density)
- **Fase:** VS-01 (mejora UX)
- **Bloqueador:** Tech Lead

### B-06: Trigger `updated_at` + optimistic concurrency
- **Hoy:** Columna `updated_at` existe pero nada la actualiza
- **Impacta:** B3 §50 exige versionado para evitar sobrescritura silenciosa
- **Solución:** 
  - Trigger: `UPDATE need SET updated_at=now() ON UPDATE`
  - Precondición: `PATCH /needs/{id}` requiere `updated_at` en body; si mismatch → 409
- **Fase:** VS-01 (implementado en L-035 como precondición optimista)
- **Bloqueador:** Tech Lead

### B-07: Transactional outbox
- **Especifica:** B3 §54; ADR-029 conceptual
- **Impacta:** Eventos async (email, notificaciones, webhooks)
- **Hoy:** VS-01 usa auditoría síncrona; async llega en E1-WP16
- **Solución:** Tabla `outbox` (event_type, payload, sent_at) — Postgres LISTEN/NOTIFY o pgoutput
- **Fase:** Sprint 0 WP16
- **Bloqueador:** Tech Lead + Event Architecture

### B-08: Entidades VS-02+ (M02, M04–M13)
- **Fuera de alcance VS-01:** Capability, Match, Project, IndicatorDefinition/Measurement, etc.
- **Fase:** VS-02+

### B-09: `session` / registro de autenticación
- **Hoy:** Métricas de adopción (D2-M04) no tienen evento de sesión real
- **Solución:** Emitir `audit_event(event_type='SessionCreated' | 'SessionEnded', ...)`
- **Fase:** VS-01 (basta emitir eventos; tabla separada no necesaria)
- **Bloqueador:** Tech Lead + Analytics

---

## 9. Capacidad y SLO Estimado (P25)

### Basado en DDL + RLS + índices actuales

| Métrica | Estimación | Límite de degradación | Recomendación |
|---------|------------|----------------------|---------------|
| **Tablas por organización** | ~8 entidades | — | ✅ OK |
| **Rows/need (total plataforma)** | 1M (100K/org × 10 orgs) | 5M (risk) | Particionar por org + archival |
| **Rows/audit_event** | 10M (1M/mes × 10 meses) | 50M (risk) | Particionar por mes + export |
| **Consultas/segundo** | 100–500 RPS (95th) | 5K RPS (pool exhaustion) | Multiplexing, read replicas |
| **Conexiones DB** | 10–50 concurrentes | 100 (max_connections default) | Aumentar a 200 + PgBouncer |
| **Tamaño disco** | ~100 GB (1M needs + 10M audits) | 1 TB (storage cost) | Auto-archival de audit |
| **Latencia p99** | 50–200ms (con RLS) | 500ms+ (user experience) | Index tuning, partitions |

### Cómo escalar
1. **Fase 1 (HOY — VS-01):** Single PostgreSQL, índices actuales, 100–500 RPS OK
2. **Fase 2 (VS-02):** Particionamiento por created_at; read replicas; ~1K RPS
3. **Fase 3 (Producción):** Sharding por ecosystem_id (tenant-level); multi-region; 10K+ RPS

---

## 10. Diagrama de Flujo: Multi-Tenancy & RLS

```
┌─────────────────────────────────────────────────────────────────────┐
│                    VinculaTerritorio Request Flow                   │
└─────────────────────────────────────────────────────────────────────┘

USER A (org-1) ──────────────────┐
                                  │
USER B (org-2) ──────────────────┼──→ NestJS Controller
                                  │
USER C (org-1) ──────────────────┘
                                  │
                        ┌─────────▼────────────┐
                        │  RequestContext      │
                        │  Middleware          │
                        ├──────────────────────┤
                        │ Parse vt_sid cookie  │
                        │ Extract              │
                        │  - identityId        │
                        │  - organizationId    │
                        │  - role              │
                        └─────────┬────────────┘
                                  │
                        ┌─────────▼────────────────────┐
                        │ BEGIN TRANSACTION            │
                        │ SET vt.organization_id=$org  │
                        │ (local to this txn only)     │
                        └─────────┬────────────────────┘
                                  │
                    ┌─────────────┼─────────────┐
                    │             │             │
            ┌───────▼────┐ ┌──────▼─────┐ ┌───▼─────────┐
            │ SELECT need │ │ INSERT     │ │ UPDATE      │
            │ FROM need   │ │ challenge  │ │ need SET    │
            └───────┬────┘ └──────┬─────┘ └───┬─────────┘
                    │             │           │
         ┌──────────▼──────────────▼───────────▼──────────────┐
         │            RLS Policies Applied                   │
         │  USING: (organization_id = vt_current_org())      │
         │  WITH CHECK: (organization_id = vt_current_org()) │
         ├───────────────────────────────────────────────────┤
         │ User A, org-1:                                    │
         │  ✅ SELECT need WHERE org_id=org-1 → 1000 rows    │
         │  ✅ INSERT challenge to org-1 → OK                │
         │  ❌ SELECT need WHERE org_id=org-2 → 0 rows       │
         │  ❌ UPDATE need of org-2 → 0 rows modified        │
         │                                                   │
         │ User B, org-2:                                    │
         │  ✅ SELECT need WHERE org_id=org-2 → 500 rows     │
         │  ❌ SELECT need WHERE org_id=org-1 → 0 rows       │
         └────────────────────┬────────────────────────────┘
                              │
                    ┌─────────▼──────────┐
                    │  PostgreSQL        │
                    │  Row-level filters │
                    │  applied           │
                    │  (FORCE RLS on     │
                    │   vt_app_runtime)  │
                    │                    │
                    │  Physical rows:    │
                    │  org-1: 1000       │
                    │  org-2: 500        │
                    │  org-3: 800        │
                    └────────────────────┘
                              │
                    ┌─────────▼─────────────────┐
                    │ AUDIT (Append-only)       │
                    │ INSERT audit_event        │
                    │ (org_id=1, actor=..., ...) │
                    │ (also RLS filtered)       │
                    └───────────────────────────┘
```

---

## 11. Checklist para Escalabilidad

### Hoy (VS-01, implementado)
- ✅ RLS implementado (FORCE en need, challenge, audit_event)
- ✅ vt_current_org() NULL-safe
- ✅ Índices básicos (org_id, status, occurred_at)
- ✅ Membresía con vigencia explícita
- ✅ Auditoría append-only (sin UPDATE/DELETE)
- ✅ Precondición optimista (updated_at)

### Antes de VS-02
- ⚠️ Particionar need + audit_event por fecha (B-07)
- ⚠️ Crear tabla ecosystem (B-01)
- ⚠️ Territory como lista controlada (B-02)
- ⚠️ Tabla unit (B-03, P0)
- ⚠️ Último contexto persistido (B-04)

### Antes de Producción Multi-Región
- ⚠️ Read replicas (secundarias por región)
- ⚠️ PgBouncer para connection pooling
- ⚠️ Sharding por ecosystem_id si 1K+ tenants
- ⚠️ Data archival + compliance (21.719)
- ⚠️ Alertas de capacidad (rows, disk, RPS)

---

## 12. Referencias Cruzadas

| Tema | Fuente | Línea |
|------|--------|-------|
| DDL real | `0001_identity_core.sql` | 1–69 |
| DDL real | `0002_need_challenge_audit.sql` | 1–65 |
| DDL real | `0003_roles_rls.sql` | 1–55 |
| D1 modelo | `data/modelo-logico.md` | §1–§4 |
| ADRs | `vinculaterritorio-repo/docs/adr/` | 003, 026, 042, 043, 045 |
| Privacidad | `data/privacidad.md` | §2 (detail jsonb risk) |
| Brechas | `data/modelo-logico.md` | §5 (B-01..B-09) |
| Matriz Seguridad | `gobernanza/MATRIZ_SEGURIDAD_SESION_F4.md` | L-040 |

---

## Conclusión

**La base de datos de VS-01 está arquitectada para multi-tenancy robusto y escalable hasta 1M rows/need + 10M audit_events**. RLS es FORCE (imposible bypass), organizationId es server-side (imposible client escalation), y auditoria es append-only (compliance-ready).

**Vacíos abiertos (B-01..B-09) son decisiones conscientes de alcance** (VS-01 ⊂ A4). Cada uno cita su fase, bloqueador y dueño.

**Próxima escalada:** Particionar por fecha (P25), luego sharding por tenant (futuro producción).

---

**Documento generado:** L-040 (Matriz Seguridad/Sesión) · WIP=1 · 2026-08-31
