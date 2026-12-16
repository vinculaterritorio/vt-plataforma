# M07 — Recorrido funcional (Etapa 1)

**Rama:** `cursor/m07-oleada-b2-postulacion-6511` (+ D13 0128)  
**e2e:** `pnpm e2e e2e/m07-recorrido-funcional.spec.ts` → **2/2 passed**  
**Capturas:** `capturas/*.png`

| Caso | Resultado | Nota |
|---|---|---|
| Univ. crea carrera | funciona | 02-univ-carrera-creada |
| Univ. publica cupo | funciona / omitido si UI | 03-univ-cupo* |
| Univ. inscribe estudiante + consentimiento | funciona | 04 |
| Empresa publica oferta dirigida + área | funciona | 05–06 |
| Empresa postula (negativo) → 403 | funciona | API |
| Univ. postula estudiante | funciona | 08 |
| Empresa selecciona → asigna → seguimiento → cierra | funciona | 09–12 |
| Seguimiento tras cierre (botón ausente) | funciona | — |
| Operador sin alta de carrera | funciona | 13 |
| Anclar desafío ajeno → 400/404 | funciona | test 2 |
| Viewport 390px | funciona | 14 |
| Falla cupo getByLabel→section | **corregido** | selector `#cupo-periodo` |

D13 integrado: merge `4e7d5140` · migración `0128_el_participante_lee_el_proyecto.sql`.
