# M07 Oleada B · B2 — postulación institucional (estudiantes + apply)

**Rama:** `cursor/m07-oleada-b2-postulacion-6511`  
**Base:** `cursor/m07-oleada-b1-oferta-6511` (apilada)  
**Tip medido:** ver commit de este cuerpo  

## Orden de merge

Tras **#473**, **D13 (0128)** y **B1 (0129–0130)** en `main`, entonces B2 (0131–0132).

## Tabla de verificaciones

| Comando | Resultado | Evidencia |
|---|---|---|
| `pnpm docs:check` | REVIEWABLE · **api_fuera_de_openapi=0** · Fallos duros 0 | `b2/DOCS_CHECK.txt` |
| OpenAPI B1+B2 | paths `programs`/`supply`/`students`/`applications`/… en contrato | docs:check |
| `pnpm gate` (`TABLAS_ESPERADAS=84`) | **EXIT 1** · 1 rojo · 118 migs · 84 tablas · 59 SQL · web 160/2605 · API 221/3285 | `b2/GATE-tip.log` |
| `pnpm e2e e2e/m07-oleada-b.spec.ts` | **2/2 passed** | `b2/E2E-m07.log` |

## Rojos del gate

| Rojo | Causa | ¿En main? |
|---|---|---|
| `autor que despliega` | Mismos 4 commits `cursoragent@cursor.com` de Oleada A (#473), heredados vía B1 | **No** en `origin/main`. **Sí** en rama #473. `contraste-main/` |

## Criterios B2

| Criterio | Estado |
|---|---|
| Inscribe + consentimiento | CUMPLE (e2e) |
| Postula univ.; empresa 403 | CUMPLE (e2e) |
| OpenAPI students/enrollmentId | CUMPLE (docs:check=0) |

## Notas

- Migraciones **0131–0132**; **0128** reservada a D13.
- No force-push. No merge a main desde este agente.
