# Prompt de arranque — SDD sobre VinculaTerritorio
**Destino:** Claude Code (CLI) · **Repo:** `F:\Code\VT`
**Insumo obligatorio:** `AUDITORIA_MULTIROL_2026-08-27.md` (commit `157485f`)

> **Nota de restauración (L-012):** este archivo fue guardado inicialmente con F0–F2 truncados (L-002, P-13). El 27-08-2026 el dueño autorizó su restauración; el texto íntegro se recuperó verbatim desde la conversación original donde fue pegado. Este es el texto rector. `PROMPT_F1.md` queda **superado** donde difiera de este documento.
>
> **Enmienda 31-08-2026 (L-036):** el hogar del repositorio es `F:\Code\VT` (ya no el wrapper `requerimientos/` como raíz). Código sigue en `vinculaterritorio-repo/` (L-004). Orquestación diaria: `gobernanza/PROMPT_CONCILIO.md`. GUI de producto: `specs/001-vs01-ui/design/30-shell.html` (C1 no es freeze visual).

---

## Cómo lanzarlo

Guarda este archivo como `gobernanza/PROMPT_ARRANQUE.md` dentro del repo y ejecuta **una fase por sesión**:

```powershell
cd F:\Code\VT\requerimientos
git checkout -b sdd/reestructura
claude
```

Dentro de Claude Code, primera sesión:

```
Lee gobernanza/PROMPT_ARRANQUE.md y AUDITORIA_MULTIROL_2026-08-27.md completos.
No ejecutes nada todavía. Devuélveme: (a) el plan de F0 en pasos concretos,
(b) qué vas a mover y qué no, (c) las decisiones humanas que necesitas antes de tocar archivos.
```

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
7. **Las 10 preguntas abiertas del audit no las contesta Claude.** Van a `gobernanza/PREGUNTAS_ABIERTAS.md`; los gates que dependan de ellas quedan `BLOQUEADO_POR_DECISION`.
8. **El ingreso local no usa un Chrome marcado como prueba.** Sin `--enable-automation` (`.cursor/playwright-mcp.json`). La franja «Un software automatizado de pruebas está controlando Chrome» hace que Google responda `signin/rejected`. No es un uso adecuado, no es una amenaza y no se reescribe el OAuth para esquivarla. La suite e2e entra por `e2e/sesion.ts`, no por esa pantalla.

**Concilio.** Núcleo permanente: `SPEC` (bloquea apertura), `CODE` (voz), `REVIEW` (veto de cierre), `CONTRA` (construye el mejor argumento en contra; si nunca objeta, no se está ejerciendo). Especialistas convocables: `UX`, `BI` *(rol hoy huérfano — X-02; nómbralo explícitamente al abrir el primer gate de datos)*, `DATA-ARCH`, `SEC-ARCH`, `PRIV-LEGAL`, `ARQ` (consistencia con B1–B4 y los 60 ADR), `REQ-LEAD` (trazabilidad ANX-01/02/03), `OPS`. Cada gate convoca núcleo + mínimo 2 especialistas y registra a quién convocó.

**Cierre de gate** — formato `evidenceops`, veredicto `APPROVE | APPROVE_WITH_FINDINGS | REJECT`. `APPROVE_WITH_FINDINGS` es el veredicto esperado y honesto: cierra y deja los hallazgos fechados y visibles.

---

## F0 — Reestructuración y compuerta de evidencia

**Objetivo:** el repositorio pasa a ser raíz de código sin perder nada, y se resuelve qué pasa con la evidencia que no está aquí.

**Antes de mover un solo archivo**, resuelve la compuerta:

- **BE-02 (bloqueante).** Las migraciones 0001–0003, la suite cross-tenant 8/8, los 10 ADR y los workflows viven en `~/Desktop/vinculaterritorio-repo/` en una máquina macOS. Sustentan 5 condiciones 🟡 del checklist. **Pregunta al humano:** ¿se importa ese repo ahora, se reconstruye desde cero, o F1 arranca declarando esa evidencia ausente? No decidas tú. Registra la respuesta en el ledger antes de continuar.
- **X-05.** Convertir este repo en raíz de código intensifica el conflicto con E1-WP01 (`vinculaterritorio/vt-plataforma` no está en la Org `dv-cl`). Escribe la decisión pendiente en `PREGUNTAS_ABIERTAS.md`; no migres nada por tu cuenta.

**Estructura destino:**

```
/
├── CLAUDE.md                    ← se escribe en F4, no ahora
├── spec.md                      ← se escribe en F4, no ahora
├── definicion/                  ← TODO el árbol actual, íntegro, read-only
│   └── INDICE_DEFINICION.md     ← nuevo: mapa archivo → tema → rol → estado (vigente|congelado|histórico)
├── data/                        ← F1
├── specs/                       ← F2  (specs/NNN-<slice>/{spec,plan,tasks,data-model}.md, contracts/)
├── adr/
├── gobernanza/                  ← LEDGER.md, SESSION_STATE.json, gates/, PREGUNTAS_ABIERTAS.md, CONCILIACIONES.md
├── apps/{web,api}/              ← vacíos con README de propósito
└── packages/{ui,contracts,db}/  ← vacíos con README de propósito
```

> **Enmienda registrada (L-004, L-007):** por directriz del dueño, `vinculaterritorio-repo/` (importado en `2016919`) es la **base final unificada de código y evidencia**; `apps/`, `packages/` y el hogar único de ADR viven dentro de él, no en la raíz. La estructura destino de arriba queda enmendada en esos tres puntos. Ver P-14.

**Tareas:**

1. `git mv` de todo el árbol actual a `definicion/` en un commit único y reversible. Verifica el manifiesto SHA-256 **antes y después** del movimiento (13/13) y deja la salida en el ledger.
2. Higiene BE-10: `.gitignore` con `~$*`; `git rm --cached` del lock de Word; `.gitattributes` con `-text` para el manifiesto y los `.xlsx/.docx`.
3. `INDICE_DEFINICION.md`: una fila por archivo, con la columna **estado** — `vigente` / `congelado` (baseline) / `histórico` (no fuente) / `superado` (con la decisión que lo superó, p. ej. Figma→DA-07).
4. `PREGUNTAS_ABIERTAS.md` con las 10 preguntas del audit + BE-02 + X-05, cada una con: quién decide, qué bloquea, fecha límite si la hay.
5. `SESSION_STATE.json` y `LEDGER.md` inicializados.

**Gate G-F0 —** criterio: manifiesto verifica 13/13 post-movimiento, `git status` limpio, índice cubre 63/63 archivos, cero archivos fuera de `definicion/` salvo la estructura nueva. Concilio: núcleo + `REQ-LEAD` + `OPS`.

---

## F1 — Diseño de datos, modular (data-driven)

**Regla de la fase:** el modelo de datos no se inventa; se **destila** de B3/B4/ANX-01/ANX-08 y —si F0 lo autorizó— de las migraciones importadas. Todo campo sin origen documental va marcado `[VACÍO]`.

Cinco módulos, uno a la vez, cada uno con su gate:

| Módulo | Produce | Cierra | Convoca |
|---|---|---|---|
| **D1** Catálogo de entidades VS-01 | `data/modelo-logico.md` — entidades, claves, FKs, columna de tenant, índices, ERD Mermaid | BE-01, A4-OI-005 | DATA-ARCH, SEC-ARCH, ARQ |
| **D2** Diccionario de métricas | `data/metricas.md` — 10–15 métricas de Estrategia §11.24-28 con **fórmula, numerador, denominador, exclusiones, ventana, frescura aceptable, fuente** | BI-01, BI-05 | BI, DATA-ARCH, `Product` (humano) |
| **D3** Preguntas de negocio | `data/preguntas-negocio.md` — 3–5 preguntas por perfil (GORE, rector, ST, empresa), cada una trazada a métricas de D2 | BI-02 | BI, UX |
| **D4** Modelo dimensional | `data/dimensiones.md` + ADR — dimensiones canónicas (tiempo, territorio comuna→región, organización→unidad, módulo), jerarquías, regla de compatibilidad de agregación | BI-03 | DATA-ARCH, BI |
| **D5** Privacidad del dato | `data/privacidad.md` — umbrales small-N por indicador, retención, clasificación PII, mapeo preliminar Ley 21.719 (usa `compliance-cl`) | BI-04, BE-03 | PRIV-LEGAL, SEC-ARCH, BI |

**Contrato de módulo** (los cinco, idéntico):
- **Iteración 1:** destilar de `definicion/` con cita ruta+sección por cada elemento.
- **Iteración 2:** `CONTRA` ataca — ¿qué campo no tiene origen? ¿qué métrica no se puede calcular con las entidades de D1? ¿qué agregación viola D4?
- **Iteración 3:** cierre o `REJECT` con el vacío nombrado.
- Salida siempre con dos secciones al pie: **Anclado en evidencia** / **Vacíos que requieren decisión humana**.

**Dependencia dura:** D2 no cierra si sus métricas no son calculables desde las entidades de D1. Si no lo son, el hallazgo es de D1, no de D2.

**Gate G-F1:** el modelo lógico soporta las métricas de D2 respetando D4 y D5. Sin esto, F2 no abre.

---

## F2 — Especificación (spec-driven)

**Regla de la fase:** no se redactan requisitos nuevos. Se **derivan specs verificables** desde el MRR existente, en el orden de los vertical slices ya definidos (VS-01 primero).

Por cada slice, `specs/NNN-<slice>/`:

- `spec.md` — requisitos en formato `spec-adr` (`S-###`: Estado, Origen *(cita VT-* + ruta)*, Necesidad, Comportamiento, **Criterio de aceptación que pase la prueba del reemplazo**, Fuera de alcance, Depende de, Verificado por).
- `plan.md` — cómo se construye con el stack ya decidido en B2 (GCP, Next/NestJS, PostgreSQL 18, pgvector, Auth0). Si el plan necesita una decisión que B2/B3/B4 no tomaron → ADR, no improvisación.
- `tasks.md` — tareas trazadas a `D1_Backlog_VS-01.csv` (51 elementos). **No se re-inventa el backlog**; se mapea.
- `data-model.md` — el subconjunto de `data/modelo-logico.md` que este slice toca.
- `contracts/openapi.yaml` — contrato mínimo de VS-01 (auth/session, context, needs, challenges, audit) con el envelope de error y los códigos `VT_*` de B3 §27–33. Cierra **BE-04**.

**Deudas del audit que F2 debe resolver explícitamente**, cada una como spec o como `[VACÍO]` con dueño:

- **UI-09** — home y alcance real de Secretaría Técnica en VS-01.
- **X-01** — la opción "Compartible con Secretaría Técnica" de WF-05: se retira del slice o se adelanta la policy. Decisión humana.
- **UI-03** — los 6 elementos del Paquete §III.5 ausentes del prototipo: incluir o diferir, con registro.
- **UI-04, UI-01, UI-02, UI-06** — correcciones de accesibilidad y comportamiento del prototipo antes de que migren a `packages/ui`.
- **UI-10** — fijar WCAG 2.1 AA + matriz de navegadores por ADR (A4-OI-022).
- **BE-05** — ADR de embeddings (modelo, dimensión, índice pgvector, chunking) antes del cierre de VS-01.
- **BE-06** — las 4 prioridades mixtas P0/P1 (HZ-004): normalizar o escalar.

**ADR obligatorios antes de código** (los 6 del audit): embeddings; accesibilidad+browsers; plan GitHub (decisión de presupuesto, no técnica); dimensiones canónicas; retención/residencia 21.719; ubicación del repositorio.

**Gate G-F2:** cobertura VS-01 completa, cero `S-###` sin criterio verificable, cero ID `VT-*` inexistente, OpenAPI valida.

---

## F3 — Auditoría cruzada de F1 contra F2

Mismo método del informe del 27-08, ahora sobre lo producido:

1. **Contradicciones** datos↔spec↔prototipo (el patrón X-01: la UI promete lo que el modelo o el backend no soportan).
2. **Cobertura del Top 10** del audit original: para cada uno, `resuelto | mitigado | abierto | fuera de alcance de esta fase`, con evidencia.
3. **Conciliación de registros** (BE-07, BE-08, BE-09): mapa `S-### ↔ VT-* ↔ ANX-02 ↔ backlog` en `gobernanza/CONCILIACIONES.md`, con la propuesta de actualización viva de trazabilidad para que el humano la autorice. No se toca `definicion/`.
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
- **Vacíos vigentes**, fechados, con dueño.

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
