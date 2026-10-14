const { ref, uuid, str, dt, n, d, en, arr, obj } = require("./lib.cjs");
const C = "challenge.create";
const NF = "Desafío inexistente, no visible o con id malformado — VT_NOT_FOUND";
const TRANS = "Transición no permitida desde el estado actual: la rechaza el disparador de 0036 (P0001) — VT_CONFLICT";
const clasif = arr(obj(["taxonomyId", "code", "label", "addedAt"], { taxonomyId: uuid, code: str, label: str, addedAt: dt }));
module.exports = {
  titulo: "M03 ciclo de vida del desafío (0036)",
  fuente: "controllers/challenges.controller.ts · modules/challenges/challenge.service.ts",
  tag: "challenges",
  ops: [
    { m: "post", p: "/challenges/{id}/actions/submit", op: "submitChallenge", pol: C, sum: "Enviar a revisión de admisibilidad (draft → submitted)",
      ok: { d: "Desafío en 'submitted'; audita ChallengeSubmitted", schema: ref("Challenge") },
      e: { 404: NF, 409: TRANS } },
    { m: "post", p: "/challenges/{id}/actions/review", op: "reviewChallenge", pol: "challenge.review", sum: "Registrar el resultado de la revisión (P-05: la hace otra identidad)",
      desc: "admisible → 'admissible'; antecedentes → vuelve a 'draft' con infoRequest; inadmisible → 'closed' con closureReason. Quien creó el desafío no puede revisarlo (CHECK challenge_revision_no_es_autorrevision, por identidad).",
      body: obj(["outcome"], { outcome: en("admisible", "antecedentes", "inadmisible"), note: n({ type: "string", description: "Obligatoria (>= 10 tras recortar) salvo en 'admisible'" }) }),
      ok: { d: "Desafío tras la revisión; audita ChallengeAdmitted / ChallengeInfoRequested / ChallengeRejected", schema: ref("Challenge") },
      e: { 400: "outcome fuera del catálogo, nota < 10 cuando hace falta, o autorrevisión — VT_VALIDATION_FAILED", 404: NF, 409: TRANS } },
    { m: "post", p: "/challenges/{id}/actions/send-to-matching", op: "sendChallengeToMatching", pol: C, sum: "Enviar a matching: 'published' y visibilidad 'ecosystem'",
      ok: { d: "Desafío publicado; audita ChallengeSentToMatching", schema: ref("Challenge") },
      e: { 404: NF, 409: TRANS } },
    { m: "post", p: "/challenges/{id}/actions/close", op: "closeChallenge", pol: C, sum: "Cerrar con motivo",
      body: obj(["reason"], { reason: { type: "string", minLength: 10 } }),
      ok: { d: "Desafío 'closed'; audita ChallengeClosed", schema: ref("Challenge") },
      e: { 400: "Motivo < 10 — VT_VALIDATION_FAILED", 404: NF, 409: TRANS } },
    { m: "patch", p: "/challenges/{id}/priority", op: "setChallengePriority", pol: C, sum: "Fijar o quitar la prioridad (RF-007). Ruta propia: estado y prioridad no comparten cuerpo",
      body: obj([], { priority: n({ type: "string", enum: ["alta", "media", "baja"], description: "null, vacío o ausente la quita" }) }),
      ok: { d: "Desafío; audita ChallengePrioritized", schema: ref("Challenge") },
      e: { 400: "Prioridad fuera del catálogo — VT_VALIDATION_FAILED", 404: NF } },
    { m: "get", p: "/challenges/{id}/taxonomies", op: "listChallengeTaxonomies", pol: "challenge.view", sum: "Clasificación del desafío (RF-006) con el vocabulario de /capability-taxonomy",
      ok: { d: "Categorías", schema: clasif }, e: { 404: NF } },
    { m: "post", p: "/challenges/{id}/taxonomies", op: "classifyChallenge", pol: C, sum: "Clasificar con una categoría. Responde 200, no 201",
      body: obj(["taxonomyId"], { taxonomyId: uuid }),
      ok: { s: 200, d: "Clasificación completa tras añadir; audita ChallengeClassified", schema: clasif },
      e: { 400: "taxonomyId ausente o no uuid — VT_VALIDATION_FAILED", 404: `${NF}; o la categoría no existe`, 409: "Ya clasificado con esa categoría — VT_CONFLICT" } },
    { m: "delete", p: "/challenges/{id}/taxonomies/{taxonomyId}", op: "unclassifyChallenge", pol: C, sum: "Quitar una categoría",
      ok: { d: "Clasificación completa tras quitar (200 con cuerpo)", schema: clasif },
      e: { 404: `${NF}; o no está clasificado así (también si taxonomyId no es uuid)` } },
  ],
  schemas: {},
};
