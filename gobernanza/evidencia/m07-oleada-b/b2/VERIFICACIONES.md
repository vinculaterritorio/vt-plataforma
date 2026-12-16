# Tabla de verificaciones — B2

| Criterio | Resultado | Evidencia |
|---|---|---|
| Universidad inscribe con consentimiento y postula → 201 | CUMPLE | `practicas-postulacion-b2-http` 4/4 |
| Sin consentimiento / retirada → 409 | CUMPLE | mismo |
| Inscripción de otra univ. → 404 (RLS) | CUMPLE | SQL aislamiento |
| Empresa postula → 403 | CUMPLE | HTTP B2 + practicas-http |
| `applicantPersonId` → 400 | CUMPLE | HTTP B2 + practicas-postulante |
| Empresa no ve nombre antes de seleccionar (I-30) | CUMPLE | practicas-postulante RF-009 |
| RLS FORCE + aislamiento | CUMPLE | `m07-estudiantes-postulacion-aislamiento.sql` 8/8 |
| Cable 0111: sin columnas nuevas en application; un disparador; md5 actualizado en 0132 | CUMPLE | migración 0132 + SQL (8) |
| UI pestaña Estudiantes + postular en `/internships` | CUMPLE | InternshipsList |
| Autor commits | CUMPLE | vinculaterritorio@gmail.com |

## Comandos

```
node scripts/migrar.mjs --aplicar   # 0131, 0132
psql … -f db/tests/m07-estudiantes-postulacion-aislamiento.sql   # 8/8
cd apps/api && pnpm exec vitest run \
  src/practicas-postulacion-b2-http.test.ts \
  src/practicas-http.test.ts \
  src/practicas-postulante-http.test.ts \
  src/modules/internships/internship.service.test.ts
# → verdes (B2 HTTP 4/4; practicas 13; postulante 4; servicio unitario)
```

## NO MEDIDO en este PR

- `pnpm gate` completo (reportar al cerrar la oleada).
- e2e Playwright del ciclo completo en navegador (stack e2e 3100/3101); el ciclo HTTP+SQL acredita postulación sin siembra SQL de application.
