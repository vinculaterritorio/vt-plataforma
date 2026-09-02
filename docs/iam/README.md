# IAM — índice (no es el catálogo)

El catálogo canónico de **roles de membresía VS-01** vive en [`data/roles.md`](../../data/roles.md). Este directorio solo apunta. `docs/` no inventa roles.

| Tema | Dónde manda |
|---|---|
| `membership.role` (tres ids VS-01) | [`data/roles.md`](../../data/roles.md) |
| Cadena Persona → membresía → ámbito | DMR §14 (congelado en `definicion/`); destilado en [`data/modelo-logico.md`](../../data/modelo-logico.md) §1.1–1.5 |
| `organizationId` solo servidor | [ADR-026](../../vinculaterritorio-repo/docs/adr/ADR-026-request-context.md) |
| Autorización (deny-by-default; **no implementado** en HTTP) | [ADR-027](../../vinculaterritorio-repo/docs/adr/ADR-027-autorizacion.md) |
| Roles de conexión PG (`vt_app_runtime`) | [ADR-043](../../vinculaterritorio-repo/docs/adr/ADR-043-roles-base-datos.md) — no son roles de negocio |
| Identidad canónica | [ADR-045](../../vinculaterritorio-repo/docs/adr/ADR-045-identidad-canonica.md) |
| RLS | [ADR-042](../../vinculaterritorio-repo/docs/adr/ADR-042-rls.md) |
| Spec contexto / chip org+rol | [`specs/001-vs01/spec.md`](../../specs/001-vs01/spec.md) S-003 |
| Deuda runtime (`admin`/`member`, cookie que no autentica) | [`gobernanza/GAPS_VS01.md`](../../gobernanza/GAPS_VS01.md) |

**Contrato T-01:** no emitir `admin` ni `member`. Ver `data/roles.md` §4.
