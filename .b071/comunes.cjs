const L = require("./lib.cjs");
const E = { "application/json": { schema: L.ref("Error") } };
module.exports = {
  responses: {
    RateLimited: {
      description: "Demasiadas peticiones en la ventana de 60 s (por identidad con sesión; por IP sin ella) — VT_RATE_LIMITED",
      headers: { "Retry-After": { description: "Segundos que faltan para que se abra la siguiente ventana", schema: { type: "integer", minimum: 1 } } },
      content: E,
    },
  },
  securitySchemes: {
    vtSession: {
      type: "apiKey",
      in: "cookie",
      name: "vt_sid",
      description: "Cookie de sesión BFF (S-001): HttpOnly, SameSite=Lax, host-only. El servidor deriva de ella identidad y organización activa (ADR-026); el cliente nunca manda organizationId como autoridad.",
    },
  },
  parameters: {
    Limit: {
      name: "limit",
      in: "query",
      required: false,
      schema: { type: "integer", minimum: 1, maximum: 200, default: 100 },
      description: "Tamaño de página. Se acota en el servidor (listado/tope.ts): no numérico o <= 0 vale 100; más de 200 vale 200. Nunca responde 400 por esto.",
    },
    Offset: {
      name: "offset",
      in: "query",
      required: false,
      schema: { type: "integer", minimum: 0, default: 0 },
      description: "Desplazamiento. No numérico o negativo vale 0.",
    },
    IdempotencyKey: {
      name: "Idempotency-Key",
      in: "header",
      required: false,
      schema: { type: "string", pattern: "^[A-Za-z0-9_.:-]{8,200}$" },
      description: "Opcional (VT-INT-ARCH-004). Misma clave y mismo cuerpo: se devuelve la respuesta guardada sin repetir la operación. Una clave malformada: 400; en curso o con otro cuerpo: 409.",
    },
  },
  headers: {
    XTotalCount: { description: "Total de filas que cumplen el filtro, sin paginar", schema: { type: "integer", minimum: 0 } },
    XLimit: { description: "Límite efectivamente aplicado tras acotar", schema: { type: "integer", minimum: 1, maximum: 200 } },
    XOffset: { description: "Desplazamiento efectivamente aplicado", schema: { type: "integer", minimum: 0 } },
  },
};
