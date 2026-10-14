const { ref, uuid, str, dt, int, num, n, d, en, arr, obj } = require("./lib.cjs");
const V = "indicator.view";
const FECHA = d(str, "Columna `date` serializada como instante UTC de la medianoche local del servidor (hallazgo H-71-02)");
const NFC = "No existe un indicador con ese código — VT_NOT_FOUND";
const UNIDADES = ["conteo", "tasa", "porcentaje", "duracion_dias", "minutos"];
const code = { code: { type: "string", description: "Código del indicador (indicator_definition.code), no uuid" } };
const desdeHasta = [{ name: "from", schema: { type: "string", format: "date" }, desc: "period_start >= from" }, { name: "to", schema: { type: "string", format: "date" }, desc: "period_end <= to" }];
module.exports = {
  titulo: "M10 indicadores (definiciones y mediciones)",
  fuente: "controllers/indicators-m10.controller.ts · modules/indicators/indicator.service.ts",
  tag: "indicators",
  ops: [
    { m: "get", p: "/indicators/definitions", op: "listIndicatorDefinitions", pol: V, sum: "Definiciones de indicadores no retiradas, por código",
      ok: { d: "Definiciones", schema: arr(ref("IndicatorDefinition")) } },
    { m: "post", p: "/indicators/definitions/{code}/actions/sign", pp: code, op: "signIndicatorDefinition", pol: "platform.admin", sum: "Firmar la fórmula de un indicador",
      desc: "Además de platform.admin, el controlador llama a exigirContexto: sin organización en la sesión (propia o en act-as) responde 403 VT_CONTEXT_INVALID aunque la policy sea de plataforma (hallazgo H-71-07).",
      ok: { d: "Definición 'firmada' con signedAt", schema: ref("IndicatorDefinition") },
      e: { 400: "Sin fórmula de numerador o sin ventana — VT_VALIDATION_FAILED", 403: "Sesión sin organización — VT_CONTEXT_INVALID", 404: NFC, 409: "Ya firmada — VT_CONFLICT" } },
    { m: "post", p: "/indicators/measurements", op: "recordIndicatorMeasurement", pol: "indicator.record", sum: "Registrar una medición de un indicador de nivel organización",
      body: obj(["code", "periodStart", "periodEnd", "value", "source"], {
        code: str, periodStart: { type: "string", format: "date" }, periodEnd: { type: "string", format: "date" }, value: num,
        denominator: n(num), sampleSize: n(int), source: { type: "string", minLength: 3, description: "De dónde sale la cifra" },
      }),
      ok: { s: 201, d: "Medición (code y definitionStatus salen null: la fila insertada no los trae)", schema: ref("IndicatorMeasurement") },
      e: { 400: "Fuente < 3, sin ventana o valor no numérico — VT_VALIDATION_FAILED", 403: "El indicador es de nivel plataforma: no se publica desde una sesión con contexto — VT_AUTH_FORBIDDEN (lo lanza el servicio)", 404: NFC, 409: "Indicador retirado — VT_CONFLICT" } },
    { m: "get", p: "/indicators/definitions/{code}/series", pp: code, op: "getIndicatorSeries", pol: V, sum: "Serie de mediciones visibles del indicador, por inicio de periodo",
      q: desdeHasta, ok: { d: "Mediciones", schema: arr(ref("IndicatorMeasurement")) }, e: { 404: NFC } },
    { m: "get", p: "/indicators/definitions/{code}/aggregate", pp: code, op: "getIndicatorAggregate", pol: V, sum: "Agregado de la serie. Se niega (ok:false + reason) antes que sumar lo que no se suma",
      q: desdeHasta,
      ok: { d: "Agregado. ok:false con reason cuando no hay mediciones, mezclan definiciones o niveles, se solapan ventanas del mismo sujeto, falta denominador o la unidad no es agregable", schema: obj(["ok"], {
        ok: { type: "boolean" }, reason: str, value: num, denominator: n(num), sampleSize: n(int), parts: int, unit: en("conteo", "tasa", "porcentaje", "minutos"),
      }) },
      e: { 404: NFC } },
    { m: "get", p: "/indicators/definitions/{code}/comparison", pp: code, op: "compareIndicatorAcrossOrganizations", pol: V, sum: "Comparación entre organizaciones con supresión small-N (P-16)",
      desc: "Mientras VT_SMALL_N_THRESHOLD no esté configurada (P-16 abierta) responde SIEMPRE 400. Nunca ordena como ranking (ranked: false).",
      q: [{ name: "from", req: true, schema: { type: "string", format: "date" } }, { name: "to", req: true, schema: { type: "string", format: "date" } }],
      ok: { d: "Filas con sampleSize >= umbral y cuántas se ocultaron", schema: obj(["code", "periodStart", "periodEnd", "rows", "hiddenBySmallN", "ranked", "threshold"], {
        code: str, periodStart: str, periodEnd: str,
        rows: arr(obj(["organizationId", "organizationName", "value", "sampleSize"], { organizationId: uuid, organizationName: str, value: num, sampleSize: n(int) })),
        hiddenBySmallN: { type: "integer", minimum: 0 }, ranked: { type: "boolean", enum: [false] }, threshold: { type: "integer", minimum: 1 },
      }) },
      e: { 400: "Umbral small-N sin fijar (VT_SMALL_N_THRESHOLD, decisión P-16) — VT_VALIDATION_FAILED" } },
  ],
  schemas: {
    IndicatorDefinition: obj(["code", "name", "unit", "scopeLevel", "status"], {
      code: str, name: str, description: n(str), formulaNumerator: n(str), formulaDenominator: n(str), exclusions: n(str), windowLabel: n(str),
      freshnessHours: n(int), unit: en(...UNIDADES), scopeLevel: en("organizacion", "plataforma"), sourceRef: n(str),
      status: en("propuesta", "firmada", "retirada"), signedAt: n(dt),
    }),
    IndicatorMeasurement: obj(["id", "scopeLevel", "periodStart", "periodEnd", "value", "source"], {
      id: uuid, code: n(str), scopeLevel: en("organizacion", "plataforma"), periodStart: FECHA, periodEnd: FECHA,
      value: n(num), denominator: n(num), sampleSize: n(int), source: str, definitionStatus: n(en("propuesta", "firmada", "retirada")),
    }),
  },
};
