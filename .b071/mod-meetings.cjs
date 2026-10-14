const { ref, uuid, str, dt, date, int, n, d, en, arr, obj } = require("./lib.cjs");
const V = "meeting.view", M = "meeting.manage";
const NF = "Reunión inexistente, de otra organización, con id malformado, o de visibilidad 'participantes' sin que la persona sea creadora ni participante — VT_NOT_FOUND";
const participantes = arr(obj(["id", "role", "attended"], {
  id: uuid, role: en("convoca", "asistente", "invitado", "contraparte"), attended: { type: "boolean" },
  fullName: n(d(str, "PII. Sólo si la membresía es de la organización del contexto; de otra organización sale null")),
  externalLabel: n(str), organizationName: n(str),
}));
module.exports = {
  titulo: "M07 reuniones y acuerdos",
  fuente: "controllers/meetings.controller.ts (MeetingsController, MeetingAgreementsController) · modules/meetings/meeting.service.ts",
  tag: "meetings",
  tagDesc: "M07 reuniones, participantes, acuerdos con responsable y plazo, y actas versionadas",
  ops: [
    { m: "post", p: "/meetings", op: "createMeeting", pol: M, sum: "Registrar una reunión, opcionalmente colgada de una necesidad, desafío o proyecto",
      body: obj(["title", "heldAt"], {
        title: d(str, "Se recorta"), heldAt: d(dt, "Cualquier fecha que `new Date()` entienda"), modality: { type: "string", enum: ["presencial", "remota", "mixta"], default: "presencial" },
        place: str, subjectType: en("need", "challenge", "project"), subjectId: d(uuid, "Obligatorio junto a subjectType; debe ser visible"),
        visibility: { type: "string", enum: ["institucional", "participantes"], default: "institucional" },
      }),
      ok: { s: 201, d: "Reunión", schema: ref("Meeting") },
      e: { 400: "Sin título o fecha, fecha ilegible, modalidad/visibilidad/tipo fuera del catálogo, o sólo uno de subjectType/subjectId — VT_VALIDATION_FAILED", 404: "El objeto del que cuelga no existe o no es visible — VT_NOT_FOUND" } },
    { m: "get", p: "/meetings", op: "listMeetings", pol: V, sum: "Reuniones alcanzables por la persona en la organización del contexto",
      desc: "El filtro sólo se aplica con LOS DOS parámetros. Un subjectId que no es uuid devuelve lista vacía y X-Total-Count 0.",
      q: [{ name: "subjectType", schema: en("need", "challenge", "project") }, { name: "subjectId", schema: uuid }, "Limit", "Offset"],
      ok: { d: "Página de reuniones", list: true, schema: arr(ref("Meeting")) },
      e: { 400: "subjectType fuera del catálogo (con subjectId) — VT_VALIDATION_FAILED" } },
    { m: "post", p: "/meetings/{id}/participants", op: "addMeetingParticipant", pol: M, sum: "Anotar un participante: una membresía o una etiqueta externa, nunca ambas",
      desc: "La membresía debe ser de la organización del contexto o, si la reunión cuelga de un proyecto, de una organización participante del proyecto.",
      body: obj(["role"], { membershipId: uuid, externalLabel: { type: "string", minLength: 2 }, role: en("convoca", "asistente", "invitado", "contraparte"), attended: { type: "boolean", default: true } }),
      ok: { s: 201, d: "TODOS los participantes tras anotar", schema: participantes },
      e: { 400: "Membresía y etiqueta a la vez, etiqueta < 2 sin membresía, papel fuera del catálogo, o membresía de una organización no alcanzable — VT_VALIDATION_FAILED", 404: `${NF}; o la membresía no existe`, 409: "Esa persona ya está anotada — VT_CONFLICT" } },
    { m: "get", p: "/meetings/{id}/participants", op: "listMeetingParticipants", pol: V, sum: "Participantes de la reunión",
      ok: { d: "Participantes en orden de alta", schema: participantes }, e: { 404: NF } },
    { m: "post", p: "/meetings/{id}/agreements", op: "createMeetingAgreement", pol: M, sum: "Registrar un acuerdo con responsable y plazo opcionales",
      body: obj(["description"], { description: { type: "string", minLength: 10 }, assigneeMembershipId: uuid, dueOn: date }),
      ok: { s: 201, d: "Acuerdo en 'abierto'; audita AgreementRecorded", schema: ref("MeetingAgreement") },
      e: { 400: "Descripción < 10 — VT_VALIDATION_FAILED", 404: NF } },
    { m: "get", p: "/meetings/{id}/agreements", op: "listMeetingAgreements", pol: V, sum: "Acuerdos de la reunión",
      ok: { d: "Acuerdos en orden de alta", schema: arr(ref("MeetingAgreement")) }, e: { 404: NF } },
    { m: "post", p: "/meetings/{id}/minutes", op: "issueMeetingMinutes", pol: M, sum: "Emitir una versión nueva del acta (las anteriores no se editan)",
      body: obj(["content"], { content: { type: "string", minLength: 10 } }),
      ok: { s: 201, d: "Acta con su número de versión; audita MinutesIssued", schema: ref("MeetingMinutes") },
      e: { 400: "Contenido < 10 — VT_VALIDATION_FAILED", 404: NF } },
    { m: "get", p: "/meetings/{id}/minutes", op: "listMeetingMinutes", pol: V, sum: "Versiones del acta, la más reciente primero",
      ok: { d: "Actas", schema: arr(ref("MeetingMinutes")) }, e: { 404: NF } },
    { m: "post", p: "/meeting-agreements/{id}/actions/close", op: "closeMeetingAgreement", pol: M, sum: "Cerrar un acuerdo: cumplido, incumplido o cancelado",
      body: obj(["status"], { status: en("cumplido", "incumplido", "cancelado"), note: str }),
      ok: { d: "Acuerdo cerrado", schema: ref("MeetingAgreement") },
      e: { 400: "Estado fuera del catálogo o 'abierto' — VT_VALIDATION_FAILED", 404: "Acuerdo inexistente, ajeno o con id malformado — VT_NOT_FOUND", 409: "Ya cerrado — VT_CONFLICT" } },
  ],
  schemas: {
    Meeting: obj(["id", "title", "heldAt", "modality", "visibility", "createdAt"], {
      id: uuid, title: str, heldAt: dt, modality: en("presencial", "remota", "mixta"), place: n(str),
      subjectType: n(en("need", "challenge", "project")), subjectId: n(uuid), visibility: en("institucional", "participantes"), createdAt: dt,
    }),
    MeetingAgreement: obj(["id", "meetingId", "description", "status"], {
      id: uuid, meetingId: uuid, description: str, assigneeMembershipId: n(uuid), dueOn: n(date),
      status: en("abierto", "cumplido", "incumplido", "cancelado"), completedAt: n(dt), completionNote: n(str),
    }),
    MeetingMinutes: obj(["id", "version", "content", "createdAt"], { id: uuid, version: { type: "integer", minimum: 1 }, content: str, createdAt: dt }),
  },
};
