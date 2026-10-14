const { ref, uuid, str, dt, n, d, en, arr, obj } = require("./lib.cjs");
const V = "match.view", M = "match.manage";
const NFC = "Candidato inexistente o de otra organización — VT_NOT_FOUND";
const NFI = "Invitación inexistente o de otra organización — VT_NOT_FOUND";
module.exports = {
  titulo: "M04 matching desafío ↔ capacidad",
  fuente: "controllers/matching.controller.ts (MatchingController, MatchItemsController) · modules/matching/match.service.ts",
  tag: "matching",
  tagDesc: "M04 candidatos de un desafío (propuesto → lista corta → invitación) e invitaciones de colaboración con vencimiento",
  u500: true,
  ops: [
    { m: "get", p: "/challenges/{id}/compatible-capabilities", op: "listCompatibleCapabilities", pol: V, sum: "Capacidades visibles que todavía no son candidatas del desafío (máximo 50)",
      q: [{ name: "q", desc: "Texto a buscar (ILIKE en título y descripción); por defecto, el título del desafío" }],
      ok: { d: "Hasta 50 capacidades, validadas primero. Sin cabeceras de paginación: el tope es fijo", schema: arr(obj(["capabilityId", "title", "organizationName", "validationStatus"], { capabilityId: uuid, title: str, description: n(str), organizationName: str, taxonomyLabel: n(str), validationStatus: en("declarada", "en_revision", "validada", "rechazada") })) },
      e: { 404: "Desafío inexistente o no visible — VT_NOT_FOUND" } },
    { m: "post", p: "/challenges/{id}/candidates", op: "proposeMatchCandidate", pol: M, sum: "Proponer una capacidad como candidata, con fundamento. El desafío tiene que estar enviado a matching",
      body: obj(["capabilityId", "origin", "rationale"], { capabilityId: uuid, origin: en("manual", "ia"), rationale: { type: "string", minLength: 20 }, score: { type: "number", description: "numeric(5,4) en el DDL; el servicio no lo acota" } }),
      ok: { s: 201, d: "Candidato en 'propuesto'", schema: ref("MatchCandidate") },
      e: { 400: "Origen fuera del catálogo o fundamento < 20 — VT_VALIDATION_FAILED", 404: "Desafío o capacidad no visibles — VT_NOT_FOUND", 409: "Esa capacidad ya es candidata del desafío — VT_CONFLICT", 500: "Desafío que todavía no se envió a matching: la FK match_candidate_desafio_enviado revienta sin traducir, en vez de 409 — VT_INTERNAL_ERROR (hallazgo H-71-05, medido)" } },
    { m: "get", p: "/challenges/{id}/candidates", op: "listMatchCandidates", pol: V, sum: "Candidatos del desafío con el estado de su invitación",
      ok: { d: "Candidatos", schema: arr(ref("MatchCandidate")) }, e: { 404: "Desafío inexistente o no visible — VT_NOT_FOUND" } },
    { m: "post", p: "/match-candidates/{id}/actions/shortlist", op: "shortlistMatchCandidate", pol: M, sum: "Pasar un candidato a la lista corta",
      ok: { d: "Candidato en 'en_shortlist'", schema: ref("MatchCandidate") },
      e: { 404: NFC, 409: "Descartado, o ya en la lista corta — VT_CONFLICT" } },
    { m: "post", p: "/match-candidates/{id}/actions/discard", op: "discardMatchCandidate", pol: M, sum: "Descartar un candidato con motivo",
      body: obj(["reason"], { reason: d(str, "No vacío tras recortar") }),
      ok: { d: "Candidato en 'descartado'", schema: ref("MatchCandidate") },
      e: { 400: "Motivo vacío — VT_VALIDATION_FAILED", 404: NFC, 409: "Tiene una invitación enviada — VT_CONFLICT" } },
    { m: "post", p: "/match-candidates/{id}/actions/invite", op: "inviteMatchCandidate", pol: M, sum: "Invitar a colaborar a un candidato de la lista corta",
      body: obj([], { message: str, expiresInDays: { type: "integer", minimum: 1, default: 14 } }), bodyReq: false,
      ok: { s: 201, d: "Invitación 'enviada'", schema: ref("CollaborationInvitation") },
      e: { 400: "expiresInDays no entero >= 1 — VT_VALIDATION_FAILED", 404: NFC, 409: "El candidato no está en la lista corta, o ya tiene una invitación en curso — VT_CONFLICT" } },
    { m: "post", p: "/collaboration-invitations/{id}/actions/respond", op: "respondCollaborationInvitation", pol: M, sum: "Registrar la respuesta a una invitación",
      body: obj(["response"], { response: en("aceptada", "rechazada"), note: str }),
      ok: { d: "Invitación respondida", schema: ref("CollaborationInvitation") },
      e: { 400: "Respuesta fuera de aceptada/rechazada — VT_VALIDATION_FAILED", 404: NFI, 409: "Ya no está pendiente, o venció — VT_CONFLICT" } },
    { m: "post", p: "/collaboration-invitations/actions/expire-overdue", op: "expireOverdueInvitations", pol: M, sum: "Marcar como 'expirada' toda invitación enviada y vencida de la organización",
      ok: { d: "Cuántas se caducaron", schema: obj(["expired"], { expired: { type: "integer", minimum: 0 } }) } },
  ],
  schemas: {
    MatchCandidate: obj(["id", "challengeId", "capabilityId", "origin", "rationale", "status", "createdAt"], {
      id: uuid, challengeId: uuid, capabilityId: uuid, capabilityTitle: n(d(str, "Sólo en el listado")), subjectType: n(str), organizationName: n(str),
      origin: en("manual", "ia"), rationale: str, score: n(d(str, "numeric de PostgreSQL: node-pg lo entrega como cadena")), status: en("propuesto", "en_shortlist", "descartado"),
      shortlistedAt: n(dt), discardedReason: n(str), invitationId: n(uuid), invitationStatus: n(en("enviada", "aceptada", "rechazada", "expirada")), invitationExpiresAt: n(dt), createdAt: dt,
    }),
    CollaborationInvitation: obj(["id", "candidateId", "status", "sentAt", "expiresAt"], {
      id: uuid, candidateId: uuid, status: en("enviada", "aceptada", "rechazada", "expirada"), message: n(str), sentAt: dt, expiresAt: dt, respondedAt: n(dt), responseNote: n(str),
    }),
  },
};
