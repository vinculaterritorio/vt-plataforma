# /loop Session — #127 Web Logic Implementation

## Objetivo
Completar lógica API en 5 pantallas web (OAuth, fetches, integración).

## Pantallas (orden):
1. Login → OAuth PKCE redirect
2. Needs → API GET /needs + filtering
3. Need Detail → AiPanel + PATCH /needs/{id}
4. Conversion → API POST /challenges
5. Tests → Playwright e2e (25+ casos)

## Ciclo L4 por pantalla
- OBSERVE: Estado actual (skeleton + qué falta)
- RETRIEVE: Lecciones API (#LEARN-*)
- PLAN: Props, API calls, error handling
- EXECUTE: Implementar + test
- VERIFY: Manual + a11y
- LEARN: Deuda o patrón descubierto
- COMMIT: main (L4 #127-logic)

## Próximo paso
Pantalla 1: Login (OAuth PKCE redirect handler)
