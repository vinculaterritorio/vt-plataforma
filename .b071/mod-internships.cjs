const { ref, uuid, str, dt, date, int, n, d, en, arr, obj } = require("./lib.cjs");
const V = "internship.view", M = "internship.manage";
const FECHA = d(str, "Columna `date` serializada como instante UTC de la medianoche local del servidor (hallazgo H-71-02)");
const NFO = "Oportunidad inexistente o de otra organización — VT_NOT_FOUND";
const NFP = "Postulación inexistente, o su oportunidad no es de la organización del contexto — VT_NOT_FOUND";
const NFA = "Asignación inexistente o no visible — VT_NOT_FOUND";
const seguimiento = obj(["id", "occurredOn", "kind", "summary", "score"], { id: uuid, occurredOn: FECHA, kind: en("seguimiento", "evaluacion_intermedia", "evaluacion_final"), summary: str, score: n({ type: "integer", minimum: 1, maximum: 7 }) });
module.exports = {
  titulo: "M09 prácticas y tesis",
  fuente: "controllers/internships.controller.ts · modules/internships/internship.service.ts",
  tag: "internships",
  tagDesc: "M09 prácticas, tesis, memorias y pasantías: oportunidad → postulación → selección → asignación → seguimiento → cierre",
  u500: true,
  ops: [
    { m: "post", p: "/internships/opportunities", op: "createInternshipOpportunity", pol: M, sum: "Crear oportunidad en borrador",
      body: obj(["kind", "title"], { kind: en("practica", "tesis", "memoria", "pasantia"), title: d(str, "Se recorta"), description: str, vacancies: { type: "integer", default: 1 }, startsOn: date, endsOn: date, subjectType: en("challenge", "project"), subjectId: d(uuid, "Se guarda tal cual: el servicio no comprueba que exista") }),
      ok: { s: 201, d: "Oportunidad en 'borrador'; audita InternshipOpportunityCreated", schema: ref("InternshipOpportunity") },
      e: { 400: "Sin título, tipo fuera del catálogo o subjectType distinto de challenge/project — VT_VALIDATION_FAILED" } },
    { m: "get", p: "/internships/opportunities", op: "listInternshipOpportunities", pol: V, sum: "Oportunidades visibles (orden: plazo más próximo primero)",
      q: ["Limit", "Offset"], ok: { d: "Página de oportunidades", list: true, schema: arr(ref("InternshipOpportunity")) } },
    { m: "post", p: "/internships/opportunities/{id}/actions/publish", op: "publishInternshipOpportunity", pol: M, sum: "Publicar; exige plazo de postulación (del cuerpo o ya guardado)",
      body: obj([], { applicationsCloseOn: date }), bodyReq: false,
      ok: { d: "Oportunidad en 'publicada'", schema: ref("InternshipOpportunity") },
      e: { 400: "Sin plazo de postulación — VT_VALIDATION_FAILED", 404: NFO } },
    { m: "post", p: "/internships/opportunities/{id}/applications", op: "applyToInternshipOpportunity", pol: "internship.apply", sum: "Registrar la postulación de una persona. La organización postulante es la del contexto",
      body: obj(["applicantPersonId"], { applicantPersonId: d(uuid, "person.id de quien postula"), motivation: str }),
      ok: { s: 201, d: "TODAS las postulaciones de la oportunidad tras registrar (no sólo la nueva)", schema: arr(ref("InternshipApplication")) },
      e: { 400: "Falta applicantPersonId — VT_VALIDATION_FAILED", 404: "Oportunidad o persona inexistente — VT_NOT_FOUND", 409: "No publicada, plazo vencido o la persona ya postuló — VT_CONFLICT" } },
    { m: "get", p: "/internships/opportunities/{id}/applications", op: "listInternshipApplications", pol: V, sum: "Postulaciones a una oportunidad",
      desc: "No comprueba que la oportunidad exista: una inexistente devuelve lista vacía.",
      ok: { d: "Postulaciones en orden de llegada. applicantName es PII (person.full_name)", schema: arr(ref("InternshipApplication")) } },
    { m: "post", p: "/internships/applications/{id}/actions/select", op: "selectInternshipApplication", pol: M, sum: "Seleccionar una postulación",
      ok: { d: "Postulación en 'seleccionada'", schema: ref("InternshipApplication") },
      e: { 404: NFP, 409: "La postulación no está en 'postulada' — VT_CONFLICT" } },
    { m: "post", p: "/internships/applications/{id}/actions/discard", op: "discardInternshipApplication", pol: M, sum: "Descartar con motivo",
      body: obj(["reason"], { reason: { type: "string", minLength: 10 } }),
      ok: { d: "Postulación en 'descartada'", schema: ref("InternshipApplication") },
      e: { 400: "Motivo < 10 caracteres — VT_VALIDATION_FAILED", 404: NFP, 409: "La postulación no está en 'postulada' — VT_CONFLICT" } },
    { m: "post", p: "/internships/applications/{id}/assignment", op: "assignInternship", pol: M, sum: "Asignar a quien fue seleccionado",
      body: obj(["startsOn"], { startsOn: date, endsOn: date, tutorMembershipId: uuid }),
      ok: { s: 201, d: "Asignación en 'en_curso'; audita InternshipAssigned", schema: ref("InternshipAssignment") },
      e: { 400: "Falta startsOn — VT_VALIDATION_FAILED", 404: NFP, 409: "La postulación no está seleccionada — VT_CONFLICT", 500: "Segunda asignación de la misma postulación: la UNIQUE internship_assignment_unica revienta sin traducir, en vez de 409 — VT_INTERNAL_ERROR (hallazgo H-71-05, medido)" } },
    { m: "get", p: "/internships/assignments", op: "listInternshipAssignments", pol: V, sum: "Asignaciones de la organización",
      ok: { d: "Asignaciones (sin paginar)", schema: arr(ref("InternshipAssignment")) } },
    { m: "post", p: "/internships/assignments/{id}/checkpoints", op: "addInternshipCheckpoint", pol: V, sum: "Registrar un seguimiento o evaluación. Pide internship.view, no manage",
      body: obj(["occurredOn", "kind", "summary"], { occurredOn: date, kind: en("seguimiento", "evaluacion_intermedia", "evaluacion_final"), summary: { type: "string", minLength: 10 }, score: { type: "integer", minimum: 1, maximum: 7 } }),
      ok: { s: 201, d: "Seguimiento", schema: seguimiento },
      e: { 400: "Resumen < 10, sin fecha, tipo fuera del catálogo o nota fuera de 1..7 — VT_VALIDATION_FAILED", 404: NFA } },
    { m: "get", p: "/internships/assignments/{id}/checkpoints", op: "listInternshipCheckpoints", pol: V, sum: "Seguimientos de una asignación, por fecha",
      desc: "No comprueba que la asignación exista: una inexistente devuelve lista vacía.",
      ok: { d: "Seguimientos", schema: arr(seguimiento) } },
    { m: "post", p: "/internships/assignments/{id}/actions/close", op: "closeInternshipAssignment", pol: M, sum: "Cerrar una asignación con nota",
      body: obj(["status", "note"], { status: en("completada", "interrumpida"), note: { type: "string", minLength: 10 } }),
      ok: { d: "Asignación cerrada", schema: ref("InternshipAssignment") },
      e: { 400: "Cierre fuera del catálogo o nota < 10 — VT_VALIDATION_FAILED", 404: NFA, 409: "Ya cerrada — VT_CONFLICT" } },
  ],
  schemas: {
    InternshipOpportunity: obj(["id", "organizationId", "kind", "title", "vacancies", "status"], {
      id: uuid, organizationId: uuid, organizationName: n(d(str, "Sólo en el listado")), kind: en("practica", "tesis", "memoria", "pasantia"), title: str, description: n(str),
      vacancies: int, startsOn: n(FECHA), endsOn: n(FECHA), applicationsCloseOn: n(FECHA), subjectType: n(en("challenge", "project")), subjectId: n(uuid),
      status: en("borrador", "publicada", "cerrada"),
    }),
    InternshipApplication: obj(["id", "opportunityId", "status", "createdAt"], {
      id: uuid, opportunityId: uuid, applicantName: n(d(str, "PII. Null en las respuestas de selección/descarte (la fila no la trae)")), applicantOrganizationName: n(str),
      motivation: n(str), status: en("postulada", "seleccionada", "descartada", "retirada"), selectedAt: n(dt), rejectedReason: n(str), createdAt: dt,
    }),
    InternshipAssignment: obj(["id", "applicationId", "startsOn", "status"], {
      id: uuid, applicationId: uuid, applicantName: n(d(str, "PII. Sólo en el listado")), opportunityTitle: n(d(str, "Sólo en el listado")), startsOn: FECHA, endsOn: n(FECHA),
      status: en("en_curso", "completada", "interrumpida"), closingNote: n(str),
    }),
  },
};
