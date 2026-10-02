# Issues propuestas — Datos · Nivel 2

**Origen:** `gobernanza/PROMPT_DATOS_NIVEL2.md` v2 y `docs/datos/DIAGNOSTICO_MADUREZ_2026-09-28.md` (D0).
**Estado:** redactadas, **no creadas**. Se crean con `gh` sólo cuando el dueño lo autorice. Etiqueta común: `dim:datos`. Project «Datos · Nivel 2» si el plan de GitHub lo permite.
**Regla de orden:** WIP=1. **Ninguna D1 empieza con la puerta roja.** El 28-09, `pnpm gate` sobre `main` da 8 fallos y el M10 falso sigue versionado (D0 §0).

---

## Condición previa a todo el bloque

| Previa | Quién | Estado 28-09 |
|---|---|---|
| Retirar el M10 falso (controlador, componente, E2E, `0066`, `0067`) y `POST /organizations` | Dueño (decisión) + agente (ejecución) | Pendiente. Es la mitad de los 6 rojos que quedan en `fix/puerta-verde-2026-09-27` |
| `pnpm gate` verde en `main` | — | Rojo, 8 |
| Revocar la clave de Gemini | Dueño, en GCP | `NO MEDIDO` |

---

## D1 · Cimientos del nivel 2

### D1-1 · Capa analítica `analytics`

- **Rama:** `datos/d1-1-capa-analitica` · **Etiquetas:** `dim:datos`
- **Entregable:**
  - Esquema `analytics` con `fact_necesidad`, `fact_desafio`, `fact_evento_ciclo`, `dim_territorio` (CUT, comuna, región), `dim_organizacion`, `dim_tiempo` y `dim_tenant`. **Sin `dim_persona`.**
  - Migración nueva, con el siguiente número libre: 0071 si ya entró la 0070 de la rama de la puerta. **No se rellena el hueco 0068** (D0 §9.7).
  - ADR que elige entre (i) vistas con `security_invoker = true` y (ii) vistas materializadas tras un rol sin login.
- **Propuesta para el ADR (decide el dueño):** **(i), por ahora.** Con el volumen medido (D0 §7), materializar no compra nada. Además, con (ii) haría falta un proceso de refresco que no tiene dónde correr: no hay CI ni cron, y crearlos es decisión del dueño. Con (i), la frescura es inmediata y la RLS de las tablas base, que llevan FORCE, se aplica sola. El precio es que no cumple VT-INT-BI-001 en su letra: las vistas siguen leyendo el OLTP. Esa tensión se declara en el ADR, y se pasa a (ii) cuando el volumen lo pida.
- **Obligatorio en el mismo commit, por el hallazgo H-D0-9:** hoy los tres controles de RLS sólo miran `public`. Hay que extenderlos a `analytics`:
  - `contar_tablas` en `scripts/verificacion-autoritativa.sh:332-333`.
  - `huella_rls` en la misma puerta (`:351`) y `db/huella-rls.txt`.
  - `apps/api/src/roles-adr043.test.ts:68-83`.
  - Y, si la opción es (i), una comprobación de que toda vista de `analytics` lleva `security_invoker=true` en `reloptions`.
- **Criterio de aceptación:**
  1. La migración está sellada: su línea en `SELLOS.txt` sale del SHA del índice, **sin `--sellar`**.
  2. `db/tests/analytics-cross-tenant.sql`: como tenant A buscando filas de B en cada objeto de `analytics` → 0 filas, con control negativo (con el contexto de B, sí las ve).
  3. Nuevo conteo esperado en «esquema completo», inventario de organización clasificado y `db/huella-rls.txt` regenerado con su motivo.
  4. `pnpm gate` sigue verde.
- **Depende de:** puerta verde. **Bloquea:** D1-3 (fórmulas SQL sobre `analytics`), V-02, V-04.

### D1-2 · Ciclo de vida

- **Rama:** `datos/d1-2-ciclo-de-vida`
- **Primero, medir** (D0 §1.2–1.3, y Q-10 y Q-11 de `consultas-produccion.sql`). Hoy:
  - El ciclo del desafío se reconstruye desde `audit_event` con `detail {from,to}`.
  - `submitted` no tiene columna; rechazar y cerrar comparten `closed_at`.
  - La necesidad no tiene `structured` ni `archived` **en código**.
- **Entregable:**
  - `analytics.fact_evento_ciclo` derivada de `audit_event`.
  - Si falta algún evento, lo escribe **el servicio**, dentro de `withTenantContext` y con el actor real.
  - **Ningún trigger que escriba en una tabla con FORCE RLS** (lección 0064 → 0070).
- **No decide:** si existen las transiciones `structured` y `archived` de la necesidad. Eso es de producto, y sin ellas la «tasa de abandono» no se puede calcular.
- **Criterio de aceptación:**
  1. Una prueba HTTP por cada transición del spec, incluidos los flujos entre contextos: administración de plataforma, invitaciones y sustitución.
  2. Q-11 da `con_evento ≥ marcas` en todas las filas.
- **Depende de:** D1-1.

### D1-3 · Diccionario legible por máquina

- **Rama:** `datos/d1-3-metricas-yml`
- **Entregable:** `docs/datos/METRICAS.yml`, **comprobado contra** `data/metricas.md` y los `code` de `indicator_definition`. Por métrica: id, nombre, fórmula SQL sobre `analytics`, grano, filtros, dueño (`TBD P-03`) y umbral small-N (`TBD P-16`). También el inventario de endpoints y widgets del M10 real, que hoy vive en `.claude/skills/verificar-datos/m10-inventario.json`.
- **Bloqueo de contenido, no de forma:** hoy el diccionario y el código divergen en M-05 (cohorte o periodo), M-08 (conteo o porcentaje) y M-12 (qué magnitud). El YAML no elige por el dueño: el check saldrá **rojo** mientras P-03 no decida, y ese rojo es correcto.
- **Criterio de aceptación:**
  1. El check falla si un endpoint o widget del M10 real no tiene métrica.
  2. También falla si YAML, Markdown y base divergen.
  3. **No se firma nada:** firmar es un acto de `platform_admin`.
  4. M-14 y M-15 siguen `[VACÍO]`.
- **Depende de:** D1-1 y P-03.

### D1-4 · Contratos de calidad, y cablear la skill en la puerta

- **Rama:** `datos/d1-4-contratos`
- **Entregable:** SQL de completitud, unicidad, validez de CUT, integridad referencial y frescura, en `.claude/skills/verificar-datos/scripts/sql/`. La skill ya trae los contratos que se pueden medir sobre el OLTP (V-01, V-03); D1-4 añade los de `analytics`.
- **Por qué la skill NO se cableó ya en `verify`/`gate`:** hoy saldría roja por construcción. V-02, V-04 y V-06 dependen de D1-1 y D1-3, y V-05 de P-16. Cablearla roja en la puerta crea un **interbloqueo**: D1 exige la puerta verde (E-1), y la puerta no se pone verde sin D1.
- **Propuesta:** un **trinquete** al estilo de la puerta. El paso corre `pnpm verificar:datos --criterios <lista>` con la lista de criterios que ya tienen su precondición, y cada bloque que cierra añade los suyos en el mismo commit: D1-1 añade V-02 y V-04; D1-3, V-06 y V-07; D1-5, V-05. La lista sólo crece.
- **Criterio de aceptación:**
  1. Paso nuevo en `scripts/verify.sh` y en `scripts/verificacion-autoritativa.sh`.
  2. Sin base, `NO MEDIDO`, que cuenta como fallo, igual que «tests · api».
  3. Las pruebas de la skill (`.claude/skills/verificar-datos/pruebas/`) entran en «pruebas de los guiones».
- **Depende de:** puerta verde.

### D1-5 · Privacidad small-N

- **Rama:** `datos/d1-5-small-n`
- **Entregable:** una función `analytics.suprimir(n, k)` que devuelve NULL si `k IS NULL` o si `n < k`. `k` llega como **parámetro** desde `umbralSmallN(process.env)`, la fuente única que ya existe en `apps/api/src/modules/indicators/indicator.service.ts:224-230`. **Nunca se inventa.**
- **Alcance:** toda salida agregada por territorio u organización.
- **A decidir antes (P-16):** si `/network.byRegion` entra. Cuenta organizaciones, personas jurídicas del directorio público, por región y sin umbral (H-D0-3). Por la letra de `data/privacidad.md` §3, sí entra.
- **Criterio de aceptación:**
  1. Con k nulo, **0 celdas entre instituciones publicadas**.
  2. Con k fijado en la prueba, 0 celdas con n < k.
  3. Mutación: quitar la llamada a `suprimir` pone la prueba en rojo.
- **Depende de:** D1-1 y P-16.

---

## D2 · Preguntas con inferencia

**Ninguna empieza hasta que Q-14 de `consultas-produccion.sql` muestre el n mínimo** (D0 §7). Sobre la semilla, sólo una prueba de humo del método, rotulada «SEMILLA — sin valor inferencial». **Nunca se generan datos para rellenar.** Si se usa Python, hace falta el OK del dueño, y el código vive en `analisis/<id>/` con dependencias fijadas. Puerta P-27: sólo modelos locales.

| # | Pregunta | Método | n mínimo (D0 §7) | Depende de | Salida |
|---|---|---|---|---|---|
| **D2-1** | ¿Cuánto tarda una necesidad en convertirse, y de qué depende? | Kaplan-Meier con censura, log-rank, Cox si alcanza | 66 conversiones (HR = 2); 150–300 para Cox por región | M-06 firmada (P-03), D1-1, D1-2 | Curvas con IC 95 % y razones de riesgo |
| **D2-2** | ¿Dónde hay brechas territoriales? | Tasa por comuna frente a población (INE/CASEN), unida por CUT; bayes empírico | ≈ 12 eventos por comuna para CV ≤ 0,30 | **#217 (VT-06)**, licencia de INE/CASEN, D1-5 | Mapa con `CoropletaRegiones` y small-N |
| **D2-3** | ¿Qué tipos de necesidad existen? | TF-IDF + regresión logística contra la taxonomía | 20–50 etiquetas por clase | **Poblar `capability_taxonomy`**: hoy 0 términos y sin semilla | Discrepancias entre taxonomía y texto |
| **D2-4** | ¿Se pueden sugerir organizaciones para un desafío? | Recomendador de contenido evaluado offline, **comparado con `match_candidate`** y con el azar | ≥ 20 desafíos con vinculación conocida | «Vinculación» firmada (D0 §1.1), D1-2 | precision@5 y recall@5 |

---

## Hallazgos de D0 (fuera del nivel 2, propuestos como issues sueltas)

| ID | Hallazgo | Evidencia | Propuesta | ¿Decide el dueño? |
|---|---|---|---|---|
| H-D0-1 | `GET /indicators/snapshot` publica `M-06 = 0` cuando no hay pares | `apps/api/src/modules/analytics/snapshot.service.ts:190` | `numerador: null` con `nCelda: 0`, como ya hace `agregar()` («una lista vacía NO es cero») | No |
| H-D0-2 | La comparación entre organizaciones sólo ve la propia | `apps/api/src/indicadores-m10-http.test.ts:597-653` | Decidir quién compara y con qué agregación | **Sí** (junto a P-16) |
| H-D0-3 | `/network.byRegion` publica celdas territoriales entre instituciones sin k | `apps/api/src/modules/network/network.service.ts:95-105` | Aplicar D1-5 o declarar la excepción en `data/privacidad.md` §3 | **Sí** (P-16) |
| H-D0-4 | `indicator.record` no comprueba rol: cualquier miembro registra mediciones | `apps/api/src/guards/policy.guard.ts:97-98` | Matriz de roles para `indicator.record` | **Sí** |
| H-D0-5 | `series`, `comparison` y `sign` no tienen pantalla, pero la puerta los da por alcanzados | `scripts/check-rutas-huerfanas.mjs:149-150`; `getSeries`/`getComparison` sólo en el mock de `IndicatorCatalog.test.tsx` | Declararlos en `SIN_PANTALLA` con motivo, o darles pantalla | No |
| H-D0-6 | Ninguna de las rutas de `IndicatorsM10Controller` ni `/network` está en OpenAPI | `specs/001-vs01/contracts/openapi.yaml:586` | Parte de #71 | No |
| H-D0-7 | `AgreementRecorded`/`AgreementClosed` (reunión) comparten prefijo con los eventos de convenio | `subject_type = 'meeting'` en `vt_ci` | Documentarlo en `METRICAS.yml` (D1-3); renombrar es otra decisión | No |
| H-D0-8 | La base local `vt` registra 2 de 62 migraciones | `schema_migration` en `vt` | Parte de #69 | No |
| H-D0-9 | Un esquema fuera de `public` escapa a los tres controles de RLS | D0 §3 | Entra en D1-1 | No |
| H-D0-10 | El diccionario (`data/metricas.md`) está atrasado respecto del esquema: M-07, M-08 y M-12 ya se pueden calcular | D0 §2.2 | Actualizar el registro al firmar (P-03) | **Sí** (P-03) |
