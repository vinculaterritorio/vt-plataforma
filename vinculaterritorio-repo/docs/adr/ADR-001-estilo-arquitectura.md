# ADR-001 — Estilo de arquitectura: monolito modular

- **Estado:** Aceptado
- **Fecha:** 2026-08-17
- **Decisores:** Principal Software Architect / Tech Lead
- **Origen:** Architecture Baseline V1.0 §3 y §71 (ADR 001 fundacional)
- **Requisitos:** VT-NFR-SCAL-001 · VT-REQ-E2E-001

## Contexto

V1.0 comprende 13 módulos que deben entrar en producción como un producto **único, configurable y multi-tenant**, con un flujo de valor que atraviesa casi todos ellos (necesidad → desafío → capacidades → matching → proyecto → evidencia). El equipo inicial es pequeño y la prioridad del baseline es entregar un recorrido completo y verificable, no maximizar la independencia de despliegue.

El DMR §9 fija además dos principios que condicionan la elección: *arquitectura modular e integrada* y *un único producto, no codebases por cliente o región*.

## Alternativas consideradas

| Alternativa | A favor | En contra | Descartada porque |
|---|---|---|---|
| Microservicios desde el inicio | Escalado y despliegue independientes | Multiplica la superficie de fallo, complica transacciones cruzadas y el aislamiento multi-tenant; exige madurez operativa que aún no existe | El coste operativo no se justifica antes de conocer los límites reales de carga |
| Monolito clásico sin fronteras internas | Máxima velocidad inicial | Los módulos se acoplan y el sistema se vuelve irreversible | Contradice el principio de arquitectura modular del DMR §9 |
| **Monolito modular + servicios administrados** | Fronteras explícitas entre módulos con un solo despliegue; permite extraer un módulo si la carga lo exige | Requiere disciplina para que las fronteras no se erosionen | **Elegida** |

## Decisión

La aplicación se construye como **monolito modular**: un despliegue de API (`vt-api`), uno de web (`vt-web`) y uno de trabajos asíncronos (`vt-worker`), con los 13 módulos separados por fronteras explícitas dentro del mismo repositorio y proceso.

Los módulos **sólo** se comunican a través de contratos publicados en `@vt/contracts`. Está prohibido importar el interior de otro módulo.

Queda explícitamente fuera de V1.0: microservicios, service mesh y bases de datos por módulo.

## Consecuencias

**Positivas.** Una transacción puede abarcar varios módulos sin coordinación distribuida, lo que es decisivo para la conversión Need → Challenge. El aislamiento multi-tenant se aplica en un solo lugar. La operación es sencilla.

**Negativas.** Todo escala junto y una regresión afecta a todo el despliegue. Se mitiga con las fronteras de módulo, la suite de pruebas y el despliegue por revisión de Pull Request.

**Obliga a revisar este ADR:** que un módulo necesite un perfil de escalado radicalmente distinto, o que el tiempo de CI deje de ser tolerable.

## Verificación

Chequeo automático de dependencias en CI: ningún import cruza de `modules/<a>/**` a `modules/<b>/**` salvo por `@vt/contracts`. Implementado en `scripts/check-boundaries.mjs` y ejecutado en el job `lint`.
