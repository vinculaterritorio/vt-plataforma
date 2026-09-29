# PROMPT · VinculaTerritorio: de reportería a analítica confiable (nivel 2) + skill `verificar-datos`

**Versión 2 · 28-09-2026.** Reemplaza a la v1 («de reportería a ciencia de datos (nivel 2)»). La v1 se escribió sin conocer el estado medido el 27-09. Partía de un «módulo BI/M10» que resultó ser un stub con cifras escritas a mano, y proponía un diccionario de métricas que ya existe. También daba por hecho un CI que no existe, un estado «publicada» que el producto no tiene y datos suficientes para inferir. Esta versión parte de lo medido.

> **Uso:** pegar entero en Claude Code (o Cursor) en la raíz de `vinculaterritorio/vt-plataforma`.
> **Relación con V1.0:** **no** entra al alcance congelado de V1.0. Todo va en ramas `datos/*`, una issue por bloque, etiqueta `dim:datos`, y en un Project aparte «Datos · Nivel 2» si el plan de GitHub lo permite.
> **Arranque obligatorio:** lee `CLAUDE.md`, `gobernanza/SESSION_STATE.json`, `data/metricas.md`, `data/privacidad.md`, `data/modelo-logico.md`, `docs/adr/ADR-061-*`, `.claude/agents/bi.md` y `gobernanza/evidencia/AUDITORIA_AVANCE_2026-09-27.md`. WIP=1. No contestes P-01…P-30. No edites `definicion/`.

---

## 0 · Condiciones de entrada (compruébalas; si una falla, reporta y detente)

| # | Condición | Cómo se comprueba | Estado al 28-09 |
|---|---|---|---|
| E-1 | `pnpm gate` verde en `main` | En macOS: `PSQL_BIN="docker exec -i vt_postgres psql" PGPORT_APP=55432 pnpm gate`. Sin `PSQL_BIN`, el `psql` de Homebrew en :5432 captura el valor por defecto y todo sale rojo por entorno | **No.** La rama `fix/puerta-verde-2026-09-27` bajó la puerta de 8 a 6 rojos. Los 6 dependen de dos decisiones del dueño: retirar el M10 falso y retirar `POST /organizations` |
| E-2 | El M10 falso retirado | No existen `apps/api/src/controllers/metrics.controller.ts`, `apps/web/src/components/dashboard/MetricsDashboard.*`, `apps/web/e2e/metrics.spec.ts` ni las migraciones `0066_metrics_fact.sql`/`0067_metric_aggregates.sql` | **No.** Mientras existan, **no se construye nada sobre ellos ni se citan como evidencia** |
| E-3 | Clave de Gemini revocada | Acto del dueño en la consola de GCP | Pendiente. No bloquea el trabajo local, pero es parte de la puerta P-27 |
| E-4 | PostgreSQL local con semilla | Contenedor `vt_postgres` en :55432. Ojo: `docker-compose.yml` crea la base `vt` y las pruebas esperan `vt_dev`. La puerta deja `vt_ci_modulos` con las 62 migraciones más `db/seed-dev.sql` y `db/seeds/indicadores-propuestos.sql` | Disponible. **Declara en cada informe qué base usaste** |
| E-5 | Variables | En macOS no hay `.env` en la raíz: exporta `DATABASE_URL` y `DATABASE_MIGRATION_URL` en el entorno. No crees otros `.env` (regla de CLAUDE.md) | — |

Si E-1 o E-2 fallan, **no empieces D1**. D0 es de sólo lectura y puede correr igual, pero su informe debe decir en qué estado estaba la puerta.

---

## 1 · Estado de partida conocido (medido el 27–28-09; vuélvelo a medir, no lo copies)

**Esquema**
- 73 tablas de producto (75 si siguen las dos del M10 falso). En la base local, 49 con RLS y 47 con FORCE; las dos sin FORCE son las del M10 falso.
- Aislamiento: `vt_current_org()`, `withTenantContext`, rol `vt_app_runtime NOLOGIN NOBYPASSRLS`.
- 16 suites SQL de ataque en `db/tests/`, entre ellas `cross-tenant.sql` y `m10-ambito-y-firma.sql`.

**Territorio**
- `region` = 16 y `comuna` = 346, con CUT. La puerta los contrasta en el paso «catalogo territorial».
- `need.territory` es **texto con el nombre** de la comuna.
- `need.commune_cut` existe (0069) pero **ningún código la escribe**. Completar eso es VT-06 (#217, V1.0), una dependencia de este trabajo que no se hace aquí.
- `organization.comuna_cut` y `organization_cobertura` guardan domicilio y cobertura (ADR-075).

**Ciclo de vida**
- `need.status` ∈ {`draft`, `structured`, `converted`, `archived`}. **No existe «publicada»:** guardar ≠ publicar, y publicar está fuera de VS-01.
- `need` sólo tiene `created_at` y `updated_at`.
- `challenge` sí marca cada transición: `reviewed_at`, `info_requested_at`, `sent_to_matching_at`, `closed_at`. `project` tiene `created_at` y `closed_at`.
- `audit_event` registra los eventos de dominio con su actor.
- **«Vinculación» no es una tabla.** El recorrido es necesidad → desafío → matching (`match_candidate`) → proyecto → resultado → conocimiento (VT-TST-E2E-001), y hay además convenios (`agreement`). D0 decide qué se mide como vinculación, y lo decide como **propuesta**.

**El M10 real** (no confundir con el falso)
- Backend: `apps/api/src/controllers/indicators-m10.controller.ts`. Rutas: `GET /indicators/definitions`, `POST …/:code/actions/sign` (sólo `platform_admin`), `POST /indicators/measurements`, `GET …/:code/series|aggregate|comparison`. Además, `indicators.controller.ts` → `GET /indicators/snapshot`.
- Pantalla y datos: página `/indicators`; tablas `indicator_definition` e `indicator_measurement`; prueba E2E `m10-indicadores.spec.ts`.
- Semilla: 9 definiciones (M-01…M-08 y M-12), **todas `propuesta`, 0 firmadas, 0 mediciones**.
- Visualización que ya existe: `CoropletaRegiones`, `GrafoVinculos`, `CoberturaTerritorial` (página `/red`) e `IndicatorCatalog`.

**El diccionario ya existe**
- `data/metricas.md` define M-01…M-15 con fórmula, grano, ventana, fuente y estado (`CALCULABLE-VS01` o `[VACÍO]`), anclados a la Estrategia §11.24–11.28. M-14 y M-15 están vacíos a la espera de una decisión humana, y P-03 sigue abierta.
- `data/privacidad.md` §2: nada de PII en logs ni en `audit_event.detail`. §3: small-N.
- #99: `/capabilities` no publica `X-Total-Count` entre instituciones mientras no haya umbral, es decir, falla cerrado.

**Volumen**
- La semilla local tiene **2 necesidades, 0 desafíos, 0 proyectos, 5 organizaciones y 0 mediciones**. Es sintética de desarrollo.
- Producción, al 17-09: 190 eventos de auditoría y 0 sugerencias de IA. Sólo el dueño accede, por `ssh vt-pg` a la base **`vt`**. La base `railway` está vacía a propósito.

**Material NO autoritativo** (de la racha autónoma del 23-09; no lo cites como evidencia)
- `data/bi-roadmap-q4.md`
- `gobernanza/DEPLOY_BI_M10_CHECKLIST.md`
- el controlador de métricas y las tablas `metrics_fact`/`metric_aggregates`
- los cierres de issues del 23-09 entre las 23:09 y las 23:18

**CI:** no existe. `.github/workflows/` se retiró el 15-09 y todo corre en local: `pnpm verify`, `pnpm gate`, `pnpm e2e`, `pnpm vigilar`. **No crees workflows ni runners sin decisión del dueño.**

---

## 2 · Escala de madurez (criterios medibles, ajustados al producto)

| Nivel | Nombre | Se acredita cuando… |
|---|---|---|
| 0 | Datos operacionales | Existen tablas transaccionales; nadie las consulta para decidir |
| 1 | Reportería descriptiva | Conteos y sumas en pantalla; definiciones implícitas en el código |
| **2** | **Analítica confiable** | Se cumplen los seis criterios de abajo |
| 3 | Predictiva | Modelos en uso (clasificación, matching) con métrica offline, evaluación online y monitoreo de deriva |
| 4 | Prescriptiva / causal | Recomendaciones con estimación de efecto (diseños cuasi-experimentales) |

**Criterios del nivel 2:**

- **(a) Capa analítica separada del OLTP sin romper RLS.**
- **(b) Diccionario de métricas versionado** que cubre el 100 % de los endpoints y widgets del **M10 real**. La fuente es `data/metricas.md` más `indicator_definition`; no se crea un diccionario paralelo.
- **(c) Contratos de calidad** que corren en `pnpm verify` (con base) y en `pnpm gate`, no en «CI».
- **(d) Ciclo de vida instrumentado**, derivado de `audit_event` y de las marcas de `challenge` antes de crear nada nuevo.
- **(e) Supresión small-N** con k parametrizado. Mientras P-16 no fije k, el sistema **falla cerrado**.
- **(f) Al menos 2 análisis inferenciales reproducibles con intervalo de confianza, sobre datos reales.** Sobre la semilla sólo se valida el método, nunca una conclusión.

**Hipótesis a verificar:** nivel 1 con piezas del 2. El M10 real ya tiene definiciones con firma y reglas de compatibilidad de agregación (VT-M10-RF-006), y `data/metricas.md` ya es un diccionario. No la asumas.

---

## 3 · Fase D0 · Diagnóstico (sólo lectura, sin cambios)

Produce `docs/datos/DIAGNOSTICO_MADUREZ_<fecha>.md`. Cada respuesta lleva evidencia: ruta y línea, o consulta SQL y su resultado, e indica **en qué base** se midió.

> `docs/` está dentro del universo de `scripts/check-trazabilidad.mjs`: una mención en prosa de un `VT-*` cuenta como cita de requisito. Cita sólo IDs que existan y corre la comprobación después de escribir.

1. **Inventario analítico.** Mapea cada concepto a sus tablas reales:
   - necesidad; actor (= **organización**, nunca persona); vinculación (propuesta explícita); territorio; evento.
   - Qué columnas de tiempo existen por transición.
   - Qué eventos de `audit_event` permiten reconstruir el ciclo, con su cobertura medida (qué transiciones dejan evento y cuáles no).
2. **El M10 real.** Cada endpoint, widget o KPI (`/indicators`, `snapshot`, `series`, `aggregate`, `comparison`), con su SQL real y dónde está escrita su definición (`data/metricas.md`, `indicator_definition`, o sólo en el código). Si los restos del M10 falso siguen en el árbol, lístalos aparte como «a retirar», sin analizarlos.
3. **Consultas analíticas sobre el OLTP.**
   - ¿Corren bajo `withTenantContext`?
   - Las comparaciones entre instituciones: ¿qué rol las ve y se aplica small-N?
   - ¿Qué sale del alcance de una organización?
4. **Calidad** (semilla local, declarada como sintética):
   - completitud de campos críticos;
   - `need.territory` que no casa con un nombre de `comuna` («no normalizado», que no es lo mismo que inválido);
   - tasa de `commune_cut` nulo y CUT inválidos en las tres tablas con territorio;
   - duplicados probables y huérfanos.
5. **Texto libre.** Volumen y longitud de `need.description` y `need.original_text`; uso de `ai_suggestion`; taxonomías existentes (`capability_taxonomy`, `challenge_taxonomy`).
6. **Producción.** Queda `NO MEDIDO` salvo que el dueño ejecute las consultas.
   - Entrega `docs/datos/consultas-produccion.sql`: **sólo agregados, sin filas crudas ni PII**, de sólo lectura, para `ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -f …'`, con el resultado esperado de cada una.
   - El agente no accede a producción.
7. **Potencia estadística.** Con los conteos reales, si los hay, di qué preguntas de D2 tienen n suficiente y cuáles no.
8. **Veredicto de nivel.** Criterio por criterio de §2: Cumple / Parcial / No / `NO MEDIDO`.

Si el diagnóstico acredita nivel ≥ 2, detente e informa que la hipótesis era falsa.

---

## 4 · Fase D1 · Cimientos del nivel 2 (una issue y una rama `datos/*` por bloque, WIP=1)

| # | Bloque | Entregable | Criterio de aceptación |
|---|---|---|---|
| D1-1 | Capa analítica | Esquema `analytics`: `fact_necesidad`, `fact_desafio`, `fact_evento_ciclo`, `dim_territorio` (CUT, comuna, región), `dim_organizacion`, `dim_tiempo`, `dim_tenant`. **No hay `dim_persona`** | Migración **nueva** con el siguiente número libre (hoy 0071, porque 0070 está en la rama de la puerta), sellada en el mismo commit. Prueba de ataque nueva en `db/tests/`: como tenant A buscando filas de B → 0 filas. La puerta sigue verde (ver «Implicaciones en la puerta») |
| D1-2 | Ciclo de vida | Primero mide qué cubre ya `audit_event` junto con las marcas de `challenge`. Si falta algo, lo escribe **el servicio**, dentro de `withTenantContext` y con el actor real | **Ningún trigger que escriba en una tabla con FORCE RLS** (la lección de 0064/0070 está abajo). Prueba HTTP de cada transición del spec, **incluidos los flujos entre contextos**: administración de plataforma, invitaciones y sustitución |
| D1-3 | Diccionario legible por máquina | `docs/datos/METRICAS.yml` **generado desde, o comprobado contra**, `data/metricas.md` y los `code` de `indicator_definition`: id, nombre, fórmula SQL, grano, filtros, dueño (TBD P-03) y umbral small-N (TBD P-16) | Un check falla si un endpoint o widget del M10 real no tiene métrica, o si YAML, Markdown y base divergen. **No se firman definiciones:** firmar es un acto de `platform_admin`, es decir, humano. M-14 y M-15 siguen `[VACÍO]` |
| D1-4 | Contratos de calidad | SQL de completitud, unicidad, validez de CUT, integridad referencial y frescura | Corren en `pnpm verify` cuando hay base y en `pnpm gate`. Sin base: `NO MEDIDO`, que cuenta como fallo (igual que «tests · api») |
| D1-5 | Privacidad small-N | Función `analytics.suprimir(n, k)` aplicada a **toda** salida agregada por territorio u organización | Mientras k no esté firmado (P-16), **ninguna celda agregada entre instituciones se publica**: falla cerrado, como en #99. k nunca se inventa. Prueba: 0 celdas con n < k, y 0 celdas publicadas si k es nulo |

**Implicaciones en la puerta, para toda migración de datos** (las mismas que dejaron roja la puerta con el M10 falso):

- Toda tabla con `organization_id` lleva RLS **y FORCE** (lo comprueba `roles-adr043.test.ts`).
- Regenera `db/huella-rls.txt` en el mismo commit, explicando el motivo.
- Clasifica cada tabla nueva en el inventario de organización (`sirve: true|false` con motivo) y revisa el inventario personal.
- Actualiza el conteo esperado del paso «esquema completo».
- Sella sólo tu migración: añade su línea a `db/migrations/SELLOS.txt` con el SHA del índice. **`--sellar` reescribe el archivo con todo el índice** y bendeciría migraciones ajenas.
- Todo endpoint nuevo:
  - se declara en `specs/001-vs01/contracts/openapi.yaml`, porque el trinquete `DISTANCIA_MAXIMA` funciona por igualdad;
  - tiene pantalla o se declara en `SIN_PANTALLA` con su motivo;
  - su política comprueba el rol de verdad, no sólo que exista contexto: `organization.create` no lo comprobaba.

**Vistas materializadas y RLS:** PostgreSQL **no aplica RLS a vistas materializadas**. Elige y justifica una de estas dos opciones en un ADR:

- (i) vistas normales con `security_invoker = true` sobre tablas con RLS;
- (ii) vistas materializadas accesibles sólo para un rol sin login, con `REVOKE` explícito a `vt_app_runtime`, expuestas a la aplicación por funciones o vistas que filtran por `vt_current_org()`.

**Métricas núcleo:** alinéalas con `data/metricas.md`. Las nuevas entran como `PROPUESTA` y nunca se publican antes de P-03.

| Métrica | Correspondencia / definición propuesta |
|---|---|
| Tasa de conversión | = **M-05** (tramo VS-01: necesidad → desafío). El tramo desafío → proyecto es propuesta nueva |
| Tiempo a conversión | = **M-06**: mediana y P75 de `challenge.created_at − need.created_at`, con censura para las no convertidas. **No usar «tiempo desde publicación»**: ese estado no existe |
| Tiempo de revisión | = **M-12** (`challenge.reviewed_at − created_at`) |
| Cobertura territorial | PROPUESTA: comunas con ≥ 1 necesidad activa / 346. **Depende de VT-06** (`commune_cut`); mientras tanto se usa el nombre normalizado, con su tasa de no normalizadas |
| Concentración territorial | PROPUESTA: Gini o HHI de necesidades por comuna, con small-N |
| Tasa de abandono | PROPUESTA: necesidades `archived` sin desafío / `archived` |
| Calidad de registro | PROPUESTA: % de necesidades con todos los campos críticos |

---

## 5 · Fase D2 · Primeras preguntas con inferencia

Reglas previas, todas obligatorias:

- **Sólo con datos reales.** Sobre la semilla, cada análisis corre como prueba de humo del método y su salida se rotula «SEMILLA — sin valor inferencial».
- **Potencia antes que análisis.** Si el n real no alcanza, dilo con el cálculo y detente. **No generes datos sintéticos para rellenar.**
- **Datos de producción:** sólo agregados o seudonimizados, extraídos por el dueño, bajo `data/privacidad.md` y la Ley 21.719. Nunca filas con PII en el repositorio.
- **Stack:** el stack rector es TypeScript (`STACK_TECNOLOGICO_SAAS.md`). Hacer los análisis en Python/scikit-learn necesita **OK del dueño**. Si se da, viven en `analisis/<id>/` con dependencias fijadas, fuera de `apps/` y `packages/`.
- **Puerta P-27:** modelos locales únicamente; nada sale a un proveedor de IA externo.

| # | Pregunta | Método | Dependencias / salida |
|---|---|---|---|
| D2-1 | ¿Cuánto tarda una necesidad en convertirse en desafío, y de qué depende? | Supervivencia con censura: Kaplan-Meier por región o tipo, log-rank, y Cox si el volumen lo permite | M-06. Curvas con IC 95 % y tabla de razones de riesgo |
| D2-2 | ¿Dónde hay brechas territoriales? | Tasa por comuna frente a población o indicadores públicos (INE, CASEN) unidos por CUT; bayes empírico para n bajo | **Depende de VT-06** y de la licencia de INE/CASEN (decisión). Mapa con `CoropletaRegiones` y supresión small-N |
| D2-3 | ¿Qué tipos de necesidad existen realmente? | TF-IDF + regresión logística contra `challenge_taxonomy`/`capability_taxonomy`; matriz de confusión | Informe de discrepancias taxonomía ↔ texto |
| D2-4 | ¿Se pueden sugerir organizaciones para un desafío? | Recomendador de contenido evaluado offline con las vinculaciones históricas, **comparado con el matching que ya existe** (`match_candidate`) | precision@5 y recall@5 frente al matching actual y al azar |

---

## 6 · Skill `verificar-datos` (bucle de verificación acotado)

### 6.1 Especificación

1. **Contexto.** Hoy la verificación de datos es manual. El 23-09 un «dashboard M10» con cifras escritas a mano pasó por verificado, y su prueba E2E aceptaba 200 o 401 por igual.
2. **Objetivo.** Codificar la verificación y correrla tras cualquier cambio en `analytics`, en migraciones, en `METRICAS.yml` o `data/metricas.md`, o en el M10 real.
3. **Criterios de éxito:**

| ID | Criterio | Umbral |
|---|---|---|
| V-01 | Contratos de calidad SQL | 100 % verdes |
| V-02 | Completitud de campos críticos de `fact_necesidad` | ≥ 98 % |
| V-03 | CUT inválidos en `need.commune_cut`, `organization.comuna_cut` y `organization_cobertura` | 0 (el nombre no normalizado se informa aparte) |
| V-04 | Fuga entre tenants en `analytics` (tenant A buscando filas de B) | 0 filas |
| V-05 | Celdas publicadas con n < k | 0; **y 0 celdas entre instituciones mientras k sea nulo** |
| V-06 | Cada KPI recalculado desde `METRICAS.yml` coincide con lo que sirve **la API del M10 real** (`/indicators/…`) | Diferencia 0 (0,001 en tasas) |
| V-07 | Cobertura del diccionario | 100 % de endpoints y widgets del M10 real |
| V-08 | Frescura de lo materializado | < 24 h en un entorno con datos vivos; en local, `NO MEDIDO` |
| V-09 | Latencia P95 de los endpoints del M10 con la base sembrada | < 800 ms |
| V-10 | Análisis D2 re-ejecutados con semilla fija | Mismo resultado |
| V-11 | Las pruebas nuevas no son tautológicas | Cada prueba falla si se quita la implementación (verificado por mutación o a mano; LEARN-008) |

4. **Qué hacer ante un fallo.**
   - Lee el log, clasifica la causa (dato, consulta, migración, prueba, infraestructura), aplica el ajuste mínimo **en el código o la consulta** y reintenta ese criterio. Máximo **3 iteraciones**.
   - Al tercer fallo: detente y deja en el informe la propuesta de issue (`dim:datos`, `bloqueada`) con el diagnóstico. Créala con `gh` **sólo si el dueño autorizó crear issues en esta sesión**.
   - Si falla la infraestructura (PostgreSQL caído), el resultado es `NO MEDIDO`, nunca verde.

### 6.2 Configuración a generar

```
.claude/skills/verificar-datos/
├── SKILL.md
├── criterios.yml            # V-01…V-11: umbral, comando, tipo de causa
├── scripts/
│   ├── run.ts               # orquesta los checks y emite JSON + Markdown
│   ├── sql/                 # un .sql por contrato y por prueba de fuga
│   └── reproducir-kpis.ts   # METRICAS.yml contra /indicators/*
├── pruebas/                 # node --test: cada check probado por los dos lados
└── reportes/.gitkeep        # <fecha>-<sha>.md por corrida
```

`SKILL.md`, contenido mínimo:

```markdown
---
name: verificar-datos
description: Verifica calidad, privacidad small-N, aislamiento entre tenants y reproducibilidad de los KPI del M10 real de VinculaTerritorio. Usar tras cambios en analytics, migraciones, METRICAS.yml, data/metricas.md o el M10 (indicators-m10.controller.ts), o cuando se pida «verificar datos».
---

# verificar-datos

1. Preflight: PostgreSQL responde en :55432 y DATABASE_URL apunta a una base con la semilla. Declara cuál (vt_dev, vt_ci_modulos…). Si no hay base, todo es NO MEDIDO y el código de salida es 2.
2. Ejecutar `pnpm verificar:datos --json` (run.ts vía tsx).
3. Por cada criterio en rojo: leer su log, clasificar la causa según criterios.yml, ajustar código o consulta (nunca el umbral ni la prueba) y reintentar ese criterio. Máximo 3 iteraciones.
4. Tras 3 iteraciones en rojo: detenerse y dejar la propuesta de issue en el reporte. Crear la issue sólo con autorización del dueño.
5. Escribir el reporte en reportes/<fecha>-<sha>.md. El LEDGER recibe una entrada por BLOQUE cerrado, no por corrida.
6. VERDE sólo si V-01…V-11 están verdes. NO MEDIDO nunca cuenta como verde.

Prohibido: tocar los umbrales de criterios.yml; valores escritos a mano en endpoints o consultas; pruebas que pasan diga lo que diga el código; editar migraciones selladas o definicion/; inventar IDs VT-* o el valor de k; firmar definiciones; enviar datos a proveedores de IA externos (P-27); secretos o PII en reportes, lecciones, LEDGER o mensajes de commit.
```

Integración al flujo:

- `package.json`: `"verificar:datos": "tsx .claude/skills/verificar-datos/scripts/run.ts"`.
- Paso nuevo en `scripts/verify.sh` y en `scripts/verificacion-autoritativa.sh` cuando hay base. Sin base: `NO MEDIDO` y fallo, igual que «tests · api». **No hay CI al que añadirlo.**
- Hook opcional de Claude Code (`PostToolUse` sobre `Edit|Write`) que sugiere correr la skill cuando cambian `db/migrations/**`, `analytics`, `docs/datos/METRICAS.yml`, `data/metricas.md` o `indicators-m10.controller.ts`. Se configura en `.claude/settings.json`, no en la memoria del agente.

---

## 7 · Reglas de trabajo (aprendidas en el ciclo 23–27-09; no negociables)

1. **Evidencia o silencio.** Nada es «VERIFICADO» sin la salida del comando. Informa cuántas pruebas corrieron, no sólo el color; una puerta que no arranca no informa.
2. **Cero dato sintético como resultado.** Ningún endpoint ni consulta devuelve valores escritos a mano: así nació el M10 falso.
3. **Pruebas que prueban.**
   - Prohibido `expect([200, 401]).toContain(status)`, prohibido `if (res.ok()) { …aserciones… }` y prohibido reimplementar la lógica dentro de la prueba.
   - Cada prueba se corre también con la implementación quitada, y debe fallar.
4. **No se contestan P-\*, no se cierran issues sin evidencia reproducible y nunca en lote.** El 23-09 se cerraron 16 en 9 minutos.
5. **Migraciones.**
   - Siempre nuevas y selladas en el mismo commit; nunca se edita una sellada.
   - **No escribas triggers que inserten en tablas con FORCE RLS**: 0064 lo hizo y daba 500 en los flujos entre contextos (lo retira 0070).
   - Antes de crear una restricción o tabla «que falta según la documentación», comprueba que el documento exista y diga eso: 0065 y 0064 nacieron de un archivo inexistente.
6. **Rutas nuevas:** con política que compruebe el rol, declaradas en OpenAPI y con pantalla o en `SIN_PANTALLA`.
7. **Secretos:** nunca en docs, lecciones, LEDGER ni mensajes de commit. `pnpm gate` corre `check-secretos`, que ya reconoce el formato `AQ.`.
8. **Proceso:** WIP=1, rama `datos/*`, PR, nada empujado directo a `main`. `pnpm gate` verde antes de pedir merge; no se mezcla sin OK del dueño.
9. **Lecciones** con el frontmatter del esquema (`id`, `date`, `task`, `component`, `type`, `title`, `status`, `confidence`) y `pnpm check:learning` verde.
10. **LEDGER solo de anexar.** La última entrada real es L-145. L-146…L-149 aparecen en mensajes de commit sin entrada, y L-050…L-054 y L-059 están duplicadas: **verifica el siguiente ID libre** (L-150 o mayor) antes de escribir.
11. **Si un permiso o una puerta te bloquea:** detente y explica qué intentabas y por qué. No lo rodees.

---

## 8 · Entregable final

1. `docs/datos/DIAGNOSTICO_MADUREZ_<fecha>.md` con el veredicto por criterio y la base usada.
2. `docs/datos/consultas-produccion.sql`, con instrucciones para que el dueño la corra (sólo agregados).
3. Issues D1-1…D1-5 y D2-1…D2-4 redactadas en `docs/datos/ISSUES_PROPUESTAS.md`, con criterio y dependencias. Se crean en GitHub sólo con autorización.
4. La skill `verificar-datos` instalada, con sus pruebas y una primera corrida con reporte. Aunque salga roja: el rojo honesto es el punto de partida.
5. **Decisiones del dueño para avanzar:**
   - P-03: dueño de las métricas y firma de definiciones.
   - P-16: valor de k.
   - P-27: proveedor de IA.
   - M-14 y M-15.
   - Python para análisis, sí o no.
   - Acceso y licencia de INE/CASEN.
   - Extracción de datos de producción: quién, qué y cómo se seudonimiza.
   - Prioridad de VT-06 (#217), sin la cual no hay análisis territorial fiable.
