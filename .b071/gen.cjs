// Generador de autoría (NO se commitea): base.yaml + mod-*.cjs -> openapi.yaml
const Y = require("../apps/api/node_modules/yaml");
const fs = require("fs");
const path = require("path");
const L = require("./lib.cjs");

const ORDEN = (process.env.MODS || "").split(",").filter(Boolean);
const mods = ORDEN.map((m) => ({ nombre: m, ...require(`./mod-${m}.cjs`) }));

const DOMINIO_PLATAFORMA = "platform.admin";
const PROPIA = "self.data.view";

function r403(pol) {
  if (pol === DOMINIO_PLATAFORMA)
    return "Sin capacidad de plataforma — VT_AUTH_FORBIDDEN";
  const roles = L.ROLES_RESTRINGIDOS[pol];
  let t = `Sin contexto de organización activo — VT_CONTEXT_INVALID. `;
  t += roles
    ? `O el rol del contexto no está entre los que tienen \`${pol}\` (${roles}) — VT_AUTH_FORBIDDEN. `
    : `\`${pol}\` no distingue roles: basta una membresía activa. `;
  t += L.ACT_AS_LECTURA.includes(pol)
    ? "En act-as de plataforma se permite (lectura)."
    : "En act-as de plataforma (sin membresía) — VT_AUTH_FORBIDDEN.";
  return t;
}

const politicasUsadas = new Set();
const err = (description) => ({ description, content: { "application/json": { schema: L.ref("Error") } } });

function operacion(o, tag) {
  const op = { tags: [o.tag || tag], operationId: o.op, summary: o.sum };
  if (o.desc) op.description = o.desc;
  if (o.pol === null) op.security = [];
  if (o.pol) op["x-vt-policy"] = o.pol;
  const params = [];
  for (const q of o.q || []) {
    if (typeof q === "string") params.push({ $ref: `#/components/parameters/${q}` });
    else params.push({ name: q.name, in: "query", required: Boolean(q.req), schema: q.schema || L.str, ...(q.desc ? { description: q.desc } : {}) });
  }
  const dominioPost = o.m === "post" && o.pol && o.pol !== DOMINIO_PLATAFORMA && o.pol !== PROPIA && o.pol !== "session";
  if (dominioPost && o.idem !== false) params.push({ $ref: "#/components/parameters/IdempotencyKey" });
  if (params.length) op.parameters = params;
  if (o.bodyContent) op.requestBody = { required: true, content: o.bodyContent };
  else if (o.body) {
    const media = o.bodyMedia || "application/json";
    op.requestBody = { required: o.bodyReq !== false, content: { [media]: { schema: o.body } } };
    if (o.bodyDesc) op.requestBody.description = o.bodyDesc;
  }
  const res = {};
  const okS = String(o.ok.s || 200);
  const okR = { description: o.ok.d };
  if (o.ok.list) okR.headers = { "X-Total-Count": { $ref: "#/components/headers/XTotalCount" }, "X-Limit": { $ref: "#/components/headers/XLimit" }, "X-Offset": { $ref: "#/components/headers/XOffset" } };
  if (o.ok.headers) okR.headers = { ...(okR.headers || {}), ...o.ok.headers };
  if (o.ok.content) okR.content = o.ok.content;
  else if (o.ok.schema) okR.content = { "application/json": { schema: o.ok.schema } };
  res[okS] = okR;
  for (const [s, v] of Object.entries(o.extraOk || {})) res[s] = v;
  const e = { ...(o.e || {}) };
  const idDeRuta = [...o.p.matchAll(/\{([^}]+)\}/g)].some(([, nombre]) => !(o.pp && o.pp[nombre]));
  if (o.u500 ?? (modActual.u500 && idDeRuta)) {
    const t = "Un id de ruta que no es uuid llega a PostgreSQL sin comprobar y el 22P02 sale como 500 VT_INTERNAL_ERROR, no como el 404 indistinguible de B3 §33 (hallazgo H-71-09)";
    e[500] = e[500] ? `${e[500]}. También: ${t}` : t;
  }
  if (dominioPost && o.idem !== false) {
    e[400] = e[400] ? `${e[400]}. También: Idempotency-Key malformada` : "Idempotency-Key malformada — VT_VALIDATION_FAILED";
    e[409] = e[409] ? `${e[409]}. También: Idempotency-Key en curso o reutilizada con otro cuerpo` : "Idempotency-Key en curso o reutilizada con otro cuerpo — VT_CONFLICT";
  }
  const codigos = Object.keys(e).map(Number);
  if (o.pol !== null) codigos.push(401);
  if (o.pol && o.pol !== PROPIA && o.pol !== "session") codigos.push(403);
  codigos.push(429);
  for (const c of [...new Set(codigos)].sort()) {
    if (c === 401 && !e[401]) res["401"] = { $ref: "#/components/responses/Unauthorized" };
    else if (c === 403 && !e[403]) { politicasUsadas.add(o.pol); res["403"] = { $ref: `#/components/responses/Forbidden.${o.pol}` }; }
    else if (c === 403) res["403"] = err(`${e[403]}. ${r403(o.pol)}`);
    else if (c === 404 && e[404] === true) res["404"] = { $ref: "#/components/responses/NotFound" };
    else if (c === 429) res["429"] = { $ref: "#/components/responses/RateLimited" };
    else res[String(c)] = typeof e[c] === "object" ? e[c] : err(e[c]);
  }
  op.responses = res;
  return op;
}

function paramsDeRuta(p, pp = {}) {
  return [...p.matchAll(/\{([^}]+)\}/g)].map(([, nombre]) => ({
    name: nombre,
    in: "path",
    required: true,
    schema: pp[nombre] || L.uuid,
  }));
}

function aTexto(valor, indent) {
  const doc = new Y.Document(valor, { aliasDuplicateObjects: false });
  Y.visit(doc, {
    Map(_, nodo) {
      const j = JSON.stringify(nodo.toJSON());
      if (j.length <= 110) nodo.flow = true;
    },
    Seq(_, nodo) {
      const j = JSON.stringify(nodo.toJSON());
      if (j.length <= 110) nodo.flow = true;
    },
  });
  const t = doc.toString({ lineWidth: 0, flowCollectionPadding: false });
  return t
    .split("\n")
    .map((l) => (l ? " ".repeat(indent) + l : l))
    .join("\n");
}

let base = fs.readFileSync(path.join(__dirname, "base.yaml"), "utf8");
let bloquesRutas = "";
let bloquesEsquemas = "";
let tags = "";
const vistos = new Set();
let modActual = {};
for (const m of mods) {
  modActual = m;
  const rutas = {};
  for (const o of m.ops) {
    if (!rutas[o.p]) {
      rutas[o.p] = {};
      const pr = paramsDeRuta(o.p, o.pp);
      if (pr.length) rutas[o.p].parameters = pr;
    }
    if (rutas[o.p][o.m]) throw new Error(`duplicada ${o.m} ${o.p}`);
    if (vistos.has(`${o.m} ${o.p}`)) throw new Error(`duplicada entre módulos ${o.m} ${o.p}`);
    vistos.add(`${o.m} ${o.p}`);
    rutas[o.p][o.m] = operacion(o, m.tag);
  }
  bloquesRutas += `  # ─── ${m.titulo} — ${m.fuente} ───\n` + aTexto(rutas, 2);
  if (m.schemas && Object.keys(m.schemas).length) bloquesEsquemas += aTexto(m.schemas, 4);
  for (const t of m.tags || [{ name: m.tag, description: m.tagDesc }]) {
    if (!t.description) continue;
    tags += `  - {name: ${t.name}, description: ${JSON.stringify(t.description)}}\n`;
  }
}

const comunes = require("./comunes.cjs");

function insertarAntes(t, marca, texto) {
  const i = t.indexOf(marca);
  if (i < 0 || t.indexOf(marca, i + 1) >= 0) throw new Error(`marca no única: ${JSON.stringify(marca)}`);
  return t.slice(0, i) + texto + t.slice(i);
}
function insertarDespues(t, marca, texto) {
  const i = t.indexOf(marca);
  if (i < 0 || t.indexOf(marca, i + 1) >= 0) throw new Error(`marca no única: ${JSON.stringify(marca)}`);
  return t.slice(0, i + marca.length) + texto + t.slice(i + marca.length);
}

base = insertarAntes(base, "\npaths:\n", "\n" + tags.replace(/\n$/, ""));
base = insertarAntes(base, "\ncomponents:\n", "\n" + bloquesRutas.replace(/\n$/, ""));
const denegadas = {};
for (const pol of [...politicasUsadas].sort()) denegadas[`Forbidden.${pol}`] = err(r403(pol));
base = insertarDespues(base, "\ncomponents:\n  responses:\n", aTexto({ ...comunes.responses, ...denegadas }, 4));
base = insertarAntes(base, "\n  schemas:\n", "\n" + aTexto({ securitySchemes: comunes.securitySchemes, parameters: comunes.parameters, headers: comunes.headers }, 2).replace(/\n$/, ""));
base = base.replace(/\n*$/, "\n") + bloquesEsquemas;
fs.writeFileSync(path.join(__dirname, "../specs/001-vs01/contracts/openapi.yaml"), base);
console.log(`operaciones generadas: ${vistos.size}`);
