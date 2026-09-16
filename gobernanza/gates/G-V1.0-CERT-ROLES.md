# Certificación E2E por roles — plantilla F7 (2026-09-15)

## Veredicto de esta pasada

**NO EJECUTADO en navegador** (stack local/Docker no levantado; Actions #94).

Fixtures alineados en código (F1):

- `e2e/m03-necesidades.spec.ts` — cuenta `main a[href=/needs/new]` (no el rail).
- `e2e/cuenta-y-seguridad.spec.ts` — `POST …/platform/actions/claim` si Carla aún no es platformAdmin; MFA sigue siendo bloque de lectura (no se finge activo).

## Matriz a completar en local (corpus + `entrarComo`)

| Persona | Rol | Org | Rutas mínimas | OK/ROTO |
|---|---|---|---|---|
| Rodrigo | representante_empresarial | Agrícola | `/needs`, `/needs/new`, CTA rail | |
| María | gestor_institucional | UnACh | `/needs/[id]`, `/agreements` expandido (ancho título >200px) | |
| María | gestor_regional | ST | `/mi-trabajo`, sin bandeja P-05 | |
| Carla | gestor_institucional | UBB | tenant aislado; `/admin/seguridad` tras claim | |
| Platform | act-as | — | `/admin#consumo-ia` (ya no `/admin/ai-usage`) | |

Comando:

```
pnpm --dir apps/web exec playwright test e2e/cuenta-y-seguridad.spec.ts e2e/m03-necesidades.spec.ts e2e/m06-convenios.spec.ts e2e/vs01-aceptacion.spec.ts
```

Prod autenticado: bloqueado por **#67**.

## Fix layout convenios (F6 raíz)

- `ChallengeMatching.module.css` `.fila { flex-wrap: wrap }`
- `AgreementsList.module.css` `.detalle { width/max-width: 100% }`
