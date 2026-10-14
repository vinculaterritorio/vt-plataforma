const { ref, uuid, str, dt, n, d, en, arr, obj } = require("./lib.cjs");
const V = "knowledge.view", M = "knowledge.manage", P = "knowledge.publish";
const NFP = "Activo inexistente o de otra organización — VT_NOT_FOUND";
const TIPOS = ["informe", "metodologia", "dato", "leccion", "publicacion", "otro"];
const temas = d(arr(str), "Se normalizan a minúsculas, sin vacíos, máximo 20");
const leccion = obj(["id", "assetId", "statement", "recordedAt"], { id: uuid, assetId: uuid, statement: str, context: n(str), recordedAt: dt });
module.exports = {
  titulo: "M11 repositorio de conocimiento",
  fuente: "controllers/knowledge.controller.ts · modules/knowledge/knowledge.service.ts",
  tag: "knowledge",
  tagDesc: "M11 activos de conocimiento (borrador → publicado → retirado) y aprendizajes. Publicar y retirar exigen razón escrita",
  u500: true,
  ops: [
    { m: "post", p: "/knowledge/assets", op: "createKnowledgeAsset", pol: M, sum: "Registrar activo en borrador",
      body: obj(["title"], {
        kind: { type: "string", enum: TIPOS, default: "otro" }, title: { type: "string", minLength: 3 }, summary: str,
        visibility: { type: "string", enum: ["institucional", "ecosistema"], default: "institucional" }, topics: temas,
        sourceType: d(en("project", "challenge", "need", "meeting", "externo"), "Va con sourceId o ninguno de los dos"), sourceId: d(uuid, "No se comprueba que exista"), sourceNote: str,
      }),
      ok: { s: 201, d: "Activo en 'borrador'", schema: ref("KnowledgeAsset") },
      e: { 400: "Título < 3, tipo/visibilidad/procedencia fuera del catálogo, o sólo uno de sourceType/sourceId — VT_VALIDATION_FAILED" } },
    { m: "get", p: "/knowledge/assets", op: "searchKnowledgeAssets", pol: V, sum: "Buscar activos visibles",
      q: [{ name: "topic", desc: "Tema exacto (se compara en minúsculas)" }, { name: "q", desc: "Texto completo (plainto_tsquery español) sobre título y resumen" }, { name: "status", schema: en("borrador", "publicado", "retirado"), desc: "No se valida: un estado inexistente devuelve lista vacía" }, "Limit", "Offset"],
      ok: { d: "Página de activos", list: true, schema: arr(ref("KnowledgeAsset")) } },
    { m: "get", p: "/knowledge/assets/{id}", op: "getKnowledgeAsset", pol: V, sum: "Ficha de un activo visible (propio o publicado al ecosistema)",
      ok: { d: "Activo", schema: ref("KnowledgeAsset") }, e: { 404: "Activo inexistente o no visible — VT_NOT_FOUND" } },
    { m: "patch", p: "/knowledge/assets/{id}", op: "updateKnowledgeAsset", pol: M, sum: "Editar título, resumen, visibilidad o temas (campo ausente = se conserva)",
      desc: "kind y la procedencia no se editan: se ignoran si llegan.",
      body: obj([], { title: { type: "string", minLength: 3 }, summary: n(str), visibility: en("institucional", "ecosistema"), topics: temas }),
      ok: { d: "Activo", schema: ref("KnowledgeAsset") },
      e: { 400: "Título < 3 o visibilidad fuera del catálogo — VT_VALIDATION_FAILED", 404: NFP } },
    { m: "post", p: "/knowledge/assets/{id}/actions/publish", op: "publishKnowledgeAsset", pol: P, sum: "Publicar con razón escrita",
      body: obj(["rationale"], { rationale: { type: "string", minLength: 20 }, visibility: d(en("institucional", "ecosistema"), "Por defecto, la que ya tenía") }),
      ok: { d: "Activo 'publicado' con publishedAt, publishedBy y publicationRationale", schema: ref("KnowledgeAsset") },
      e: { 400: "Razón < 20 o visibilidad fuera del catálogo — VT_VALIDATION_FAILED", 404: NFP, 409: "Ya publicado, o retirado — VT_CONFLICT" } },
    { m: "post", p: "/knowledge/assets/{id}/actions/retire", op: "retireKnowledgeAsset", pol: P, sum: "Retirar un activo publicado con motivo",
      body: obj(["reason"], { reason: { type: "string", minLength: 20 } }),
      ok: { d: "Activo 'retirado'", schema: ref("KnowledgeAsset") },
      e: { 400: "Motivo < 20 — VT_VALIDATION_FAILED", 404: NFP, 409: "Sólo se retira lo publicado — VT_CONFLICT" } },
    { m: "post", p: "/knowledge/assets/{id}/lessons", op: "addKnowledgeLesson", pol: M, sum: "Registrar un aprendizaje sobre un activo propio",
      body: obj(["statement"], { statement: { type: "string", minLength: 10 }, context: str }),
      ok: { s: 201, d: "Aprendizaje", schema: leccion },
      e: { 400: "Enunciado < 10 — VT_VALIDATION_FAILED", 404: NFP } },
    { m: "get", p: "/knowledge/assets/{id}/lessons", op: "listKnowledgeLessons", pol: V, sum: "Aprendizajes de un activo, más recientes primero",
      desc: "No comprueba que el activo exista: uno inexistente o no visible devuelve lista vacía.",
      ok: { d: "Aprendizajes", schema: arr(leccion) } },
  ],
  schemas: {
    KnowledgeAsset: obj(["id", "organizationId", "kind", "title", "visibility", "status", "topics", "createdAt", "updatedAt"], {
      id: uuid, organizationId: uuid, organizationName: n(d(str, "Sólo en la ficha y la búsqueda")), kind: en(...TIPOS), title: str, summary: n(str),
      visibility: en("institucional", "ecosistema"), status: en("borrador", "publicado", "retirado"), topics: arr(str),
      sourceType: n(en("project", "challenge", "need", "meeting", "externo")), sourceId: n(uuid), sourceNote: n(str),
      publishedAt: n(dt), publishedBy: n(d(uuid, "vt_identity de quien publicó")), publicationRationale: n(str), retiredAt: n(dt), retiredReason: n(str), createdAt: dt, updatedAt: dt,
    }),
  },
};
