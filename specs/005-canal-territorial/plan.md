# Implementation Plan: Canal territorial de ingesta

**Branch**: `005-canal-territorial` | **Date**: 2026-10-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/005-canal-territorial/spec.md` (aclaraciones Q1=A, Q2=A, Q3=A del 2026-10-20) · `gobernanza/propuestas/PROPUESTA_CANAL_TERRITORIAL_2026-10-19.md`

**Método**: [github/spec-kit](https://github.com/github/spec-kit), camino `specify → plan → tasks → implement → converge`. Este archivo se regeneró con `/speckit-plan` tras cerrar las tres aclaraciones; las versiones anteriores de `plan.md` y `research.md` se escribieron antes de tiempo y no contaban como salida del comando.

## Summary

Se extiende la plataforma que ya existe; no se crea otra (FR-004, FR-013). El trabajo nuevo es cómo nace un borrador del canal y quién lo gobierna después:

1. **Tipo `territorial`** en `organization.kind`, atado a `gestor_regional` en la misma regla de la migración 0085 y en su espejo de `@vt/contracts` (R2). El gestor entra con una cuenta ya vinculada a su organización territorial; el `organizationId` lo fija la sesión, nunca el cliente (FR-006, Q1=A).
2. **Formulario con sesión** que crea el borrador reutilizando `POST /needs`. El servidor deriva el origen del contexto (`canal_formulario`), guarda el deseo de visibilidad aparte de la visibilidad que manda (FR-003), y exige comuna de catálogo, sector, texto y correo de la organización (FR-001).
3. **Validación por mandato**: una tabla de configuración (`canal_validador`) dice qué organización valida en el piloto (UNACH-VCM, Q2=A). Quien valida admite (`draft → structured`, visibilidad por defecto `ecosystem`, `public` sólo si lo fija), pide antecedentes (queda en `draft` con constancia) o archiva (`draft → archived`). La transición `draft → structured` no existe hoy como endpoint: se construye acotada a necesidades del canal (verificado 20-10: ningún módulo asigna `structured` ni `archived`).
4. **Carga por archivo** con las columnas del formulario, modo ensayo por defecto como la ingesta de organizaciones (`apps/api/src/modules/organizaciones/ingesta.ts`). Cada fila válida crea un borrador atribuido a la organización territorial de esa comuna (resuelta por `organization.comuna_cut`); misma comuna + mismo sector que un borrador existente deja la fila como candidata a fusionar, sin umbral numérico y a decisión humana (FR-008, Q3=A). El informe cuadra: creadas + rechazadas + candidatas = filas.
5. **Observación intacta**: el organismo `estado` sigue sin filtro por comuna y con ficha mínima (`condicionesDeListado`, migración 0112). Este canal no le agrega nada (FR-011).

## Technical Context

**Language/Version**: TypeScript — NestJS 10+ en `apps/api`, Next.js en `apps/web`, contratos en `packages/contracts`. PostgreSQL 18.

**Primary Dependencies**: las que ya tiene el repo; nada nuevo. El patrón de referencia para la carga por archivo es la ingesta de organizaciones existente (`ingesta.ts`: separador `;`, BOM UTF-8, comillas, `\r\n`, tope de filas, ensayo por defecto).

**Storage**: tablas `organization`, `membership`, `need` existentes, extendidas. Tablas nuevas: `need_sector` (catálogo), `canal_validador` (mandato del piloto), `canal_carga` y `canal_carga_fila` (lotes del archivo y resultado fila a fila). Cero tabla paralela de «necesidad comunal».

**Testing**: pruebas HTTP en `apps/api/src/*.http.test.ts` (alta en borrador, rechazo cruzado 404 indistinguible, validación, fila duplicada, observación), prueba SQL en `db/tests/`, espejo contrato↔base en `rol-y-tipo-de-organizacion-http.test.ts` (E1). `pnpm preflight` antes de cualquier suite y una sola suite pesada a la vez (candado `.vt-suite.lock`).

**Target Platform**: la web y el API actuales. Sin aplicación móvil, sin segunda plataforma (FR-013).

**Project Type**: web (API + front).

**Performance Goals**: ninguno nuevo; el objetivo de <3 minutos del formulario es métrica de usuario (SC-001), no de sistema.

**Constraints**: `organizationId` jamás del cliente (constitución III; ADR-026). Rol atado al tipo (constitución XII; 0085). Guardar ≠ publicar (constitución IV). Small-N: `estimated_beneficiaries` nunca se publica como celda bajo el suelo y ausencia ≠ 0 (constitución V). Cero dato sintético (constitución VI): la regla de deduplicación no inventa umbral. Nada de PII en logs ni en `audit_event.detail`. `definicion/` no se edita (constitución I). No despliegue ni migración de producción en este plan (constitución IX).

**Scale/Scope**: piloto de 21 comunas de Ñuble. La meta de negocio (treinta días, diez emparejamientos) no es criterio de construcción.

## Constitution Check

*GATE: pasa antes de la Fase 0 y se reevalúa tras la Fase 1. Constitución vigente: `.specify/memory/constitution.md` v1.0.0 (2026-10-20).*

| Principio | Cómo lo trata este plan | Estado |
|---|---|---|
| I. Baseline congelado | Nada toca `definicion/`. | Pasa |
| II. Jerarquía de fuentes | La spec 005 manda sobre la propuesta donde difieren (formulario con sesión vs público, Q1=A). | Pasa |
| III. organizationId del servidor | `POST /needs` canal toma la organización del contexto de sesión; el cuerpo no lleva organizationId. La resolución comuna→organización en la carga la hace el servidor. | Pasa |
| IV. Guardar ≠ publicar | El borrador nace `private`; el deseo del gestor vive en `desired_visibility` y no gobierna; la visibilidad efectiva la fija quien valida. | Pasa |
| V. Small-N | `estimated_beneficiaries` es dato de entrada; los agregados existentes (M10) ya aplican el suelo k=5 y `null` en ausencia. Este plan no añade agregado nuevo. | Pasa |
| VI. Cero dato sintético | Catálogo de sectores = lista de la propuesta §5.1; deduplicación sin umbral inventado; seeds sólo de desarrollo sobre catálogos reales (CUT). | Pasa |
| VII. WIP=1 | Una pieza por tarea; árbol propio del constructor. | Pasa |
| VIII. Una suite a la vez | Verificación con `pnpm preflight` previo; candado impuesto por scripts. | Pasa |
| IX. Producción con orden | El plan no incluye go-live ni migraciones de producción; numera nada. | Pasa |
| X. Gate del concilio | Este plan se somete al gate con CONTRA antes de implementar. | Pasa |
| XI. CONTRA objeta | El mejor argumento en contra se documenta en Complexity Tracking. | Pasa |
| XII. Rol atado al tipo | `territorial → gestor_regional` entra por `vt_rol_que_corresponde_al_tipo` y su espejo en `@vt/contracts`, verificados tipo por tipo por la prueba E1. | Pasa |

## Project Structure

### Documentation (this feature)

```text
specs/005-canal-territorial/
├── spec.md                 # /speckit-specify (cerrada 2026-10-20)
├── plan.md                 # este archivo (/speckit-plan)
├── research.md             # Fase 0 (/speckit-plan)
├── data-model.md           # Fase 1 (/speckit-plan)
├── quickstart.md           # Fase 1 (/speckit-plan)
├── contracts/              # Fase 1 (/speckit-plan)
│   ├── formulario.md
│   ├── validacion.md
│   ├── carga.md
│   └── candidatas.md
├── tasks.md                # /speckit-tasks (no lo crea /speckit-plan)
└── checklists/
    └── requirements.md
```

### Source Code (repository root)

```text
apps/api/src/
├── modules/needs/             # crearNecesidad se extiende (origen canal, campos canal);
│                              # validación y transiciones del canal; sin módulo paralelo de "necesidades comunales"
├── controllers/               # needs.controller.ts (POST /needs canal) y canal-territorial.controller.ts nuevo
├── modules/organizaciones/    # ingesta.ts: patrón reutilizado por el parser del archivo
└── common/                    # policy guard (need.create empresa|territorial; need.validate nuevo)

apps/web/src/
├── app/(protected)/canal-territorial/   # nueva: nueva / validacion / carga / candidatas
├── services/canal-territorial.ts        # cliente del API vía proxy BFF
└── components/NeedForm.tsx              # selector Región→Comuna (CUT) reutilizado

packages/contracts/src/
└── tipo-de-organizacion.ts    # + territorial en TIPOS, ROL_POR_TIPO, frase; espejo verificado por E1

db/migrations/                 # la siguiente migración libre (verificada contra origin/main; NO numerada aquí)
db/tests/                      # rol-y-tipo-de-organizacion.sql + suite nueva del canal
```

**Structure Decision**: la web y el API actuales, sin opciones alternativas. La decisión de no crear un módulo paralelo ni una tabla paralela de necesidades es la contribución central de este plan (FR-004).

## Complexity Tracking

> Sin violaciones que justificar: las tablas y columnas nuevas son las que FR-001, FR-003, FR-006, FR-007 y FR-008 exigen. El argumento CONTRA más fuerte y su respuesta:

| Cuestión CONTRA | Argumento en contra | Respuesta del plan |
|---|---|---|
| ¿Por qué 3 tablas nuevas y no cero? | `canal_carga`/`canal_carga_fila` podrían evitarse importando a ciegas y reportando por correo | SC-004 exige que el informe cuadre fila a fila y que una candidata espere decisión humana persistida; eso no cabe en `audit_event` (append-only, sin PII, sin estados) ni en columnas de `need` |
| ¿Por qué catálogo `need_sector` y no un CHECK? | Un CHECK enum es menos superficie | La propuesta cierra la lista con «…»: la taxonomía crecerá; un CHECK fuerza migración por cada sector nuevo y la deduplicación (Q3=A) necesita un código estable, no texto libre |
| ¿Por qué `canal_validador` y no una constante de código con el id de UNACH? | Una fila de configuración es más partes móviles | Constitución III y política de cero hardcoding: el mandato es dato, no código; el piloto lo siembra con la Universidad Adventista de Chile (seed-dev) y cambiar de validador no toca código |
| ¿Por qué extender `POST /needs` y no un endpoint propio? | Mezcla dos pobladores en una ruta | El cuerpo del canal es un `NeedDraftInput` más campos opcionales; el servidor deriva el origen del contexto (`ctx.organizationKind`), así la ruta no decide nada por el cliente |

## Reevaluación post-diseño (Fase 1)

El diseño de Fase 1 (data-model.md y contracts/) no introduce violaciones nuevas: los contratos repiten «organizationId nunca en el cuerpo», «404 indistinguible para quien no es dueño ni validador» (FR-010) y «visibilidad por defecto ecosystem, public sólo por decisión del validador» (Q2=A). Gate de constitución: **pasa**.
