const { ref, uuid, str, dt, date, int, n, d, en, arr, obj } = require("./lib.cjs");
const unidad = obj(["id", "parentId", "name", "depth", "status", "createdAt"], { id: uuid, parentId: n(uuid), name: str, depth: d({ type: "integer", minimum: 1 }, "Calculada por disparador; la raíz es 1"), status: en("active", "inactive"), createdAt: dt });
const csv = (cols) => ({ "text/csv": { schema: { type: "string", description: `CSV UTF-8 con BOM, separado por comas. Columnas: ${cols}. Las celdas que empiezan por = + - @ tab o retorno se prefijan con ' (inyección de fórmulas)` } } });
const csvHeaders = { "Content-Disposition": { description: "attachment; filename=\"<sujeto>s.csv\"", schema: str }, "X-Content-Type-Options": { schema: { type: "string", enum: ["nosniff"] } } };
module.exports = {
  titulo: "Transversal: unidades, búsqueda, red, bandeja, territorio y exportaciones",
  fuente: "controllers/units.controller.ts, busqueda.controller.ts, network.controller.ts, bandeja.controller.ts, territorio.controller.ts, exports.controller.ts",
  tag: "transversal",
  tags: [
    { name: "units", description: "M01 unidades organizacionales jerárquicas (VT-M01-RF-002)" },
    { name: "search", description: "VT-CORE-RF-002 búsqueda global transversal" },
    { name: "network", description: "Red de vínculos del contexto (grafo + coropleta)" },
    { name: "work-queue", description: "VT-CORE-RF-001 bandeja de trabajo" },
    { name: "territorio", description: "Catálogo territorial del Estado: 16 regiones, 346 comunas" },
    { name: "exports", description: "VT-SEC-EXP-001 / VT-INT-EXP-001 exportación masiva con permiso propio y bitácora" },
  ],
  ops: [
    { m: "get", p: "/units", tag: "units", op: "listUnits", pol: "unit.view", sum: "Unidades de la organización del contexto",
      ok: { d: "Unidades (sin paginar)", schema: arr(unidad) } },
    { m: "post", p: "/units", tag: "units", op: "createUnit", pol: "unit.manage", sum: "Crear unidad (raíz o bajo una unidad activa)",
      body: obj(["name"], { name: d(str, "Único entre hermanas"), parentId: n(uuid) }),
      ok: { s: 201, d: "Unidad", schema: unidad },
      e: { 400: "Sin nombre — VT_VALIDATION_FAILED", 404: "Unidad padre inexistente o de otra organización — VT_NOT_FOUND", 409: "Padre inactivo, profundidad máxima superada o nombre repetido entre hermanas — VT_CONFLICT" } },
    { m: "post", p: "/units/{id}/actions/deactivate", tag: "units", op: "deactivateUnit", pol: "unit.manage", sum: "Desactivar una unidad sin hijas activas. Idempotente",
      desc: "Responde 201 y no 200: el handler no declara @HttpCode y Nest pone 201 a todo POST (hallazgo H-71-04). Una unidad ya inactiva se devuelve tal cual.",
      ok: { s: 201, d: "Unidad inactiva", schema: unidad },
      e: { 404: "Unidad inexistente o de otra organización — VT_NOT_FOUND", 409: "Tiene unidades hijas activas — VT_CONFLICT", 500: "id que no es uuid (22P02 sin traducir) — VT_INTERNAL_ERROR (hallazgo H-71-09, medido)" } },
    { m: "get", p: "/search", tag: "search", op: "globalSearch", pol: "need.view", sum: "Búsqueda global en nueve tipos de objeto visibles en el contexto",
      q: [{ name: "q", desc: "Texto; se normaliza (eñe, prefijo en la última palabra). Con menos de 2 caracteres útiles no busca y devuelve items vacío y consulta null" }],
      ok: { d: "Hasta 10 por tipo y 40 en total, por rango", schema: obj(["items", "hayMas", "consulta", "minimo"], {
        items: arr(obj(["tipo", "etiqueta", "id", "titulo", "contexto", "enlace", "rango"], {
          tipo: en("need", "challenge", "project", "organization", "agreement", "capability", "knowledge_asset", "training_offer", "internship_opportunity"),
          etiqueta: str, id: uuid, titulo: str, contexto: n(d(str, "Estado, tipo o visibilidad según el objeto")), enlace: n(d(str, "Ruta de la web; null si el tipo no tiene ficha")), rango: { type: "number" },
        })),
        hayMas: { type: "boolean" }, consulta: n(d(str, "La consulta tsquery efectivamente usada")), minimo: { type: "integer", enum: [2] },
      }) } },
    { m: "get", p: "/network", tag: "network", op: "getNetwork", pol: "organization.view", sum: "Red de vínculos (convenios y proyectos) de la organización del contexto",
      ok: { d: "Grafo y conteo por región", schema: obj(["nodes", "edges", "byRegion", "totalVinculos", "truncado", "realzaCobertura"], {
        nodes: arr(obj(["id", "nombre", "kind", "region", "cubre"], { id: uuid, nombre: str, kind: str, region: n(str), cubre: arr(str) })),
        edges: arr(obj(["desde", "hasta", "tipo"], { desde: uuid, hasta: uuid, tipo: en("convenio", "proyecto") })),
        byRegion: arr(obj(["region", "total"], { region: n(str), total: int })),
        totalVinculos: int, truncado: { type: "boolean" }, realzaCobertura: { type: "boolean" },
      }) } },
    { m: "get", p: "/work-queue", tag: "work-queue", op: "getWorkQueue", pol: "need.view", sum: "Bandeja: pendientes de desafíos, proyectos, reuniones y convenios, por urgencia",
      ok: { d: "Pendientes ordenados (atrasado, por_vencer, sin_plazo) y resumen", schema: obj(["items", "resumen"], {
        items: arr(obj(["tipo", "id", "titulo", "estado", "siguienteAccion", "plazo", "urgencia"], { tipo: en("challenge", "project", "meeting_agreement", "agreement"), id: uuid, titulo: str, estado: str, siguienteAccion: str, plazo: n(date), urgencia: en("atrasado", "por_vencer", "sin_plazo") })),
        resumen: obj(["total", "atrasados", "porVencer"], { total: int, atrasados: int, porVencer: int }),
      }) } },
    { m: "get", p: "/territorio/regiones", tag: "territorio", op: "listRegiones", pol: "organization.view", sum: "Las 16 regiones, en orden norte-sur",
      ok: { d: "Regiones", schema: arr(obj(["codigo", "nombre", "nombreCorto", "orden"], { codigo: { type: "string", pattern: "^\\d{2}$" }, nombre: str, nombreCorto: str, orden: int })) } },
    { m: "get", p: "/territorio/comunas", tag: "territorio", op: "listComunas", pol: "organization.view", sum: "Comunas, de una región o todas",
      q: [{ name: "region", schema: { type: "string", pattern: "^\\d{2}$" }, desc: "Código de región. Un valor que no sean dos dígitos se IGNORA y se devuelven las 346" }],
      ok: { d: "Comunas ordenadas por región y nombre", schema: arr(obj(["cut", "nombre", "region"], { cut: str, nombre: str, region: str })) } },
    { m: "get", p: "/exports/needs.csv", tag: "exports", op: "exportNeedsCsv", pol: "need.export", sum: "Exportar las necesidades del contexto a CSV (máx 5000 filas); audita NeedsExported con rowCount",
      q: [{ name: "status", schema: en("draft", "structured", "converted", "archived") }, { name: "q", desc: "Mismo filtro que GET /needs" }],
      ok: { d: "Archivo CSV", content: csv("id, titulo, descripcion, territorio, estado, visibilidad, creada_en, actualizada_en"), headers: csvHeaders },
      e: { 400: "Más de 5000 filas (filtra y repite) o status inválido — VT_VALIDATION_FAILED" } },
    { m: "get", p: "/exports/challenges.csv", tag: "exports", op: "exportChallengesCsv", pol: "challenge.export", sum: "Exportar los desafíos del contexto a CSV (máx 5000 filas); audita ChallengesExported",
      ok: { d: "Archivo CSV", content: csv("id, necesidad_id, titulo, objetivo, alcance, estado, visibilidad, creado_en, actualizado_en"), headers: csvHeaders },
      e: { 400: "Más de 5000 filas — VT_VALIDATION_FAILED" } },
  ],
  schemas: {},
};
