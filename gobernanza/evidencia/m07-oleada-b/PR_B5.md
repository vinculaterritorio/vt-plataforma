# M07 Oleada B · B5 — puente colaborativo (D24)

**Rama:** `cursor/m07-oleada-b5-puente-6511`  
**Base:** `cursor/m07-oleada-b4-ia-borrador-6511` (apilada)

## Orden de merge

Tras **#473**, **D13 (0128)**, **B1–B4** en `main`, entonces B5 (**0136**).

## Qué entrega

- **D24-a:** universidad invitada ancla **tesis** o **memorias** a un desafío con invitación vigente (`vt_puede_anclar_oportunidad_a_desafio` + alcance `invitacion` en el servicio; LEARN-040: sin SECURITY DEFINER).
- **D24-b:** `POST /internships/actions/propose-collaborative-project` reutiliza `project` + `project_organization` (sin tabla nueva).
- UI: anclas incluyen desafíos invitados; ficha de desafío permite crear si `access=invitation`; bloque «Proponer proyecto colaborativo» en Oportunidades.
- Migración **0136** (función INVOKER); sin tablas nuevas.

## Tabla de verificaciones

| Comando | Resultado |
|---|---|
| Suite SQL `m07-puente-invitada-aislamiento.sql` | **4 PASA, 0 FALLA** |
| HTTP `practicas-puente-b5-http.test.ts` | **3/3 passed** (D24-a/b + matriz D25; medido en punta B5 `eed03bc3`) |
| `pnpm docs:check` | **api_fuera_de_openapi=0** (medir al empujar) |
| e2e navegador + capturas + recorrido ampliado | **2/2 passed** · capturas `b5-*` + ciclo 01–14 (medido `eb5e6795`) |
| `pnpm gate` (punta B5) | pendiente de esta vuelta |

## Criterios B5

| Criterio | Estado |
|---|---|
| Invitada ancla tesis / memoria → 201 | CUMPLE (HTTP) |
| Invitada ancla práctica → 400 | CUMPLE (HTTP) |
| Org ajena / sin ancla → 400 | CUMPLE (HTTP) |
| Predicado sin alcance → false (API debe fijarlo) | CUMPLE (SQL) |
| Proyecto colaborativo + contraparte | CUMPLE (HTTP 201); sin contraparte / consigo misma → 400 |
| D25 matriz roles (plantillas/estudiantes/ST/empresa) | CUMPLE (HTTP) |

## Notas

- No force-push. No merge a main desde este agente.
- D25 (matriz de roles) cubierta en HTTP de esta punta; B5 no añade menús.
