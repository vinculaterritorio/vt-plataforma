# F5 — Sync OpenAPI slice V1.0 (estado 2026-09-15)

## Medido

- `npx @apidevtools/swagger-cli@4 validate specs/001-vs01/contracts/openapi.yaml` → **valid**
- Paths top-level en YAML: **34** (`^  /` count)
- Issue [#71](https://github.com/vinculaterritorio/requerimientos/issues/71): ~40 de ~198 rutas Nest — **sigue OPEN**

## Slice V1.0 priorizado (contrato ya presente o parcial)

Auth/session/contexts, needs, challenges, admin organizations/memberships/platform, audit, documents, agreements (M06), indicators — cubiertos en mayor parte en el YAML actual.

## Deuda explícita (no inventar campos)

Ampliar OpenAPI hasta paridad Nest es trabajo multi-sesión. Criterio de esta fase de cierre:

1. `swagger-cli validate` verde (cumplido).
2. Smoke anónimo 401 en admin (regresión H-02; no re-medida HTTP aquí sin API up).
3. No declarar #71 cerrada hasta que un inventario automatizado (script paths Nest vs YAML) dé paridad o lista de exclusiones firmada.

## Siguiente WIP OpenAPI

Generar inventario `@(Get|Post|…)(` en `apps/api/src/**/*.controller.ts` vs keys de `openapi.yaml` paths; PR solo con paths V1 faltantes, sin schemas inventados.
