---
name: verificar-datos
description: Verifica calidad, privacidad small-N, aislamiento entre tenants y reproducibilidad de los KPI del M10 real de VinculaTerritorio. Usar tras cambios en analytics, migraciones, METRICAS.yml, data/metricas.md o el M10 (indicators-m10.controller.ts), o cuando se pida «verificar datos».
---

# verificar-datos

Criterios V-01…V-11 en `criterios.yml`. Inventario del M10 real (qué número sale de dónde y con qué métrica) en `m10-inventario.json`. Diagnóstico de origen: `docs/datos/DIAGNOSTICO_MADUREZ_2026-09-28.md`.

## Pasos

1. **Preflight.** PostgreSQL responde en :55432 y `VD_BASE` (o `DATABASE_URL`) nombra una base con la semilla. **Declara cuál** en todo lo que informes (`vt_ci_modulos`, `vt_n2_modulos`…). Si no hay base, todo es NO MEDIDO y el código de salida es 2.
2. **Ejecutar** `pnpm verificar:datos --json`. Con `--criterios V-01,V-03` corre sólo esos. Los criterios que miran HTTP (V-05, V-06, V-09) necesitan el API local en `VD_API` (por defecto `http://127.0.0.1:3001/api/v1`) **conectado a esa misma base**. Si no lo está, salen NO MEDIDO y el motivo lo dice.
3. **Por cada criterio en rojo:**
   - Lee su detalle.
   - Clasifica la causa con `causas` de `criterios.yml`: dato, consulta, migración, prueba o infraestructura.
   - Ajusta **el código o la consulta, nunca el umbral ni la prueba**.
   - Reintenta **ese** criterio. Máximo 3 iteraciones.
4. **Tras 3 iteraciones en rojo:** detente. El reporte ya trae la propuesta de issue (`dim:datos`, `bloqueada`) con el diagnóstico. Crea la issue sólo con autorización del dueño.
5. **Reporte:** se escribe solo en `reportes/<fecha>-<sha>.md`. El LEDGER recibe una entrada por BLOQUE cerrado, no por corrida.
6. **VERDE sólo si V-01…V-11 están verdes.** NO MEDIDO nunca cuenta como verde.

## Entorno

| Variable | Qué es | Por defecto |
|---|---|---|
| `VD_BASE` | Base que se mide | De `DATABASE_URL`; si no, error: **no se adivina** |
| `PSQL_BIN` | Cómo invocar `psql` | Contenedor `vt_postgres` y, si no está, `psql` del PATH contra :55432. En macOS el `psql` de Homebrew atiende :5432 y es otra base |
| `VD_API` | API local | `http://127.0.0.1:3001/api/v1` |
| `VD_PLANTILLA` | Base que clonan las pruebas de V-11 | `VD_BASE`. Si el API está conectado a `VD_BASE`, pon otra: PostgreSQL no clona una base con conexiones abiertas |
| `VD_ORGANIZACION` | Organización de la sesión local | La que tiene más necesidades |
| `VD_METRICAS` | Ruta de METRICAS.yml | `docs/datos/METRICAS.yml` |

**Sesión local.** Para medir el API se escribe una fila en `vt_session`, igual que `registerFixture` de las pruebas. Sólo se hace si el API es local y `NODE_ENV` no es `production`, y se borra al terminar. **Nunca contra producción.**

## Qué mide cada uno hoy (28-09-2026)

| Criterio | Hoy | Se desbloquea con |
|---|---|---|
| V-01 contratos SQL | 5 contratos sobre el OLTP | D1-4 añade los de `analytics` |
| V-02 completitud de `fact_necesidad` | NO MEDIDO | D1-1 |
| V-03 CUT inválidos | Medido | — |
| V-04 fuga en `analytics` | NO MEDIDO | D1-1 |
| V-05 small-N | Medido contra el API | P-16 decidida (k = 5, #245); se pone verde con #265 |
| V-06 KPI reproducidos | NO MEDIDO | D1-3 (METRICAS.yml); P-03 decidida (#244) |
| V-07 cobertura del diccionario | Medido contra `data/metricas.md` + `indicator_definition` | D1-3 |
| V-08 frescura | NO MEDIDO en local | D1-1 si hay vistas materializadas |
| V-09 latencia P95 | Medido contra el API | — |
| V-10 análisis D2 | NO MEDIDO | D2 |
| V-11 mutación | Medido: cada control mutado debe tumbar la suite | — |

**No está cableada en `pnpm verify` ni en `pnpm gate`.** Hoy saldría roja por construcción, y D1 exige la puerta verde: cablearla ahora crearía un interbloqueo. Cómo cablearla por trinquete: `docs/datos/ISSUES_PROPUESTAS.md` → D1-4.

## Pruebas

```bash
VD_BASE=vt_ci_modulos node --test --test-concurrency=1 ".claude/skills/verificar-datos/pruebas/*.test.ts"
```

Cada control se prueba por los dos lados: verde sobre la semilla limpia y rojo con el defecto sembrado en un clon de usar y tirar. V-11 lo comprueba mutando cada control.

## Prohibido

- Tocar los umbrales de `criterios.yml`.
- Valores escritos a mano en endpoints o consultas.
- Pruebas que pasan diga lo que diga el código.
- Editar migraciones selladas o `definicion/`.
- Inventar IDs VT-* o el valor de k.
- Firmar definiciones.
- Enviar datos a proveedores de IA externos (P-27).
- Secretos o PII en reportes, lecciones, LEDGER o mensajes de commit.
