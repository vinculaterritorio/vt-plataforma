# ADR-022 — Monorepo con pnpm y Turborepo

- **Estado:** Aceptado
- **Fecha:** 2026-08-17
- **Decisores:** Tech Lead · DevSecOps
- **Origen:** Architecture Baseline V1.0 §10 y §73 (ADR 022); Paquete Coordinado §V, WP03
- **Requisitos:** deriva del principio del DMR §9 «un único producto, no codebases por cliente o región»

## Contexto

Web, API y worker comparten tipos, contratos, utilidades de autorización y observabilidad. Repositorios separados obligarían a publicar paquetes internos y a sincronizar versiones para cada cambio de contrato, justo en la fase donde los contratos cambian a diario.

## Decisión

Un **monorepo** con `pnpm` para dependencias y `Turborepo` para orquestar tareas con caché, con la estructura fijada por el Paquete Coordinado:

```
apps/       web · api · worker
packages/   contracts · ui · auth · config · observability · testing · ai-sdk · integration-sdk
infra/      OpenTofu (dev · staging · prod preparado)
db/         migrations · tests
docs/adr/   decisiones de arquitectura
```

`@vt/contracts` es el único punto por el que los módulos se comunican entre sí (ADR-001). La regla de dependencias se verifica automáticamente.

## Consecuencias

**Positivas.** Un cambio de contrato y sus consumidores viajan en el mismo Pull Request y CI los valida juntos. No hay publicación de paquetes internos.

**Negativas.** El tiempo de CI crece con el repositorio; se contiene con la caché de Turborepo y con ejecución por afectados. Requiere `CODEOWNERS` para que la propiedad del código siga siendo clara.

## Verificación

`pnpm -w turbo run lint typecheck test build` en cada Pull Request, más `scripts/check-boundaries.mjs` para la regla de dependencias entre módulos.
