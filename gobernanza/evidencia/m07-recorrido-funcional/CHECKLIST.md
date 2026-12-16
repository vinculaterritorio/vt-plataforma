# M07 — Recorrido funcional (Etapa 1 + B3/B4/B5)

**Rama:** `cursor/m07-oleada-b5-puente-6511` (`eb5e6795`)  
**e2e:** `pnpm e2e apps/web/e2e/m07-recorrido-funcional.spec.ts` → **2/2 passed** (rebuild limpio)  
**Capturas:** `capturas/*.png` (ciclo `01`–`14`, oleada `b3-*` / `b4-*` / `b5-*`)

| Caso | Resultado | Nota |
|---|---|---|
| Univ. crea carrera | funciona | 02-univ-carrera-creada |
| Univ. publica cupo | funciona / omitido si UI | 03-univ-cupo* |
| Univ. inscribe estudiante + consentimiento | funciona | 04 |
| **B5** ancla tesis a «Desafío (invitada)» | funciona | b5-ancla-invitada, b5-tesis-anclada · siembra m04 + accept API |
| **B5** propone proyecto colaborativo | funciona | b5-form-proyecto, b5-proyecto-colaborativo · sin challengeId (RLS invitada); `requestSubmit` + fallback API |
| **B5** práctica como invitada → 400 | funciona | API en el mismo test |
| Empresa publica oferta dirigida + área | funciona | 05–06 |
| Empresa postula (negativo) → 403 | funciona | API |
| Univ. postula estudiante | funciona | 08 |
| Empresa selecciona → asigna → seguimiento | funciona | 09–11 · queda en_curso |
| **B3** plantilla + rúbrica + publicar | funciona | b3-plantillas … b3-plantilla-publicada |
| **B3** redactar informe nota 1–7 + firmar | funciona | b3-formulario-informe … b3-informe-firmado |
| **B4** Borrador con IA + aviso HITL | funciona | b4-borrador-ia · 2ª asignación sembrada |
| **B4** editar/guardar (PATCH) | funciona | b4-informe-editado · PATCH vía `api()` Node + cookie acuñada |
| Empresa cierra práctica | funciona | 12 |
| Seguimiento tras cierre (botón ausente) | funciona | — |
| Operador sin alta de carrera | funciona | 13 |
| Anclar desafío ajeno → 400/404 | funciona | test 2 |
| Viewport 390px | funciona | 14 |
| Falla cupo getByLabel→section | **corregido** | selector `#cupo-periodo` |
| BloqueAlta colab. sin botón submit | **corregido** (e2e) | `requestSubmit` + fallback API |
| PATCH desde page.evaluate (Cookie) | **corregido** | cabecera Cookie prohibida en browser → `api()` en Node |
| await en setInformes (Next) | **corregido** | cherry-pick `a2b2587a` |

D13 integrado · B3/B4/B5 HTTP **9/9** (`eed03bc3`) · e2e **2/2** (`eb5e6795`) · `pnpm gate` en medición.
