# Tabla de verificaciones — B1

| Criterio | Resultado | Evidencia |
|---|---|---|
| Universidad crea/edita/archiva carreras; empresa 403 | CUMPLE | HTTP 201 + 403 |
| Cupos en rango; ajenos ven rango publicado; 0 en borrador | CUMPLE | HTTP |
| Empresa dirige a carreras; univ. filtra por programId | CUMPLE | HTTP |
| Cambiar carreras de publicada → 409 | CUMPLE | HTTP |
| FK cruzada supply/program ajeno → 23503 | CUMPLE | SQL |
| RLS FORCE en tablas nuevas | CUMPLE | 0128/0129 |
| UI pestañas en `/internships`, sin menú nuevo | CUMPLE | InternshipsList |
| Cable 0111 / internship_application intacto | CUMPLE | sin cambios en 0111 ni columnas de application |
| Autor commits desplegable | CUMPLE | vinculaterritorio@gmail.com |

## Comandos

```
node scripts/migrar.mjs --aplicar   # 0128, 0129
psql … -f db/tests/m07-oferta-universitaria-aislamiento.sql
cd apps/api && pnpm exec vitest run src/practicas-oferta-b1-http.test.ts
# → 4/4
```

## NO MEDIDO en este PR

- `pnpm gate` completo (se corre al cerrar; reportar en el PR).
- e2e Playwright del ciclo B1 en navegador (stack web+api completo); HTTP+SQL cubren los criterios de aceptación; e2e se amplía con B2.
