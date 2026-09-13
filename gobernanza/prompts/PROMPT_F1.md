# Prompt F1 — Destilación por dominio

> **SUPERADO (L-012, 27-08-2026):** el texto original de F1 fue restaurado en `PROMPT_ARRANQUE.md` §F1 y es el rector. Este documento se conserva como registro del plan derivado; donde difiera del original (módulos D4 dimensional y D5 privacidad ausentes aquí; D2 sin definición de fórmulas; D3-UI adelantado desde F2), **manda el original**.

**Destino:** Claude Code (CLI) · **Repo:** `F:\Code\VT\requerimientos` · **Rama:** `main` (H-5)
**Insumos obligatorios:** `gobernanza/SESSION_STATE.json` · `gobernanza/PROMPT_ARRANQUE.md` §0 (los 7 invariantes rigen completos) · `AUDITORIA_MULTIROL_2026-08-27.md` · `gobernanza/gates/G-F0.md`
**Nota P-13:** el texto original de F1 se perdió (L-002). Este prompt es el plan del agente; **su uso por el dueño constituye la aprobación que P-13 exige** y así se registra en el ledger.

---

## Cómo lanzarlo

```
Lee gobernanza/prompts/PROMPT_F1.md completo. No ejecutes nada todavía.
Devuélveme: (a) el plan del módulo D1 en pasos concretos, (b) los archivos
que vas a crear y qué VT-* cita cada uno, (c) las decisiones humanas que
necesitas antes de escribir el primer artefacto.
```

## Objetivo de F1

Destilar la base congelada (`definicion/`) y la evidencia técnica (`vinculaterritorio-repo/`) en artefactos operables por dominio, **sin inventar nada**: lo que las fuentes no dicen se escribe como `[VACÍO: qué falta | quién decide | ID]`. F1 produce conocimiento ordenado; no produce código nuevo ni toca `definicion/` ni `vinculaterritorio-repo/`.

## Módulos (WIP = 1, en este orden; BoundedLoop = 3 por módulo)

### D1 — Modelo de datos (rol BE) → `data/`  *(desbloqueado: las migraciones ya están versionadas, L-003)*

**Fuentes, en orden de autoridad:** `vinculaterritorio-repo/db/migrations/0001..0003` (DDL real) → `vinculaterritorio-repo/docs/adr/` (003, 026, 027, 042, 043, 045) → B4 (patrones) → ANX-08 (entidades por módulo M01–M13).

**Entregables:**
1. `data/CATALOGO_ENTIDADES.md` — por entidad: tabla, claves, FKs, columna tenant, política RLS aplicada, requisitos `VT-*` que la exigen, fuente exacta (archivo:línea de la migración).
2. `data/ERD.md` — diagrama Mermaid derivado **solo** del DDL real.
3. `data/DICCIONARIO.md` — columnas, tipos, restricciones, PII sí/no (insumo para BE-03/Ley 21.719).
4. `data/BRECHAS.md` — entidades que ANX-08/B4 exigen y las migraciones aún no crean (cierra la mitad de BE-01); cada brecha con `[VACÍO]` y rol responsable.

**Criterio de cierre:** todo enunciado ancla a migración, ADR o documento de `definicion/`; cero campo inventado.

### D2 — Métricas y preguntas de negocio (rol BI) → `specs/010-metricas/`

**Fuentes:** Estrategia §11.24–11.28 · VT-M10-RF-001..006 (ANX-01) · B4 §89–90 (small-N) · hallazgos BI-01..BI-08.

**Entregables:**
1. `specs/010-metricas/S-010_registro_metricas.md` — una fila por métrica **mencionada** en las fuentes: nombre, dónde se menciona (cita), y columnas fórmula/denominador/exclusiones/frescura como `[VACÍO: … | Product+Data | BI-01]`. **Prohibido llenar fórmulas: la ausencia es el hallazgo.**
2. `specs/010-metricas/S-011_preguntas_negocio.md` — plantilla por perfil (GORE, rector, ST, empresa) con las preguntas que las fuentes permiten anclar y `[VACÍO]` para el resto (BI-02); 3–5 por perfil como meta a llenar por Product.
3. Actualizar `gobernanza/PREGUNTAS_ABIERTAS.md` si emergen decisiones nuevas.

**Criterio de cierre:** el dueño de analítica (P-03) puede sentarse ante S-010/S-011 y solo **llenar huecos**, no descubrir qué falta.

### D3 — Especificación UI de VS-01 (rol UI) → `specs/001-vs01-ui/`

**Fuentes:** Paquete §III (WF-01..10) · `definicion/03_Ejecucion/C1_Diseno/` (brief, prototipo, README) · hallazgos UI-01..UI-11 · C-06/C-07/C-10.

**Entregables:**
1. `specs/001-vs01-ui/S-001_pantallas_vs01.md` — por pantalla WF: estados (vacío/carga/error/sin permiso), operabilidad por teclado, `VT-*` citados (tabla del prototipo como única trazabilidad, C-10), y desviaciones prototipo↔Paquete §III.5 con decisión pendiente marcada (UI-03).
2. `specs/001-vs01-ui/S-002_correcciones_prototipo.md` — lista cerrada de correcciones que el prototipo necesita antes de migrar a `packages/ui` (UI-01 type=password, UI-02 Checkbox, UI-04 teclado, UI-05 combobox por contexto, UI-06 aplicar-tras-editar), cada una con evidencia `prototipo.html:línea`. **No se edita el prototipo** (vive en `definicion/`); la corrección se ejecutará al construir `apps/web` en `vinculaterritorio-repo/`.
3. `specs/001-vs01-ui/S-003_vacios_ui.md` — home de Secretaría Técnica (UI-09), accesibilidad/browsers (UI-10/P-09), microcopy (UI-11), como `[VACÍO]` con dueño.

**Criterio de cierre:** un frontend nuevo puede construir WF-01..10 leyendo S-001/S-002 sin abrir los .docx.

## Regla de carril

Cada módulo audita y destila **solo su dominio**. Lo que toque a otro rol se anota en el propio artefacto con `→ trasladar a <módulo>` y no se resuelve unilateralmente. Los cruces nuevos van a `gobernanza/CONCILIACIONES.md`.

## Gate G-F1 (al cerrar los tres módulos)

1. Muestreo de anclaje: 10 afirmaciones al azar por módulo → 10/10 con fuente verificable.
2. Cero dato sintético: `grep` de fórmulas/campos sin cita → 0.
3. IDs: todo `VT-*` citado existe en ANX-01 (verificación mecánica, como en la auditoría).
4. `CONTRA` intenta el caso "un constructor que lea solo `specs/`+`data/` quedaría peor informado que leyendo `definicion/`" — si lo logra, REJECT.
5. Acta en `gobernanza/gates/G-F1.md`; veredicto `APPROVE | APPROVE_WITH_FINDINGS | REJECT`.

## Qué devuelve el agente al final de cada módulo (no de la fase)

1. Diff resumido. 2. Entradas nuevas del ledger. 3. `SESSION_STATE.json` actualizado (`modulo_en_curso`, `iteracion`). 4. Decisiones humanas nuevas. 5. Commit + push a `origin/main` (H-5).

## Prohibiciones vigentes

Editar `definicion/` o `vinculaterritorio-repo/` · renumerar `VT-*` · inventar fórmulas, entidades o endpoints · contestar preguntas de `PREGUNTAS_ABIERTAS.md` · abrir F2 sin cierre de G-F1.
