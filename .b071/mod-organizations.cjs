const { ref, uuid, str, dt, int, n, d, en, arr, obj } = require("./lib.cjs");
const KINDS = ["universidad", "empresa", "estado", "operador"];
const entrada = obj(["regionCodigo", "comunaCut"], { regionCodigo: { type: "string", pattern: "^[0-9]{2}$" }, comunaCut: n({ type: "string", pattern: "^[0-9]{5}$", description: "null = la región entera" }) });
const resumenOrg = obj(["organizationId", "organizationName", "kind"], { organizationId: uuid, organizationName: str, kind: en(...KINDS) });
module.exports = {
  titulo: "M01 directorio de organizaciones y ficha propia",
  fuente: "controllers/organizations.controller.ts · db/platform-admin.repository.ts (updateOrganization), db/cobertura.repository.ts, territorio/alcance.ts",
  tag: "organizations",
  tagDesc: "M01 directorio de organizaciones (plano de identidad global, sin RLS de tenant; ADR-045), ficha propia y cobertura territorial (ADR-075)",
  ops: [
    { m: "get", p: "/organizations", op: "listOrganizations", pol: "organization.view", sum: "Directorio de organizaciones, con búsqueda y filtro territorial",
      desc: "Con filtro territorial, cada fila dice por qué casa (alcance). VT_ALCANCE_TERRITORIAL=solo_domicilio ignora la cobertura declarada.",
      q: [{ name: "q", desc: "Texto completo sobre el nombre; si no deja tokens útiles, la lista sale vacía" }, { name: "region", schema: { type: "string", pattern: "^[0-9]{2}$" } }, { name: "comuna", schema: { type: "string", pattern: "^[0-9]{5}$" }, desc: "CUT" }, "Limit", "Offset"],
      ok: { d: "Página del directorio, por nombre", list: true, schema: arr(obj(["id", "legalName"], {
        id: uuid, legalName: str, alcance: d(en("domicilio", "cobertura", "ambas"), "Sólo presente con filtro territorial"),
      })) },
      e: { 400: "region o comuna con otra forma, o códigos que no existen — VT_VALIDATION_FAILED" } },
    { m: "get", p: "/organizations/{id}", op: "getOrganization", pol: "organization.view", sum: "Ficha de una organización del directorio",
      ok: { d: "Ficha", schema: ref("OrganizationProfile") },
      e: { 404: "No está en el directorio o el id no es uuid — VT_NOT_FOUND" } },
    { m: "patch", p: "/organizations/mine", op: "updateMyOrganization", pol: "organization.manage", sum: "Editar la ficha de la organización del CONTEXTO (ADR-026): nunca otra",
      desc: "Campo ausente = se conserva; null o vacío = se borra. legalName, kind y region no se editan aquí (sólo platform.admin, PATCH /admin/organizations/{id}).",
      body: obj([], { abbreviation: n({ type: "string", maxLength: 32 }), email: n({ type: "string", maxLength: 254, pattern: "^[^@\\s]+@[^@\\s]+$" }), website: n({ type: "string", maxLength: 400 }), description: n({ type: "string", maxLength: 2000 }), comunaCut: n({ type: "string", pattern: "^[0-9]{5}$" }) }),
      ok: { d: "Resumen; audita OrganizationUpdated con rowCount", schema: resumenOrg },
      e: { 400: "Ningún campo editable, largo excedido, correo sin forma, CUT con otra forma o inexistente — VT_VALIDATION_FAILED", 404: "La organización del contexto no existe — VT_NOT_FOUND" } },
    { m: "get", p: "/organizations/mine/cobertura", op: "getMyCoverage", pol: "organization.view", sum: "Cobertura territorial declarada por la organización del contexto",
      ok: { d: "Cobertura", schema: obj(["cobertura"], { cobertura: arr(entrada) }) } },
    { m: "put", p: "/organizations/mine/cobertura", op: "setMyCoverage", pol: "organization.manage", sum: "Reemplazar la cobertura (lista completa; vacía = no cubre nada)",
      desc: "Una comuna cuya región completa también se declara queda subsumida y se devuelve aparte.",
      body: obj(["cobertura"], { cobertura: { type: "array", maxItems: 400, items: entrada } }),
      ok: { d: "Cobertura guardada y lo subsumido; audita OrganizationCoverageSet", schema: obj(["cobertura", "subsumidas"], { cobertura: arr(entrada), subsumidas: arr(entrada) }) },
      e: { 400: "cobertura no es lista, más de 400 entradas, códigos con otra forma, región inexistente o comuna que no es de esa región — VT_VALIDATION_FAILED" } },
  ],
  schemas: {
    OrganizationProfile: obj(["id", "legalName", "kind", "createdAt", "updatedAt"], {
      id: uuid, legalName: str, kind: en(...KINDS), abbreviation: n(str), region: n(d(str, "Nombre corto de la región de su comuna o, si no tiene, el texto libre heredado")),
      comuna: n(str), comunaCut: n(str), email: n(str), website: n(str), description: n(str), createdAt: dt, updatedAt: dt,
    }),
  },
};
