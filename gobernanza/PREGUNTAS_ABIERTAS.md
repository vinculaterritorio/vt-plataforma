# PREGUNTAS ABIERTAS — las contesta el dueño del proyecto, no el agente

Fuente: `AUDITORIA_MULTIROL_2026-08-27.md` §Preguntas abiertas (P-01..P-10) + F0 (P-11..P-13). Única fecha dura documentada en el corpus: **Ley 21.719 vigente 01-12-2026**.

| # | Pregunta | Quién decide | Qué bloquea | Fecha límite conocida |
|---|---|---|---|---|
| P-01 | ~~¿Dónde vive la copia canónica de `vinculaterritorio-repo`?~~ **Parcialmente respondida el 27-08**: importada a este repo (`2016919`). Restan workflows CI y confirmación de completitud → P-12. | Tech Lead + Sponsor | Verificabilidad de los 🟡 D2/D3/D8/D9/D11 | — |
| P-02 | ¿Sesionó el Gate G0 el 24-08? ¿Dónde queda el acta y qué decidió el Steering (fecha, capacidad, roster de aprobadores)? | Sponsor / Steering | Control del programa; KPI del libro V1.1 | — |
| P-03 | ¿Quién es el dueño de analítica/BI (métricas, tableros, small-N)? ¿Se acepta Product+Data compartido? (X-02) | Sponsor | BI-01/BI-02; specs D2/D3 de F1 | Antes de VS-03 |
| P-04 | ¿Se encarga el mapeo Ley 21.719 como parte de A4-OI-012, y a quién? (BE-03) | Legal + Privacy | Cumplimiento en go-live; A4-OI-011/012 | Vigencia 01-12-2026; plan día 85 = 12-11-2026 |
| P-05 | "Compartible con Secretaría Técnica" en WF-05: ¿se retira de VS-01 o se adelanta la policy? (X-01 / C-07) | Product + Tech Lead | Prototipo↔backlog VS-01 coherentes | Antes del gate C1-A |
| P-06 | Este repo (con el baseline congelado dentro) vive en la cuenta `vinculaterritorio`: ¿migra a la Org `dv-cl` al cerrar A4, o excepción en ANX-06? (X-05) | Sponsor + Tech Lead | Regla E1-WP01 "nada fuera de cuentas DV" | Cierre de A4 |
| P-07 | Las 4 prioridades mixtas P0/P1 (HZ-004 / C-04): ¿cuándo se normalizan y quién firma si alguna baja? | Requirements Lead | Definición de release blockers | Refinamiento D1 |
| P-08 | ¿Se autoriza la actualización viva de trazabilidad (sin CR) para C-01 (ANX-02↔Backlog P0) y C-02 (ANX-03↔59 decisiones B3/B4)? | Requirements Lead | Conciliación de registros rectores | Antes de Gate G/RC |
| P-09 | Accesibilidad (A4-OI-022): ¿se fija ya "WCAG 2.1 AA + últimos 2 majors de Chrome/Edge/Firefox/Safari"? | Product + UX | Cierre B6; design system en curso | — |
| P-10 | ¿Cuál es la primera ola del backlog P1 (199 sin historia) y entran VT-DAT-007, VT-INT-BI-001 y VT-M10-RF-001..005? | Product + Requirements Lead | Planificación post-VS-01 | — |
| P-11 | GitHub: sin plan Team no hay branch protection en repos privados → la regla "suite cross-tenant como condición de merge" no es exigible (checklist A4/G5). ¿Se contrata? | Sponsor (presupuesto A10) | C6/D2 del checklist; CI obligatoria | — |
| P-12 (precisada L-011) | **BE-02 residual:** subir los workflows CI declarados en Registro Día 0 §8 y confirmar si los 30 archivos importados son la totalidad (~34 declarados; faltan 2 workflows CI, plantilla de PR y .gitignore propio). | Tech Lead (equipo macOS) | Cierre definitivo de BE-02; gate D del checklist | — |
| P-13 | ~~Pegar el texto original completo de F0–F2~~ **RESUELTA 27-08 (L-012):** texto restaurado verbatim en `PROMPT_ARRANQUE.md`; `PROMPT_F1.md` superado; rigen los 5 módulos D1–D5. | Dueño del proyecto | — | Cerrada |
| P-14 | Estructura definitiva: ¿`vinculaterritorio-repo/` se promueve a la raíz (monorepo en `/`, como preveía la estructura destino del arranque) o queda anidado como está? Implicancias: rutas CI, dos niveles de package.json, alcance del `.gitignore`. Hoy rige la enmienda L-004 (anidado). | Sponsor + Tech Lead | Config CI/CD definitiva; no bloquea F1–F2 | Antes del primer deploy |
| P-15 | ~~tokens propios vs shadcn~~ **RESUELTA EN LO SUSTANTIVO 27-08 (L-021):** el dueño entregó tokens.css como código de producción → tokens propios. Residual: usar o no primitivas headless (radix) bajo los tokens — decisión del Tech Lead en Tanda 1, no bloquea. | Tech Lead | Tanda 1 | — |
| P-16 | Umbrales small-N por métrica (n mínimo por celda en vistas comparativas): B4 §90 exige fijarlos "según indicador y contexto". Mientras no se firmen, ninguna comparación interinstitucional se habilita (regla puente D5 §3). | Privacy + Data + Product | Q-R4, tableros comparativos, VT-M10-RF-007/008 | Antes de habilitar comparaciones |
| P-17 | Tema por defecto: ¿`prefers-color-scheme` del sistema o preferencia persistida en el perfil? (PLAN §4.2 — bloquea Tanda 0, proveedor de tema) | Product + UX | Tanda 0 | Antes del primer componente |
| P-18 | Densidad por defecto de un usuario nuevo: ¿comfortable? (PLAN §4.3 — bloquea Tanda 0) | Product + UX | Tanda 0 | Antes del primer componente |
| P-19 | Gobierno de rampas de tenant: quién valida una rampa institucional nueva y con qué herramienta (contrato de admisión ya existe en check-contrast §TENANT) (PLAN §4.5) | Product + Sponsor | Producción multi-tenant | Antes de onboarding de 2° tenant |
| P-20 | Ratificar **Lucide** (licencia ISC) como familia de iconos — adoptada como default por propuesta del dueño (L-023) | Sponsor / Steering | Cierre formal de Tanda 1; Entrega 2 de diseño | — |
