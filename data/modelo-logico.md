# D1 — Modelo lógico de datos VS-01 (destilado, no inventado)

> **STALE (2026-09-23, DOC-DRIFT-002).** Cubre solo 8 entidades de `0001`–`0002` y cita `vinculaterritorio-repo/` (ruta inexistente tras el aplanado). Esquema vigente y atlas de diagramas: [`docs/architecture/04-data-atlas.md`](../docs/architecture/04-data-atlas.md). No tratar este archivo como MER/MR completo.

**Módulo:** F1-D1 · **Rol:** BE/DATA-ARCH · **Cierra:** BE-01 (parcial), A4-OI-005 (parcial: alcance VS-01)
**Fuentes, en orden de autoridad:** `db/migrations/0001..0003` (DDL real; ruta histórica `vinculaterritorio-repo/` obsoleta) → `docs/adr/` (003, 026, 027, 042, 043, 045) → `definicion/02_Baseline_Controlado/Arquitectura/B4` (patrones) → ANX-08 (entidades por módulo).
**Regla:** todo elemento cita su origen. Lo que las fuentes no crean está en §5 Brechas, no "completado".

---

## 1. Entidades existentes (DDL real)

### 1.1 `person` — Persona real
Fuente: `db/migrations/0001_identity_core.sql:11-16`

| Columna | Tipo | Restricción | Nota |
|---|---|---|---|
| `id` | uuid | **PK**, default `gen_random_uuid()` | ID interno estable (VT-DAT-003) |
| `full_name` | text | NOT NULL | **PII** (ver `data/privacidad.md`) |
| `created_at` | timestamptz | NOT NULL default now() | |
| `deactivated_at` | timestamptz | nullable | Desactivación conserva la fila → atribución histórica (VT-IAM-RF-010) |

### 1.2 `vt_identity` — Identidad canónica
Fuente: `0001:19-23` · ADR-045

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | **PK** |
| `person_id` | uuid | NOT NULL **UNIQUE** FK→`person.id` — una identidad por persona (VT-IAM-RF-001, P0) |
| `created_at` | timestamptz | NOT NULL |

### 1.3 `authentication_identity` — Mecanismos externos de acceso
Fuente: `0001:26-37` · ADR-045 · B4 §41–43

| Columna | Tipo | Restricción | Nota |
|---|---|---|---|
| `id` | uuid | **PK** | |
| `vt_identity_id` | uuid | NOT NULL FK→`vt_identity.id` | N identidades de acceso → 1 canónica |
| `provider` | text | NOT NULL | `'auth0' | 'google' | 'saml:<inst>'` (comentario del DDL) |
| `subject` | text | NOT NULL | `sub` del proveedor |
| `email` | text | nullable | **PII** |
| `email_verified` | boolean | NOT NULL default false | B4 §43: el email solo no basta para linking |
| `linked_at` | timestamptz | NOT NULL | |
| — | — | **UNIQUE (provider, subject)** | Impide duplicados silenciosos (VT-US-0002) |

Índice: `(vt_identity_id)` — `0001:67`.

### 1.4 `organization` — Organización (tenant)
Fuente: `0001:38-44` · ADR-003

| Columna | Tipo | Restricción | Nota |
|---|---|---|---|
| `id` | uuid | **PK** | Discriminador de tenant de todo el modelo |
| `legal_name` | text | NOT NULL | |
| `kind` | text | NOT NULL | `'universidad' | 'empresa' | 'estado' | 'operador'` |
| `ecosystem_id` | uuid | nullable, **sin FK** | ⚠️ Brecha B-01: no existe tabla `ecosystem` |
| `created_at` | timestamptz | NOT NULL | |

### 1.5 `membership` — Membresía con ciclo de vida
Fuente: `0001:47-58` · VT-IAM-RF-002/003

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | **PK** |
| `vt_identity_id` | uuid | NOT NULL FK→`vt_identity.id` |
| `organization_id` | uuid | NOT NULL FK→`organization.id` |
| `role` | text | NOT NULL — catálogo VS-01 en [`data/roles.md`](roles.md): `'gestor_institucional' \| 'gestor_regional' \| 'representante_empresarial'` (DDL `0001:51` aún sin CHECK; T-07) |
| `status` | text | NOT NULL default `'active'`, CHECK IN (`active`,`suspended`,`revoked`) |
| `valid_from` / `valid_until` | timestamptz | NOT NULL default now() / nullable |
| — | — | **UNIQUE (vt_identity_id, organization_id, role)** |

Índice: `(vt_identity_id, status)` — `0001:66`.
**Vista `active_membership`** (`0001:60-64`): `status='active' AND valid_from<=now() AND (valid_until IS NULL OR valid_until>now())` — solo membresías vigentes habilitan contexto (VT-IAM-RF-010; regla WF-02 "membresía revocada no utilizable").
**Roles:** tres ids de producto, etiquetas UI, corpus Ñuble/Biobío y contrato de no-regresión (T-01 no emite `admin`/`member`) en [`data/roles.md`](roles.md). Secretaría Técnica es función (DMR §16), no un cuarto valor de `role`. C-11/C-12 en `gobernanza/CONCILIACIONES.md`.

### 1.6 `need` — Necesidad
Fuente: `db/migrations/0002_need_challenge_audit.sql:9-26`

| Columna | Tipo | Restricción | Nota |
|---|---|---|---|
| `id` | uuid | **PK** | |
| `organization_id` | uuid | NOT NULL FK→`organization.id` | **Columna de tenant** (ADR-003) |
| `created_by` | uuid | NOT NULL FK→`vt_identity.id` | |
| `title` | text | NOT NULL | |
| `description` | text | NOT NULL default `''` | |
| `original_text` | text | nullable | Texto original preservado — la IA nunca lo sobrescribe (VT-AI-01-001, WF-06) |
| `territory` | text | nullable | Texto que se muestra. Con `commune_cut` es el nombre oficial de la comuna, escrito por el API desde el catálogo (#296); sin él, texto libre anterior a #296 — ⚠️ Brecha B-02 abierta sólo para ese resto: el API aún acepta `territory` sin `communeCut` |
| `commune_cut` | text | nullable FK→`comuna.cut` ON DELETE SET NULL | CUT de la comuna (`0069_need_territory_structured.sql`; catálogo `comuna`/`region` en `0057`). Lo escribe el API desde #296 (`communeCut`), validado contra el catálogo. Sin índice propio. Las filas anteriores se concilian con `apps/api/src/tools/conciliar-territorio.cli.ts` |
| `status` | text | CHECK IN (`draft`,`structured`,`converted`,`archived`) | |
| `visibility` | text | NOT NULL default `'private'`, CHECK IN (`private`,`ecosystem`,`public`) | Privada por defecto (VT-SEC-DAT-001) |
| `created_at`/`updated_at` | timestamptz | NOT NULL | ⚠️ B-06: sin trigger de `updated_at` |

Índice: `(organization_id, status)` — `0002:60`.

### 1.7 `challenge` — Desafío
Fuente: `0002:28-44`

| Columna | Tipo | Restricción | Nota |
|---|---|---|---|
| `id` | uuid | **PK** | |
| `organization_id` | uuid | NOT NULL FK→`organization.id` | Tenant |
| `need_id` | uuid | nullable FK→`need.id` | Vínculo trazable Need→Challenge (VT-M03-RF-002); nullable porque puede crearse directo (VT-M03-RF-003) |
| `created_by` | uuid | NOT NULL FK→`vt_identity.id` | |
| `title` | text | NOT NULL · `objective`, `scope` text nullable | |
| `status` | text | CHECK IN (`draft`,`submitted`,`admissible`,`published`,`closed`) | Estados post-draft son de VS-02 (admisibilidad) |
| `visibility` | text | como `need` | |

Índices: `(organization_id, status)`, `(need_id)` — `0002:61-62`.

### 1.8 `audit_event` — Auditoría de negocio (append-only)
Fuente: `0002:46-58` · VT-SEC-AUD-001 (P0), WF-10

| Columna | Tipo | Nota |
|---|---|---|
| `id` | bigserial **PK** | |
| `organization_id` | uuid NOT NULL FK | Tenant — la auditoría también se aísla (RLS `0003:51-53`) |
| `actor_identity` | uuid nullable FK→`vt_identity.id` | |
| `event_type` | text NOT NULL | `'NeedCreated' | 'ChallengeCreated' | 'ContextSwitched' | ...` |
| `subject_type` / `subject_id` | text / uuid | |
| `performed_by_ai` | boolean NOT NULL default false | HITL — distingue persona de agente (DMR §32) |
| `detail` | jsonb NOT NULL default `{}` | ⚠️ Riesgo PII en jsonb — ver `data/privacidad.md` §2 |
| `correlation_id` | text | VT-NFR-OBS-002 |
| `occurred_at` | timestamptz NOT NULL | |

**Append-only por privilegios:** `GRANT SELECT, INSERT` (sin UPDATE/DELETE) a `vt_app_runtime` — `0003:22-23`.

## 2. Seguridad de datos (DDL real)

- **Rol runtime:** `vt_app_runtime` `NOLOGIN NOBYPASSRLS` (`0003:13`), privilegios mínimos (`0003:18-24`) — ADR-043, VT-SEC-ADM-003.
- **Contexto de transacción:** `vt_current_org()` lee `vt.organization_id` local a la transacción; NULL ⇒ ninguna fila pasa (fallo seguro) — `0003:28-31`, ADR-042; fijado por `withTenantContext` (`packages/auth/src/db-context.ts`).
- **RLS:** `ENABLE`+`FORCE` en `need`, `challenge`, `audit_event` (`0003:35-40`); políticas `USING`+`WITH CHECK` por `organization_id` (`0003:43-53`) — VT-SEC-TEN-001/004 (P0).
- **Suite de verificación:** `db/tests/cross-tenant.sql` (108 líneas, 8 controles con control negativo — Registro Día 0 §8.2).

## 3. ERD (solo lo que el DDL crea)

```mermaid
erDiagram
    person ||--|| vt_identity : "1:1 (UNIQUE person_id)"
    vt_identity ||--o{ authentication_identity : "accesos externos"
    vt_identity ||--o{ membership : ""
    organization ||--o{ membership : ""
    organization ||--o{ need : "tenant"
    organization ||--o{ challenge : "tenant"
    organization ||--o{ audit_event : "tenant"
    vt_identity ||--o{ need : "created_by"
    vt_identity ||--o{ challenge : "created_by"
    need |o--o{ challenge : "need_id (trazable, nullable)"
```

## 4. Contratos de aplicación ya existentes

- `RequestContext` (`packages/contracts/src/request-context.ts`): `organizationId` **jamás** del cliente (ADR-026); incluye `ecosystemId?` — que hoy no tiene tabla que lo respalde (B-01).
- `PolicyAction`: `need.create|view|update`, `challenge.create|view` — coincide con E1-WP12.

## 5. Brechas — lo que las fuentes exigen y el DDL aún no crea

| ID | Qué falta | Exigido por | Fase sugerida | Decide |
|---|---|---|---|---|
| B-01 | Tabla `ecosystem` (hoy `organization.ecosystem_id` es uuid sin FK; `RequestContext.ecosystemId` sin respaldo) | ANX-08 M01 ("ecosistemas"); Paquete §V WP11; PR-02 multirregionalidad | VS-01 (WF-02 muestra ecosistema) | DATA-ARCH |
| B-02 | `territory` como lista controlada (hoy texto libre; el prototipo lo modela como combobox de lista controlada del ecosistema — `prototipo.html:748` y README C1) | WF-05; UI-05 | VS-01 | DATA-ARCH + UX |
| B-03 | Tabla `unit` (unidad organizacional jerárquica) | **VT-M01-RF-002 (P0)**; ANX-08 M01 | VS-02, pero es P0 — no diferible sin registro | DATA-ARCH + REQ-LEAD |
| B-04 | Persistencia de "último contexto utilizado" (WF-02 lo muestra; ninguna tabla lo guarda) | Paquete §III.5 WF-02 | VS-01 | Tech Lead |
| B-05 | `challenge_assessment` | ANX-08 M03; VT-M03-RF-004 (P1, VS-02) | VS-02 | — |
| B-06 | Trigger/estrategia de `updated_at` (columna existe, nada la actualiza) + optimistic concurrency (B3 §50: `version`/precondición para Need/Challenge) | B3 §50; VT-US-0006 "evita sobrescritura silenciosa" | VS-01 | Tech Lead |
| B-07 | Transactional outbox (B3 §54-55; VT-DEC-TECH-013) — VS-01 usa audit síncrono; los eventos async llegan con E1-WP16 | B3 §54; ADR-029 conceptual | Sprint 0 WP16 | Tech Lead |
| B-08 | Entidades de los módulos M02, M04–M13 (ANX-08 §Catalogo_Modulos: Capability, Match, Project, IndicatorDefinition/Measurement, etc.) | ANX-08 | VS-02+ — fuera de alcance D1/VS-01 por diseño | — |
| B-09 | `session` / registro de autenticación (las métricas de adopción de D2 necesitan eventos de sesión; hoy solo `audit_event` con `event_type` de login previsto en E1-WP14 "autenticación relevante") | E1-WP14; D2-M04 | VS-01 (basta emitir eventos de audit) | Tech Lead |

## Anclado en evidencia
Todo §1–§4: DDL `0001..0003` con archivo:línea, ADR 003/026/042/043/045, B4 §41–43, ANX-08, `packages/contracts`/`packages/auth`. Cero columnas inventadas: este documento no contiene ningún campo que no exista en las migraciones.

## Vacíos que requieren decisión humana
B-01..B-09 (§5). Los P0 son B-03 (VT-M01-RF-002) y la decisión de fase de B-01/B-04.

**Mini-gate D1:** APPROVE_WITH_FINDINGS — findings = B-01..B-09. Objeción CONTRA acogida: *"llamar a esto 'modelo de datos de VinculaTerritorio' sería falso: es el modelo de VS-01; A4-OI-005 solo cierra parcialmente"* → título y alcance acotados a VS-01.
