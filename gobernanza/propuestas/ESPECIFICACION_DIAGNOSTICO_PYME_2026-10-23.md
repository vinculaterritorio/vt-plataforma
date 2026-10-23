# Especificación — Diagnóstico pyme: cuestionario de empresa anterior al párrafo

**Fecha:** 2026-10-23 · **Estado:** especificación que cierra las aclaraciones de la propuesta (Q1–Q5 cerradas por defecto; el dueño puede reabrir cualquiera) · **Audiencia:** equipo de plataforma (frontend, con lectura de backend e IA), gobernanza
**Origen:** `PROPUESTA_DIAGNOSTICO_PYME_2026-10-23.md` (sigue siendo el pedido del 23-10; no se reescribe)
**Detalle ejecutable:** `specs/006-diagnostico-pyme/` (spec-kit 1.2.1, constitución `.specify/memory/constitution.md` 1.0.0)
**Rama:** `006-diagnostico-pyme` (por crear en la corrida de implementación; el árbol sigue en `main`)

Esta especificación fija cómo una empresa que no sabe nombrar su problema escribe un borrador reconocible por ella, en la plataforma que ya existe. El ciclo necesidad → desafío → invitación permanece (S-005, S-007, `specs/001-vs01/spec.md:38,52-53`). Lo nuevo es la puerta de entrada de la empresa.

---

## 1. De la propuesta a lo cerrado

Las cinco aclaraciones de la spec se cerraron el 23-10 **por defecto**, según la regla del dueño: una pregunta sin decisión humana se anota y el plan sigue con el vacío cerrado por defecto. Cada una es reabrible por el dueño; mientras tanto rigen.

| Aclaración | Respuesta cerrada (23-10) | Efecto |
|---|---|---|
| **Q1 · ¿Quién fija y mantiene las preguntas?** | Van **en código**; las ocho de la propuesta son el puesto inicial. Cambiarlas es cambio de producto (spec y concilio), no una pantalla de administración. | No hay superficie nueva de administración de contenido. La administración sigue escribiendo ficha, domicilio y cobertura (I-32), no el cuestionario. |
| **Q2 · ¿La comuna del problema es obligatoria?** | **Opcional.** Coherente con el guardado progresivo de S-005 («guardado progresivo sin exigir campos completos», `spec.md:38`) y con el alta de organización, donde la comuna ya es opcional. | El escenario «guardado a medias» es válido; la comuna se elige del catálogo cuando la persona la sabe (`NeedForm.tsx:175-181`). |
| **Q3 · ¿Si la descripción queda vacía, reaparece el cuestionario?** | El cuestionario se muestra **mientras la descripción esté vacía** (condición de estado, no de historia). | Una sola condición en código. Si la persona vacía el párrafo, la guía vuelve; si escribió cualquier cosa, no se le insiste. |
| **Q4 · ¿Cómo se presenta?** | **Bloque único dentro de NeedForm, antes del párrafo, todas las preguntas a la vez.** | No se construye stepper nuevo; el stepper queda para la conversión (`ConvertStepper.tsx:19`). |
| **Q5 · ¿Guardar primero o asistir sobre texto no guardado?** | **Guardar primero.** El asistente corre después, sobre el borrador guardado, como hoy (`NeedAssistant.tsx` es un panel sobre la necesidad existente; S-006). | Sin flujo nuevo de asistencia previa al primer guardado. |

## 2. Quién hace qué

| Actor | Qué puede | Qué no puede |
|---|---|---|
| Representante de una empresa | Contestar el cuestionario, guardar sin asistencia, pedir asistencia después, aplicar/editar/descartar, convertir. | Elegir quién ve la necesidad al guardar (nace privada, `spec.md:38`). |
| El asistente | Proponer sobre el texto guardado, en las cuatro clases existentes. | Recibir nombre o tipo de organización (VT-AI-PRIV-001, `apps/api/src/modules/ai/ai.port.ts:27-29`); reescribir el original. |
| Universidad de la región | Leer la necesidad convertida. | Estructurar la necesidad de la empresa (I-8, `gobernanza/DECISIONES_INTERINAS_2026-10-07.md:24`). |
| Administración de la plataforma | Mantener ficha, domicilio y cobertura (I-32). | Editar las preguntas del cuestionario (viven en código, Q1). |

## 3. Qué se guarda

- Las respuestas se funden en la **descripción** de la necesidad: nada de tabla nueva, nada de columna; la escala, si se declara, queda dentro del párrafo (FR-006).
- La comuna del problema, si se elige, va al territorio de la necesidad (`NeedForm.tsx:31-41`).
- El resultado que ella escribió se conserva y **pre-rellena el objetivo del paso de conversión**, editable por la persona (misma regla que el objetivo del asistente: propuesta, no valor fijo, `ConvertStepper.tsx:33-45`).
- El texto original se conserva intacto desde que existe (`spec.md:38`; `gemini.adapter.ts:57-60`).

## 4. Límites

- La fuente con ficha (licencia, periodo, grano), la pregunta citada y la carga del diagnóstico son la **vuelta siguiente**: no se construyen aquí (propuesta §4).
- No se añade rubro ni tramo a la ficha (Q-G1 queda parcial, `data/preguntas-negocio.md:12`).
- No se calcula tasa por comuna: el diagnóstico de datos pide ≈ 12 eventos por comuna y hoy no alcanza (`docs/datos/DIAGNOSTICO_MADUREZ_2026-09-28.md:216-224`).
- El instrumento es para `kind='empresa'` por alcance; la territorial ya tiene su puerta (`specs/005-canal-territorial/contracts/formulario.md:40-57`) y la base ya la admite como dueña desde la 0120.

## 5. Dónde está el detalle

- Qué y porqué: `specs/006-diagnostico-pyme/spec.md` (aclaraciones Q1–Q5 cerradas por defecto el 23-10).
- Cómo: `specs/006-diagnostico-pyme/plan.md`.
