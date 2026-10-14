// Ayudas de autoría (NO se commitea). Construye objetos OpenAPI compactos.
const ref = (n) => ({ $ref: `#/components/schemas/${n}` });
const uuid = { type: "string", format: "uuid" };
const str = { type: "string" };
const dt = { type: "string", format: "date-time" };
const date = { type: "string", format: "date" };
const int = { type: "integer" };
const num = { type: "number" };
const bool = { type: "boolean" };
const n = (s) => ({ ...s, nullable: true });
const d = (s, description) => ({ ...s, description });
const en = (...v) => ({ type: "string", enum: v });
const arr = (items) => ({ type: "array", items });
const obj = (required, properties, extra = {}) => {
  const o = { type: "object" };
  if (required && required.length) o.required = required;
  o.properties = properties;
  return { ...o, ...extra };
};
const ok = { ...obj(["ok"], { ok: { type: "boolean", enum: [true] } }) };

const ROLES_RESTRINGIDOS = {
  "membership.manage": "gestor_institucional, gestor_regional",
  "unit.manage": "gestor_institucional, gestor_regional",
  "organization.manage": "gestor_institucional, gestor_regional",
  "organization.export": "gestor_institucional",
  "need.export": "gestor_institucional, gestor_regional",
  "challenge.export": "gestor_institucional, gestor_regional",
  "need.create": "representante_empresarial",
  "need.update": "representante_empresarial, gestor_institucional",
  "need.convert": "representante_empresarial, gestor_institucional",
  "challenge.create": "representante_empresarial, gestor_institucional",
  "challenge.review": "gestor_regional, gestor_institucional",
};
const ACT_AS_LECTURA = ["need.view", "challenge.view", "audit.view"];

const MIMES = ["application/pdf", "text/plain", "text/markdown", "image/png", "image/jpeg"];
const subida = {
  "multipart/form-data": { schema: obj(["file"], { file: { type: "string", format: "binary", description: "Máx 10 MiB (tope duro de multipart: 11 MiB → 413). MIME admitidos: " + MIMES.join(", ") + ". La firma del contenido se contrasta con el MIME declarado y un PDF con acciones automáticas (/JavaScript, /OpenAction, /Launch, /EmbeddedFile) se rechaza (archivos/analisis.ts)" } }) },
  "application/json": { schema: obj(["fileName", "mimeType", "contentBase64"], { fileName: str, mimeType: en(...MIMES), contentBase64: { type: "string", format: "byte" } }, { description: "Alternativa para clientes sin multipart" }) },
};
const descarga = Object.fromEntries(MIMES.map((m) => [m, { schema: m.startsWith("text/") ? str : { type: "string", format: "binary" } }]));
module.exports = { MIMES, subida, descarga, ref, uuid, str, dt, date, int, num, bool, n, d, en, arr, obj, ok, ROLES_RESTRINGIDOS, ACT_AS_LECTURA };
