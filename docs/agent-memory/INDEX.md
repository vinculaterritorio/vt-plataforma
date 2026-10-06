# Índice — Memoria de agentes (GENERADO)

> **No se edita a mano.** Se genera desde el frontmatter de `lessons/LEARN-###.md` con
> `pnpm memoria:indice`, y `pnpm check:memoria` falla si quedó desactualizado.
> Para cambiar lo que dice, cambia la lección.

## Cómo recuperar

```bash
pnpm memoria buscar "<síntoma, error, archivo, #issue o concepto>"
```

La respuesta es uno de tres estados, y no son intercambiables:

| Estado | Qué afirma | Qué hacer |
|---|---|---|
| `RECUERDO` | Hay lecciones activas que coinciden. | Léelas y registra en el recibo si las aplicaste o por qué no. |
| `NO_ENCUENTRO` | No se puede afirmar ausencia: pistas débiles o nodos ilegibles. | Reformula con el vocabulario sugerido; busca en git lo borrado. |
| `NO_RECUERDO` | Se leyeron **todos** los nodos y ninguno comparte una pista. | Vale sólo para esta memoria: consulta LEDGER, gobernanza/ y el código. |

Nodos: **60** (58 activos) · aristas explícitas: **55**

## Por tipo de memoria

### semantica (4)

- **LEARN-014** — Lucide Iconography Already Applied — P-20 Verified Complete
- **LEARN-016** — Rutas Sin Pantalla — Gate Check Passes (Zero Orphan Routes)
- **LEARN-019** — Gemini Rate Limiting Fully Integrated
- **LEARN-022** — Storage & Security Audit: PostgreSQL vs Alternatives, Validation Complete, Prompt Injection Mitigated

### episodica (16)

- **LEARN-018** — ONDA 1 Merged to Main — Web Deployed, API Deployment Pending
- **LEARN-020** — Sesión Completa: Ciclo L4 Aplicado a 7+ Issues (P-27, S-011, AiPanel, ONDA1, Schema)
- **LEARN-021** — GD-1b: File Asset → Gemini Functionally Complete, Tests Refactor Pending
- **LEARN-023** — Sesión Extendida Completa: 10 Issues Resueltos, 23 Lecciones L4, Backlog Reclasificado
- **LEARN-024** — Integración Sin Verification — Lo Que Salió Mal
- **LEARN-025** — Producción: Testing Exhaustivo QA/UX/UI — Estado Actual VS-01
- **LEARN-026** — Auditoría Real de UX/UI: Estructura Visual, Componentes, Flujos de Usuario
- **LEARN-027** — BRECHAS CRÍTICAS: GD-1b Implementado Pero Inoperativo — Flujo Completo Bloqueado
- **LEARN-029** — Auditoría Completa 2026-09-24: Brechas Identificadas y Estado de Fixes
- **LEARN-030** — TopBar Grid Placement Fix Validated — 3 Breakpoints (1440, 1024, 390px)
- **LEARN-031** — ONDA 2 Completada — TopBar y Login ya integrados en main (50f3b06, 2bc019e)
- **LEARN-032** — Sesión 2026-09-24 Cierre — Estado producción y próximas tareas
- **LEARN-033** — R-3 Parcialmente Implementado — POST /organizations para operador
- **LEARN-034** — Evaluación Visual Completada — Table Layout Fix en 1440px y 390px
- **LEARN-045** — L4 Medidas Exactas — Auditoría Componentes vs. Especificación
- **LEARN-052** — Un token usado como texto sobre un fondo que check:contrast no mide falla en axe con el guion en verde (marca de la landing)

### procedimental (22)

- **LEARN-001** — Responsive Breakpoint Rule — 768px as Single Threshold
- **LEARN-002** — Shell Grid Authority — Single Source of Truth for Column Widths
- **LEARN-003** — Contexto (organizationId) ≠ Autoridad (puesto); Validar Ambos Ejes
- **LEARN-004** — "En Producción" Exige Identidad Verificada — SHA main == Deployed Commit
- **LEARN-006** — Explicit Order From Owner ≠ Re-Ask for Confirmation
- **LEARN-008** — Test Tautológico: expect(true) no valida código
- **LEARN-009** — Identidad de Despliegue: Commit Debe Ser Auditable
- **LEARN-011** — Production Config Verification — Environment-Specific Security
- **LEARN-012** — Run Receipt Schema Must Be Strict — No Optional Fields
- **LEARN-036** — CSS Token Validation: Trust the Source File
- **LEARN-037** — Small-N Protection for Cross-Tenant Aggregates
- **LEARN-038** — Script Tests vs. Product Code: Distinguishing the Gates
- **LEARN-042** — Tres estados en toda verificación: ACREDITADO, FALLA y NO MEDIDO
- **LEARN-043** — Construir con dos agentes, verificar como supervisor e integrar a main sin ramas de más
- **LEARN-044** — Una puerta que no corre no informa: el validador tiene que estar en verify y sus pruebas tienen que coleccionar
- **LEARN-046** — No recuerdo no es lo mismo que no encuentro
- **LEARN-047** — Una issue cerrada no es evidencia: el cierre se mide
- **LEARN-048** — Un esquema fuera de public escapa a los tres controles de RLS de la puerta
- **LEARN-049** — GitHub se opera con GITHUB_TOKEN_CLASIC del .env raíz, nunca con la cuenta activa de gh
- **LEARN-050** — Comprobar la conexión y el entorno antes de lanzar pruebas
- **LEARN-057** — Un commit que nombra una issue no acredita sus criterios: se verifica criterio por criterio antes de proponer el cierre
- **LEARN-060** — El hallazgo de un agente no se publica sin leer el código que cita

### falla (16)

- **LEARN-007** — RLS Fail-Open Desde GUC Local a Conexión
- **LEARN-013** — Test Instability — UserEvent Timing and Input Corruption
- **LEARN-028** — Fix Aplicado: useParams() Hook Para Client Components en Next.js 13+ App Router
- **LEARN-035** — TypeScript Parameter Ordering in NestJS Controllers
- **LEARN-039** — Unicidad sobre una tabla que conserva historia: parcial o ninguna
- **LEARN-040** — SECURITY DEFINER no salta FORCE RLS si el dueño no es superusuario
- **LEARN-041** — Un merge con «keep local» puede cambiar una implementación por stubs
- **LEARN-051** — Un smoke de IA que no pasa por el adaptador ni usa su reloj da verde con el producto caído
- **LEARN-053** — El rol que migra no es dueño de toda la base: una migración que borra recibos se ensaya sobre una copia con los propietarios de producción
- **LEARN-054** — La suite del API corre contra vt_dev y el preflight sólo mide el esquema de vt
- **LEARN-055** — Clonar la copia de producción con TEMPLATE cambia el dueño de la base y el ensayo deja de ser fiel
- **LEARN-056** — «Estado distinto de borrador» no equivale a «fue enviado»: una visibilidad atada al estado se abre por las aristas que no se pensaron
- **LEARN-058** — No desmontar no es revalidar: al cambiar de contexto la vista conserva datos de la organización anterior si nada vuelve a pedir
- **LEARN-059** — La puerta lanzaba diez tareas de turbo a la vez y caía sin defecto de código con la máquina cargada
- **LEARN-061** — Bajo RLS forzada, el migrador valida una clave foránea sin ver las filas: convalidated no es evidencia
- **LEARN-062** — Un paso de la puerta que se deja en rojo tapa los avisos que llegan después

## Por síntoma

- ««la suite corrió contra ESTA base» falla con audit_event en 0» → LEARN-059
- «@vt/api#typecheck sale con código 1 dentro de la puerta sin ningún mensaje de tsc» → LEARN-059
- «500 / duplicate key tras cerrar sesión o al cambiar de contexto» → LEARN-039
- «a test must fail when the code under test is removed» → LEARN-008
- «ALTER TABLE … ADD CONSTRAINT … FOREIGN KEY termina sin error en una migración y hay filas que violan la clave» → LEARN-061
- «ancho de columna inconsistente (240px vs 256px)» → LEARN-002
- «breakpoint distinto entre componentes» → LEARN-001
- «check:contrast en verde 56/56 y axe marca color-contrast en una pantalla» → LEARN-052
- «comentarios o cierres de issues firmados por la cuenta equivocada» → LEARN-049
- «con la tipografía nueva un texto que cabía pasa a truncarse con el mismo max-width en ch» → LEARN-052
- «Could not resolve to a ProjectV2 with the number 1» → LEARN-049
- «CPU al 99 % con varios agentes corriendo suites a la vez» → LEARN-050
- «creo un esquema nuevo (analytics, staging…) y la puerta sigue igual» → LEARN-048
- «docker vt_api y vt_web caídos y nadie lo comprobó» → LEARN-050
- «dos decisiones integradas el mismo día cambian el mismo campo de una respuesta y las pruebas de una esperan lo que la otra retiró» → LEARN-056
- «duplicate key vt_session_identity_context_unique al acuñar sesión en la base vt» → LEARN-051
- «e2e/roles/gestor-institucional.spec.ts falla en «la frambuesa se va sin recargar»» → LEARN-058
- «el componente aparece o se esconde en el ancho equivocado» → LEARN-001
- «el e2e tarda más de una hora y falla por tiempo agotado o elementos que no aparecen» → LEARN-050
- «el ensayo de migrar.mjs sale limpio y la aplicación real falla» → LEARN-053
- «el índice de lecciones no coincide con los ficheros» → LEARN-046
- «el mensaje del commit dice que no se hizo parte del criterio y la issue se da por hecha igual» → LEARN-057
- «el orquestador copia el hallazgo a una issue o al informe sin abrir el fichero» → LEARN-060
- «el smoke de Gemini pasa y la asistencia en el producto no llega» → LEARN-051
- «el tablero dice hecho y el defecto sigue ahí» → LEARN-047
- «el tablero queda NO MEDIDO por falta de acceso» → LEARN-049
- «en móvil un elemento de la barra superior desaparece tras ensanchar la marca» → LEARN-052
- «fallan sólo los ficheros que prueban lo que trae la migración nueva (16 pruebas en 2 ficheros de 152)» → LEARN-054
- «fallos que al repetirlos aislados pasan» → LEARN-050
- «gh api user devuelve cherrera0001 u otra cuenta que no es vinculaterritorio» → LEARN-049
- «gh project list sale vacío» → LEARN-049
- «green suite (250/250) where most tests assert constants, not behavior» → LEARN-008
- «handler duplicado que deniega siempre» → LEARN-003
- «has_schema_privilege('vt_migrator','public','CREATE') da false en la copia y true en producción» → LEARN-055
- «issue cerrada sin comando, salida ni SHA» → LEARN-047
- «issues con evidencia publicada que no se cierran y esperan otra ronda de supervisión» → LEARN-062
- «la búsqueda en la memoria vuelve vacía y se concluye que no se sabe nada» → LEARN-046
- «la migración pasa en la copia original del respaldo y falla en un clon de esa copia» → LEARN-055
- «la pantalla de la dueña dice «solo tu organización» mientras otra organización lee la fila» → LEARN-056
- «la pantalla promete «al enviarlo, X podrá leerlo» y existe un camino draft -> closed» → LEARN-056
- «la puerta dice 1 fallo pero fallan todas las pruebas del archivo» → LEARN-041
- «la suite pasa en verde pero la funcionalidad está rota» → LEARN-008
- «la unitaria de cambio de contexto pasa y el e2e falla» → LEARN-058
- «las mismas pruebas pasan por fichero contra una base efímera construida desde cero» → LEARN-054
- «los tamaños saltan cuando cambia el breakpoint del Shell» → LEARN-002
- «migrar.mjs se detiene a mitad en producción con varias migraciones ya aplicadas» → LEARN-053
- «new row violates row-level security policy desde un trigger SECURITY DEFINER» → LEARN-040
- «no se pudo contactar al proveedor: TimeoutError a los 20 s» → LEARN-051
- «permission denied for schema public al aplicar como vt_migrator una migración que crea una función» → LEARN-055
- «permission denied for table schema_migration al aplicar una migración como vt_migrator» → LEARN-053
- «pg_constraint.convalidated es true y una consulta como superusuario encuentra filas huérfanas o cruzadas entre organizaciones» → LEARN-061
- «playwright falla en todas las pruebas con Chromium distribution msedge is not found» → LEARN-052
- «Playwright probó los servidores de otro (reuseExistingServer)» → LEARN-050
- «pnpm audit --audit-level=high falla por un aviso sin versión parcheada y nadie relee la lista» → LEARN-062
- «pnpm check:learning en rojo y nadie se enteró» → LEARN-044
- «pnpm gate falla en «tests, tipos y lint» y pnpm verify pasa sobre el mismo commit» → LEARN-059
- «pnpm preflight dice LISTO y «esquema: vt: N de N migraciones con recibo»» → LEARN-054
- «pnpm verify lleva días con el mismo paso en rojo y se da por sabido el motivo» → LEARN-062
- «pnpm verify se detiene en «tests · api» justo después de integrar una migración nueva» → LEARN-054
- «producción tiene una tabla vt_schema_migration que ninguna migración crea» → LEARN-053
- «pruebas de web agotan sus 15 s dentro de la puerta y pasan a solas» → LEARN-059
- «pruebas que no llaman al sistema bajo prueba y sólo comparan constantes» → LEARN-008
- «rama main incompatible con HEAD en un pull_request de Actions» → LEARN-062
- «REVOKE emite «no privileges could be revoked» y la migración sale con 0» → LEARN-061
- «se propone cerrar un lote de issues después de una corrida global en verde» → LEARN-057
- «structure-with-ai responde 503 VT_AI_PROVIDER_UNAVAILABLE con el proveedor sano» → LEARN-051
- «stubs donde había implementación tras un merge» → LEARN-041
- «Timeout calling onTaskUpdate en vitest-worker» → LEARN-059
- «totalTokens triplica la suma de entrada y salida (tokens de razonamiento)» → LEARN-051
- «tras cambiar de contexto por la barra, la lista sigue mostrando filas de la organización anterior» → LEARN-058
- «tras elegir contexto el foco cae a body» → LEARN-058
- «un agente constructor informa de un defecto fuera de su encargo, sin prueba que lo reproduzca» → LEARN-060
- «un archivo de pruebas no carga y la puerta lo cuenta como un solo fallo» → LEARN-044
- «un color de la landing no pasa AA al ponerlo sobre el lienzo de la plataforma» → LEARN-052
- «un pull request abierto tiene un check en rojo y el tablero de issues no lo refleja» → LEARN-062
- «un SELECT de comprobación previa dentro de una migración devuelve 0 filas» → LEARN-061
- «un supervisor desmiente el hallazgo leyendo dos líneas» → LEARN-060
- «un UPDATE o DELETE de limpieza dentro de una migración dice UPDATE 0 en una base con historia» → LEARN-061
- «un usuario con membresía en la organización A crea la organización B sin autorización» → LEARN-003
- «una issue abierta tiene commits en main que la nombran (git log --grep) y parece que sólo falta cerrarla» → LEARN-057
- «una lección citada en un recibo o en el índice dice otra cosa al abrirla» → LEARN-046
- «una migración pasa en pnpm gate y en local y falla en producción por permisos» → LEARN-053
- «una política de lectura para otra organización usa status <> 'draft'» → LEARN-056
- «una tabla con organization_id fuera de public no mueve contar_tablas ni huella_rls» → LEARN-048
- «withIdentityContext is not a function dentro de vt_api» → LEARN-051

## Relaciones explícitas

- LEARN-001 —related_to→ LEARN-002
- LEARN-001 —related_to→ LEARN-045
- LEARN-002 —related_to→ LEARN-001
- LEARN-002 —related_to→ LEARN-030
- LEARN-002 —related_to→ LEARN-045
- LEARN-004 —related_to→ LEARN-009
- LEARN-006 —related_to→ LEARN-049
- LEARN-007 —related_to→ LEARN-040
- LEARN-007 —related_to→ LEARN-048
- LEARN-007 —related_to→ LEARN-061
- LEARN-008 —related_to→ LEARN-038
- LEARN-008 —related_to→ LEARN-041
- LEARN-008 —related_to→ LEARN-043
- LEARN-008 —related_to→ LEARN-044
- LEARN-009 —related_to→ LEARN-004
- LEARN-014 —related_to→ LEARN-048
- LEARN-019 —related_to→ LEARN-051
- LEARN-019 —supersedes→ LEARN-015
- LEARN-019 —supersedes→ LEARN-017
- LEARN-027 —solved_by→ LEARN-028
- LEARN-029 —related_to→ LEARN-030
- LEARN-030 —related_to→ LEARN-002
- LEARN-030 —related_to→ LEARN-029
- LEARN-034 —related_to→ LEARN-045
- LEARN-038 —related_to→ LEARN-008
- LEARN-039 —related_to→ LEARN-040
- LEARN-040 —related_to→ LEARN-007
- LEARN-040 —related_to→ LEARN-039
- LEARN-040 —related_to→ LEARN-053
- LEARN-040 —related_to→ LEARN-055
- LEARN-040 —related_to→ LEARN-056
- LEARN-040 —related_to→ LEARN-061
- LEARN-041 —related_to→ LEARN-008
- LEARN-041 —related_to→ LEARN-044
- LEARN-042 —related_to→ LEARN-044
- LEARN-042 —related_to→ LEARN-046
- LEARN-042 —related_to→ LEARN-047
- LEARN-042 —related_to→ LEARN-050
- LEARN-042 —related_to→ LEARN-051
- LEARN-042 —related_to→ LEARN-052
- LEARN-042 —related_to→ LEARN-053
- LEARN-042 —related_to→ LEARN-062
- LEARN-043 —related_to→ LEARN-008
- LEARN-043 —related_to→ LEARN-050
- LEARN-043 —related_to→ LEARN-057
- LEARN-043 —related_to→ LEARN-060
- LEARN-044 —related_to→ LEARN-008
- LEARN-044 —related_to→ LEARN-041
- LEARN-044 —related_to→ LEARN-042
- LEARN-044 —related_to→ LEARN-046
- LEARN-044 —related_to→ LEARN-050
- LEARN-045 —related_to→ LEARN-034
- LEARN-045 —related_to→ LEARN-002
- LEARN-045 —related_to→ LEARN-001
- LEARN-046 —evidence_for→ LEARN-044
- LEARN-046 —related_to→ LEARN-042
- LEARN-046 —related_to→ LEARN-044
- LEARN-046 —related_to→ LEARN-047
- LEARN-046 —related_to→ LEARN-049
- LEARN-047 —related_to→ LEARN-042
- LEARN-047 —related_to→ LEARN-046
- LEARN-048 —related_to→ LEARN-007
- LEARN-048 —related_to→ LEARN-014
- LEARN-048 —related_to→ LEARN-056
- LEARN-049 —related_to→ LEARN-046
- LEARN-049 —related_to→ LEARN-006
- LEARN-050 —related_to→ LEARN-043
- LEARN-050 —related_to→ LEARN-042
- LEARN-050 —related_to→ LEARN-044
- LEARN-050 —related_to→ LEARN-051
- LEARN-050 —related_to→ LEARN-052
- LEARN-050 —related_to→ LEARN-054
- LEARN-050 —related_to→ LEARN-057
- LEARN-050 —related_to→ LEARN-059
- LEARN-050 —related_to→ LEARN-062
- LEARN-051 —related_to→ LEARN-019
- LEARN-051 —related_to→ LEARN-042
- LEARN-051 —related_to→ LEARN-050
- LEARN-052 —related_to→ LEARN-042
- LEARN-052 —related_to→ LEARN-050
- LEARN-053 —related_to→ LEARN-040
- LEARN-053 —related_to→ LEARN-042
- LEARN-053 —related_to→ LEARN-054
- LEARN-053 —related_to→ LEARN-055
- LEARN-053 —related_to→ LEARN-061
- LEARN-054 —related_to→ LEARN-050
- LEARN-054 —related_to→ LEARN-053
- LEARN-054 —related_to→ LEARN-059
- LEARN-055 —related_to→ LEARN-053
- LEARN-055 —related_to→ LEARN-040
- LEARN-056 —related_to→ LEARN-048
- LEARN-056 —related_to→ LEARN-040
- LEARN-057 —related_to→ LEARN-043
- LEARN-057 —related_to→ LEARN-050
- LEARN-057 —related_to→ LEARN-058
- LEARN-057 —related_to→ LEARN-060
- LEARN-058 —related_to→ LEARN-057
- LEARN-059 —related_to→ LEARN-050
- LEARN-059 —related_to→ LEARN-054
- LEARN-060 —related_to→ LEARN-057
- LEARN-060 —related_to→ LEARN-043
- LEARN-061 —related_to→ LEARN-040
- LEARN-061 —related_to→ LEARN-007
- LEARN-061 —related_to→ LEARN-053
- LEARN-062 —related_to→ LEARN-042
- LEARN-062 —related_to→ LEARN-050

## Por issue

- #4 → LEARN-035, LEARN-036, LEARN-038
- #22 → LEARN-007
- #24 → LEARN-008
- #70 → LEARN-004
- #71 → LEARN-011
- #99 → LEARN-037
- #117 → LEARN-053
- #126 → LEARN-013, LEARN-023
- #173 → LEARN-004, LEARN-009
- #178 → LEARN-011
- #185 → LEARN-018, LEARN-023
- #199 → LEARN-001, LEARN-002, LEARN-003
- #200 → LEARN-040
- #202 → LEARN-039
- #209 → LEARN-003
- #232 → LEARN-041
- #233 → LEARN-043
- #236 → LEARN-042, LEARN-043
- #237 → LEARN-042
- #240 → LEARN-047
- #242 → LEARN-049
- #249 → LEARN-041
- #250 → LEARN-039, LEARN-043
- #251 → LEARN-039
- #252 → LEARN-040, LEARN-043
- #254 → LEARN-040
- #256 → LEARN-040
- #290 → LEARN-051
- #302 → LEARN-053, LEARN-055
- #316 → LEARN-060
- #318 → LEARN-062
- #319 → LEARN-062
- #321 → LEARN-058
- #335 → LEARN-061
- #340 → LEARN-062

## Por tag

- `#185` → LEARN-018
- `accesibilidad` → LEARN-052
- `access-control` → LEARN-003
- `accessibility` → LEARN-025
- `accessibility-real` → LEARN-026
- `adjuntos` → LEARN-021
- `admin` → LEARN-003
- `admisibilidad` → LEARN-056
- `agent-learning` → LEARN-012, LEARN-038
- `agent-memory` → LEARN-044, LEARN-046
- `agent-process` → LEARN-006
- `agentes` → LEARN-043, LEARN-060
- `ai-panel-gd1b` → LEARN-027
- `analytics` → LEARN-048
- `anti-pattern` → LEARN-008
- `api-endpoint` → LEARN-033
- `architecture` → LEARN-002
- `audit` → LEARN-008, LEARN-009, LEARN-011
- `auditoria` → LEARN-040
- `authentication-flow` → LEARN-027
- `authority` → LEARN-006
- `authorization` → LEARN-003
- `authorization-policy` → LEARN-033
- `autonomy` → LEARN-006
- `backlog-completion` → LEARN-031, LEARN-062
- `blocker-assessment` → LEARN-029
- `branch-lifecycle` → LEARN-031
- `breakpoints` → LEARN-001
- `carga` → LEARN-059
- `ci-cd` → LEARN-004
- `ciclo-de-estados` → LEARN-056
- `cierre` → LEARN-057
- `claves-foraneas` → LEARN-061
- `client-components` → LEARN-028
- `comprehensive-evaluation` → LEARN-029
- `concurrencia` → LEARN-059
- `configuration` → LEARN-011
- `constraints` → LEARN-039
- `conteo-de-pruebas` → LEARN-041
- `contexto` → LEARN-058
- `contraste` → LEARN-052
- `credenciales` → LEARN-049
- `criterios-de-aceptacion` → LEARN-057
- `critical-blocker` → LEARN-027
- `critical-fix` → LEARN-028
- `css` → LEARN-036
- `css-exact-measures` → LEARN-045
- `css-fix` → LEARN-034
- `css-grid-placement` → LEARN-030
- `css-media` → LEARN-001
- `datos-nivel-2` → LEARN-048
- `decisions` → LEARN-006
- `dependencias` → LEARN-062
- `deployment` → LEARN-004, LEARN-009, LEARN-018
- `despliegue` → LEARN-053
- `e2e` → LEARN-058
- `ensayo` → LEARN-055
- `entorno` → LEARN-050, LEARN-051, LEARN-054, LEARN-059
- `entorno-local` → LEARN-043
- `evidencia` → LEARN-047, LEARN-057, LEARN-060
- `falso-rojo` → LEARN-054, LEARN-055, LEARN-059
- `falso-verde` → LEARN-042, LEARN-046, LEARN-047, LEARN-050, LEARN-051, LEARN-052, LEARN-053, LEARN-057, LEARN-061, LEARN-062
- `file-asset` → LEARN-021
- `foco` → LEARN-058
- `gate` → LEARN-016, LEARN-048, LEARN-059
- `gates` → LEARN-044
- `GD-1a` → LEARN-022
- `GD-1b` → LEARN-021, LEARN-022
- `gemini` → LEARN-019, LEARN-021, LEARN-051
- `gh` → LEARN-049
- `github` → LEARN-049
- `gobernanza` → LEARN-047
- `governance` → LEARN-023
- `grid` → LEARN-002
- `grid-architecture` → LEARN-030
- `guc-scope` → LEARN-007
- `historia` → LEARN-039
- `ia` → LEARN-051
- `iconography` → LEARN-014
- `identidad` → LEARN-003
- `identity` → LEARN-004, LEARN-009
- `input-state` → LEARN-013
- `instruction-parsing` → LEARN-006
- `integracion` → LEARN-043
- `integration` → LEARN-024
- `integration-verification` → LEARN-031
- `isotipo` → LEARN-052
- `issues` → LEARN-047
- `L4` → LEARN-020
- `l4-completion` → LEARN-032
- `l4-cycle` → LEARN-045
- `L4-cycle` → LEARN-023
- `landing` → LEARN-052
- `latencia` → LEARN-051
- `layout` → LEARN-002
- `learning-loop` → LEARN-020
- `lucide` → LEARN-014
- `marca` → LEARN-052
- `memory-graph` → LEARN-046
- `merge` → LEARN-041
- `metrics` → LEARN-016
- `migraciones` → LEARN-039, LEARN-053, LEARN-054, LEARN-055, LEARN-061
- `multi-tenant` → LEARN-007, LEARN-048, LEARN-058, LEARN-061
- `multitenant` → LEARN-003
- `nestjs` → LEARN-035
- `next-13-routing` → LEARN-028
- `onda1` → LEARN-018
- `operator-workflow` → LEARN-033
- `orphan-routes` → LEARN-016
- `orquestacion` → LEARN-050
- `p-16` → LEARN-016
- `p-20` → LEARN-014
- `P-27` → LEARN-019
- `params-handling` → LEARN-028
- `params-routing-error` → LEARN-027
- `permisos` → LEARN-053, LEARN-055
- `postgres` → LEARN-007, LEARN-061
- `preflight` → LEARN-054
- `privacidad` → LEARN-037, LEARN-056
- `proceso` → LEARN-043
- `process-error` → LEARN-024
- `produccion` → LEARN-042, LEARN-053, LEARN-055
- `production` → LEARN-004, LEARN-009, LEARN-011, LEARN-018, LEARN-019, LEARN-020, LEARN-025
- `production-audit` → LEARN-029, LEARN-030
- `production-bug` → LEARN-027
- `production-ready` → LEARN-023
- `production-state` → LEARN-032
- `production-ux` → LEARN-026
- `prompt-injection` → LEARN-022
- `pruebas` → LEARN-050
- `puerta` → LEARN-062
- `puertas` → LEARN-041
- `qa` → LEARN-025, LEARN-043
- `qa-adversarial` → LEARN-042
- `r3-implementation` → LEARN-033
- `rate-limiting` → LEARN-019
- `recibos` → LEARN-053
- `regla-del-dueno` → LEARN-049, LEARN-050
- `regresion` → LEARN-058
- `responsive` → LEARN-001, LEARN-025
- `responsive-audit` → LEARN-045
- `responsive-design` → LEARN-034
- `responsive-verified` → LEARN-030
- `retractacion` → LEARN-060
- `retrieval` → LEARN-046
- `revalidacion` → LEARN-058
- `rls` → LEARN-007, LEARN-040, LEARN-048, LEARN-056, LEARN-061
- `rotulos` → LEARN-056
- `runbook` → LEARN-053, LEARN-055
- `schema` → LEARN-012
- `security` → LEARN-007, LEARN-011, LEARN-022
- `security-definer` → LEARN-040
- `sesiones` → LEARN-039
- `session-complete` → LEARN-023
- `session-summary` → LEARN-020, LEARN-032
- `shell` → LEARN-001, LEARN-002
- `sidenav` → LEARN-001, LEARN-002
- `small-n` → LEARN-037
- `smoke` → LEARN-051
- `storage` → LEARN-022
- `stubs` → LEARN-041
- `supervision` → LEARN-057, LEARN-060
- `table-layout` → LEARN-034
- `tablero` → LEARN-049, LEARN-062
- `test-refactor` → LEARN-021
- `testing` → LEARN-008, LEARN-013
- `timing` → LEARN-013
- `tipografia` → LEARN-052
- `tokens` → LEARN-036, LEARN-052
- `topbar` → LEARN-001, LEARN-002
- `topbar-search-fixes` → LEARN-045
- `triggers` → LEARN-040
- `turbo` → LEARN-059
- `typescript` → LEARN-035
- `ui-issues` → LEARN-026
- `user-flow-testing` → LEARN-029
- `user-flows` → LEARN-026
- `userEvent` → LEARN-013
- `ux-ui` → LEARN-025
- `validation` → LEARN-008, LEARN-012, LEARN-022
- `verification` → LEARN-014, LEARN-044
- `verification-required` → LEARN-024
- `verify` → LEARN-004, LEARN-038, LEARN-054
- `vigilancia` → LEARN-042
- `visibilidad` → LEARN-056
- `visual-audit` → LEARN-034
- `vitest` → LEARN-013
- `vt_dev` → LEARN-054

## Recibos de ejecución (memoria episódica)

_Se recuperan con `pnpm memoria buscar` igual que las lecciones, con menos peso: dicen qué se intentó y con qué veredicto._

- `run-2026-10-03-modelo-real-298` — [recibo · KEEP · PARTIAL] Veredicto del modelo de datos real (MER y MR), de la necesidad hacia afuera
- `run-2026-09-29-memory-graph` — [recibo · KEEP · PARTIAL] Memory Graph: ordenar la memoria de agentes para que «no recuerdo» y «no encuentro» sean respuestas distintas, con recuperación multiruta medida
- `run-2026-09-28-datos-n2-d0` — [recibo · PARTIAL · BLOCKED] Datos nivel 2 — D0 (diagnóstico de madurez) + skill verificar-datos
- `run-2026-09-24-check-learning-gate` — [recibo · KEEP · PARTIAL] Reparar la puerta del protocolo L4: check:learning rojo, prueba S-011 sin cargar, CLI de recuperación que salía al importar
- `run-2026-09-24-fix-aipanel` — [recibo · KEEP · VERIFIED_DONE] Fix AiPanel test failures — apply LEARN-013 userEvent timing pattern
- `run-2026-09-24-fix-run-receipts` — [recibo · KEEP · VERIFIED_DONE] L4 Agent Learning Loop — Fix broken run receipts schema
- `run-2026-09-24-gate-blocked` — [recibo · PARTIAL · BLOCKED_BY] Execute pnpm gate (full verification) after Docker + BD startup
- `run-2026-09-24-p20-lucide-verify` — [recibo · KEEP · VERIFIED_DONE] P-20 verification — confirm Lucide already applied and complete
- `run-2026-09-24-p27-gemini-verify` — [recibo · PARTIAL · VERIFIED_PARTIAL] P-27 verification — Gemini API key and configuration
- `run-2026-09-23-capabilities-99` — [recibo · KEEP · PARTIAL] #99: /capabilities endpoint threshold (small-N, P-16)
- `run-2026-09-23-openapi-vs-nest` — [recibo · INCONCLUSIVE · PARTIAL] Issue #71: OpenAPI rutas (35) vs Nest endpoints (~205)
- `run-2026-09-23-pgsslmode-178` — [recibo · PARTIAL · PARTIAL] Issue #178: Production config security — PGSSLMODE=disable inadecuado para prod
- `run-2026-09-23-topbar-responsive` — [recibo · KEEP] TopBar responsive: align breakpoint to 768px with SideNav
- `run-2026-09-23-ui-126-components` — [recibo · PARTIAL · IN_PROGRESS] #126: UI — 7 componentes nuevos (ContextChip, AppShell, NavItem, PageHeader, SegmentedFilter, ErrorPanel, AiPanel)

## Estado

- **ACTIVE** (58): LEARN-001, LEARN-002, LEARN-003, LEARN-004, LEARN-006, LEARN-007, LEARN-008, LEARN-009, LEARN-011, LEARN-012, LEARN-013, LEARN-014, LEARN-016, LEARN-018, LEARN-019, LEARN-020, LEARN-021, LEARN-022, LEARN-023, LEARN-024, LEARN-025, LEARN-026, LEARN-027, LEARN-028, LEARN-029, LEARN-030, LEARN-031, LEARN-032, LEARN-033, LEARN-034, LEARN-035, LEARN-036, LEARN-037, LEARN-038, LEARN-039, LEARN-040, LEARN-041, LEARN-042, LEARN-043, LEARN-044, LEARN-045, LEARN-046, LEARN-047, LEARN-048, LEARN-049, LEARN-050, LEARN-051, LEARN-052, LEARN-053, LEARN-054, LEARN-055, LEARN-056, LEARN-057, LEARN-058, LEARN-059, LEARN-060, LEARN-061, LEARN-062
- **SUPERSEDED** (2): LEARN-015, LEARN-017
- **INVALIDATED** (0): —
