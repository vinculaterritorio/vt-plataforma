# Tasks VS-01 — mapa spec → backlog existente

**Regla F2:** no se re-inventa el backlog; se mapea a `definicion/03_Ejecucion/D1_Backlog/D1_Backlog_VS-01.csv` (51 elementos: VT-US-0001..0010, VT-ES-0001..0026, VT-TST-VS01-001..015).

| Spec | User Stories | Engineering Stories | Tests |
|---|---|---|---|
| S-001 Autenticación | VT-US-0001 | VT-ES-0009 | VT-TST-VS01-001/002 |
| S-002 Identidad canónica | VT-US-0002 | VT-ES-0010 | (integración UNIQUE) |
| S-003 Contexto | VT-US-0003 | VT-ES-0011/0012/0013 | VT-TST-VS01-003/004 |
| S-004 Mi trabajo | VT-US-0004 | VT-ES-0014/0015 (policy) | VT-TST-VS01-011 |
| S-005 Need draft | VT-US-0005/0006 | VT-ES-0016/0017 | VT-TST-VS01-005/006/013 |
| S-006 Asistencia IA | VT-US-0007 | VT-ES-0020/0021 | VT-TST-VS01-007/008 |
| S-007 Conversión | VT-US-0008/0009 | VT-ES-0018/0019 | VT-TST-VS01-009/015 |
| S-008 Auditoría | VT-US-0010 | VT-ES-0022/0023 | VT-TST-VS01-010/014 |
| S-009 Aislamiento | — | VT-ES-0016/0025 | VT-TST-VS01-011..014 |
| Plataforma (sin spec funcional) | — | VT-ES-0001..0008, 0024, 0026 | smoke |

**Cobertura:** 10/10 US · 26/26 ES · 15/15 TST mapeados. Elementos de plataforma (monorepo, GCP, CI/CD) no llevan spec funcional: son WP01–WP08 de E1 y están parcialmente materializados en `vinculaterritorio-repo/` (D2/D3/D8/D9 🟡 del checklist).
