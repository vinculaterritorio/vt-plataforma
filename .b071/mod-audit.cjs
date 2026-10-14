const { ref, uuid, str, dt, int, num, n, d, en, arr, obj } = require("./lib.cjs");
const A = "audit.view";
const seccion = arr({ type: "object", additionalProperties: true });
module.exports = {
  titulo: "Auditoría, uso de IA y derechos sobre los propios datos",
  fuente: "controllers/audit.controller.ts, needs.controller.ts (aiUsage), datos-personales.controller.ts · modules/audit/tiempos.ts, modules/privacidad/datos-personales.service.ts",
  tag: "audit",
  tags: [{ name: "privacidad", description: "Ley 21.719: derecho de acceso de la persona a sus propios datos (ARCOP)" }],
  ops: [
    { m: "get", p: "/audit/{subjectType}/{subjectId}/times", pp: { subjectType: en("challenge") }, op: "getAuditTimes", pol: A, sum: "Tiempo en cada estado (VT-BPM-008). Hoy sólo desafíos: los demás no registran desde qué estado cambian",
      ok: { d: "Tramos por estado a partir de los eventos con detail.from/to; cicloHoras null si no hay transiciones", schema: obj(["cicloHoras", "tramos"], {
        cicloHoras: n(num), tramos: arr(obj(["estado", "desde", "hasta", "horas", "abierto"], { estado: str, desde: dt, hasta: n(dt), horas: num, abierto: { type: "boolean" } })),
      }) },
      e: { 400: "subjectType distinto de 'challenge' — VT_VALIDATION_FAILED", 404: "El desafío no existe en la organización activa o el id no es uuid — VT_NOT_FOUND" } },
    { m: "get", p: "/audit/exports", op: "listExportAudit", pol: A, sum: "Bitácora de exportaciones masivas de la organización (las 200 más recientes)",
      ok: { d: "Eventos NeedsExported / ChallengesExported. Sin actor en el cable; tope fijo de 200, sin paginación", schema: arr(obj(["eventType", "occurredAt", "detail"], {
        eventType: en("NeedsExported", "ChallengesExported"), occurredAt: dt, detail: obj(["rowCount", "format", "subjectId"], { rowCount: int, format: en("csv"), subjectId: d(uuid, "La organización que exportó (registrarEvento lo copia al detalle)") }),
      })) } },
    { m: "get", p: "/needs/ai/usage", tag: "needs", op: "getAiUsage", pol: A, sum: "Consumo de IA de la organización (VT-M12-RF-005), agregado por agente, proveedor, modelo y resultado",
      ok: { d: "Uso agregado", schema: obj(["usage"], { usage: arr(obj(["agentCode", "agentName", "provider", "model", "outcome", "calls", "tokens", "latencyTotalMs", "lastAt"], {
        agentCode: n(str), agentName: n(str), provider: str, model: str, outcome: en("ok", "no_disponible"), calls: int, tokens: n(int), latencyTotalMs: n(int), lastAt: dt,
      })) }) } },
    { m: "get", p: "/mis-datos-personales", tag: "privacidad", op: "getMyPersonalData", pol: "self.data.view", sum: "Derecho de acceso (Ley 21.719): todo lo que la plataforma guarda de la persona que pregunta",
      desc: "Exige identidad y NADA más: ni contexto ni membresía activa (una persona revocada conserva el derecho). La identidad sale de la sesión, nunca de un parámetro. Se sirve como descarga y cada ejercicio queda en privacy_request, en la misma transacción.",
      ok: { d: "JSON indentado como descarga (Content-Disposition: attachment; filename=\"mis-datos-AAAA-MM-DD.json\"). Cada sección se corta en 500 filas y el corte se dice en `cortadas`", headers: { "Content-Disposition": { schema: str } },
        schema: obj(["generadoEn", "identidad", "persona", "accesos", "membresias", "concesionesDeRol", "administraLaPlataforma", "capacidades", "formacion", "practicas", "sesiones", "eventosDeAcceso", "solicitudesDeVinculacion", "solicitudesDeDerechos", "cortadas", "alcanceLimitadoA", "pendientes"], {
          generadoEn: dt, identidad: uuid, persona: n({ type: "object", additionalProperties: true }),
          accesos: seccion, membresias: seccion, concesionesDeRol: seccion, administraLaPlataforma: seccion, capacidades: seccion, formacion: seccion, practicas: seccion,
          sesiones: seccion, eventosDeAcceso: seccion, solicitudesDeVinculacion: seccion, solicitudesDeDerechos: seccion,
          cortadas: arr(str), alcanceLimitadoA: arr(str),
          pendientes: obj(["columnasDeAutoria", "sinIdentidadQueLasAlcance", "porque"], { columnasDeAutoria: arr(str), sinIdentidadQueLasAlcance: arr(str), porque: str }, { additionalProperties: true }),
        }) } },
  ],
  schemas: {},
};
