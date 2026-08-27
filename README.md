# VinculaTerritorio — Repositorio de definición y construcción

Plataforma de vinculación universidad–territorio (Ñuble/Biobío, Chile): necesidades y desafíos territoriales, matching asistido por IA con humano en el circuito, e indicadores de impacto para instituciones, GOREs y empresas.

**Estado (27-08-2026):** definición V1.0 congelada y verificada · Fase F0 (reestructura SDD) cerrada · VS-01 en preparación · estado del Gate G0 del plan: sin acta en el corpus (P-02)

## Mapa del repositorio

| Ruta | Qué es | Autoridad |
|---|---|---|
| [definicion/](definicion/) | Base documental congelada: DMR V1.0, 367 requisitos (MRR), arquitectura B1–B4, 13 anexos con manifiesto SHA-256 (verificado 13/13), ejecución C1/D1/E1, gobernanza y planificación. **Solo lectura.** | Fuente congelada |
| [definicion/INDICE_DEFINICION.md](definicion/INDICE_DEFINICION.md) | Índice clasificado de los 63 documentos (tipo, tema, rol, estado) | Índice |
| [vinculaterritorio-repo/](vinculaterritorio-repo/) | **Base final unificada de código y evidencia técnica**: migraciones 0001–0003, suite cross-tenant, 10 ADR, infra staging, monorepo pnpm/turbo. Toda integración pasa por criterio experto de los tres roles (UI/BI/BE) y gate. | Código/evidencia |
| [gobernanza/](gobernanza/) | Proceso SDD: prompt de arranque, ledger append-only, estado de sesión, conciliaciones, preguntas abiertas, actas de gates | Proceso |
| [specs/](specs/) | Specs vigentes `S-###` por slice (F1/F2; citan IDs `VT-*`). Ante conflicto con `definicion/`, manda `specs/` **con la conciliación citada** | Spec vigente |
| [data/](data/) | Modelo de datos destilado: catálogo de entidades, ERD, diccionario (F1) | Derivado |
| [AUDITORIA_MULTIROL_2026-08-27.md](AUDITORIA_MULTIROL_2026-08-27.md) | Auditoría multi-rol (UI/BI/BE) sobre el corpus completo — insumo obligatorio del proceso | Auditoría |

Los ADR viven en [vinculaterritorio-repo/docs/adr/](vinculaterritorio-repo/docs/adr/) (único hogar de ADR; no se duplica).

## Invariantes (resumen — texto completo en [gobernanza/PROMPT_ARRANQUE.md](gobernanza/PROMPT_ARRANQUE.md))

1. `definicion/` no se edita: lo que esté mal ahí se concilia en [gobernanza/CONCILIACIONES.md](gobernanza/CONCILIACIONES.md).
2. Evidencia o silencio: todo se ancla a ruta + sección; lo ausente se marca `[VACÍO: …]`.
3. Cero dato sintético.
4. Los IDs `VT-*` (367 del MRR) no se renumeran; las specs `S-###` los citan.
5. WIP = 1 · BoundedLoop = 3.
6. Estado en archivo: [gobernanza/SESSION_STATE.json](gobernanza/SESSION_STATE.json) + [gobernanza/LEDGER.md](gobernanza/LEDGER.md).
7. Las decisiones humanas viven en [gobernanza/PREGUNTAS_ABIERTAS.md](gobernanza/PREGUNTAS_ABIERTAS.md); el agente no las contesta.

## Reglas no negociables del dominio

Multi-tenancy y RLS en toda tabla · nada de PII en logs · ninguna sugerencia de IA se incorpora sin acción del usuario (WF-06) · umbrales small-N antes de habilitar comparaciones · Ley 21.719 vigente 01-12-2026.

## Cómo retomar el trabajo

```
Continúa desde gobernanza/SESSION_STATE.json. Fase actual: F<n>. WIP=1.
```

Una fase por sesión. No se abre la fase siguiente sin cierre de gate (actas en [gobernanza/gates/](gobernanza/gates/)). Los MCP del proyecto están declarados en [.mcp.json](.mcp.json) — ver [gobernanza/MCP_SETUP.md](gobernanza/MCP_SETUP.md).
