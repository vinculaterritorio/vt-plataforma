# spec.md — VinculaTerritorio (entrada)

Documento de **qué** se construye. Máximo operativo. Detalle: `specs/001-vs01/`. Cómo trabajar: `CLAUDE.md`. Carpetas: `MAPA.md`.

**Producto:** SaaS B2B multi-tenant de vinculación universidad–territorio (Ñuble/Biobío). Matching con humano en el circuito e indicadores de impacto — **no en VS-01**.

**Slice vigente: VS-01** — identidad, contexto, Need en borrador, IA HITL, conversión a Challenge, auditoría. Fuera: matching, M10, admisibilidad, publicar, SSO institucional.

## Actores (VS-01)

| Perfil | Qué hace aquí |
|---|---|
| Gestor institucional / empresa | Registra necesidad, estructura con IA, convierte a desafío draft |
| Secretaría Técnica | Mismo recorte + pestaña Admin (contenido TBD — UI-09/P-05) |
| Multi-membresía | Cambia contexto; revocada visible y no seleccionable |

## Slices

> **La columna «Estado construcción» describe lo DEFINIDO, no lo medido.**
> El estado verificado ejecutando está en `gobernanza/historico/2026-09/ESTADO_MEDIDO_2026-09-05.md`:
> 225 pruebas, 223 en verde, y **8 de los 13 módulos sin una línea de código**.
> Las tablas anteriores declaraban «act-as ✅ verificado» y «227 tests pass»
> apoyándose en una suite con ocho archivos excluidos.

| ID | Spec | Estado construcción |
|---|---|---|
| [S-001](specs/001-vs01/spec.md#s-001--autenticación-y-sesión) Autenticación | Definida | CODE-05 (Auth0); demo mock |
| [S-002](specs/001-vs01/spec.md#s-002--identidad-canónica-y-vinculación) Identidad | Definida | DDL 0001 |
| [S-003](specs/001-vs01/spec.md#s-003--contexto-activo) Contexto | Definida | Demo + servicios |
| [S-004](specs/001-vs01/spec.md#s-004--inicio--mi-trabajo) Mi trabajo | Definida | Visual `32-mi-trabajo.html`; vt-web CODE-04 |
| [S-005](specs/001-vs01/spec.md#s-005--necesidad-en-borrador) Need draft | Definida | `need.service` 7/7; visual `33-necesidad-ia.html` |
| [S-006](specs/001-vs01/spec.md#s-006--asistencia-ia-de-estructuración-ai-01) IA HITL | Definida | Mock demo; visual 33 |
| [S-007](specs/001-vs01/spec.md#s-007--conversión-needchallenge) Conversión | Definida | Transacción + 409 |
| [S-008](specs/001-vs01/spec.md#s-008--historial-y-auditoría) Auditoría | Definida | solo-IDs en `detail` |
| [S-009](specs/001-vs01/spec.md#s-009--aislamiento-multi-tenant-transversal) Tenant | Definida | RLS 0003; CI pendiente P-11 |

Historias: VT-US-0001..0010 (no reinventar). OpenAPI: `specs/001-vs01/contracts/openapi.yaml`.

## Dato (VS-01)

8 entidades DDL: person · vt_identity · authentication_identity · organization · membership · need · challenge · audit_event. ERD: `data/modelo-logico.md`. Físico: `vinculaterritorio-repo/db/migrations/`.

Brechas P0/P1: B-01 ecosystem · B-02 territorio · B-03 unit (P0, no VS-01) · B-06 concurrencia.

## Métricas

`data/metricas.md` — PROPUESTA hasta P-03. 8 calculables en VS-01. Cero tablero M10. Cero comparación interinstitucional sin P-16.

## Visual

Tokens: `vinculaterritorio-repo/packages/ui/src/styles/tokens.css` (39/39 AA).
Referencia de **producto** (no el prototipo C1): `specs/001-vs01-ui/design/30-shell.html` … `33-necesidad-ia.html`.
C1 en `definicion/` es histórico. HTML de átomos `01..10` = sistema, no pantallas.

## Trazabilidad

`S-###` → `VT-*` (ANX-01) → VT-US/ES/TST → commit. IDs VT inmutables.

## Vacíos vigentes (dueño)

| ID | Qué | Bloquea |
|---|---|---|
| P-03 | Firma métricas / dueño BI | Tableros |
| P-04 | Ley 21.719 | Go-live |
| P-05 | Visibilidad ST | No pintar «Compartible con ST» |
| P-11/P-12 | GitHub Team / CI | Merge con RLS |
| P-14 | ¿Aplanar monorepo? | CI paths |
| P-16 | small-N | Q-R4 |
| P-20 | Ratificar Lucide | Iconos en Tanda 1 (default de trabajo: sí) |
| ADR-068 | NestJS vs Fastify | CODE-03 (asunción NestJS) |

Código: `vinculaterritorio-repo/`. ADR: `docs/adr/`.
