# ADR-003 — Aislamiento multi-tenant

- **Estado:** Aceptado
- **Fecha:** 2026-08-17
- **Decisores:** Principal Architect · Security Architect · Data Architect
- **Origen:** Architecture Baseline V1.0 §28–§30 y §71 (ADR 003)
- **Requisitos:** VT-SEC-TEN-001 · VT-SEC-TEN-002 · VT-SEC-TEN-003 · VT-SEC-TEN-004 (todos P0)

## Contexto

VinculaTerritorio es multiinstitucional y multirregional desde el origen. Universidades, empresas, municipios y operadores regionales comparten la plataforma pero **no** deben verse entre sí, salvo autorización explícita. El principio rector del DMR §9 es *separación por defecto; colaboración por autorización*.

Una fuga de información entre organizaciones es un **bloqueador absoluto de liberación**: no existe versión que pueda publicarse con ese defecto presente.

## Alternativas consideradas

| Alternativa | A favor | En contra | Descartada porque |
|---|---|---|---|
| Una base de datos por tenant | Aislamiento físico máximo | Inviable con cientos de organizaciones; migraciones y consultas transversales se vuelven inmanejables | Contradice el producto único configurable |
| Un esquema por tenant | Buen aislamiento | Mismo problema de escala, con degradación del planificador | El número de tenants previsto es alto y variable |
| Sólo filtrado en la capa de aplicación | Simple | Un único `WHERE` olvidado produce la fuga | Deja la garantía en manos de la disciplina del programador |
| **Discriminador de tenant + RLS en PostgreSQL** | Aislamiento garantizado por el motor aunque la aplicación se equivoque | Exige rigor en roles y en el contexto de sesión | **Elegida** |

## Decisión

Todo objeto operacional lleva un **discriminador de tenant obligatorio** (`organization_id`, y `ecosystem_id` cuando aplique), y PostgreSQL aplica **Row Level Security** sobre esas columnas usando el contexto establecido por transacción.

El aislamiento se aplica en **todas** las superficies, no sólo en la base de datos: interfaz, backend, API, búsqueda, exportación, integraciones, IA, archivos y analítica (VT-SEC-TEN-004).

La colaboración autorizada amplía el acceso **al objeto compartido**, nunca al tenant completo (VT-SEC-TEN-003).

## Consecuencias

**Positivas.** Un error de la aplicación no basta para producir una fuga: hacen falta dos fallos simultáneos, en la aplicación y en la política. El modelo escala a muchos tenants sin multiplicar objetos de base de datos.

**Negativas.** Toda consulta depende de que el contexto de sesión esté correctamente establecido; si falta, la política deniega y la consulta devuelve vacío. Es el fallo seguro correcto, pero puede confundir durante el desarrollo, así que el error se registra explícitamente.

## Verificación

Suite `db/tests/cross-tenant.sql` y las pruebas `VT-TST-VS01-011` a `015`, ejecutadas en CI en cada Pull Request. Incluyen el caso rector: un usuario de la Organización A no puede leer un objeto privado de la Organización B **aunque conozca su identificador**.
