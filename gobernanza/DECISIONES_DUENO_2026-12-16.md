# Decisiones del dueño — 16-12-2026 (asiento de equivalencia D1↔D14)

## D1 del plan «M07 evolución prod» — Modo de conexión

La tarjeta D1 del plan pide elegir B/C/D/E (A fuera). **No se inventa una firma nueva hoy.**

**Equivalencia ya firmada:** en `gobernanza/propuestas/PROPUESTA_M07_OLEADA_B_2026-12-15.md` el dueño firmó **D14 = opción A** (la universidad postula a nombre de su estudiante con inscripción y consentimiento). Eso es el **Modo B** de la tarjeta D1 de este plan.

| Pieza plan D1 | Estado |
|---|---|
| A — Estudiante postula | Fuera de fase (pilar + D14 descarta rol estudiante) |
| B — Universidad registra | **Cerrado por D14 (15-12-2026)** |
| C / D / E | No son la firma de Issue 1; E ya construida en Oleada B en `main` como oferta |

### Consecuencias para la corrida

1. Issue 0 (#475): brief + tarjeta publicados; cierre por equivalencia D14→B.
2. Issue 1: desplegar / verificar en prod el tip `main` que abre `apply` a universidad (`ce7f08fb`, #474 B2).
3. D7 API → Issue 2+ si queda pendiente tras el despliegue.

Issue de gobernanza: #475. Asiento LEDGER en la misma corrida.
