# Propuesta de decisión — Diagnóstico pyme: que la empresa vea su propio desafío

**Fecha:** 2026-10-23 · **Estado:** propuesta para decisión del dueño · **Audiencia:** equipo plataforma (backend, frontend, IA), gobernanza
**Orden del proceso:** este archivo **no** es un paso de spec-kit: es la propuesta de decisión, anterior a spec-kit. Spec-kit empieza sólo si el dueño acepta, con `/speckit-specify`. El orden es: propuesta (este archivo) → especificación en `gobernanza/propuestas/` que cierra sus preguntas → `specs/<nnn>/` con specify, clarify y plan. El precedente de lo que viene después: `ESPECIFICACION_CANAL_TERRITORIAL_2026-10-20.md:7-8`. Constitución: `.specify/memory/constitution.md` 1.0.0.

**La pregunta que este documento responde:** cómo una pyme que no sabe nombrar su problema llega a un desafío propio, reconocible por ella, que la universidad de su región puede leer, sin una segunda plataforma y sin que un modelo ni un archivo externo le pongan la dolencia.

---

## 1. Respuesta corta

**Una sola plataforma.** El circuito necesidad → desafío → invitación se reutiliza tal como está: borrador privado (`specs/001-vs01/spec.md:38`), conversión en transacción (`spec.md:52-53`), lectura por la región (I-6, `gobernanza/DECISIONES_INTERINAS_2026-10-07.md:22`) e invitación gestionada por la Secretaría Técnica (Q-E2, `data/preguntas-negocio.md:43`). **Lo nuevo de la primera vuelta es un cuestionario de empresa, anterior al párrafo, visible sólo mientras la descripción no existe.** No hay segundo circuito: la necesidad nace igual y recorre los mismos estados, como sostienen S-005 (`specs/001-vs01/spec.md:38`) y S-007 (`spec.md:52-53`).

## 2. Qué ya existe, con cita, y qué no existe

**Existe:**
- El formulario de empresa pide título, descripción y comuna (`apps/web/src/components/NeedForm.tsx:128-182`), y enuncia que guardar no publica: «Se guarda como borrador privado… Guardar no publica» (`NeedForm.tsx:285-287`; constitución IV, `.specify/memory/constitution.md:37-44`).
- El asistente tiene cuatro clases —«Síntesis del problema», «Objetivo esperado», «Antecedente faltante», «Capacidad potencialmente necesaria»— (`apps/api/src/modules/ai/gemini.adapter.ts:50-55`) y **no recibe nombre ni tipo de organización**: «Ni identidad, ni organización, ni correo, ni fileName» (`gemini.adapter.ts:259-262`; `apps/api/src/modules/ai/ai.port.ts:27-29`).
- El canal territorial ya pregunta lugar (región/comuna de catálogo), sector social del problema, a quién afecta, desde cuándo, qué aporta la comuna, y conserva el relato verbatim (`specs/005-canal-territorial/contracts/formulario.md:42-56`; FR-002, `spec.md:93`).
- El domicilio y la cobertura los escribe la administración (I-32, `gobernanza/DECISIONES_INTERINAS_2026-10-07.md:186`), y el domicilio no es el lugar del problema (`db/migrations/0062_cobertura_territorial.sql:44-68`).

**No existe:**
- La ficha no tiene rubro ni tramo de ventas ni dotación: la 0050 añade sigla, región, correo, sitio y descripción, nada más (`db/migrations/0050_organizacion_ficha.sql:40-46`). Q-G1 lo confirma por el lado de la analítica: «por rubro: no» (`data/preguntas-negocio.md:12`).
- No hay corpus histórico de estudios en el repo. El corpus de carga del piloto del canal es sintético y sólo vale en una base desechable de medición (`scripts/carga/corpus-piloto.sql:1-8`), y la constitución prohíbe presentar dato sintético como real: «Evidencia o silencio; cero dato sintético» (`.specify/memory/constitution.md:58-64`).
- Los indicadores de doce meses miden la plataforma, no la edad de Ñuble: el agregado territorial usa «últimos 12 meses en UTC» sobre M-03/M-04/M-05 y va rotulado PROPUESTA (I-35, `gobernanza/DECISIONES_INTERINAS_2026-10-07.md:189`). La potencia estadística disponible no alcanza para inferencia territorial: D2-2 exige ≈ 12 eventos por comuna para CV ≤ 0,30, y la semilla de aquel diagnóstico (`vt_n2_modulos`, 2 necesidades) no llega (`docs/datos/DIAGNOSTICO_MADUREZ_2026-09-28.md:150,205-224`; `docs/datos/ISSUES_PROPUESTAS.md:96-105`).

## 3. Primera vuelta (la única que esta propuesta pide decidir)

Preguntas de la empresa, **en sus palabras, antes del párrafo**: qué produce · dónde está el problema (no el domicilio ni la cobertura: I-32 y 0062, citados arriba) · a quién vende y a quién no llega · desde cuándo · qué ya intentó · qué puede poner · qué resultado busca.

- Esas frases se ven y se pueden guardar sin asistencia. El asistente corre después, sobre ese texto, con las cuatro clases que ya tiene; la persona aplica, edita o descarta (`NeedAssistant.tsx:334-352,378`; `gemini.adapter.ts:57-60`).
- El resultado que ella escribió es la semilla del objetivo del desafío: el objetivo propuesto «viaja al paso 3 y se guarda cuando conviertas» (`NeedAssistant.tsx:427-428`; `ConvertStepper.tsx:173-181`).
- La escala, si la declara, queda dentro del párrafo: no es columna, no se verifica, no se publica, no se compara (la ficha no la tiene, `db/migrations/0050_organizacion_ficha.sql:40-46`).
- El instrumento es para `kind='empresa'` por alcance de esta propuesta: la territorial ya tiene su puerta del canal (`specs/005-canal-territorial/contracts/formulario.md:40-57`) y la base ya la admite como dueña de una necesidad desde la 0120 (`db/migrations/0120_una_necesidad_la_registra_una_empresa_o_una_territorial.sql:50`).
- El caso de recorrido es una pyme de Ñuble; el formulario no se esconde fuera de Ñuble. La comuna sale del selector del propio NeedForm, que entrega el código del catálogo (`apps/web/src/components/NeedForm.tsx:175-181`).
- Quien lee una necesidad ajena no ve el cuestionario. La universidad lee la convertida y no la estructura (I-8, `gobernanza/DECISIONES_INTERINAS_2026-10-07.md:24`, ratificada `:195`).

## 4. Vuelta siguiente (descrita, no pedida para construir)

Una fuente con ficha: quién publica, título, dirección o archivo que entrega una persona, fecha de traída, periodo, comunas por código, licencia, grano, y en qué puede convertirse. **Sin licencia, periodo o grano no hay fuente.** El ensayo lee y no escribe necesidades; aplicar lo hace quien valida (misma autoridad que la carga del canal, `contracts/carga.md:5`).

- Una fila de comuna o sector, sin empresa nombrada, se vuelve una **pregunta citada** que la persona acepta o descarta.
- Un diagnóstico ya escrito de un lugar entra por la carga del canal, texto intacto y borrador privado (FR-002, `spec.md:93`; `formulario.md:51`).
- Una fila con nombre de empresa, RUT o venta **no** se convierte en su necesidad.
- Mientras no haya fuente admitida, el cuestionario pregunta igual.
- Una tasa por comuna **no** se calcula: el diagnóstico de datos pide del orden de doce casos por comuna y hoy no alcanza (`docs/datos/DIAGNOSTICO_MADUREZ_2026-09-28.md:216-224`; `docs/datos/ISSUES_PROPUESTAS.md:103`). El mecanismo guarda y pregunta; no predice la dolencia de una firma.

## 5. Criterio de aceptación de la primera vuelta (recorrible por una persona)

1. Un predio y una empresa grande **no** terminan los dos en «quiero vender más»: dos recorridos producen dos textos distintos.
2. En el borrador guardado se lee, en palabras de ella, qué produce y a quién no llega.
3. Convertir no publica: el desafío nace `draft`+`private` (`spec.md:52-53`; `ConvertStepper.tsx:227-231`).
4. Una universidad de su región lee ese mismo texto (I-6, I-8).

## 6. Decisiones del dueño (cerradas por defecto y sin contestarlas)

- La escala muere en el texto (no columna, no verificación, no comparación).
- El cuestionario es sólo de empresa; territorial ya tiene su puerta (`formulario.md:40-57`).
- No se inventa un rubro (Q-G1 queda parcial, `data/preguntas-negocio.md:12`).
- El modelo no recibe la estructura del cuestionario ni el nombre de la organización (VT-AI-PRIV-001, `ai.port.ts:27-29`).
- Ninguna fuente externa se aplica sola; INE y CASEN no se usan mientras su licencia no esté decidida (dependencia declarada en `docs/datos/ISSUES_PROPUESTAS.md:103`).
- Un padrón de empresas no ofrece «¿produces esto?».
- Un programa que lea una fuente no escribe en `need`.

## 7. CONTRA

> **Esto fabrica un segundo producto.** El canal ya tiene un cuestionario; añadir uno de empresa parte el «un solo circuito» en dos puertas. **El asistente acaba nombrando la dolencia:** quien no sabe decir su problema firmará la redacción que el modelo propone, y el cuestionario sólo le da vocabulario para disimularlo. **Agrosuper y un predio salen con el mismo párrafo:** `kind='empresa'` no distingue tamaño, y si el instrumento sirve igual para ambos, el tamaño dio lo mismo.

**Respuesta.** El circuito es uno: la necesidad nace `draft`, recorre los mismos estados y se lee por la región (FR-004 para el circuito, `spec.md:95`; S-005/S-007, `spec.md:38,52-53`). El cuestionario de empresa se justifica sin FR-004: ese principio habla del canal, no de este instrumento; una brecha comunal y una firma no se describen con las mismas preguntas (`formulario.md:42-56` frente a la §3 de esta propuesta). El modelo no nombra la dolencia: las frases son de la persona antes de llamar al asistente; él sólo propone sobre ese texto y ella decide —HITL acreditado, S-006 (`spec.md:45`)— y el original nunca se reescribe (`gemini.adapter.ts:57-60`). Sobre el tamaño: `data/roles.md` ata el rol al tipo (`data/roles.md:9`), no dice que el tamaño dé lo mismo; el acceso mira por región y estado, no por tamaño (I-6, I-29). Y si un predio y una empresa grande pueden guardar el mismo párrafo, esta propuesta no cumple: el criterio de aceptación lo exige (§5.1).

## 8. Qué no se toca

OAuth · `client_id` · AUTH_DEV_LOGIN · `definicion/` (baseline congelado, constitución I, `.specify/memory/constitution.md:5-13`) · el catálogo de tres roles (XII, `:123-138`) · la visibilidad al guardar (IV, `:37-44`; privada, `spec.md:38`) · el contexto mínimo del modelo (VT-AI-PRIV-001, `ai.port.ts:27-29`).

---

## Cola (no ejecutar en esta corrida)

- Siguiente, **sólo si el dueño acepta esta propuesta**: `/speckit-specify` con este archivo como descripción de la feature. Ahí nace `specs/<nnn>/`.
- Después: `/speckit-clarify`, a lo sumo cinco preguntas, y parar a que un humano responda.
- Después: una `ESPECIFICACION_*.md` en `gobernanza/propuestas/` que deje por escrito esas respuestas, al modo de `ESPECIFICACION_CANAL_TERRITORIAL_2026-10-20.md`.
- Después: `/speckit-plan`.
- Tasks, implement y el concilio SDD quedan fuera hasta que el plan exista.
