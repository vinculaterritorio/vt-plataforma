# G-VS01-HISTORIAS — Matriz WF / VT-US / S-###

**Fecha:** 2026-09-01 · **Rama:** `dev` · **WIP=1** · **BoundedLoop:** 1/3  
**Orquestador:** Cursor Grok 4.6 · **Concilio:** [backend](66ae8d8b-bd0e-4142-b551-d01047177115) · [bi](a0d7ebd0-eedf-4b8e-9026-67629287c6d9) · [frontend](b82c54fd-5872-4be2-a166-fadbdfbb182f) · [ui-ux](d55835af-7f3c-4f09-b276-129380844e3a)  
**Fuentes:** `specs/001-vs01/spec.md` · `data/roles.md` · C1 Brief WF-01..10 (solo lectura) · C-16 / C-17  
**C-16 no es `membership.role`.** Cero gore/corfo/super_admin/admin. `organizationId` jamás del cliente.

---

## Veredicto del gate

**APPROVE_WITH_FINDINGS** — no se declara VS-01 cerrado. L-079 afirmó 10/10 y 9/9 CUMPLE **sin acta**; esta acta lo contradice.

Incremento de esta sesión (un módulo usable + huecos que un humano nota):

- Alta de organización `POST /admin/organizations` (R-3 residual). GRANT INSERT + CHECK `kind`. Sin seed GORE/CORFO/SERCOTEC.
- Claim C-16 visible en Inicio **con o sin** contexto. Error de estado ya no es silencio.
- Claim con `pg_advisory_lock` + índice singleton.
- GD-1a: adjuntar / listar / descargar `file_asset` en detalle de necesidad.
- WF-04: CTA empty también en `/needs`. WF-10: historial siempre visible (sin pintar `detail`).

**No construido (orden C):** M10, ciencia de datos, matching, admisibilidad ST (P-05), Auth0 (A6), Tanda 2, instrumentos M13. Stepper de 7 pasos WF-08 **sigue AUSENTE**.

---

## Verificaciones ejecutadas

| Comando | Resultado |
|---|---|
| `pnpm --dir vinculaterritorio-repo/apps/api test` | **87 passed / 6 skipped** (C-16 test 7 = alta de org) |
| `pnpm --dir vinculaterritorio-repo/apps/web exec tsc --noEmit` | exit 0 |
| `npx @apidevtools/swagger-cli@4 validate specs/001-vs01/contracts/openapi.yaml` | valid |
| `pnpm --dir vinculaterritorio-repo run check:contrast` | pares críticos WCAG 2.2 AA, exit 0 |
| Flujo navegador Google → claim → menú → disable → rol → Rodrigo/María | **No ejecutado.** No hay MCP de navegador en esta sesión. `:3000` estaba en 500 por `.next` stale (`MODULE_NOT_FOUND ./903.js`). Evidencia de A/B = HTTP+PG (vitest) + tsc. |

---

## 1. Matriz WF-01..10

| ID | Estado | Evidencia | Qué falta / objeción |
|---|---|---|---|
| WF-01 | PARCIAL | `apps/web/src/app/(auth)/login/page.tsx` · cookie HttpOnly `auth.controller.ts` · spec-acceptance S-001 | Sin mensaje de sesión expirada. Auth0 = A6. Términos `#` muertos. |
| WF-02 | PARCIAL | `ContextSwitcher.tsx` · `spec-acceptance.test.ts` S-003 (403 revocada/ajena) | Sin autoselect / last-used. Ecosistema no deshabilita opciones. |
| WF-03 | PARCIAL | `apps/web/src/app/(protected)/page.tsx` · `NeedsList.tsx:56-68` | CTA «Continuar borrador» ausente. Tareas/actividad = UI-03. Claim ahora también **con** contexto. |
| WF-04 | PARCIAL | `needs/page.tsx` pasa `canRegister` · `NeedsList.tsx` CTA | Sin búsqueda ni filtro único Necesidades/Desafíos (rutas distintas). |
| WF-05 | PARCIAL | `needs/new/page.tsx` · spec-acceptance S-005 | Formulario no progresivo. Territorio texto libre. Área/contacto = UI-03. |
| WF-06 | CUMPLE (núcleo) | `needs/[id]/page.tsx` aplicar editado + banner 503 · spec-acceptance S-006 | Gemini vivo depende de `.env` local (no versionado). Adapter en tests = mock. |
| WF-07 | PARCIAL | `needs/[id]/page.tsx` + sección Documentos (esta sesión) | Sin archivar. Convertir no abre stepper. |
| WF-08 | PARCIAL | Confirmación de efectos `needs/[id]/page.tsx` (dos clics, «Nada se publica») · POST convert 409 | **Stepper 7 pasos AUSENTE.** No es el modal C1. |
| WF-09 | PARCIAL | `challenges/[id]/page.tsx` origen + «Guardar no publica» | Sin badge «no publicado». Sin historial en desafío. Envío a revisión = próximo. |
| WF-10 | PARCIAL | Historial siempre visible (esta sesión). `detail` no se pinta. spec-acceptance S-008 | Actor retirado del wire (CB2-7). No hay historial en desafío. |

## 2. Matriz VT-US-0001..0010

| ID | Estado | Evidencia | Nota |
|---|---|---|---|
| VT-US-0001 | PARCIAL | spec-acceptance S-001 · login Google | Expiración muda. A6 Auth0 humano. |
| VT-US-0002 | PARCIAL (BE) / AUSENTE (UI) | JIT UNIQUE `0001:35` · spec-acceptance | Cola de linking **ausente**. UI de reconciliación fuera de alcance S-002. |
| VT-US-0003 | PARCIAL | S-003 HTTP · chip TopBar | last-used / autoselect ausentes. |
| VT-US-0004 | PARCIAL + BLOQUEADO_POR_DECISION | Home + empty | UI-03 tareas/actividad. UI-09 home ST = P-05. |
| VT-US-0005 | PARCIAL | POST need 201 draft+private | Territorio/campos Paquete incompletos. X-01 = P-05. |
| VT-US-0006 | PARCIAL | Guardar incompleto + copy «no publica» | UI no manda `expectedVersion`. |
| VT-US-0007 | CUMPLE | Aplicar = texto editado; 503 no bloquea | Ver S-006. |
| VT-US-0008 | PARCIAL | Convert + confirmación + 409 | Sin stepper 7. |
| VT-US-0009 | PARCIAL | Detalle desafío + origen | Sin historial de origen en pantalla. |
| VT-US-0010 | PARCIAL | Timeline necesidad | Sin actor (CB2-7). |

## 3. Matriz S-001..S-009

| Spec | Estado | Evidencia ejecutada | Objeción CONTRA-BE |
|---|---|---|---|
| S-001 | PARCIAL | spec-acceptance 401 / login fallido no crea identidad | Depende A6. Expiración → WF-01 no ejecutada. |
| S-002 | PARCIAL | UNIQUE provider+subject; cero merge email | Linking pendiente **ausente**. |
| S-003 | PARCIAL | org del body ignorada; 403 revocada/ajena | Persistencia de contexto previo: caso de test incompleto. |
| S-004 | PARCIAL | Aislamiento GET /needs | `[VACÍO]` tareas/actividad (spec.md:33). |
| S-005 | PARCIAL + P-05 | POST draft+private; org body ignorada | Título vacío no ejecutado. Territorio no es lista. X-01 = P-05. |
| S-006 | PARCIAL | `applied_edited` + original byte-idéntico + 503 | Spec veta proveedor real; C-15 metió Gemini. VT-TST-SEC-TEN-005 no existe. |
| S-007 | PARCIAL | Convert transaccional, 2 eventos, 409 | Stepper 7 es UI. PATCH challenge con policy de lectura (MEDIA). |
| S-008 | PARCIAL | Historial; detail sin PII; ajeno → `[]` | UPDATE/DELETE privilege no ejecutado. Actor no viaja. |
| S-009 | BLOQUEADO_POR_DECISION | cross-tenant.sql existe; 0 workflows | Verde CI = P-11. `file_asset` no está en la suite. |

---

## 4. C-16 súper admin (capacidad, no rol)

| Criterio del encargo | Estado | Evidencia |
|---|---|---|
| Claim visible en Inicio si tabla vacía | CUMPLE (esta sesión) | `page.tsx` — también **con** contexto |
| Tras claim: Personas + Plataforma + Indicadores | CUMPLE | `SideNav.tsx:36-63` si `platformAdmin` |
| Habilitar/deshabilitar 1 persona | CUMPLE | `platform-admin.test.ts` (4)(5) · `/admin/users` |
| Cambiar rol solo catálogo de 3 | CUMPLE | test (3) PATCH role · CHECK 0004 |
| Act-as: org en servidor, sin membresía inventada | PARCIAL | `act-as` no inserta `membership`. **CONTRA-BE ALTA:** `policy.guard.ts` bypassea `need.create` en act-as |
| Alta de organización | CUMPLE (esta sesión) | `POST /admin/organizations` · test (7) · UI `/admin` |
| No sembrar GORE/CORFO/SERCOTEC | CUMPLE | Cero seed nuevo. kind ∈ universidad\|empresa\|estado\|operador |

---

## 5. CONTRA (obligatorio — si falta, el acta es inválida)

### CONTRA-BE — OBSERVADO

No se puede declarar S-001..S-009 CUMPLE. Ejecutado: spec-acceptance 30/30; platform-admin 7/7 (tras este incremento); documents 6/6.

S-002 promete cola de linking y no hay fila. S-004 tiene `[VACÍO]` de tareas. S-006 la spec veta proveedor real y C-15 metió Gemini. S-008 no ejecutó UPDATE/DELETE de `audit_event`. S-009 es BLOQUEADO_POR_DECISION (P-11); `file_asset` tiene RLS y no entra a `cross-tenant.sql`.

Antes de este incremento: `POST /admin/organizations` no existía y GRANT INSERT era solo SELECT. El claim era carrera (PK por identidad, no singleton). Act-as **no** inventa `membership.role` (`membership_id`/`role` vacíos) pero `PolicyGuard` otorga `need.create` sin `representante_empresarial` — viola C-14 / `roles.md` §2. organizationId jamás del cliente como autoridad; el path de act-as elige tenant y el guard abre dominio.

P-05/P-26/A6 intactas. Cero roles fuera del catálogo de tres ids.

### CONTRA-BI — OBJETA

C-17 es snapshot operacional OLTP (`kind: operacional`), no M10 ni ciencia de datos. Home WF-03 no pinta KPIs. El menú «Indicadores» y GET `/indicators/snapshot` pintan M-03/M-04/M-05/M-06/M-08 con destil incompleto.

M-05 en runtime no es M-05 de `data/metricas.md` (cohorte distinta, mismo ID). M-06 declara `nCelda` de otra población. «Tenant-only» está escrito (RLS + `withTenantContext`), **no demostrado** con numeradores María vs Rodrigo. M-07/M-08-tasa/M-14/M-15/Q-R4 no se pintan (acierto) pero el chrome sugiere capa analítica cerrada. P-03/P-16 no se firman aquí.

### CONTRA-FE — OBJETA cierre como slice completo

El claim era una puerta escondida (`if (!ctx)`). WF-08 no es stepper de 7 pasos. WF-10 no muestra actor (el wire no lo manda, CB2-7). GD-1a no tenía UI. `/needs` no pasaba `canRegister`. `/admin` no daba de alta organizaciones.

Esta sesión cierra claim-con-contexto, alta de org, UI file_asset, CTA `/needs` e historial siempre visible. **No** cierra el stepper. **No** hay e2e vivo Google.

### CONTRA-UX — OBSERVADO

Tokens de pantallas tocadas: cero hex / cero `--vt-p-*`. `check:contrast` ejecutado este turno (pares críticos AA). Claim/act-as-tabla/deshabilitar/convertir usan botón real.

Bloquean VALIDADO: tab≠visual en detalle móvil; modal act-as sin Escape/trap; conversión no es modal S-007; T08-F1 `ai-marker` fuera del script; DoD 7/7 no ejecutado en `/admin` ni `/indicators`; axe de estas rutas no ejecutado. Tanda 2 no se abre. P-17/P-18/P-20 intactas.

---

## 6. Hallazgos que quedan

| ID | Sev | Qué | P-* / siguiente |
|---|---|---|---|
| CB-H1 | ALTA | Act-as bypassea `need.create` | No se inventa membresía; dueño pidió operar. Queda objetado. |
| WF08-F1 | ALTA | Stepper 7 ausente | Siguiente hueco usable de producto (no Tanda 2) |
| S009-F1 | — | CI cross-tenant | **P-11** |
| X-01 / UI-09 | — | Visibilidad ST / home ST | **P-05** |
| C-17 | — | IDs destil vs fórmula; no warehouse | **P-03 / P-16** — no es M10 |
| A6 | — | Auth0 tenant | Humano. Google cubre ingreso. |
| P-26 | — | GORE/CORFO/SERCOTEC como org | No seed. Alta manual posible. |
| NAV-F1 | MEDIA | Indicadores siempre en menú | Choca WF-03 «no mostrar áreas sin permiso» |
| T08-F1 | MEDIA | Marcador IA contraste/tamaño | No Tanda 2 |
| E2E-F1 | MEDIA | Flujo Google no corrido en navegador esta sesión | Reiniciar web+API y recorrer |

---

## 7. Qué no se tocó

M10 warehouse · ciencia de datos · matching · admisibilidad ST · Auth0 · Tanda 2 · M13 instrumentos · sembrar GORE/CORFO/SERCOTEC · inventar `membership.role` · commitear `.env`.
