# Decisiones del dueño — 20-10-2026

Lo que el dueño decidió hoy **en sesión** (no en GitHub). Lo asienta el agente `backend` que
construye la pieza (#314 grupo 2), por encargo de la sesión principal; el asiento del LEDGER lo
escribe el integrador.

El identificador sigue el formato de `DECISIONES_DUENO_2026-10-13.md` (`D-<día>.<n>`).

| # | Decisión | Palabras del dueño | Qué reemplaza | Efecto |
|---|---|---|---|---|
| D-20.1 | **Postula la universidad.** Un gestor institucional (`gestor_institucional`) de una organización `universidad` postula a su estudiante a una práctica u oportunidad de tesis publicada por otra organización (empresa). Lo demás de I-30 se mantiene: la identidad y el contenido de la postulación son inmutables y cada parte sólo hace su transición (disparador de la 0111); la empresa no ve el nombre de la persona postulada antes de seleccionar; la portabilidad no saca datos personales ajenos | «Postula la universidad» | La guarda interina de **I-30** (`apply` responde 403 hasta que el dueño decida quién postula; `gobernanza/DECISIONES_INTERINAS_2026-10-07.md`, fila I-30; acta `gobernanza/gates/CONCILIO_2026-10-15_ACTA_355_314.md`, §2). Sólo esa guarda: el resto de I-30 sigue | `POST /internships/opportunities/{id}/applications` se abre a `gestor_institucional` en una `universidad`, con contexto activo y la organización del contexto (ADR-026). Cualquier otro rol o tipo de organización: 403 que dice qué hacer. Construcción: rama `claude/314-postula-la-universidad` |

- **Fecha:** 20-10-2026.
- **Quién:** el dueño, en sesión; trasladado por la sesión principal al agente `backend`.

## Lo que la decisión no resuelve (TBD, va al dueño)

- **Consentimiento de la persona estudiante.** La universidad la postula sin que ella tenga
  cuenta: la plataforma no registra que la estudiante sabe y acepta que se la postule. Pregunta:
  ¿basta con que la universidad lo asegure, o hay que guardar una constancia (quién, cuándo,
  cómo)? Es Ley 21.719 (P-04, de un abogado).
- **Menores de edad.** Si una estudiante postulada puede ser menor (P-04; `data/privacidad.md`
  §1, fila «Datos de NNA»).
- **Rol de estudiante.** No existe (`0019_practicas_y_tesis.sql`, «NO EXISTE EL ROL
  ESTUDIANTE»). La decisión no lo crea: la estudiante figura por su nombre, escrito por su
  universidad, sin cuenta ni identidad en la plataforma.
