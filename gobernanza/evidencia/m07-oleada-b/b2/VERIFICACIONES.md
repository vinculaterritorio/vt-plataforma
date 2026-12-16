# Verificaciones Oleada B · B2

| Comando | Resultado |
|---|---|
| Migraciones | 0129–0132 (0128 libre para D13) · 118 selladas |
| `pnpm gate` (previo tip) | EXIT 0 · ver `GATE.log` |
| `pnpm e2e e2e/m07-oleada-b.spec.ts` | **2/2 passed** · `E2E-m07.log` |
| Choque D13 | Ninguno: D13 = `0128_el_participante_lee_el_proyecto.sql` |

## Criterios B2

| Criterio | Evidencia |
|---|---|
| Inscribe + consentimiento | e2e test 2 |
| Postula universidad; empresa 403 | e2e test 2 (`/api/v1/.../applications`) |
| Selecciona → asigna → seguimiento → cierra | e2e test 2 |
| Cable 0111 / md5 en 0132 | migración 0132 + SQL |
