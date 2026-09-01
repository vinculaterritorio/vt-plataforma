# Gate G-R-1b — La industria registra la necesidad

**Fecha:** 2026-09-01 · **Rama:** `dev` · **Spec:** S-005 (VT-M03-RF-001) · **Destil:** C1 Brief L35–37, `data/roles.md` §1 · **BoundedLoop 1/3**.

## Veredicto: **APPROVE_WITH_FINDINGS**

Rodrigo (Agrícola Las Vegas, Ñuble) puede registrar una necesidad; guardar no publica. María (UnACh) ya no origina el ingreso: estructura el borrador existente. Carla no ve CTA de registro. PolicyGuard `need.create` = solo `representante_empresarial`.

## Verificado (ejecutado)

- `vitest` api: app + aceptacion.qa + spec-acceptance + admin-memberships → **62 passed | 6 skipped**
- `vitest` web `roles.test.ts` → 4/4
- `tsc` web → 0
- Playwright `vs01-aceptacion.spec.ts` → **3/3** (María estructura frambuesa; Rodrigo registra Bulnes; Carla sin formulario)

## CONTRA

1. **R1b-F1 (MAYOR de producto, no de este guard):** la universidad no puede estructurar la necesidad de Agrícola. RLS aísla por `organization_id`. Compartir/ecosistema = P-05 / B-01. No se inventó.
2. **R1b-F2:** `apply-suggestion` sigue en `need.update` (industria + gestor institucional). El panel IA se oculta a Rodrigo en UI; la API aún le permite aplicar. Destil fino “solo universidad estructura” no se forzó para no romper S-006 del tenant empresa.
3. **R1b-F3:** el seed UnACh sigue teniendo una necesidad placeholder (frambuesa). No se borra: corpus C1.

P-05 y P-26 intactas. A6 intacto (mock OIDC).

## Cierra / abre

Cierra: deuda `roles.md` §2 «cualquier membresía crea»; e2e María-como-origen. Abre: R1b-F1 (visibilidad inter-org), R-2-UI, R-4 A6-prep.
