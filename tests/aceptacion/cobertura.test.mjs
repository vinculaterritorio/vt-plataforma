/**
 * Trinquete de cobertura de aceptación 1:1 contra `definicion/`.
 *
 * A falta de un requisito P0/P0-P1 cubierto (verde, xfail-documentado,
 * verde-via-existente o bloqueado con razón e issue), este test se pone rojo y
 * dice exactamente qué requisito falta y dónde viviría su prueba. Así la suite
 * de aceptación mide la brecha real en vez de fingir cobertura.
 *
 * Correr: node --test tests/aceptacion/cobertura.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularCobertura, resumenPorPrioridad } from "./lib-cobertura.mjs";

const { requisitos, hallazgos } = calcularCobertura();
const resumen = resumenPorPrioridad(requisitos, hallazgos);

const CUBIERTO = ["verde", "xfail-documentado", "verde-via-existente", "bloqueado"];

test("todo requisito P0 o mixto P0/P1 tiene demostración ejecutable o justificación escrita", () => {
  const faltantes = requisitos
    .filter((r) => ["P0", "P0/P1"].includes(r.prioridad))
    .map((r) => {
      const c = hallazgos.get(r.id).cobertura;
      return { id: r.id, estado: c.estado, detalle: c.detalle ?? c.razon ?? "", prueba: c.prueba ?? "" };
    })
    .filter((f) => !CUBIERTO.includes(f.estado));

  assert.deepEqual(
    faltantes,
    [],
    `${faltantes.length} requisitos P0/mixtos sin cobertura de aceptación:\n` +
      faltantes
        .slice(0, 40)
        .map((f) => `  · ${f.id} (${f.estado})${f.prueba ? ` — ${f.prueba}` : ""}${f.detalle ? ` — ${f.detalle}` : ""}`)
        .join("\n"),
  );
});

test("todo xfail nombra su issue de seguimiento", () => {
  const mal = [...hallazgos.values()].filter(
    (h) => h.cobertura.estado === "xfail-documentado" && h.cobertura.faltaIssue,
  );
  assert.deepEqual(
    mal.map((h) => h.requisito.id),
    [],
    "xfail sin issue: " + mal.map((h) => `${h.requisito.id} (${h.cobertura.prueba})`).join(", "),
  );
});

test("todo bloqueado lleva razón accionable e issue", () => {
  const mal = [...hallazgos.values()].filter(
    (h) => h.cobertura.estado === "bloqueado" && (h.cobertura.faltaIssue || h.cobertura.faltaRazon),
  );
  assert.deepEqual(
    mal.map((h) => h.requisito.id),
    [],
    "bloqueado sin razón/issue: " +
      mal.map((h) => `${h.requisito.id} issue=${h.cobertura.issue ?? "∅"} razón=${h.cobertura.razon ?? "∅"}`).join(" · "),
  );
});

test("resumen de cobertura por prioridad (se imprime para el reporte)", () => {
  const lineas = Object.entries(resumen).map(([nivel, c]) => {
    const ejecutable = c.verde + c.viaExistente;
    const pct = c.total ? ((ejecutable / c.total) * 100).toFixed(1) : "0.0";
    return `  ${nivel.padEnd(6)} total ${String(c.total).padStart(3)} · verde ${String(c.verde).padStart(3)} · via-existente ${String(c.viaExistente).padStart(3)} · xfail ${String(c.xfail).padStart(2)} · bloqueado ${String(c.bloqueado).padStart(2)} · sin-cobertura ${String(c.sinCobertura).padStart(3)} · ejecutable ${pct}%`;
  });
  console.log("\nCOBERTURA DE ACEPTACIÓN (verde + via-existente = ejecutable)\n" + lineas.join("\n"));
  assert.ok(resumen["P0"].sinCobertura === 0 && resumen["P0/P1"].sinCobertura === 0);
});
