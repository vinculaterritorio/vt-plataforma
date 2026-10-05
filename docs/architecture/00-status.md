# 00 — Estado de la documentación de arquitectura

**Fecha:** 23-09-2026; **cifras de base de datos y migraciones vueltas a medir el 05-10-2026** (`main` en `93d44b0`, 71 migraciones, catálogo de `vt_dev`; #336). Lo demás conserva su fecha. · **Base consultada:** `vt_dev` local (PostgreSQL 18.6), reconstruida ese día con `scripts/migrar.mjs --aplicar` y la semilla de desarrollo. Producción (`vt`) **no** se consultó.

## ESTADO DOCUMENTAL: `REVIEWABLE`

Lo decide la puerta, no este texto: `pnpm docs:check` → 0 fallos duros, 0 avisos. No llega a `VERIFIED_AS_IS` por dos bloqueos que **no son de documentación**, ambos del contrato:

1. ~~168 rutas de producción fuera de `openapi.yaml`~~ — resuelto por #71: 0 fuera del contrato (medido el 01-10-2026; DD-004).
2. ~~1 operación del contrato sin implementación (DD-004)~~ — el 05-10-2026 el inventario da 211 operaciones en el contrato, 211 implementadas y 0 documentadas sin implementar (`summary.api.documented_not_implemented`).

## INVENTARIO — denominadores

Cada cifra sale de `generated/summary.json` (`pnpm docs:inventario`). «Explicado» = aparece en un documento curado; «inventariado» = aparece en un archivo generado.

| Área | Descubierto | Inventariado | Explicado a mano | Sin resolver | Drift |
|---|---|---|---|---|---|
| API — rutas | 212 (211 en producción) | 212 | 36 (flujos y hallazgos) | 0 sin persistencia resuelta (207 trazadas a tablas, 4 verificadas sin tablas) · 0 abiertas sin justificar | 0 duplicadas (1 retirada en #209); 0 fuera de OpenAPI y 0 en OpenAPI sin implementar (05-10; eran 168 y 1 el 23-09) |
| API — políticas | 42 en uso (42 en el catálogo del guard) | 42 | 42 (matriz en 08) | 0 | `organization.create` retirada con el alta duplicada de `organizations.controller.ts` (#257); `internship.view` que escribe (NEEDS_DECISION) |
| BD — tablas | 73 | 73 (fichas en ATLAS) | 73 (MER 05/06, RLS 07) | 1 sin uso HTTP ni lector: `internship_requirement` (UNKNOWN si se usa) | 0 |
| BD — FK | 159 (155 el 23-09) | 159 (aristas con cardinalidad deducida) | por clúster en MER | 0 | — |
| BD — vistas / funciones / triggers / índices / CHECK | 3 / 24 / 13 / 210 / 210 (el 23-09: 3 / 15 / 13 / 210 / 205) | todos | los relevantes para seguridad | 0 | 1 CHECK duplicado |
| RLS | 73 tablas clasificadas | 73 | 22 sin RLS, una a una (26 el 23-09) | 7 de 14 consultas a `membership` sin filtro visible en la sentencia (UNKNOWN) | — |
| Auth | 12 transiciones login → petición | — | 12 con archivo:línea | 0 | un proveedor (no dos); dos implementaciones sobre `vt_session` |
| Front | 33 páginas, 2 layouts, 181 llamadas distintas | todas | 33 | 0 llamadas a rutas inexistentes; alcance por página aproximado (estático) | proxy duplicado (rewrite + route handler) |
| Dominio | 17 entidades | — | 17, cada una con tabla, rutas y página | 0 | — |
| Integraciones | 2 en código (Google OIDC, Gemini) + 2 plataformas de despliegue | — | 4 | proveedor de IA en producción: UNKNOWN | — |
| Asincronía | 0 cron / colas / workers / webhooks | — | N/A con evidencia | — | — |
| Migraciones | 71 archivos (58 el 23-09) | 71 | evolución resumida en 04 | 1 con SQL dinámico (0036) | 71/71 recibos en `vt_dev` |
| Diagramas | 40 (27 curados + 13 generados) | — | — | 0 inválidos (`mermaid.parse`), 0 con más de 12 nodos, 0 sin PREGUNTA o FUENTE | — |

Funciones y triggers suben de 13/11 a 15/13 respecto del primer inventario: son los dos de `0064_audit_membership_triggers.sql`, aplicada al reconstruir `vt_dev`. Eso es historia del 23-09: `0071` retiró esos dos triggers; los 13 de hoy incluyen dos nuevos de `challenge` (`0081`, `0082`), y las funciones son 24 por las de apoyo a las políticas de `0075`–`0083`.

## MATRIZ DE FUENTES DE VERDAD

| Área | Fuente | Descubierto | Verificado | Sin resolver |
|---|---|---|---|---|
| Base de datos | catálogo de `vt_dev` + `db/migrations/` | 73 tablas, 159 FK, 84 políticas, 51 tablas con RLS FORCE (05-10) | VERIFIED_DB (local) · prod: no | estado de `vt` |
| API | decoradores Nest + `app.module.ts` | 211 rutas | VERIFIED_CODE; VERIFIED_TEST parcial (abajo) | runtime del resto |
| Autorización | `policy.guard.ts` + `politicas-cableadas.test.ts` + RLS + CHECK | 42 políticas en uso | VERIFIED_CODE + VERIFIED_DB + VERIFIED_TEST (guarda de rutas duplicadas) | DD-013 |
| Autenticación | `auth.controller.ts`, `packages/auth`, middleware | 12 transiciones | VERIFIED_CODE | runtime con Google real |
| Dominio | servicios + DDL | 17 entidades | VERIFIED_CODE + VERIFIED_DB | — |
| Front | `apps/web/src/app`, `services/` | 33 páginas | VERIFIED_CODE; alcance INFERRED_STATIC | qué proxy atiende en producción |
| Contrato | `specs/001-vs01/contracts/openapi.yaml` | 211 operaciones, 211 implementadas (05-10; el 01-10 eran 212 con una sin implementar, #287) | comparación método+ruta | esquemas no comparados |
| Infraestructura | `docker-compose.yml`, `vercel.json` | 3 contenedores locales | VERIFIED_CODE | producción |

## DOCUMENTOS

| Documento | Estado |
|---|---|
| `README.md`, `00`–`11`, `DOC-DRIFT.md`, `clusters.json` | curados, contrastados con el inventario el 23-09; cifras de base de datos de `00`, `02`, `03`, `04`, `06`, `07` y `08` contrastadas otra vez el 05-10 (#336) |
| `generated/` (11 archivos) | generados; no editar |
| `scripts/inventario-arquitectura.mjs`, `scripts/inventario-catalogo.sql`, `scripts/check-docs-arquitectura.mjs` | generador y puerta (`pnpm docs:inventario`, `pnpm docs:check`) |
| `data/modelo-logico.md` | marcado STALE (banner), no reescrito |
| `spec.md` | rutas obsoletas registradas (DD-017), sin corregir |

## DRIFT

22 filas en [DOC-DRIFT.md](DOC-DRIFT.md): 15 RESUELTO, 5 ABIERTO (2 informativas), 2 NEEDS_DECISION.

## UNKNOWN

- Estado de la base de producción `vt` (tablas, políticas, recibos).
- Qué proveedor de IA corre en producción.
- Si `/api/v1/*` lo atiende en producción el rewrite o el route handler.
- 7 de 14 consultas a `membership` sin filtro visible en la misma sentencia.
- Si `internship_requirement` se usa.
- Esquemas de cuerpo del contrato frente a los DTO reales.

## VALIDACIÓN ESTÁTICA (ejecutada)

| Comprobación | Resultado |
|---|---|
| `pnpm docs:inventario` | 211 rutas, 73 tablas, 0 tablas sin clúster, 0 rutas duplicadas, 0 resoluciones ambiguas que toquen tablas |
| `pnpm docs:check` | `REVIEWABLE`: 0 fallos, 0 avisos |
| `mermaid.parse` sobre los 40 diagramas (mermaid 11 + jsdom, fuera del repo) | 40 válidos; la prueba negativa rechaza 2 de 2 diagramas rotos |
| Reproducción de migraciones frente al catálogo | 73 = 73 tablas; 0 objetos esperados ausentes; 0 objetos sin migración |

## VALIDACIÓN EN RUNTIME (ejecutada el 23-09 sobre `vt_dev`)

| Prueba | Resultado |
|---|---|
| `vitest run src/platform-admin.test.ts` | 7/7 (antes de #209: el caso 7 fallaba con 403) |
| `vitest run src/politicas-cableadas.test.ts` | verde, incluida la guarda «ningún método+ruta registrado dos veces» |
| `pnpm e2e cuenta-y-seguridad modulo-a-gd1a m11-conocimiento` | 25/25 en dos corridas seguidas sobre la misma base (#168) |
| `vitest run src/admin-memberships.test.ts`, `openapi-contract-smoke.test.ts` | **rojo**: no se pueden re-ejecutar sobre una base ya usada; el caso (4) de membresías falla también en la primera corrida. Causa no confirmada (anotado en #168) |

`pnpm gate` completo no se corrió.

## HUECOS DE COBERTURA

- Explicación curada de rutas: 36 de 211 (el resto sólo en el inventario generado).
- Contraste de esquemas OpenAPI ↔ DTO: no hecho.
- Grafo de llamadas: estático, profundidad ≤ 5; no ve SQL armado fuera del código TypeScript ni llamadas dinámicas.
- PII por nombre de columna (heurística), no por contenido.

## TRABAJO SIGUIENTE (en orden)

1. Correr el inventario contra `vt`: `VT_INV_PSQL="…/vt -At" pnpm docs:inventario` (cierra DD-002).
2. `pnpm gate` completo.
3. Re-ejecutabilidad de `admin-memberships.test.ts` y `openapi-contract-smoke.test.ts` sobre una base usada.
4. Prueba de aislamiento dedicada para `membership` y `membership_pendiente` (dato de organización sin RLS).
5. Decisiones del dueño: DD-013, DD-022.
6. Ampliar el contrato OpenAPI (#71).
