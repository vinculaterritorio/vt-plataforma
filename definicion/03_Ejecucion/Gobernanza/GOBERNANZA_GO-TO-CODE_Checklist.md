# GO-TO-CODE Checklist — VS-01

**Fuente:** PAQUETE COORDINADO DE ARRANQUE.docx §VII · Architecture Baseline V1.0 · ANX-11 Security & Quality Gates
**Regla:** VS-01 no entra a programación funcional hasta que los cuatro gates estén en verde. No hay documento intermedio adicional: falta ejecutar, no definir.
**Actualización:** 2026-08-25 (A4: Org `dv-cl` constituida y endurecida, techo 🟡 hasta tener correo corporativo · A7 reclasificada como prerrequisito de A4/A5/A6: dos dominios existen, inscritos a nombre de persona natural y sin DNS) · 2026-08-24 (A8: aplicabilidad confirmada, ley chilena, pendientes L-05/L-06) · 2026-08-17 (Día 1) — mantenido por Dirección/Tech Lead en cada sync.

Estados: 🔴 Pendiente · 🟡 En curso · 🟢 Cumplido

## A. Gate de Gobernanza

| # | Condición | Estado | Owner | Evidencia |
|---|-----------|--------|-------|-----------|
| A1 | DMR V1.0 Baseline aprobado | 🟢 | Sponsor/PO | [Detalle](#a1--dmr-v10-baseline-aprobado) |
| A2 | Architecture Baseline V1.0 aprobada | 🟢 | Arquitectura | [Detalle](#a2--architecture-baseline-v10-aprobada) |
| A3 | Scope Freeze activo | 🟢 | Sponsor/PO | [Detalle](#a3--scope-freeze-activo) |
| A4 | Digital Ventures controla GitHub Organization | 🔴 | Sponsor/Legal | [Detalle](#a4--digital-ventures-controla-github-organization) |
| A5 | Digital Ventures controla GCP Org/Projects/Billing | 🔴 | Sponsor/Legal | [Detalle](#a5--digital-ventures-controla-gcp-orgprojectsbilling) |
| A6 | Digital Ventures controla Auth0 y cuentas IA (OpenAI/Vertex) | 🔴 | Sponsor/Legal | [Detalle](#a6--digital-ventures-controla-auth0-y-cuentas-ia-openaivertex) |
| A7 | Dominios bajo control DV | 🔴 | Sponsor/Legal | [Detalle](#a7--dominios-bajo-control-dv) |
| A8 | Contratos IP/confidencialidad de terceros | 🔴 | Sponsor/Legal | [Detalle](#a8--contratos-ipconfidencialidad-de-terceros) |
| A9 | Tech Lead humano designado formalmente | 🔴 | Sponsor | [Detalle](#a9--tech-lead-humano-designado-formalmente) |
| A10 | Presupuesto GCP/Auth0/IA aprobado | 🔴 | Sponsor | [Detalle](#a10--presupuesto-gcpauth0ia-aprobado) |

## B. Gate C1-A — Core UX Ready

| # | Condición | Estado | Owner | Evidencia |
|---|-----------|--------|-------|-----------|
| B1 | WF-01 a WF-10 definidos | 🟢 | C1 | [Detalle](#b1--wf-01-a-wf-10-definidos) |
| B2 | Prototipo navegable | 🟢 | C1 | [Detalle](#b2--prototipo-navegable) |
| B3 | Design System inicial (21 componentes, 8 estados c/u) | 🟢 | C1 | [Detalle](#b3--design-system-inicial-21-componentes-8-estados-cu) |
| B4 | Selector de contexto coherente con IAM | 🟡 | C1 + IAM | [Detalle](#b4--selector-de-contexto-coherente-con-iam) |
| B5 | Sin funcionalidades fuera del DMR | 🟢 | C1 + Product | [Detalle](#b5--sin-funcionalidades-fuera-del-dmr) |
| B6 | Revisión UX/Security/Accessibility sin bloqueos | 🔴 | Security + A11y | [Detalle](#b6--revisión-uxsecurityaccessibility-sin-bloqueos) |

## C. Gate D1-A — Core Backlog Ready

| # | Condición | Estado | Owner | Evidencia |
|---|-----------|--------|-------|-----------|
| C1 | Epics/Features VS-01 definidos | 🟢 | Product | [Detalle](#c1--epicsfeatures-vs-01-definidos) |
| C2 | User Stories definidas (VT-US-0001..0010) | 🟢 | Product | [Detalle](#c2--user-stories-definidas-vt-us-00010010) |
| C3 | Engineering Stories definidas (VT-ES-0001..0026) | 🟢 | Tech Lead | [Detalle](#c3--engineering-stories-definidas-vt-es-00010026) |
| C4 | Test Map definido (VT-TST-VS01-001..015) | 🟢 | QA | [Detalle](#c4--test-map-definido-vt-tst-vs01-001015) |
| C5 | Stories con Requirement/Verification ID vinculados | 🟢 | Requirements Lead | [Detalle](#c5--stories-con-requirementverification-id-vinculados) |
| C6 | Backlog cargado en GitHub Projects | 🔴 | Product | [Detalle](#c6--backlog-cargado-en-github-projects) |
| C7 | Estimación del equipo | 🔴 | Tech Lead + equipo | [Detalle](#c7--estimación-del-equipo) |
| C8 | Refinement final con Tech Lead; sin decisiones funcionales pendientes para VS-01 | 🔴 | Tech Lead + Product | [Detalle](#c8--refinement-final-con-tech-lead-sin-decisiones-funcionales-pendientes-para-vs-01) |

## D. Gate E1-A — Technical Foundation Ready

| # | Condición | Estado | Owner | Evidencia |
|---|-----------|--------|-------|-----------|
| D1 | Plan de Sprint 0 definido (WP01–WP18) | 🟢 | Tech Lead | [Detalle](#d1--plan-de-sprint-0-definido-wp01wp18) |
| D2 | Repositorio + gobierno Git (branch protection, CODEOWNERS, ADR) | 🟡 | Tech Lead | [Detalle](#d2--repositorio--gobierno-git-branch-protection-codeowners-adr) |
| D3 | Monorepo operativo (pnpm/Turborepo, estructura §V.WP03) | 🟡 | Ingeniería | [Detalle](#d3--monorepo-operativo-pnpmturborepo-estructura-vwp03) |
| D4 | GCP Dev/Staging vía OpenTofu | 🟡 | DevSecOps | [Detalle](#d4--gcp-devstaging-vía-opentofu) |
| D5 | CI/CD (PR checks + deploy staging) con WIF/OIDC, sin claves JSON | 🟡 | DevSecOps | [Detalle](#d5--cicd-pr-checks--deploy-staging-con-wifoidc-sin-claves-json) |
| D6 | vt-web / vt-api / vt-worker desplegados en staging | 🔴 | Ingeniería | [Detalle](#d6--vt-web--vt-api--vt-worker-desplegados-en-staging) |
| D7 | Auth0 integrado; login funcional; cookies seguras | 🔴 | IAM + Ingeniería | [Detalle](#d7--auth0-integrado-login-funcional-cookies-seguras) |
| D8 | PostgreSQL + migrations + roles (vt_migrator / vt_app_runtime) | 🟡 | Data + Ingeniería | [Detalle](#d8--postgresql--migrations--roles-vtmigrator--vtappruntime) |
| D9 | RLS activa para Need/Challenge; rol runtime sin bypass | 🟡 | Security + Data | [Detalle](#d9--rls-activa-para-needchallenge-rol-runtime-sin-bypass) |
| D10 | Audit + observabilidad (logs estructurados, correlation IDs, dashboard, alertas) | 🔴 | DevSecOps | [Detalle](#d10--audit--observabilidad-logs-estructurados-correlation-ids-dashboard-alertas) |
| D11 | Cross-tenant test aprobado: usuario de Org A no lee objeto privado de Org B conociendo su ID | 🟡 | QA + Security | [Detalle](#d11--cross-tenant-test-aprobado-usuario-de-org-a-no-lee-objeto-privado-de-org-b-conociendo-su-id) |
| D12 | Demo técnica: PR → CI → Artifact → Staging → Login → API autorizada → PostgreSQL → RLS → Audit → Logs | 🔴 | Tech Lead | [Detalle](#d12--demo-técnica-pr--ci--artifact--staging--login--api-autorizada--postgresql--rls--audit--logs) |

---

## Detalle de evidencia

Una entrada por condición. La tabla de cada gate es el tablero; aquí está lo que respalda cada estado.

### A. Gate de Gobernanza

#### A1 — DMR V1.0 Baseline aprobado

**Estado:** 🟢 · **Owner:** Sponsor/PO

ANX-12 Scope Freeze Certificate (hash verificado 2026-08-16)

#### A2 — Architecture Baseline V1.0 aprobada

**Estado:** 🟢 · **Owner:** Arquitectura

Architecture Baseline V1.0 — VinculaTerritorio.docx

#### A3 — Scope Freeze activo

**Estado:** 🟢 · **Owner:** Sponsor/PO

ANX-00 Resumen: freeze vigente, 0 CR, 0 excepciones

#### A4 — Digital Ventures controla GitHub Organization

**Estado:** 🔴 · **Owner:** Sponsor/Legal

Org creada; admins DV; ningún activo en cuenta personal (E1-WP01)

**2026-08-25: Organization `dv-cl` constituida** (13:53 UTC) desde la cuenta `vinculaterritorio`. Acredita G1; las demás condiciones siguen abiertas, luego A4 **no cambia de estado**. **Bloqueo principal: la Org se creó con correo `gmail.com`** (`billing_email: vinculaterritoriocl@gmail.com`), de modo que G2 (identidad institucional) y G4 (facturación DV) no se pueden acreditar — y un correo corporativo depende de que DV tenga dominio, lo que **encadena A4 con A7**. Además: plan `free` (G5 🔴, vía A10), 2FA desactivada (G6 🔴), un solo owner (G3 🔴), 0 de 7 equipos y sin repositorio. Se preserva lo esencial: **ningún activo en cuentas personales** — la Org está vacía y el esqueleto sigue siendo carpeta local sin git. Requisitos verificables G1–G8, secuencia de ejecución y registro de evidencia en `GOBERNANZA_A4_GitHub_Org_Requisitos_y_Verificacion.md`. **Hallazgo que condiciona el cierre (G5):** en repositorios privados, *branch protection*, revisión por CODEOWNERS y *status checks* obligatorios requieren plan **GitHub Team o superior** — GitHub Free para organizaciones sólo protege ramas en repositorios públicos, y abrir el repositorio contradice el freeze y A8·R5. Luego A4 no cierra sin decisión de **A10** (presupuesto), y sin plan Team la regla «suite cross-tenant en verde es condición de merge» no es técnicamente exigible

#### A5 — Digital Ventures controla GCP Org/Projects/Billing

**Estado:** 🔴 · **Owner:** Sponsor/Legal

Organización y billing bajo DV

**2026-08-25: encadenada a A7.** El *Organization resource* de GCP se crea automáticamente al asociar una cuenta de Google Workspace o Cloud Identity con un dominio verificado. **Rectificación del mismo día:** se había anotado como técnicamente imposible por falta de dominio; verificado que `digitalventures.cl` existe, la ruta está abierta — falta delegar DNS y levantar Cloud Identity o Workspace sobre él. Afecta en cadena a D4 (OpenTofu), D8 (Cloud SQL) y al despliegue de D5

#### A6 — Digital Ventures controla Auth0 y cuentas IA (OpenAI/Vertex)

**Estado:** 🔴 · **Owner:** Sponsor/Legal

Tenants/cuentas bajo DV

#### A7 — Dominios bajo control DV

**Estado:** 🔴 · **Owner:** Sponsor/Legal

Registro de dominio a nombre de DV

**2026-08-25 — A7 es prerrequisito de A4, A5 y A6; el orden correcto de arranque es A7 → A4/A5/A6, no los cuatro en paralelo.**

**Estado verificado contra el WHOIS de NIC Chile (2026-08-25).** Existen **dos dominios**, ambos creados el 2026-08-24 y vigentes hasta 2029: `vinculaterritorio.cl` (producto) y `digitalventures.cl` (identidad corporativa). **Ambos están inscritos a nombre de una persona natural**, con el campo `Registrant organisation` vacío, y **ninguno tiene servidores de nombres delegados**.

Por tanto A7 no está pendiente por ausencia de dominio sino **por titularidad**: la condición exige registro a nombre de DV. Se cierra con el **cambio de titular ante NIC Chile** a favor de Digital Ventures (RUT) para ambos dominios.

Precisión operativa: **no hace falta hosting.** A4, A5 y A6 requieren publicar registros **TXT** (verificación) y **MX** (correo), no un servidor web; basta delegar los NS desde el panel de NIC Chile, sin costo. Arquitectura de dominios recomendada, secuencia de 4 pasos y opciones de identidad corporativa en `GOBERNANZA_A4_GitHub_Org_Requisitos_y_Verificacion.md` §7 bis

#### A8 — Contratos IP/confidencialidad de terceros

**Estado:** 🔴 · **Owner:** Sponsor/Legal

**Aplicabilidad CONFIRMADA el 2026-08-24: sí participarán terceros** (DA-09), por lo que la condición no puede cerrarse por no aplicabilidad. Evidencia: cesión de IP + NDA firmados por cada tercero **antes** de su alta en la GitHub Org de DV (A4), más registro nominal de firmantes y fechas. Figura: **freelancer individual** (DA-09). Ley aplicable: **Chile** (Ley N° 17.336). Requisitos, registro de firmantes y pendientes L-01..L-06 en `GOBERNANZA_A8_Terceros_Requisitos_y_Registro.md`. **Dos pendientes condicionan la forma de la evidencia:** **L-05** — formalidad de transferencia exigible (instrumento ante notario e inscripción en el Registro de Propiedad Intelectual); si aplica inscripción, A8 no cierra con la sola firma sino con la inscripción practicada. **L-06** — la **Ley 21.719** entra en vigencia a fines de 2026, dentro del horizonte de VS-01: la cláusula de datos personales se redacta contra ese estándar, no contra la 19.628 vigente al firmar

#### A9 — Tech Lead humano designado formalmente

**Estado:** 🔴 · **Owner:** Sponsor

Nombramiento comunicado al equipo. La producción de artefactos técnicos está cubierta por el asistente de IA (acuerdo en Registro Día 0 §7), pero el baseline exige un **Tech Lead humano** (Paquete §VII.A y §X) para aprobar gates, firmar sign-off y asumir responsabilidad legal y de credenciales

#### A10 — Presupuesto GCP/Auth0/IA aprobado

**Estado:** 🔴 · **Owner:** Sponsor

Aprobación de presupuesto operativo

### B. Gate C1-A — Core UX Ready

#### B1 — WF-01 a WF-10 definidos

**Estado:** 🟢 · **Owner:** C1

Implementados y navegables en `../C1_Diseno/C1_Prototipo_VS-01/prototipo.html`, cada pantalla con sus Requirement IDs al pie

#### B2 — Prototipo navegable

**Estado:** 🟢 · **Owner:** C1

Recorrido completo VS-01 (login → contexto → necesidad → IA → desafío → historial), con modos responsive e "IA caída". **Sin Figma** por decisión DA-07

#### B3 — Design System inicial (21 componentes, 8 estados c/u)

**Estado:** 🟢 · **Owner:** C1

Los 21 componentes implementados en tokens y CSS/JS estándar, listos para `/packages/ui`. Combobox, Drawer, Toast, Modal y Skeleton se incorporaron montados sobre flujos reales del VS-01 (WF-05, WF-06, WF-08 y el chip de contexto); detalle y estados en `../C1_Diseno/C1_Prototipo_VS-01/README.md`

#### B4 — Selector de contexto coherente con IAM

**Estado:** 🟡 · **Owner:** C1 + IAM

Implementado (sólo membresías activas; revocada deshabilitada; no otorga permisos nuevos). Falta revisión formal del IAM Architect

#### B5 — Sin funcionalidades fuera del DMR

**Estado:** 🟢 · **Owner:** C1 + Product

El prototipo no presenta áreas futuras como operativas; trazabilidad por pantalla verificada contra ANX-01/ANX-02

#### B6 — Revisión UX/Security/Accessibility sin bloqueos

**Estado:** 🔴 · **Owner:** Security + A11y

Acta de revisión. Es revisión humana, no un artefacto: requiere revisores designados

### C. Gate D1-A — Core Backlog Ready

#### C1 — Epics/Features VS-01 definidos

**Estado:** 🟢 · **Owner:** Product

8 épicas y 14 features en Paquete §IV.2–3; reflejadas en `../D1_Backlog/D1_Backlog_VS-01.csv`

#### C2 — User Stories definidas (VT-US-0001..0010)

**Estado:** 🟢 · **Owner:** Product

Paquete §IV.4 + CSV con acceptance criteria

#### C3 — Engineering Stories definidas (VT-ES-0001..0026)

**Estado:** 🟢 · **Owner:** Tech Lead

Paquete §IV.5 + CSV

#### C4 — Test Map definido (VT-TST-VS01-001..015)

**Estado:** 🟢 · **Owner:** QA

Paquete §IV.6 + CSV

#### C5 — Stories con Requirement/Verification ID vinculados

**Estado:** 🟢 · **Owner:** Requirements Lead

**Verificado el 2026-08-17 contra los anexos controlados:** los 30 Requirement IDs y 30 Verification IDs existen en ANX-01, y los 51 pares coinciden con ANX-02 (RTM_Baseline). Se corrigió un desajuste en VT-ES-0025. 22 de los requisitos están en Cobertura_P0

#### C6 — Backlog cargado en GitHub Projects

**Estado:** 🔴 · **Owner:** Product

Bloqueado por A4 (GitHub Org DV). Script listo y probado en seco: `../D1_Backlog/D1_carga_github_issues.py --repo <org>/<repo> --dry-run`

#### C7 — Estimación del equipo

**Estado:** 🔴 · **Owner:** Tech Lead + equipo

Bloqueado por A9 (Tech Lead)

#### C8 — Refinement final con Tech Lead; sin decisiones funcionales pendientes para VS-01

**Estado:** 🔴 · **Owner:** Tech Lead + Product

Acta de refinamiento

### D. Gate E1-A — Technical Foundation Ready

#### D1 — Plan de Sprint 0 definido (WP01–WP18)

**Estado:** 🟢 · **Owner:** Tech Lead

Paquete §V + `../E1_Fundacion/E1_Sprint0_Plan_Convenciones.md`

#### D2 — Repositorio + gobierno Git (branch protection, CODEOWNERS, ADR)

**Estado:** 🟡 · **Owner:** Tech Lead

**Escrito y listo para push** en `~/Desktop/vinculaterritorio-repo/`: CODEOWNERS, plantilla de PR, .gitignore con reglas de secretos, 10 ADR formalizados. Falta crear el repo (bloqueado por A4)

#### D3 — Monorepo operativo (pnpm/Turborepo, estructura §V.WP03)

**Estado:** 🟡 · **Owner:** Ingeniería

Estructura completa, `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json` y regla de fronteras ADR-001 **probada en positivo y negativo**. Falta `pnpm install` en el repo real

#### D4 — GCP Dev/Staging vía OpenTofu

**Estado:** 🟡 · **Owner:** DevSecOps

`infra/envs/staging/` escrito: Cloud SQL sin IP pública, PITR para RPO ≤15 min, Secret Manager y WIF restringido al repositorio. Falta proyecto GCP (bloqueado por A5)

#### D5 — CI/CD (PR checks + deploy staging) con WIF/OIDC, sin claves JSON

**Estado:** 🟡 · **Owner:** DevSecOps

Dos workflows escritos: PR (lint→fronteras→types→unit→**cross-tenant**→secretos→audit→build) y deploy a staging por OIDC sin claves JSON. Falta ejecutarlos en el repo real

#### D6 — vt-web / vt-api / vt-worker desplegados en staging

**Estado:** 🔴 · **Owner:** Ingeniería

URLs staging + health checks

#### D7 — Auth0 integrado; login funcional; cookies seguras

**Estado:** 🔴 · **Owner:** IAM + Ingeniería

Bloqueado por A6

#### D8 — PostgreSQL + migrations + roles (vt_migrator / vt_app_runtime)

**Estado:** 🟡 · **Owner:** Data + Ingeniería

**3 migraciones aplicadas y verificadas** en PostgreSQL 14 local: identidad canónica, Need/Challenge/auditoría, y roles con separación de privilegios. Falta Cloud SQL (bloqueado por A5)

#### D9 — RLS activa para Need/Challenge; rol runtime sin bypass

**Estado:** 🟡 · **Owner:** Security + Data

**Verificado contra PostgreSQL real:** políticas con USING y WITH CHECK sobre need, challenge y audit_event; FORCE RLS; `vt_app_runtime` confirmado con `rolbypassrls=false` y sin poder desactivar RLS. Falta desplegarlo en Cloud SQL

#### D10 — Audit + observabilidad (logs estructurados, correlation IDs, dashboard, alertas)

**Estado:** 🔴 · **Owner:** DevSecOps

Dashboard básico operativo

#### D11 — Cross-tenant test aprobado: usuario de Org A no lee objeto privado de Org B conociendo su ID

**Estado:** 🟡 · **Owner:** QA + Security

**8/8 controles en verde ejecutados de verdad** (VT-TST-VS01-011..015 + denegación por defecto + ADR-043), con **control negativo**: al desactivar RLS la suite detecta la fuga, luego no son falsos positivos. Falta ejecutarla en CI sobre staging

#### D12 — Demo técnica: PR → CI → Artifact → Staging → Login → API autorizada → PostgreSQL → RLS → Audit → Logs

**Estado:** 🔴 · **Owner:** Tech Lead

Demo grabada/acta día 10

---

## Bloqueadores absolutos de liberación (nunca liberar si existe alguno)

Fuente: prompt de arranque + ANX-11 Release_Blockers + Architecture Baseline.

1. Fuga de información entre tenants.
2. Bypass de autenticación o autorización.
3. Vulnerabilidad crítica conocida (VT-SEC-VULN-001).
4. Backup que no pueda restaurarse (VT-SEC-BACK-002).
5. Recuperación fuera de RPO ≤15 min / RTO ≤4 h.
6. IA recuperando información no autorizada (VT-SEC-AI-002/003).
7. Incapacidad de completar el flujo principal (VT-REQ-E2E-001).
8. Falta de trazabilidad requisito → implementación → prueba → evidencia.
