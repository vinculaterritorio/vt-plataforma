# LEDGER — append-only

Formato: `L-### | fecha | actor | hecho | evidencia`. Nunca se edita una entrada; los errores se corrigen con una entrada nueva que cite la anterior.

---

**L-001** | 2026-08-27 | Claude (F0) | Verificación pre-movimiento del manifiesto SHA-256: **13/13 OK** (método: `tr -d '\r' < manifest | sha256sum -c`, por CRLF documentado en BE-10). | Salida en transcript de sesión F0; reproducible en `definicion/02_Baseline_Controlado/Anexos/VinculaTerritorio_DMR_V1_0_Baseline_Annexes/`.

**L-002** | 2026-08-27 | Claude (F0) | `gobernanza/PROMPT_ARRANQUE.md` guardado **reconstruido**: las secciones F0–F2 y el encabezado de F3 no llegaron íntegros al agente y quedaron marcados `[VACÍO]`. Pendiente: el dueño pega el original completo. | `gobernanza/PROMPT_ARRANQUE.md`, commit `4725587`.

**L-003** | 2026-08-27 | Claude (F0) | Búsqueda de `vinculaterritorio-repo` como repo remoto independiente: **8 candidatos no encontrados** (cuentas `vinculaterritorio` y `dv-cl`). En paralelo, el dueño subió su contenido **dentro** de `requerimientos` (commit upstream `2016919`, 31 archivos: migraciones 0001–0003, `db/tests/cross-tenant.sql`, 10 ADR + plantilla, infra staging, servicios need/challenge, contratos). **BE-02 pasa de Bloqueante a parcialmente resuelto**: la evidencia está versionada, pero (a) los **workflows CI declarados en Registro Día 0 §8 no están** (no existe `.github/workflows/`), y (b) Registro Día 0 §8 declara ~34 archivos vs 31 subidos — falta confirmación de completitud. | `git log 2016919`; árbol `vinculaterritorio-repo/`.

**L-004** | 2026-08-27 | Dueño del proyecto | Decisiones humanas registradas: **H-5** = trabajar directamente en `main` y sincronizar a `origin` ("actualiza directamente en main… sincronizar todos los cambios hacia git"). **H-3** = auditoría commiteada en la raíz. **H-1** = evidencia técnica importada vía `2016919`. Directriz adicional: `vinculaterritorio-repo/` es la **base final unificada**; toda integración a ella exige criterio experto de los tres roles ("precaución con la integración…"). | Mensajes del dueño, sesión 27-08-2026.

**L-005** | 2026-08-27 | Claude (F0) | F0.1 ejecutado: `git mv` de los 63 documentos a `definicion/` (nombres intactos; `00_LEEME.md` ya venía renombrado a `README.md` upstream en `32080c8`). Verificación post-movimiento del manifiesto: **13/13 OK**. | Commit `aae29d6`.

**L-006** | 2026-08-27 | Claude (F0) | F0.2 higiene (BE-10): `.gitignore` (locks `~$*`, residuos SO, node_modules, builds, secretos), `.gitattributes` con `definicion/** -text`, lock de Word des-versionado (`git rm --cached`; permanece en disco). **H-4 resuelta como "solo proteger"**: no se restauraron los bytes LF del manifiesto (habría sido una escritura dentro de `definicion/` sin autorización expresa). | Commit `f914823`.

**L-007** | 2026-08-27 | Claude (F0) | F0.3: artefactos de gobernanza (`LEDGER.md`, `SESSION_STATE.json`, `CONCILIACIONES.md`, `PREGUNTAS_ABIERTAS.md`, `gates/G-F0.md`, `MCP_SETUP.md`), `definicion/INDICE_DEFINICION.md` (único archivo nuevo dentro de `definicion/`, es índice, no contenido), esqueleto `specs/` y `data/` (solo README), `README.md` raíz nuevo (declaración de proyecto) y `.mcp.json`. **No** se crean `apps/`/`packages/` en raíz: ya existen dentro de `vinculaterritorio-repo/` (evitar duplicación, L-004). ADR: hogar único = `vinculaterritorio-repo/docs/adr/`. | Commit F0.3.

**L-008** | 2026-08-27 | Concilio (F0) | **Gate G-F0 cerrado: APPROVE_WITH_FINDINGS.** Findings: (1) workflows CI ausentes de la evidencia importada; (2) PROMPT_ARRANQUE original incompleto (L-002); (3) X-05 abierto (repo en cuenta `vinculaterritorio`, no Org `dv-cl`); (4) completitud de la importación sin confirmar (31 vs ~34). Objeciones de CONTRA en el acta. | `gobernanza/gates/G-F0.md`.

**L-009** | 2026-08-27 | Claude (F0) | Push de F0 a `origin/main` autorizado por H-5 (L-004). | `git push` posterior a este commit; hash en SESSION_STATE.

**L-010** | 2026-08-27 | Claude (F0) | `gobernanza/PROMPT_F1.md` redactado por el agente como plan rector de F1 (P-13: su uso por el dueño constituye aprobación). Define modulos D1 datos / D2 metricas / D3 UI VS-01, gate G-F1 y prohibiciones. | `gobernanza/PROMPT_F1.md`, este commit.

**L-011** | 2026-08-27 | Claude (eval) | **Corrección de L-003 y del acta G-F0:** la importación `2016919` contiene **30 archivos**, no 31 (`git show 2016919 --stat` = "30 files changed"; `git ls-files vinculaterritorio-repo` = 30). Faltantes respecto de Registro Día 0 §8 / checklist D2–D5: **2 workflows CI, plantilla de PR y `.gitignore` propio** (~4 piezas → los ~34 declarados). P-12 se precisa con ese detalle. | `git show 2016919 --stat`.

**L-012** | 2026-08-27 | Dueño + Claude | **P-13 RESUELTA por restauración:** el texto original completo del `PROMPT_ARRANQUE.md` (F0–F4) se recuperó verbatim de la conversación donde fue pegado y quedó restaurado como documento rector, con dos notas de enmienda ancladas (restauración; estructura L-004). `PROMPT_F1.md` marcado **SUPERADO** — rigen los 5 módulos D1–D5 del F1 original (reincorpora D4 dimensional y D5 privacidad/Ley 21.719, la dependencia dura D1→D2 y devuelve la spec UI a F2). Autorización del dueño: "sí restaurar y correr, ejecutar todo lo necesario". | `gobernanza/PROMPT_ARRANQUE.md`; `gobernanza/PROMPT_F1.md` (banner).

**L-013** | 2026-08-27 | Concilio (F0) | **Addendum al acta G-F0:** se verifica el criterio original omitido — "cero archivos fuera de `definicion/` salvo la estructura nueva". Resultado: **2 excepciones autorizadas por el dueño** (`vinculaterritorio-repo/` por L-004; `AUDITORIA_MULTIROL_2026-08-27.md` en raíz por H-3). Veredicto G-F0 se mantiene `APPROVE_WITH_FINDINGS`; finding F-5 agregado. | `gobernanza/gates/G-F0.md` §Addendum.

**L-014** | 2026-08-27 | Dueño del proyecto | Decisiones de la sesión 27-08 (tarde): (1) **conformidad SDD**: la estructura se declara conforme con las enmiendas actadas (código/ADR en `vinculaterritorio-repo/`, P-14 abierta para su promoción futura); (2) **diseño visual**: crear con Claude Design (`DesignSync` → proyecto Design System en claude.ai/design) a partir de los tokens del prototipo C1, corrigiendo UI-01/02/04/05/06; (3) **construcción**: continuar por fases modulares F1→F2→código, gates incluidos, en esta misma línea de trabajo (excepción puntual a "una fase por sesión", ordenada por el dueño). | Mensaje del dueño 27-08; este ledger.

**L-015** | 2026-08-27 | Claude (F1) | **F1 ejecutada completa (5 módulos del rector original):** D1 `data/modelo-logico.md` (8 entidades del DDL real, 9 brechas B-01..B-09, 2 P0), D2 `data/metricas.md` (15 métricas: 8 calculables VS-01; 13 fórmulas PROPUESTA), D3 `data/preguntas-negocio.md` (15 preguntas, 4 perfiles), D4 `data/dimensiones.md` + `ADR-061` (6 dimensiones, reglas de compatibilidad), D5 `data/privacidad.md` (PII por columna, mecanismo small-N, mapeo preliminar 21.719 con 0 ✔). Verificación mecánica: 0 Requirement IDs inexistentes en 35 citados. | Commits F1-D1..D5; `gobernanza/gates/G-F1.md`.

**L-016** | 2026-08-27 | Concilio (F1) | **Gate G-F1 cerrado: APPROVE_WITH_FINDINGS** (F1-1..F1-4). Cierres condicionados a firma humana: BI-01/02/03/05 → P-03; BE-03 → P-04; small-N → P-16 (nueva). B-03 (unit, P0) escalada a refinamiento. F2 abre por autorización L-014. | `gobernanza/gates/G-F1.md`.

**L-017** | 2026-08-27 | Claude (diseño) | **Diseño visual creado y sincronizado a Claude Design:** bundle de 10 previews (21 componentes, correcciones UI-01/02/04/05/06 aplicadas) en `specs/001-vs01-ui/design/`, escrito al proyecto Design System "VinculaTerritorio VS-01" (`26c44a4a-b7aa-47e1-ba13-ea57e399e8ce`) vía DesignSync: 10/10 archivos. | Commit 34ab889; respuesta write_files {written:10}.

**L-018** | 2026-08-27 | Concilio (F2) | **F2 ejecutada y Gate G-F2 cerrado APPROVE_WITH_FINDINGS:** spec.md S-001..S-009, OpenAPI validado con swagger-cli, plan de construcción CODE-01..06, tasks mapeadas al backlog existente, data-model, ADR-061..064 propuestos + 065..067 bloqueados por decisión. BE-04 cerrado (primera versión del contrato). | Commit c8981fa + fix YAML; `gobernanza/gates/G-F2.md`.

**L-019** | 2026-08-27 | Claude (CODE-01) | **Construcción iniciada y verificada:** contratos TS espejo del OpenAPI, servicios reales need/challenge (tenant de ctx, RLS context, auditoría solo-IDs, conversión transaccional), workspace pnpm instalado. **Evidencia ejecutada: vitest 7/7 passed · check-boundaries sin cruces · tsc --noEmit limpio.** | `vinculaterritorio-repo/` (packages/contracts, apps/api); `gobernanza/gates/G-CODE-01.md`.

**L-020** | 2026-08-27 | Claude (sesión) | Estado al cierre de la sesión 27-08 (tarde): F0.5 ✅ · F1 (D1-D5) ✅ G-F1 · Diseño visual ✅ (10 fichas en Claude Design "VinculaTerritorio VS-01") · F2 ✅ G-F2 (OpenAPI válido) · CODE-01 ✅ G-CODE-01. Próximos: CODE-02 (bloqueado P-15), CODE-03 (API HTTP), F3 auditoría cruzada tras cerrar los módulos de código. | SESSION_STATE.json.
