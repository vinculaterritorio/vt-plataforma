# ADR-045 — Identidad canónica y vinculación de identidades

- **Estado:** Aceptado
- **Fecha:** 2026-08-17
- **Decisores:** IAM Architect · Data Architect
- **Origen:** Architecture Baseline V1.0 §24–§25 y §74 (ADR 045)
- **Requisitos:** VT-IAM-RF-001 (P0) · VT-IAM-RF-002 · VT-M01-RF-003 · VT-DAT-003 · VT-INT-IAM-001

## Contexto

Una misma persona puede acceder hoy con correo institucional, mañana con Google y más adelante con el SSO de otra universidad. Si cada mecanismo crea una persona nueva, se rompen la atribución histórica, las membresías y la auditoría.

El DMR exige **identidad canónica única por persona** e identificadores internos estables que no se sustituyan por referencias externas (VT-DAT-003, VT-M01-RF-010).

## Decisión

Se separan tres conceptos en tres tablas:

| Entidad | Qué representa |
|---|---|
| `person` | La persona real, con su identificador interno estable |
| `vt_identity` | Su identidad canónica dentro de la plataforma |
| `authentication_identity` | Cada mecanismo externo de acceso (`sub` de Auth0, proveedor, correo verificado) |

El flujo es: `sub` de Auth0 → `authentication_identity` → `vt_identity`. **Varias** filas de `authentication_identity` pueden apuntar a la misma identidad canónica.

Reglas:

1. La vinculación automática sólo procede con **correo verificado por el proveedor** y coincidencia exacta.
2. Cualquier caso dudoso **no** se vincula solo: queda pendiente de un proceso controlado con intervención humana (HITL-3 del DMR §32).
3. Nunca se crean duplicados silenciosos.
4. Desactivar una persona o una membresía **revoca el acceso pero conserva la atribución histórica** (VT-IAM-RF-010).

## Consecuencias

**Positivas.** El historial y la auditoría permanecen coherentes aunque cambie el mecanismo de acceso. Las membresías cuelgan de la identidad canónica, lo que hace natural el cambio de contexto.

**Negativas.** La vinculación dudosa exige un flujo administrativo que en V1.0 es manual. Se acepta: vincular de más es un fallo de seguridad; vincular de menos es una molestia.

## Verificación

`VT-TST-VS01-001` y `002` (el login fallido no crea identidad) y pruebas de vinculación: mismo correo verificado con dos proveedores resuelve a una sola `vt_identity`; correo no verificado no vincula automáticamente.
