# Implementation Plan: Canal territorial de ingesta

**Branch**: `005-canal-territorial` | **Date**: 2026-10-20 | **Spec**: [spec.md](spec.md)

**Input**: `gobernanza/propuestas/PROPUESTA_CANAL_TERRITORIAL_2026-10-19.md`

**Método**: [github/spec-kit](https://github.com/github/spec-kit), camino largo `specify → clarify → plan → checklist → tasks → analyze → implement → converge`. Este archivo es el plan. **No hay `tasks.md`**: las tres aclaraciones de la spec bloquean el desglose. Implementar ahora construiría la puerta con el autor, el validador o el umbral sin decidir.

## Summary

Se extiende la plataforma que ya existe. No se crea otra. El trabajo nuevo es cómo nace un borrador (formulario y archivo) y qué organización puede traerlo. La secuencia `draft → structured → converted`, la sugerencia que una persona acepta, la admisión y el emparejamiento se reutilizan.

La propuesta del 19-10 dice que la lectura de la Seremi «ya existe» porque cualquier organización `estado` lee sin filtro territorial. Eso dejó de ser cierto el mismo diseño que cerró la observación: quien observa lee la ficha mínima y **no** puede filtrar por comuna, precisamente para no convertir el listado en un oráculo. El canal no debe reabrir ese filtro.

## Technical Context

**Language/Version**: TypeScript, NestJS en `apps/api`, Next.js en `apps/web`

**Primary Dependencies**: PostgreSQL 18, contrato OpenAPI en `specs/001-vs01/contracts/openapi.yaml`, catálogo CUT ya usado al crear una necesidad

**Storage**: las mismas tablas `organization`, `membership`, `need`. Cero tabla paralela de «necesidad comunal».

**Testing**: prueba HTTP del alta en borrador, del rechazo cruzado (404 indistinguible) y de la fila duplicada. `pnpm preflight` antes de cualquier suite. Una suite pesada a la vez.

**Target Platform**: la web y el API actuales. Sin aplicación móvil.

**Project Type**: web (API + front)

**Constraints**: `organizationId` jamás llega como autoridad desde el cliente. Rol y tipo de organización van atados (0085). Guardar no es publicar. small-N con suelo 5. Nada de datos personales en logs ni en el detalle de auditoría. `definicion/` no se edita. WIP=1.

**Scale/Scope**: piloto de 21 comunas. La meta de negocio (treinta días, diez emparejamientos) no es el criterio de construcción.

## Constitution Check

La constitución de este repositorio ya está escrita (`CLAUDE.md`, decisiones interinas, ledger). No se crea una segunda.

| Principio vigente | Cómo lo trata este plan | Estado |
|---|---|---|
| Una sola máquina de estados de la necesidad | El formulario y el archivo sólo crean `draft` | Pasa |
| Rol atado al tipo (0085, I-4) | Un tipo nuevo exige su rol en la misma migración. Hoy los tipos son `universidad`, `empresa`, `estado`, `operador` | Bloqueado por FR-006 |
| Quien observa no filtra por comuna (`need.service.ts`, condiciones de listado) | No se «arregla» la Seremi dándole el filtro que el código rechaza a propósito | Pasa, con corrección a la propuesta |
| Guardar ≠ publicar | La visibilidad del formulario es deseo | Bloqueado por FR-007 |
| small-N | El número de afectados no se publica como celda | Pasa |
| Cero dato sintético | El piloto usa las comunas reales del catálogo | Pasa |
| No desplegar ni migrar producción sin orden | Este plan no incluye go-live | Pasa |

## Project Structure

### Documentation (this feature)

```text
specs/005-canal-territorial/
├── spec.md
├── plan.md
├── research.md
└── checklists/requirements.md
```

`data-model.md`, `contracts/` y `tasks.md` se escriben cuando las tres aclaraciones tengan respuesta. Hasta entonces un contrato inventaría el autor del borrador.

### Source Code (repository root)

```text
apps/api/src/modules/needs/          # alta en borrador; no un módulo paralelo
apps/web/src/app/                    # formulario; la ruta pública depende de FR-006
db/migrations/                       # tipo nuevo + rol, sólo tras FR-006
packages/contracts/                  # el mapa rol↔tipo vive aquí y en 0085
specs/001-vs01/contracts/openapi.yaml
```

## Cómo se modifica la plataforma

Cuatro cortes, en este orden. El 2 y el 3 no empiezan si su aclaración sigue abierta.

### 1. Tipo de organización territorial (FR-006)

Hoy `vt_rol_que_corresponde_al_tipo` devuelve un rol por tipo y `NULL` para un tipo desconocido, que no autoriza nada. Un «actor territorial» sin fila en ese mapa no puede tener membresía.

Cuando se sepa si el gestor entra con cuenta:

- Si entra con cuenta: el tipo nuevo se ata a un rol de membresía ya existente o a uno nuevo, en migración y en `@vt/contracts`, y el formulario es una pantalla autenticada que crea el borrador en el contexto de esa organización. El `organizationId` lo pone la sesión.
- Si el formulario es anónimo: no se crea la organización desde el navegador. El borrador queda en un buzón de quien valida, sin membresía falsa, y la asociación a la comuna es un paso humano. Esa variante es otro corte de amenaza (abuso, datos personales sin sesión) y exige revisión de seguridad antes del go-live, como ya dice el riesgo de la propuesta.

### 2. Formulario que sólo crea borrador (FR-001 a FR-005)

Reutiliza el alta de necesidad que ya exige comuna de catálogo y que ya conserva el texto. Se añade el deseo de visibilidad como dato aparte del campo que manda. El gestor no recibe la acción de convertir ni la de ampliar visibilidad. La sugerencia de estructura sigue siendo la que ya emite el módulo de asistencia: si no responde, el borrador queda guardado.

### 3. Archivo (FR-008, FR-009)

Mismas columnas, una fila un borrador, informe de válidas / rechazadas / candidatas. La fusión no es automática. El umbral no se elige en el código «para salir del paso».

### 4. Observación (FR-011)

No se toca el listado del organismo `estado`. El canal no le agrega filtro por comuna ni le muestra el correo. La regla comercial de plazo y licencia queda fuera del código hasta que se firme.

## Lo que este plan no hace

- No abre `tasks.md` ni issues de construcción.
- No numera una migración.
- No responde las cuatro reglas de gobernanza de la propuesta (validador, visibilidad por defecto, plazo de la Seremi, sublicencias). Son decisión del equipo, pedida en la sección 13 de esa propuesta.
- No promete el mapa de calor ni la detección de brechas multi-comuna. La propia propuesta los deja fuera de esta puerta y dentro de la capacidad actual de indicadores.

## Complexity Tracking

| Violación | Por qué hace falta | Alternativa rechazada |
|---|---|---|
| Ninguna todavía | El tipo nuevo cabe en la regla rol↔tipo si FR-006 elige cuenta vinculada | Una plataforma paralela, descartada por la propuesta y por esta spec |
