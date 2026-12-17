# Design System VS-01 — Claude Design + pantallas

**Estándar de presentación (pantallas de trabajo):** [`ESTANDAR_PRESENTACION.md`](./ESTANDAR_PRESENTACION.md). Un solo patrón para toda la plataforma (PageHeader, SegmentedFilter, tabla de `NeedsList.module.css`, Badge, EmptyState, BloqueAlta, ResumenCifras). Referencia canónica: Necesidades.

Los previews `01..10-*.html` son **átomos** (Entrega 1). No son la GUI de producto.

| Archivo | Qué es |
|---|---|
| `tokens/tokens.css` | Código de producción (espejo en `packages/ui`) |
| `vt-app.css` | Shell compartido (solo semánticos) |
| `30-shell.html` | Chrome 1440 / 390, IA degradada, tema |
| `31-acceso-contexto.html` | WF-01/02 — password, revocada disabled |
| `32-mi-trabajo.html` | WF-03/04 — enlace real en título, cards en 390 |
| `33-necesidad-ia.html` | WF-05..07 — org readonly, territorio, HITL aplicar=editado |
| `34-conversion-historial.html` | WF-08..10 — stepper, modal irreversible, timeline |

C1 `definicion/.../prototipo.html` es histórico. Prompts: `../handoff/PROMPT_CLAUDE_DESIGN.md`. Skill Cursor: `.cursor/skills/claude-design-vt/`.
