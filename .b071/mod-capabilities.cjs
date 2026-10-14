const { ref, uuid, str, dt, n, d, en, arr, obj } = require("./lib.cjs");
const V = "capability.view", U = "capability.update";
const NFP = "Capacidad inexistente, ajena o con id malformado — VT_NOT_FOUND";
const nodo = obj(["id", "code", "label", "parentId"], { id: uuid, code: str, label: str, parentId: n(uuid) });
module.exports = {
  titulo: "M02 capacidades y taxonomía",
  fuente: "controllers/capabilities.controller.ts, capability-taxonomy.controller.ts · modules/capabilities/capability.service.ts, taxonomy.service.ts",
  tag: "capabilities",
  tagDesc: "M02 oferta de capacidades de organizaciones, unidades y personas, con validación y visibilidad; taxonomía común mantenida por la plataforma",
  ops: [
    { m: "post", p: "/capabilities", op: "createCapability", pol: "capability.create", sum: "Declarar una capacidad (estado 'declarada', visibilidad institucional)",
      body: obj(["subjectType", "title"], {
        subjectType: d(en("organizacion", "unidad", "persona"), "Obligatorio: no tiene valor por defecto (medido: ausente da 400)"),
        subjectPersonId: d(uuid, "Obligatorio si subjectType=persona: persona con membresía activa en la organización del contexto"),
        subjectUnit: d(str, "Obligatorio si subjectType=unidad"), title: d(str, "Se recorta"), description: str,
        taxonomyId: d(uuid, "Categoría existente de /capability-taxonomy"), availability: str,
      }),
      ok: { s: 201, d: "Capacidad tal como la ve quien la creó; audita CapabilityCreated", schema: ref("Capability") },
      e: { 400: "Sin título, tipo de sujeto fuera del catálogo, persona o unidad ausentes, persona sin membresía activa en la organización, o categoría inexistente — VT_VALIDATION_FAILED" } },
    { m: "get", p: "/capabilities", op: "searchCapabilities", pol: V, sum: "Buscar capacidades visibles: propias y las publicadas al ecosistema",
      desc: "X-Total-Count SÓLO viaja con onlyMine=true; sin él el catálogo del ecosistema no se cuenta (X-Limit y X-Offset sí viajan siempre).",
      q: [{ name: "q", desc: "Texto libre sobre título y descripción" }, { name: "taxonomyId", schema: uuid, desc: "No uuid da 400" }, { name: "validationStatus", schema: en("declarada", "en_revision", "validada", "rechazada") }, { name: "subjectType", schema: en("organizacion", "unidad", "persona") }, { name: "onlyMine", schema: en("true"), desc: "Sólo 'true' filtra por la organización del contexto" }, "Limit", "Offset"],
      ok: { d: "Página de capacidades", schema: arr(ref("Capability")), headers: {
        "X-Total-Count": { description: "Sólo con onlyMine=true", schema: { type: "integer", minimum: 0 } },
        "X-Limit": { $ref: "#/components/headers/XLimit" }, "X-Offset": { $ref: "#/components/headers/XOffset" } } },
      e: { 400: "validationStatus o subjectType fuera del catálogo, o taxonomyId que no es uuid — VT_VALIDATION_FAILED" } },
    { m: "get", p: "/capabilities/{id}", op: "getCapability", pol: V, sum: "Ficha de una capacidad visible",
      ok: { d: "Capacidad", schema: ref("Capability") }, e: { 404: "Capacidad inexistente, no visible o con id malformado — VT_NOT_FOUND" } },
    { m: "patch", p: "/capabilities/{id}/validation", op: "setCapabilityValidation", pol: U, sum: "Cambiar el estado de validación de una capacidad propia",
      body: obj(["status"], { status: en("declarada", "en_revision", "validada", "rechazada") }),
      ok: { d: "Capacidad; 'validada' y 'rechazada' sellan quién y cuándo; audita CapabilityValidationChanged", schema: ref("Capability") },
      e: { 400: "Estado fuera del catálogo — VT_VALIDATION_FAILED", 404: NFP } },
    { m: "patch", p: "/capabilities/{id}/visibility", op: "setCapabilityVisibility", pol: U, sum: "Cambiar la visibilidad de una capacidad propia",
      body: obj(["visibility"], { visibility: d(en("institucional", "ecosistema"), "'regional' se rechaza con un mensaje propio: todavía no existe") }),
      ok: { d: "Capacidad; audita CapabilityVisibilityChanged", schema: ref("Capability") },
      e: { 400: "Visibilidad fuera del catálogo (incluida 'regional') — VT_VALIDATION_FAILED", 404: NFP } },
    { m: "get", p: "/capability-taxonomy", op: "listCapabilityTaxonomy", pol: V, sum: "Taxonomía común de capacidades (árbol plano con parentId)",
      ok: { d: "Nodos", schema: arr(nodo) } },
    { m: "post", p: "/capability-taxonomy", op: "createCapabilityTaxonomyNode", pol: "platform.admin", sum: "Alta de categoría",
      body: obj(["code", "label"], { code: { type: "string", pattern: "^[a-z0-9][a-z0-9._-]{1,63}$" }, label: str, parentId: n(uuid) }),
      ok: { s: 201, d: "Categoría", schema: nodo },
      e: { 400: "Código con otra forma o sin etiqueta — VT_VALIDATION_FAILED", 403: "Sesión sin organización (propia o en act-as) — VT_CONTEXT_INVALID: el controlador llama a exigirContexto además de platform.admin (hallazgo H-71-07, medido)", 404: "Categoría padre inexistente — VT_NOT_FOUND", 409: "Código repetido — VT_CONFLICT" } },
    { m: "patch", p: "/capability-taxonomy/{id}/parent", op: "moveCapabilityTaxonomyNode", pol: "platform.admin", sum: "Mover una categoría bajo otra (o a la raíz con parentId null)",
      body: obj([], { parentId: n(uuid) }),
      ok: { d: "Categoría", schema: nodo },
      e: { 400: "Colgarla de sí misma o de un descendiente (ciclo) — VT_VALIDATION_FAILED", 403: "Sesión sin organización (propia o en act-as) — VT_CONTEXT_INVALID: el controlador llama a exigirContexto además de platform.admin (hallazgo H-71-07, medido)", 404: "Categoría inexistente — VT_NOT_FOUND", 500: "Padre (uuid) inexistente: la clave foránea revienta sin traducir — VT_INTERNAL_ERROR (hallazgo H-71-06, medido)" } },
  ],
  schemas: {
    Capability: obj(["id", "organizationId", "subjectType", "title", "validationStatus", "visibility", "ownedByMe", "createdAt"], {
      id: uuid, organizationId: uuid, organizationName: n(str), subjectType: en("organizacion", "unidad", "persona"), subjectUnit: n(str),
      personName: n(d(str, "PII. Sólo si la capacidad es de la organización del contexto; ajena, null")),
      personId: d(uuid, "Sólo presente si es propia y de persona"),
      title: str, description: n(str), taxonomyId: n(uuid), taxonomyLabel: n(str),
      validationStatus: en("declarada", "en_revision", "validada", "rechazada"), visibility: en("institucional", "ecosistema"), availability: n(str),
      ownedByMe: { type: "boolean" }, createdAt: dt,
    }),
  },
};
