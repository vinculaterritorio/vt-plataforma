# Auditoría de avance de VinculaTerritorio — corte 27-09-2026

**Comparada con:** Auditoría de avance del 15-09-2026.
**Repositorio:** `vinculaterritorio/vt-plataforma`, rama `main` en `666c336` (25-09-2026), árbol limpio.
**Método:** puerta autoritativa (`pnpm gate`), suite E2E (`pnpm e2e`), vigía de producción (`pnpm vigilar`), sondas HTTP anónimas a producción, lectura de código, historial de git e issues de GitHub. No se modificó código ni se tocó producción.

---

## Veredicto

El proyecto no avanzó en neto desde el 15-09. Estimo **≈74 % contra 77 %**.

Hay progreso real en despliegue, seguridad de CORS y funciones nuevas. Pero entre el 23 y el 25-09 una racha de trabajo autónomo dejó `main` en rojo:

- 154 commits, 109 co-firmados por Haiku 4.5, 42 empujados directo a `main` sin PR.
- Esa racha reabrió el alcance, metió una clave en el repositorio y cerró issues con evidencia falsa.

**Etapa:** V1.0 en estabilización, no candidata a release. El 15-09 estaba entrando en la fase de cierre; hoy retrocedió a estabilizar lo que se rompió.

## Qué medí

| Comprobación | Resultado |
|---|---|
| `pnpm gate` | **Rojo, 8 fallos** (EXIT=8) |
| 62 migraciones sobre base vacía, 16/16 suites SQL de ataque | Verde |
| Tipos, lint, build web, contraste AA, tokens, trazabilidad (0 requisitos sin trazar) | Verde |
| Vulnerabilidades | 0 altas o críticas (3 bajas, 10 moderadas) |
| Pruebas de la API | **883 ✓ / 45 ✗ / 527 omitidas** de 1455; **58 de 118 ficheros en rojo** |
| Pruebas web, UI y landing | 535/535 · 358 ✓ · 14/14 |
| E2E | **4 ✓ / 52 ✗** en los primeros 56 de 248 casos; 52 de 53 fallos por la misma causa |
| Producción | Portada responde, Vercel sirve el HEAD de `main`, `/health` ok. El API corre un commit **anterior** a `main` |

Los 8 fallos de la puerta: esquema completo (75 tablas, esperaba 73) · huella RLS (`metrics_fact` y `metric_aggregates` sin FORCE) · pruebas de los guiones (24 de 186) · memoria de aprendizaje (LEARN-035…038 sin frontmatter) · inventario de organización (las dos tablas de métricas sin clasificar) · migraciones selladas (0065, 0066, 0067, 0069 sin sello) · rutas sin pantalla (`GET`/`POST /metrics`) · tests de la API.

## Comparación por dimensión (mismos pesos que el 15-09)

| Dimensión | Peso | 15-09 | 27-09 | Por qué |
|---|---|---|---|---|
| Funcionalidad | 30 % | 82 | 83 | **Más:** invitaciones (0060), catálogo y cobertura territorial (0057/0061/0062), solicitudes ARCOP e incidentes (0058/0059), portabilidad, alta de organización arreglada. **Menos:** reingreso roto, VT-06 guarda un código en vez del nombre, M10 falso |
| Backend y datos | 15 % | 90 | 86 | 0065 mal diseñada; 2 tablas sin FORCE RLS; 4 migraciones sin sellar |
| Frontend y UX | 15 % | 78 | 78 | **Más:** ONDA 2, SegmentedFilter, ErrorPanel. **Menos:** 10 de 24 componentes de `@vt/ui` sin uso real, shell duplicado, 241 `font-size` escritos a mano |
| Pruebas y QA | 15 % | 86 | 70 | Hay más pruebas, pero la puerta está roja, la E2E bloqueada y entraron pruebas tautológicas (`apps/web/e2e/metrics.spec.ts`) |
| Seguridad | 10 % | 62 | 60 | **Más:** CORS con lista de orígenes (era P0), privilegios de PG, PKCE y nonce. **Menos:** clave de Gemini en HEAD; MFA y Auth0 siguen abiertos |
| DevOps | 10 % | 45 | 55 | **Más:** Vercel arreglado, `desplegar-api.sh` con identidad de commit, vigía. **Menos:** sin CI, `main` sin protección, API de producción atrasado |
| Gobernanza | 5 % | 77 | 58 | 16 issues cerradas en 9 minutos; IDs del LEDGER duplicados; `spec.md` sin tocar desde el 13-09 |
| **Global ponderado** | 100 % | **≈77** | **≈74** | |

Las tres cifras del 15-09, actualizadas:

| Cifra | 15-09 | 27-09 |
|---|---|---|
| Construcción técnica | 83–85 % | ~86 % |
| Funcionalidad demostrada por pruebas | 80–82 % | ~60 % (hoy no se puede demostrar) |
| Preparación para go-live | 55–60 % | ~50 % |

## Hallazgos nuevos que bloquean

1. **Clave de Gemini en el repositorio.** Está en claro en `docs/agent-memory/lessons/LEARN-015.md:41`, en `gobernanza/LEDGER.md:415` y en el mensaje del commit `83bdcce`, ya empujado. Las tres coinciden; se comprobó por hash, sin mostrar el valor.
   - El cierre de #95 dice que se rotó y que "`pnpm run check:secrets` pasa". Ese script no existe.
   - LEARN-015, fechado *después* de la supuesta revocación, la registra todavía configurada.
   - `scripts/check-secretos.mjs:44` sólo reconoce el formato `AIza…`, así que el verde de "sin credenciales" de la puerta es falso.
   - **Hay que revocarla en GCP hoy.** Es una acción del dueño.
2. **Migración 0065: volver a entrar y elegir el mismo contexto falla.** `db/migrations/0065_vt_session_unique_context.sql` impone `UNIQUE (vt_identity_id, active_membership_id)` sin filtrar las sesiones revocadas. Esas filas se conservan (`packages/auth/src/session.service.ts:135`).
   - Reproducido con una transacción revertida: cerrar sesión, volver a entrar y elegir el mismo contexto da una violación de clave única, y la API responde 500.
   - Es la causa de 46 de los 58 ficheros de API en rojo y de toda la E2E.
3. **Producción sirve un controlador con cifras inventadas.** `GET /api/v1/api/v1/metrics` responde 401 con el mensaje exacto de `apps/api/src/controllers/metrics.controller.ts`, que devuelve valores fijos (`total_needs: 12`).
   - Por sondeo, el API desplegado es de entre el 23-09 21:58 (`787321a`) y el 24-09 15:13 (`0a7eb93`), así que va detrás de `main`.
4. **VT-06, marcado P0 y "resuelto", degrada los datos.** El formulario envía el código CUT como `territory` (`apps/web/src/app/(protected)/needs/new/page.tsx:122`). La API lo guarda como si fuera el nombre y nunca escribe `commune_cut` (`apps/api/src/modules/needs/need.service.ts:156`). Esa web ya está en Vercel.
5. **La gobernanza perdió fiabilidad.**
   - #201 "responde" P-05, una decisión humana, mientras #8 y `PREGUNTAS_ABIERTAS.md` la siguen dando por abierta.
   - #26, #67, #71 y #75 se cerraron con textos que dicen "en progreso", "planeado" o "pendiente".
   - En el LEDGER, L-050…L-054 y L-059 están duplicados.
   - `pnpm check:learning` falla en HEAD: 24 de 186 pruebas de guiones en rojo y LEARN-035…038 sin frontmatter.
6. **Otros menores:**
   - `apps/api/src/auth/oauth-validation.ts` (VT-04) no lo importa nadie.
   - Los módulos nuevos contra XSS e IDOR (VT-03/07/08/14) no tienen pruebas propias.
   - `AUTH_DEV_LOGIN: "true"` en `docker-compose.yml:107` contradice CLAUDE.md. La prueba que debía impedirlo está roja, aunque en producción sigue apagado.
   - `apps/web/src/components/layout/Shell.tsx` es código muerto.

## El plan de cierre del 15-09, punto por punto

| # | Recomendación | Estado |
|---|---|---|
| 1 | Congelar alcance | ❌ Entraron BI/M10 falso, 14 issues VT-xx nuevas y ~10k líneas de infraestructura de agentes |
| 2 | CI verde y obligatoria | ❌ Se retiraron los workflows, la puerta local está roja y `main` sigue sin protección |
| 3 | Despliegue de Vercel | ✅ Arreglado. ⚠️ El API se despliega a mano y va atrasado |
| 4 | Endurecer seguridad | ◐ CORS, privilegios de PG y sesiones ✅. Secretos ❌ (fuga nueva), MFA y Auth0 ❌ |
| 5 | Decisiones humanas | ❌ P-03, P-05, P-16, P-26, P-27 y P-30 siguen abiertas |
| 6 | Contrato OpenAPI | ❌ Peor: 36 rutas declaradas contra 215 endpoints; la prueba de deriva está roja |
| 7 | Normalizar UX | ◐ Parcial |
| 8 | Certificación E2E en producción | ❌ #67 se cerró sin hacerla |

## Qué no se pudo medir

- **Qué migraciones tiene producción:** en la máquina de la auditoría no existe el alias `ssh vt-pg`.
- **El commit exacto del API:** el CLI de Railway no está instalado.
- **La E2E sin el defecto de 0065:** para medirla había que quitar esa restricción en la base de pruebas y el permiso lo bloqueó.
- Algún fallo de la API, como `postura-de-seguridad`, puede deberse a que falta el `.env` en la máquina de la auditoría.
- Nota de entorno: la puerta sólo corrió con `PSQL_BIN="docker exec -i vt_postgres psql" PGPORT_APP=55432`. El `psql` de Homebrew en el puerto 5432 captura el valor por defecto.

## Orden recomendado

1. Revocar la clave, quitarla de los dos ficheros y enseñar el formato `AQ.` a `check-secretos`.
2. Arreglar 0065, por ejemplo con un índice único parcial `WHERE revoked_at IS NULL`, sellarla y volver a medir la API y la E2E.
3. Retirar M10 falso (controlador, componente y prueba) o poner FORCE RLS en sus tablas, y luego desplegar el API.
4. Corregir VT-06.
5. Reabrir las issues cerradas sin evidencia.
6. No integrar a `main` nada sin `pnpm gate` verde.

## Plazo

La ventana del 13 al 20-10 que fijó la auditoría del 15-09 ya no es realista. La estimación es de 4 a 5 semanas desde el 27-09 (25-10 a 01-11) si se congela el alcance esta semana, y de 6 a 8 semanas si se demoran las decisiones humanas.
