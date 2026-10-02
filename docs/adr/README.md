# Registro de Decisiones de Arquitectura (ADR)

El Architecture Baseline V1.0 aprobó **60 decisiones a nivel Baseline** (§70–§74), agrupadas así:

| Rango | Origen | Materia |
|---|---|---|
| ADR 001–008 | B1 | Decisiones fundacionales |
| ADR 009–021 | B2 | Stack e infraestructura |
| ADR 022–040 | B3 | Estructura y componentes |
| ADR 041–060 | B4 | Seguridad, datos, IA y recuperación |

El §75 del Baseline establece que durante Sprint 0 estas decisiones deben convertirse en **ADR técnicos completos** con contexto, alternativas, decisión y consecuencias. Este directorio contiene esa formalización.

## Reglas

1. Un ADR **no puede contradecir** el DMR V1.0 ni el Architecture Baseline. Si la implementación exige apartarse de una decisión congelada, se abre un **CR-VT-XXXX**; no se resuelve escribiendo un ADR nuevo.
2. Toda decisión técnica nueva que afecte estructura, seguridad, datos o IA necesita ADR antes de mezclarse a `main`.
3. Un ADR aceptado no se edita: se sustituye por otro que lo referencia.
4. Cada ADR declara **cómo se verifica** en CI. Una decisión que nadie puede comprobar no está realmente tomada.

## Formalizados en este Sprint 0

Se priorizaron los que gobiernan el VS-01.

| ADR | Título | Estado |
|---|---|---|
| [ADR-001](ADR-001-estilo-arquitectura.md) | Estilo de arquitectura: monolito modular | Aceptado |
| [ADR-003](ADR-003-multi-tenancy.md) | Aislamiento multi-tenant | Aceptado |
| [ADR-022](ADR-022-monorepo.md) | Monorepo con pnpm y Turborepo | Aceptado |
| [ADR-026](ADR-026-request-context.md) | RequestContext como portador de identidad y ámbito | Aceptado |
| [ADR-027](ADR-027-autorizacion.md) | Autorización: Policy Engine con RBAC y ABAC | Aceptado |
| [ADR-042](ADR-042-rls.md) | Row Level Security como defensa en profundidad | Aceptado |
| [ADR-043](ADR-043-roles-base-datos.md) | Roles de base de datos y separación de privilegios | Aceptado |
| [ADR-045](ADR-045-identidad-canonica.md) | Identidad canónica y vinculación de identidades | Aceptado |
| [ADR-006](ADR-006-orquestacion-ia.md) | Orquestación de IA y Secure RAG | Aceptado |
| [ADR-054](ADR-054-memoria-ia.md) | Memoria de IA desactivada por defecto | Aceptado |
| [ADR-072](ADR-072-roll-forward.md) | El esquema sólo avanza: no hay migraciones de vuelta | Aceptado |
| [ADR-073](ADR-073-purga-de-tablas-de-servicio.md) | Las tablas de servicio se purgan solas, colgadas del tráfico | Aceptado |
| [ADR-076](ADR-076-membership-rls-escritura-por-organizacion.md) | `membership`: RLS que acota la escritura por organización y declara abierta la lectura | Aceptado; lectura enmendada por ADR-077 |
| [ADR-077](ADR-077-membership-lectura-con-autoridad-explicita.md) | `membership`: la lectura también necesita una autoridad explícita (inquilino, identidad, co-ejecutora, plataforma) | Aceptado |

Pendientes de formalizar: el resto de los 60, conforme se necesiten en los siguientes vertical slices.
