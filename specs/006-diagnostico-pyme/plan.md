# Implementation Plan: Diagnóstico pyme — cuestionario de empresa anterior al párrafo

**Branch**: `006-diagnostico-pyme` (por crear en la corrida de implementación) | **Date**: 2026-10-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/006-diagnostico-pyme/spec.md` (aclaraciones Q1–Q5 cerradas por defecto el 23-10) · [`PROPUESTA_DIAGNOSTICO_PYME_2026-10-23.md`](../../gobernanza/propuestas/PROPUESTA_DIAGNOSTICO_PYME_2026-10-23.md) · [`ESPECIFICACION_DIAGNOSTICO_PYME_2026-10-23.md`](../../gobernanza/propuestas/ESPECIFICACION_DIAGNOSTICO_PYME_2026-10-23.md)

**Método**: [github/spec-kit](https://github.com/github/spec-kit), camino `specify → plan → tasks → implement → converge`. Este archivo es la salida de `/speckit-plan`.

## Summary

Se reutiliza la plataforma que ya existe; no se crea otra (S-005, S-007, `specs/001-vs01/spec.md:38,52-53`). El trabajo nuevo es un bloque de preguntas en la web y la semilla del objetivo:

1. **Bloque de preguntas en `NeedForm`**, antes del párrafo de descripción, todas a la vez (Q4). Ocho preguntas en código como puesto inicial (Q1): qué produce · dónde está el problema · a quién vende y a quién no llega · desde cuándo · qué intentó · qué puede poner · qué resultado busca. Se muestran sólo si la descripción está vacía (Q3) y sólo a `kind='empresa'`. La comuna del problema es opcional y del catálogo (Q2). Las respuestas se guardan en la descripción: **cero tabla nueva, cero columna**; la escala muere en el párrafo (FR-006).
2. **Guardado sin asistencia** con el endpoint de necesidades que ya existe (crear/actualizar borrador). Guardar primero; el asistente corre después sobre el borrador (Q5), con las cuatro clases existentes (`apps/api/src/modules/ai/gemini.adapter.ts:50-55`) y sin recibir nombre ni tipo de organización (VT-AI-PRIV-001, `apps/api/src/modules/ai/ai.port.ts:27-29`). **Sin cambios en el API ni en el asistente.**
3. **Semilla del objetivo**: el «resultado que busca» se conserva en el cliente y pre-rellena el campo objetivo del `ConvertStepper`, editable por la persona (misma regla que el objetivo del asistente: propuesta, no valor fijo, `ConvertStepper.tsx:33-45`). Al convertir viaja con la acción existente; el desafío nace `draft`+`private`.
4. **Lectura regional intacta**: la universidad lee la convertida y no la estructura (I-8); la observación del gobierno regional no se toca (I-29). Nada cambia en visibilidad (constitución IV).

## Technical Context

**Language/Version**: TypeScript — Next.js en `apps/web`; `apps/api` (NestJS) y `packages/contracts` sin cambios.

**Primary Dependencies**: las que ya tiene el repo; nada nuevo.

**Storage**: ninguna tabla nueva ni migración. Las respuestas viven en `need.description` (y `need.commune_cut` cuando hay comuna); la semilla del objetivo vive en el estado del cliente hasta la conversión, como hoy con el objetivo del asistente.

**Testing**: vitest de la web (`apps/web/vitest.config.ts`), pruebas de página sobre `NeedForm` y `ConvertStepper` siguiendo los patrones existentes (`apps/web/src/app/(protected)/needs/…`). `pnpm preflight` antes de cualquier suite y una sola suite pesada a la vez (candado `.vt-suite.lock`, constitución VIII).

**Target Platform**: la web y el API actuales. Sin aplicación móvil, sin segunda plataforma.

**Project Type**: web (front, con reutilización total de API).

**Performance Goals**: ninguno nuevo; el llenado guiado es métrica de usuario, no de sistema.

**Constraints**: `organizationId` jamás del cliente (constitución III). Guardar ≠ publicar (IV). Cero dato sintético (VI): el cuestionario no inventa datos ni semilla. Rol atado al tipo (XII): este plan no toca roles. El modelo no recibe organización (VT-AI-PRIV-001). Domicilio y cobertura los escribe la administración (I-32): el cuestionario no los pide. Sin go-live ni migraciones de producción (IX).

**Scale/Scope**: instrumento para cualquier `kind='empresa'`; el caso de recorrido es una pyme agrícola de Ñuble.

## Constitution Check

*GATE: pasa antes de implementar. Constitución vigente: `.specify/memory/constitution.md` v1.0.0.*

| Principio | Cómo lo trata este plan | Estado |
|---|---|---|
| I. Baseline congelado | Nada toca `definicion/`. | Pasa |
| II. Jerarquía de fuentes | La spec 006 y la especificación del 23-10 mandan sobre la propuesta donde difieren (Q1–Q5). | Pasa |
| III. organizationId del servidor | El borrador se crea en la organización del contexto; el cuestionario no envía `organizationId`. | Pasa |
| IV. Guardar ≠ publicar | El bloque enuncia que guardar no publica; la necesidad sigue naciendo privada. | Pasa |
| V. Small-N | Este plan no añade agregado nuevo. | Pasa |
| VI. Cero dato sintético | Las preguntas no fabrican datos; no hay seeds en este plan. | Pasa |
| VII. WIP=1 | Una pieza por corrida. | Pasa |
| VIII. Una suite a la vez | Preflight + candado existentes. | Pasa |
| IX. Producción con orden | El plan no incluye go-live ni migraciones. | Pasa |
| X. Gate del concilio | Este plan se somete al gate con CONTRA antes de implementar. | Pasa |
| XI. CONTRA objeta | El mejor argumento en contra está en Complexity Tracking y en la §7 de la spec. | Pasa |
| XII. Rol atado al tipo | Nada cambia roles ni el catálogo. | Pasa |

## Project Structure

### Documentation (this feature)

```text
gobernanza/propuestas/PROPUESTA_DIAGNOSTICO_PYME_2026-10-23.md      (el pedido)
gobernanza/propuestas/ESPECIFICACION_DIAGNOSTICO_PYME_2026-10-23.md (cierra Q1–Q5)
specs/006-diagnostico-pyme/spec.md   (qué y porqué; aclaraciones cerradas por defecto)
specs/006-diagnostico-pyme/plan.md   (este archivo)
```

### Source Code (repository root)

```text
apps/web/src/components/NeedForm.tsx          ← bloque de preguntas (lo único nuevo, con sus textos en código)
apps/web/src/components/ConvertStepper.tsx    ← la semilla pre-rellena el objetivo (editable)
apps/web/src/app/(protected)/needs/…          ← pruebas de página: bloque sólo con descripción vacía,
                                                guardado sin asistencia, comuna opcional,
                                                dos recorridos → dos textos distintos
(sin cambios en apps/api, packages/contracts ni db/migrations)
```

## Complexity Tracking

| Decisión | Por qué no la alternativa |
|---|---|
| Preguntas en código (Q1) | Una pantalla de administración de contenido sería superficie nueva con permisos y auditoría para un texto que cambia por decisión de producto, no por operación. |
| Guardar primero, asistir después (Q5) | Asistir sobre texto no guardado crearía un estado previo al borrador que la máquina de estados no tiene; S-005 nace del acto de guardar. |
| Sin tabla nueva | Las respuestas son el texto de la persona; persistirlas por separado invitaría a tratarlas como datos estructurados (la escala, el rubro) que la propuesta decidió no estructurar. |

**CONTRA (textual, de la §7 de la spec):** esto fabrica un segundo producto; el asistente acaba nombrando la dolencia; Agrosuper y un predio salen con el mismo párrafo. Respuesta en la spec §7 y en SC-001 (dos recorridos no pueden terminar en el mismo párrafo). Este plan no lo reabre.

## Reevaluación post-diseño (Fase 1)

La Fase 0 confirmó lo que la propuesta afirmaba: el API y el asistente ya sostienen todo el flujo después del guardado, y la conversión ya acepta objetivo. El diseño no añadió ningún endpoint, ninguna tabla y ningún cambio de modelo. Lo único construible de esta vuelta es el bloque de la web y la semilla del objetivo; por eso la spec tiene una sola historia P1.
