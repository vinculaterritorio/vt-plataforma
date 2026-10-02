---
id: LEARN-051
date: 2026-10-01
task: "Integración del asistente de estructuración (AI-01): comprobar el adaptador y el catálogo efectivos"
component: "apps/api/src/modules/ai/gemini.adapter.ts, apps/api/src/tools/smoke-asistente.cli.ts, docker-compose.yml"
type: LESSON
memory: falla
title: "Un smoke de IA que no pasa por el adaptador ni usa su reloj da verde con el producto caído"
status: ACTIVE
confidence: HIGH
tags:
  - ia
  - gemini
  - smoke
  - falso-verde
  - latencia
  - entorno
symptoms:
  - "structure-with-ai responde 503 VT_AI_PROVIDER_UNAVAILABLE con el proveedor sano"
  - "no se pudo contactar al proveedor: TimeoutError a los 20 s"
  - "el smoke de Gemini pasa y la asistencia en el producto no llega"
  - "totalTokens triplica la suma de entrada y salida (tokens de razonamiento)"
  - "withIdentityContext is not a function dentro de vt_api"
  - "duplicate key vt_session_identity_context_unique al acuñar sesión en la base vt"
aliases:
  - "thinkingBudget"
  - "GEMINI_THINKING_BUDGET"
  - "pnpm smoke:ia"
  - "smoke-gemini-live"
references:
  - "file:apps/api/src/modules/ai/gemini.adapter.ts"
  - "file:apps/api/src/modules/ai/ai.registry.ts"
  - "file:apps/api/src/tools/smoke-asistente.cli.ts"
  - "file:gobernanza/evidencia/asistente-en-vivo-20261001/recibo.json"
  - "issue:#290"
supersedes: []
relations:
  related_to:
    - LEARN-019
    - LEARN-042
    - LEARN-050
---

# Un smoke de IA que no pasa por el adaptador ni usa su reloj da verde con el producto caído

## Observation

El 30-09-2026 se dio por resuelta la integración de Gemini con
`scripts/smoke-gemini-live.mjs`: HTTP 200 y cuatro sugerencias. Ese guion hacía
su propio `fetch`, con otra instrucción de sistema, un reloj de 40 s y, ante un
503, cambiaba de modelo por su cuenta. No ejecutaba `AsistenteGemini` ni
`obtenerAsistentePara`, ni leía la fila viva de `ai_agent`.

Al recorrer el camino del producto (catálogo → registro → adaptador) con el
mismo modelo, la primera llamada cayó por `TimeoutError` a los 20 s, que es el
reloj real (`AI_TIMEOUT_MS`). Con 90 s de margen: 65,9 s, un 503 a los 49 s y
10 s. La causa estaba en `usageMetadata`: 407 tokens de entrada y ~260 de salida
contra ~1.830 en total. La diferencia es razonamiento del modelo, que el
adaptador no acotaba.

Además el entorno local medía otra cosa: la imagen `vt_api` llevaba
`packages/auth` del 24-09 con `apps/api/src` montado en vivo, y su base `vt`
tenía 2 recibos de migración contra 66 de `vt_dev`. El preflight daba LISTO.

## Evidence

- validation: `pnpm smoke:ia` antes del arreglo → `NO DISPONIBLE tras 20004 ms … TimeoutError`.
- validation: sonda de `thinkingConfig` con texto sintético → sin configurar 19,2 s y 695 tokens de razonamiento; `thinkingBudget: 0` 5,4 s; `thinkingLevel: "minimal"` 2,0 s.
- validation: `pnpm smoke:ia` después, reloj de 20 s → 5 de 5 entre 2,4 y 3,7 s, 726–781 tokens.
- validation: `POST /needs/:id/actions/structure-with-ai` sobre `vt_dev` → 200 en 4,4 s; 4 filas en `ai_suggestion`, `AiAssistanceRequested` con `agentCode: AI-01` y fila en `ai_interaction`.
- validation: `ai.test.ts` 34/34, con el caso del presupuesto por defecto, declarado y `null`.

## Lesson

Un smoke acredita sólo el camino que recorre. Si reimplementa la llamada, lo que
prueba es que la clave funciona; el adaptador, su instrucción, su esquema, su
reloj y el catálogo quedan sin medir. Y un margen de tiempo o un modelo de
repuesto que el producto no tiene convierten una caída real en un verde.

En los modelos con razonamiento, el tiempo y la cuota se van en tokens que no
aparecen en la salida: hay que mirar `totalTokens` contra entrada más salida.

## Rule

- El humo de la IA es `pnpm smoke:ia`: mismo catálogo, mismo registro, mismo
  adaptador y mismo reloj que el producto, sin modelo alternativo, y falla si
  resuelve el mock. Texto sintético siempre (nivel gratuito, P-27).
- Una tarea de extracción con clases cerradas va con `thinkingBudget: 0`. Quien
  lo suba (`GEMINI_THINKING_BUDGET`) mide antes que la llamada cabe en
  `AI_TIMEOUT_MS`.
- Antes de medir por HTTP en local: comprobar que la base del API tiene los
  mismos recibos que `db/migrations/` y reconstruir la imagen si cambió
  `packages/` (`docker compose up -d --build api`). El preflight aún no lo ve (#290).

## Confidence Justification

HIGH: antes y después medidos con la misma herramienta y el mismo reloj, cinco
corridas seguidas, más la ruta HTTP con sus tres escrituras comprobadas en base.

## Invalidation Criteria

- Cambia el modelo o el proveedor: los tiempos y el efecto de `thinkingBudget`
  hay que volver a medirlos (un modelo puede rechazar el campo).
- La calidad de las sugerencias empeora de forma medible con el razonamiento
  apagado: entonces el presupuesto se sube y se ajusta el reloj, con medición.
- #290 se cierra: la tercera regla pasa a ser trabajo del preflight.
