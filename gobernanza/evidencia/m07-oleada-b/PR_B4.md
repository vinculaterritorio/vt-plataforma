# M07 Oleada B · B4 — borrador de informe con IA (D23)

**Rama:** `cursor/m07-oleada-b4-ia-borrador-6511`  
**Base:** `cursor/m07-oleada-b3-informes-6511` (apilada)

## Orden de merge

Tras **#473**, **D13 (0128)**, **B1–B3** en `main`, entonces B4 (**0135**).

## Qué entrega

- Agente **AI-06** habilitado (HITL-2) para borrador de informe de práctica.
- `POST /internships/assignments/{id}/reports/actions/draft-with-ai`: propone texto por sección desde checkpoints + plantilla vigente.
- Nunca pone nota ni firma; marca `ai_assisted` y exige `human_reviewed` antes de firmar.
- Contexto al modelo **sin nombres** de personas ni organizaciones.
- Mock en suites (`AI_PROVIDER=mock` + `VT_ARNES_DE_PRUEBAS`); sin secretos en el repo.
- UI: botón «Borrador con IA» en asignaciones en curso (pestaña existente).

## Tabla de verificaciones

| Comando | Resultado |
|---|---|
| Migración **0135** aplicada | recibo en `schema_migration` |
| HTTP `practicas-ia-b4-http.test.ts` | **3/3 passed** (mock + sin nombres + 503; medido en punta B5 `eed03bc3`) |
| `pnpm docs:check` | **api_fuera_de_openapi=0** |
| OpenAPI | path `draft-with-ai` + aviso HITL |
| e2e navegador + capturas | **2/2 passed** · capturas `b4-*` (medido `eb5e6795`) |
| `pnpm gate` (punta B5) | pendiente de esta vuelta |

## Criterios B4 (D23)

| Criterio | Estado |
|---|---|
| Sólo borrador por sección | CUMPLE |
| Nunca nota ni firma desde IA | CUMPLE (HTTP: finalGrade/signedAt null) |
| Revisión humana obligatoria antes de firmar | CUMPLE (409 sin revisar → 200 tras PATCH) |
| Sin identidades en el prompt | CUMPLE (`sinIdentidades` + `ultimoContextoAlModeloEnPrueba`) |
| Sin proveedor / kill switch → 503 | CUMPLE (`VT_AI_PROVIDER_UNAVAILABLE`) |
| Mock en tests; puerto/adaptador/registro existentes | CUMPLE |

## Notas

- `VT_AI_PROVIDER_UNAVAILABLE` mapea a **503** en el filtro global.
- `VT_ARNES_DE_PRUEBAS=true` en vitest evita que un shell con `NODE_ENV=development` bloquee el mock.
- No force-push. No merge a main desde este agente.
- Puente colaborativo → B5.
