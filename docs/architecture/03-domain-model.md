# 03 — Modelo de dominio (entidad ≠ tabla ≠ DTO ≠ modelo de UI)

## PREGUNTA

¿Cuáles son las entidades de negocio que el sistema maneja hoy, y cómo se relacionan a grandes rasgos?

## CÓMO LEERLO

Doce entidades principales, arriba lo que no depende de nada. Cada arista está sostenida por al menos una FK real (la cardinalidad fina está en los MER de [05](05-clusters-core.md) y [06](06-clusters-domain.md)). Todas las entidades de este documento tienen tabla, rutas que las escriben y al menos una página que las alcanza: no hay entidades «futuras» aquí.

## LEYENDA

núcleo · dominio · `1:N` uno a muchos · `N:M` muchos a muchos · `0..1` FK nulable

## DIAGRAMA

```mermaid
flowchart TB
  PER["Persona / identidad<br/>tipo: núcleo"]:::nucleo
  ORG["Organización<br/>tipo: núcleo"]:::nucleo
  MEM["Membresía<br/>tipo: núcleo"]:::nucleo
  NEC["Necesidad<br/>tipo: dominio"]:::dominio
  DES["Desafío<br/>tipo: dominio"]:::dominio
  CAP["Capacidad<br/>tipo: dominio"]:::dominio
  PRO["Proyecto<br/>tipo: dominio"]:::dominio
  CON["Convenio<br/>tipo: dominio"]:::dominio
  FIN["Postulación a fondos<br/>tipo: dominio"]:::dominio
  FOR["Oferta de formación<br/>tipo: dominio"]:::dominio
  PRA["Práctica / tesis<br/>tipo: dominio"]:::dominio
  CONO["Activo de conocimiento<br/>tipo: dominio"]:::dominio

  PER -->|"1:N"| MEM
  ORG -->|"1:N"| MEM
  ORG -->|"1:N"| NEC
  NEC -->|"0..1 : N"| DES
  DES -->|"N:M vía candidato"| CAP
  DES -->|"0..1 : N"| PRO
  PRO -->|"N:M"| CON
  PRO -->|"0..1 : N"| FIN
  ORG -->|"1:N"| FOR
  ORG -->|"1:N"| PRA
  ORG -->|"1:N"| CONO

  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
```

**FUENTE:** `generated/fk-inventory.json` (cada arista es al menos una FK) · `generated/traceability.json`

## ENTIDADES (evidencia por fila)

W/R = rutas que escriben / leen la tabla principal (grafo estático, `generated/traceability.json`).

| Entidad | Propósito | Tabla principal (otras) | Ciclo (CHECK) | Dueño / tenant | W / R | Página que la alcanza |
|---|---|---|---|---|---|---|
| Persona | ser humano real | `person` | activa / desactivada | plataforma (sin tenant) | 3 / 42 | casi todas (directorio) |
| Identidad | sujeto dentro de la plataforma | `vt_identity` (`authentication_identity`) | — | plataforma | 1 / 37 | todas (sesión) |
| Organización | tenant | `organization` (`organization_cobertura`, `unit`) | kind: universidad · empresa · estado · operador | plataforma | 5 / 46 | `/organizations`, `/admin/organizations` |
| Membresía | rol de una identidad en una organización | `membership` (`membership_pendiente`, `membership_substitution`) | active · suspended · revoked | organización (sin RLS, ver 07) | 8 / 20 | `/memberships`, `/admin/memberships` |
| Necesidad | problema que registra una empresa | `need` (`ai_suggestion`, `field_origin`) | draft · structured · converted · archived | organización, RLS | 4 / 11 | `/needs`, `/needs/[id]`, `/mi-trabajo` |
| Desafío | problema formulado para buscar solución | `challenge` (`challenge_taxonomy`) | draft · submitted · admissible · published · closed | organización, RLS | 8 / 15 | `/challenges`, `/challenges/[id]` |
| Capacidad | competencia que ofrece una organización | `capability` (`capability_taxonomy`) | visibilidad institucional · ecosistema | organización, RLS | 3 / 7 | `/capabilities` |
| Candidato (matching) | capacidad propuesta para un desafío | `match_candidate` (`collaboration_invitation`) | propuesto · en_shortlist · descartado | organización, RLS | 3 / 2 | `/challenges/[id]` |
| Proyecto | ejecución colaborativa | `project` (+5 tablas) | 8 estados, de revision a evaluacion | organización, RLS | 11 / 15 | `/projects`, `/projects/[id]` |
| Convenio | acuerdo formal entre organizaciones | `agreement` (+2 puentes) | borrador · vigente · terminado | organización, RLS | 3 / 14 | `/agreements` |
| Reunión | encuentro con actas y acuerdos | `meeting` (+3 tablas) | acuerdos: abierto · cumplido · incumplido · cancelado | organización, RLS | 1 / 8 | `/projects/[id]` |
| Postulación a fondos | presentación a una convocatoria | `funding_application` (+ catálogo común de 3 tablas, precalificación) | preparacion · presentada · cerrada | organización, RLS; catálogo sin tenant | 3 / 9 | `/funding`, `/projects/[id]` |
| Oferta y brecha de formación | capacitación y necesidades de capacitación | `training_offer`, `training_gap` (+4) | oferta: borrador · vigente · cerrada | organización, RLS | 2 / 4 · 3 / 4 | `/training` |
| Práctica / tesis | oportunidad, postulación, asignación, seguimiento | `internship_opportunity`, `internship_application` (+3) | postulada · seleccionada · descartada · retirada | organización, RLS | 2 / 7 · 3 / 4 | `/internships` |
| Activo de conocimiento | informe, metodología, lección | `knowledge_asset` (`knowledge_lesson`) | borrador · publicado · retirado | organización, RLS | 4 / 4 | `/knowledge` |
| Indicador | definición común y medición por organización | `indicator_definition`, `indicator_measurement` | definición: propuesta · firmada · retirada | definición común; medición por organización | 1 / 5 · 1 / 3 | `/indicators` |
| Evento de auditoría | hecho de negocio registrado | `audit_event` | append-only | organización, RLS | 93 / 4 | historial en fichas |

## ENTIDAD ≠ TABLA ≠ DTO ≠ MODELO DE UI (caso medido: necesidad)

| Nivel | Qué contiene | Evidencia |
|---|---|---|
| Entidad de dominio | «necesidad de una empresa, con texto original conservado y ciclo draft → converted» | `modules/needs/need.service.ts` |
| Tabla `need` | 14 columnas (05-10-2026, `93d44b0`; este documento decía 13: faltaba `commune_cut`, que la auditoría #298 ya contó el 03-10), incluidas `organization_id`, `created_by`, `version`, `commune_cut` y `busqueda` (tsvector) | `generated/db-inventory.json` |
| DTO `Need` | 10 campos: **no** expone `organization_id`, `created_by` ni `busqueda`; renombra a camelCase | `packages/contracts/src/api-types.ts:11-24` |
| DTO de entrada `NeedDraftInput` | sólo `title`, `description`, `territory`, `expectedVersion`; la organización nunca viaja del cliente | `api-types.ts:26-32` |
| Listado (`GET /needs`) | devuelve menos que la ficha: `originalText` sólo al abrir una necesidad | `controllers/needs.controller.ts:224-235` (comentario del handler) |
| Modelo de UI | pantalla `/needs/[id]` compone necesidad + auditoría + documentos + sugerencias | `apps/web/src/app/(protected)/needs/[id]/page.tsx` (imports) |

Otras separaciones que conviene no confundir:

| No es lo mismo | que | Por qué |
|---|---|---|
| Membresía vigente | vista `active_membership` | la vista es una proyección por `status` y fechas |
| Administrador de plataforma | rol de membresía | es una fila en `platform_admin`, no un valor de `membership.role` |
| Usuario de la UI | `authentication_identity` | una identidad puede tener varias credenciales externas |

## FUENTE

`generated/traceability.json` · `generated/db-inventory.json` · `packages/contracts/src/api-types.ts` · MER en [05](05-clusters-core.md) y [06](06-clusters-domain.md)
