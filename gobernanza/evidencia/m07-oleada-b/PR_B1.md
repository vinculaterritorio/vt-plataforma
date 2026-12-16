# M07 Oleada B · B1 — oferta universitaria (carreras, cupos, oportunidades dirigidas)

**Rama:** `cursor/m07-oleada-b1-oferta-6511` → `main`  
**Tip:** `5d0425c6` (incluye la *rama* de Oleada A por merge local; **#473 aún NO está en `main`**)  
**Comparación:** https://github.com/vinculaterritorio/vt-plataforma/compare/main...cursor/m07-oleada-b1-oferta-6511

## Orden de merge (obligatorio)

1. **PR #473 (Oleada A)** → `main`
2. **`cursor/m07-d13-rls-participante`** (migración **0128**) → `main`
3. **Esta B1** → `main` (migraciones **0129–0130**)

B1 trae un merge *preventivo* de la rama de Oleada A para anticipar conflictos; **eso no sustituye** mergear #473 ni D13 antes. No mergear B1 sobre un `main` que aún no tenga #473 + 0128.

## Qué cierra

Universidad declara carreras y cupos (rango min–max); empresa dirige oportunidades a carreras con área de host; OpenAPI de `programs`/`supply`/áreas; UI en `/internships` sin menú nuevo. Migraciones **0129–0130**.

## Tabla de verificaciones

| Comando | Resultado | Evidencia |
|---|---|---|
| `pnpm docs:check` (api_fuera_de_openapi=0) | OK · rutas B1 en contrato | `gobernanza/evidencia/m07-oleada-b/b1/DOCS_CHECK.txt` |
| `swagger-cli validate …/openapi.yaml` | OK · is valid | `b1/SWAGGER_CLI.txt` |
| `pnpm gate` (PSQL_BIN=`psql -h 127.0.0.1 -p 55432`, PGPORT_APP=55432, TABLAS=83) | **EXIT 0 · Todo pasa** · 116 migraciones en B1 tip previo; tip final `228cb7d0` | `b1/GATE.log` |
| `CI=1 pnpm e2e -- apps/web/e2e/m07-oleada-b.spec.ts` | **1 passed** (12.4s) · univ. carrera+cupo; empresa oportunidad+área+publicar; univ. filtra | `b1/E2E.log` |
| Suite SQL `m07-oferta-universitaria-aislamiento.sql` | 6 PASA / 0 FALLA | dentro de `GATE.log` |
| HTTP `practicas-oferta-b1-http.test.ts` | verdes (cobertura + 404/409) | dentro de `GATE.log` / suite API |

## Criterios de aceptación

| Criterio | Resultado |
|---|---|
| Universidad crea/edita/archiva carreras; empresa 403 | CUMPLE |
| Cupos en rango; ajenos ven rango publicado; 0 en borrador | CUMPLE |
| Empresa dirige a carreras; univ. filtra por `programId` | CUMPLE |
| Cambiar carreras de publicada → 409 | CUMPLE |
| FK cruzada / RLS FORCE 0129–0130 | CUMPLE |
| UI pestañas en `/internships` | CUMPLE |
| Cable 0111 intacto | CUMPLE |

## Notas

- Contraste de rojos ajenos: en `main` la puerta no incluye 0129/0130; los verdes de B1 son de esta fase.
- No se abre PR desde el agente: pegar este cuerpo en el compare.
- **No merge / no despliegue / no producción** en este encargo.
