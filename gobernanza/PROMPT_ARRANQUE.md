# Prompt de arranque — SDD sobre VinculaTerritorio

**Destino:** Claude Code (CLI) · **Repo:** `F:\Code\VT\requerimientos` → raíz de código
**Insumo obligatorio:** `AUDITORIA_MULTIROL_2026-08-27.md` (commit `157485f`)

> **NOTA DE FIDELIDAD (F0):** este archivo se reconstruyó desde la conversación de arranque;
> las secciones F0, F1, F2 y el inicio de F3 no llegaron completas al agente
> `[VACÍO: texto íntegro de F0–F2 y encabezado de F3 | dueño del proyecto debe pegar el original | L-002]`.
> Lo aquí presente es literal; el plan operativo de F0 quedó registrado y ejecutado según
> el acta `gobernanza/gates/G-F0.md` y el ledger.

---

## Cómo lanzarlo

Guarda este archivo como `gobernanza/PROMPT_ARRANQUE.md` dentro del repo y ejecuta **una fase por sesión**.

Sesiones siguientes: `Continúa desde SESSION_STATE.json. Fase actual: F<n>. WIP=1.`

---

## 0. Contrato de trabajo (aplica a todas las fases)

**Skills a invocar:** `evidenceops` (concilio, gates, ledger, BoundedLoop), `spec-adr` (specs numeradas y ADR), `session-state` (estado en archivo), `compliance-cl` (Ley 21.719 — hallazgo BE-03), `threat-model` (cuando toque arquitectura de datos sensibles). Si alguna no está disponible en este entorno, dilo y aplica el patrón descrito aquí.

**Invariantes:**

1. **`definicion/` es de solo lectura.** Contiene el baseline congelado con manifiesto SHA-256 verificado 13/13. No se edita, no se corrige, no se "mejora". Todo lo que esté mal ahí se anota en `gobernanza/CONCILIACIONES.md` y se resuelve por la vía que el propio proyecto ya define (actualización viva de trazabilidad vs. CR-VT).
2. **Evidencia o silencio.** Ningún artefacto afirma algo que no pueda anclarse a ruta + sección de `definicion/`. Lo que falta se escribe como `[VACÍO: qué falta | quién decide | ID del hallazgo]`, no se rellena.
3. **Cero dato sintético.** Ni métricas de ejemplo, ni entidades plausibles, ni endpoints inventados para que el modelo "se vea completo".
4. **Los IDs `VT-*` no se renumeran ni se reinterpretan.** Los 367 requisitos del MRR son la fuente. Las specs nuevas llevan ID propio (`S-###`) y **citan** los `VT-*` que sirven. Un ID VT que no exista en ANX-01 es un error de la spec, no del MRR.
5. **WIP = 1.** Un módulo en curso. **BoundedLoop = 3** iteraciones por módulo; al tope se detiene y escala.
6. **Estado en archivo.** `gobernanza/SESSION_STATE.json` + `gobernanza/LEDGER.md` (append-only). La conversación no es fuente de verdad.
7. **Las 10 preguntas abiertas del audit no las contesta Claude.** Van a `gobernanza/PREGUNTAS_ABIERTAS.md` con quién decide, qué bloquea y fecha límite conocida.

---

`[VACÍO: F0 — Reestructura (texto original) | dueño del proyecto | L-002 — ejecutada según acta G-F0]`
`[VACÍO: F1 — Destilación por dominio (texto original) | dueño del proyecto | L-002]`
`[VACÍO: F2 — Specs y ADR (texto original) | dueño del proyecto | L-002]`

---

## F3 — Auditoría interna (fragmento literal recibido)

3. *(…)* van a `gobernanza/CONCILIACIONES.md`, con la propuesta de actualización viva de trazabilidad para que el humano la autorice. No se toca `definicion/`.
4. **Vacíos sin dueño** que hayan aparecido en F1/F2.

Salida: `gobernanza/AUDITORIA_F3.md`, mismo formato de hallazgo (`ID | Evidencia | Observación | Impacto | Severidad | Acción mínima | Esfuerzo | Rol`).

**Los hallazgos `Bloqueante` y `Alta` de F3 se corrigen en una iteración de F1/F2 antes de abrir F4.** Es la "iteración y mejora por módulo": F3 es quien la dispara.

---

## F4 — Consolidación en dos archivos

Solo cuando G-F3 cierre.

### `spec.md` (raíz) — el **qué**
Documento de entrada, no un volcado. Máximo ~300 líneas:
- Problema, actores, alcance V1.0 y **fuera de alcance explícito**.
- Índice de slices con estado y enlace a `specs/NNN-*/`.
- Modelo de datos en una vista (ERD + enlace a `data/`).
- Métricas y preguntas de negocio con enlace a D2/D3.
- Trazabilidad: cómo se lee `S-### → VT-* → prueba → commit`.

### `CLAUDE.md` (raíz) — el **cómo se trabaja aquí**
Instrucciones operativas para cualquier agente o persona que abra el repo:
- Mapa del repositorio y qué es autoritativo (`definicion/` = fuente congelada; `specs/` = spec vigente; ante conflicto, manda `specs/` **con la conciliación citada**).
- Los 7 invariantes de la sección 0.
- Concilio, gates, ledger, BoundedLoop, WIP=1.
- Convenciones de código y commits heredadas de `E1_Sprint0_Plan_Convenciones.md`.
- Reglas no negociables del dominio: multi-tenancy y RLS en toda tabla; nada de PII en logs; ninguna sugerencia de IA se incorpora sin acción del usuario (WF-06); umbrales small-N antes de habilitar comparaciones; Ley 21.719 vigente 01-12-2026.
- Qué está prohibido: editar `definicion/`, renumerar IDs, inventar datos, cerrar un gate con veto abierto.
- Comandos: `/loop`, `/decision`, y cómo retomar sesión desde `SESSION_STATE.json`.

**Gate G-F4:** un lector nuevo, con solo estos dos archivos, sabe qué se construye, qué está decidido, qué está abierto y cómo trabajar. Lo verifica `CONTRA` intentando construir el caso de que **no** se puede.

---

## Qué me devuelves al final de cada fase

1. Diff resumido (archivos creados/movidos/modificados).
2. Cierre de gate en formato `evidenceops`, con objeciones de `CONTRA` textuales.
3. Entradas nuevas del ledger.
4. `SESSION_STATE.json` actualizado.
5. La lista de decisiones humanas que bloquean la fase siguiente.

**No abras la fase siguiente por tu cuenta.**
