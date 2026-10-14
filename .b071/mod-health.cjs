const { ref, en, obj } = require("./lib.cjs");
module.exports = {
  titulo: "Salud del servicio (VT-NFR-OBS-001, VT-INT-OBS-001)",
  fuente: "controllers/health.controller.ts",
  tag: "health",
  ops: [
    { m: "get", p: "/health/live", op: "getHealthLive", pol: null, sum: "Vivo: si el proceso contesta, está vivo. No consulta nada",
      ok: { d: "Siempre ok mientras el proceso atienda", schema: obj(["estado"], { estado: en("ok") }) } },
    { m: "get", p: "/health/ready", op: "getHealthReady", pol: null, sum: "Listo para atender: base con las tablas mínimas e interruptor de IA. Mismo cuerpo que /health",
      desc: "Respuesta cacheada unos segundos. 'degradado' (IA apagada) sigue siendo 200; sólo la base caída o sin esquema da 503.",
      ok: { d: "ok o degradado", schema: ref("HealthResponse") },
      extraOk: { 503: { description: "caido: la base no contesta o le faltan tablas mínimas", content: { "application/json": { schema: ref("HealthResponse") } } } } },
  ],
  schemas: {},
};
