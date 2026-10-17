/**
 * Vuelca la cobertura de aceptación 1:1 en `reports/aceptacion-2026-10-15.md`:
 * tabla requisito → prueba → estado para los 367, resumen por prioridad y
 * listas de xfail y bloqueados. Generado, no copiado a mano: sale de
 * `lib-cobertura.mjs`, la misma fuente que afirma el trinquete
 * (`cobertura.test.mjs`), así el reporte no puede discrepar de la medición.
 *
 * El nombre del archivo conserva la fecha del encargo original
 * (aceptación sobre el baseline del 15-10-2026); la fecha real de
 * generación va dentro del documento.
 *
 * Uso:
 *   node tests/aceptacion/reporte.mjs [salida.md] [--recibo "texto del recibo"]
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { calcularCobertura, resumenPorPrioridad } from "./lib-cobertura.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const POR_DEFECTO = join(RAIZ, "reports", "aceptacion-2026-10-15.md");

const args = process.argv.slice(2);
const reciboIdx = args.indexOf("--recibo");
const recibo =
  reciboIdx >= 0 && args[reciboIdx + 1]
    ? args[reciboIdx + 1]
    : "Corrida única de comportamiento: pendiente. Los logs de vitest de `apps/api/src/aceptacion` y `apps/web/src/aceptacion` se archivan en `gobernanza/evidencia/sesion-kimi-2026-10-16/`.";
const salida =
  args.find((a, i) => !a.startsWith("--") && i !== reciboIdx + 1) ?? POR_DEFECTO;

const { requisitos, hallazgos } = calcularCobertura();
const resumen = resumenPorPrioridad(requisitos, hallazgos);

const ORDEN_PRIORIDAD = ["P0", "P0/P1", "P1", "P2"];
const ETIQUETA = {
  verde: "verde",
  "xfail-documentado": "xfail-documentado",
  "verde-via-existente": "verde-via-existente",
  mencionado: "mencionado (no cuenta)",
  bloqueado: "bloqueado (justificado)",
  "sin-cobertura": "sin-cobertura",
};

const generadoEl = new Date().toISOString().slice(0, 10);
const corta = (t, n) => (t && t.length > n ? t.slice(0, n - 1) + "…" : t || "");

const filas = [...requisitos]
  .sort(
    (a, b) =>
      ORDEN_PRIORIDAD.indexOf(a.prioridad) - ORDEN_PRIORIDAD.indexOf(b.prioridad) ||
      a.id.localeCompare(b.id),
  )
  .map((r) => {
    const c = hallazgos.get(r.id).cobertura;
    const seguimiento = c.issue ?? c.doc ?? "—";
    const prueba = c.prueba ? `${c.prueba}${c.linea ? `:${c.linea}` : ""}` : "—";
    const detalle = corta(c.detalle ?? c.razon ?? "", 90);
    return `| ${r.id} | ${r.modulo ?? "—"} | ${r.prioridad} | ${ETIQUETA[c.estado] ?? c.estado} | ${prueba} | ${seguimiento} | ${detalle} |`;
  });

const lineasResumen = Object.entries(resumen).map(([nivel, c]) => {
  const ejecutable = c.verde + c.viaExistente;
  const pct = c.total ? ((ejecutable / c.total) * 100).toFixed(1) : "0.0";
  return `| ${nivel} | ${c.total} | ${c.verde} | ${c.viaExistente} | ${c.xfail} | ${c.bloqueado} | ${c.sinCobertura} | ${ejecutable} | ${pct} % |`;
});

const xfail = [...hallazgos.values()]
  .filter((h) => h.cobertura.estado === "xfail-documentado")
  .sort((a, b) => a.requisito.id.localeCompare(b.requisito.id));
const bloqueados = [...hallazgos.values()]
  .filter((h) => h.cobertura.estado === "bloqueado")
  .sort((a, b) => a.requisito.id.localeCompare(b.requisito.id));

const doc = `# Aceptación 1:1 — cobertura sobre el baseline (367 requisitos VT-*)

Generado el ${generadoEl} por \`tests/aceptacion/reporte.mjs\` desde
\`lib-cobertura.mjs\` — la misma medición que afirma el trinquete
(\`node --test tests/aceptacion/cobertura.test.mjs\`). Fuente de verdad de los
requisitos: \`tests/aceptacion/requisitos.json\` (baseline de \`definicion/\`,
ANX-01 + ANX-02). El nombre del archivo conserva la fecha del encargo; este
documento se regenera, no se edita a mano.

**Recibo de comportamiento:** ${recibo}

## Resumen por prioridad

| Prioridad | Total | Verde (dedicada) | Vía test existente | Xfail | Bloqueado | Sin cobertura | Ejecutable | % ejecutable |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
${lineasResumen.join("\n")}

«Ejecutable» = verde + vía-existente, como define \`tests/aceptacion/README.md\`.
\`bloqueado\` cierra el requisito como justificado (razón + issue/doc en
\`tests/aceptacion/bloqueados.json\`), no como verde.

## Xfail documentados (${xfail.length})

${xfail.length === 0 ? "Ninguno." : xfail.map((h) => `- **${h.requisito.id}** — issue ${h.cobertura.issue ?? "∅"} — \`${h.cobertura.prueba}:${h.cobertura.linea}\` — ${corta(h.cobertura.detalle, 140)}`).join("\n")}

## Bloqueados justificados (${bloqueados.length})

${bloqueados.map((h) => `- **${h.requisito.id}** — ${h.cobertura.issue ?? h.cobertura.doc ?? "∗"} — ${h.cobertura.razon}`).join("\n")}

## Tabla completa requisito → prueba → estado (367)

| Requisito | Módulo | Prioridad | Estado | Prueba | Seguimiento (issue/doc) | Detalle |
|---|---|---|---|---|---|---|
${filas.join("\n")}
`;

mkdirSync(dirname(salida), { recursive: true });
writeFileSync(salida, doc);
console.log(`Reporte escrito: ${salida}`);
console.log(`Filas: ${filas.length} · xfail: ${xfail.length} · bloqueados: ${bloqueados.length}`);
