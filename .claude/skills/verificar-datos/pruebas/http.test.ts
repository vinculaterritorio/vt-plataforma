/**
 * V-05, V-06 y V-09 por los dos lados, contra un API falso. Aquí se prueba la
 * LÓGICA de cada control; la medición contra el API real es la corrida.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { smallN, latencia } from "../scripts/checks.ts";
import { reproducirKpis, compararValor, extraer } from "../scripts/reproducir-kpis.ts";
import { apiFalso, baseDePrueba, contexto } from "./_apoyo.ts";

const DEFINICIONES = { "/indicators/definitions": { cuerpo: [{ code: "M-03" }] } };
const SIN_K = { status: 400, cuerpo: { message: "falta el umbral (decisión P-16)" } };

const conApi = async (
  rutas: Parameters<typeof apiFalso>[0],
  cuerpo: (ctx: ReturnType<typeof contexto>) => Promise<void>,
) => {
  const { api, cerrar } = await apiFalso(rutas);
  try {
    // El API falso sirve a las dos sesiones: la común y la territorial (#332).
    await cuerpo(contexto({ api, apiTerritorial: api }));
  } finally {
    await cerrar();
  }
};

// ─────────────────────────────────────────────────────────────── V-05

test("V-05 · con k nulo, una celda por región publicada es una violación", () =>
  conApi(
    {
      ...DEFINICIONES,
      "/indicators/definitions/M-03/comparison": SIN_K,
      "/network/by-region": { cuerpo: { byRegion: [{ region: "Ñuble", total: 3 }, { region: null, total: 0 }] } },
    },
    async (ctx) => {
      const r = await smallN(ctx);
      assert.equal(r.estado, "ROJO");
      assert.match(r.valor, /^1 celda/);
    },
  ));

test("V-05 · con k nulo y una celda callada, verde", () =>
  conApi(
    {
      ...DEFINICIONES,
      "/indicators/definitions/M-03/comparison": SIN_K,
      "/network/by-region": { cuerpo: { byRegion: [{ region: "Ñuble", total: null }] } },
    },
    async (ctx) => {
      const r = await smallN(ctx);
      assert.equal(r.estado, "VERDE", r.detalle.join("\n"));
    },
  ));

// #332: lo que no trae celdas no mide nada. Hasta #332 se leía `byRegion ?? []`
// de GET /network y, cuando el campo salió de ahí, el control seguía en ✓.
for (const [caso, ruta] of [
  ["una lista vacía", { cuerpo: { byRegion: [] } }],
  ["un campo ausente", { cuerpo: { nodes: [], edges: [] } }],
  ["un 403 (la sesión no es territorial)", { status: 403, cuerpo: { error: { code: "VT_AUTH_FORBIDDEN" } } }],
] as const) {
  test(`V-05 · ${caso} en /network/by-region no es verde: es NO MEDIDO (#332)`, () =>
    conApi(
      {
        ...DEFINICIONES,
        "/indicators/definitions/M-03/comparison": { cuerpo: { threshold: 5, rows: [{ sampleSize: 6 }] } },
        "/network/by-region": ruta,
      },
      async (ctx) => {
        const r = await smallN(ctx);
        assert.equal(r.estado, "NO MEDIDO", r.detalle.join("\n"));
        assert.ok(r.detalle.some((d) => d.startsWith("~ red.porRegion")), r.detalle.join("\n"));
      },
    ));
}

test("V-05 · sin sesión territorial es NO MEDIDO, aunque la común responda (#332)", async () => {
  const { api, cerrar } = await apiFalso({
    ...DEFINICIONES,
    "/indicators/definitions/M-03/comparison": { status: 403, cuerpo: { error: { code: "VT_AUTH_FORBIDDEN" } } },
  });
  try {
    const r = await smallN(contexto({ api, apiTerritorial: null, motivoSinApiTerritorial: "ninguna candidata" }));
    assert.equal(r.estado, "NO MEDIDO", r.detalle.join("\n"));
    assert.ok(r.detalle.some((d) => d.includes("ninguna candidata")));
  } finally {
    await cerrar();
  }
});

test("V-05 · lee la comparación y el territorio con la sesión TERRITORIAL, no con la común (#332)", async () => {
  // La común da 403 en todo lo territorial; la territorial publica una celda bajo k.
  const comun = await apiFalso({
    ...DEFINICIONES,
    "/indicators/definitions/M-03/comparison": { status: 403, cuerpo: {} },
    "/network/by-region": { status: 403, cuerpo: {} },
  });
  const territorial = await apiFalso({
    ...DEFINICIONES,
    "/indicators/definitions/M-03/comparison": { cuerpo: { threshold: 5, rows: [{ sampleSize: 6 }] } },
    "/network/by-region": { cuerpo: { byRegion: [{ region: "Ñuble", total: 3 }] } },
  });
  try {
    const r = await smallN(contexto({ api: comun.api, apiTerritorial: territorial.api }));
    assert.equal(r.estado, "ROJO", r.detalle.join("\n"));
    assert.match(r.valor, /^1 celda/);
  } finally {
    await comun.cerrar();
    await territorial.cerrar();
  }
});

test("V-05 · con k fijado, una fila con n < k es una violación", () =>
  conApi(
    {
      ...DEFINICIONES,
      "/indicators/definitions/M-03/comparison": { cuerpo: { threshold: 5, rows: [{ sampleSize: 3 }, { sampleSize: 9 }] } },
      "/network/by-region": { cuerpo: { byRegion: [{ region: "Ñuble", total: 7 }] } },
    },
    async (ctx) => {
      const r = await smallN(ctx);
      assert.equal(r.estado, "ROJO");
      assert.match(r.valor, /k = 5/);
    },
  ));

test("V-05 · con k fijado y todas las celdas ≥ k, verde", () =>
  conApi(
    {
      ...DEFINICIONES,
      "/indicators/definitions/M-03/comparison": { cuerpo: { threshold: 5, rows: [{ sampleSize: 6 }] } },
      "/network/by-region": { cuerpo: { byRegion: [{ region: "Ñuble", total: 7 }] } },
    },
    async (ctx) => {
      assert.equal((await smallN(ctx)).estado, "VERDE");
    },
  ));

test("V-05 · una comparación sin filas no es verde: es NO MEDIDO (#288)", () =>
  conApi(
    {
      ...DEFINICIONES,
      "/indicators/definitions/M-03/comparison": { cuerpo: { threshold: 5, rows: [] } },
      "/network/by-region": { cuerpo: { byRegion: [{ region: "Ñuble", total: 7 }] } },
    },
    async (ctx) => {
      const r = await smallN(ctx);
      assert.equal(r.estado, "NO MEDIDO", r.detalle.join("\n"));
    },
  ));

test("V-05 · busca filas en todos los códigos, no sólo en el primero (#288)", () =>
  conApi(
    {
      "/indicators/definitions": { cuerpo: [{ code: "M-01" }, { code: "M-03" }] },
      "/indicators/definitions/M-01/comparison": { cuerpo: { threshold: 5, rows: [] } },
      "/indicators/definitions/M-03/comparison": { cuerpo: { threshold: 5, rows: [{ sampleSize: 3 }] } },
      "/network/by-region": { cuerpo: { byRegion: [] } },
    },
    async (ctx) => {
      const r = await smallN(ctx);
      assert.equal(r.estado, "ROJO", r.detalle.join("\n"));
      assert.match(r.valor, /^1 celda/);
    },
  ));

test("V-05 · una celda suprimida (total null) no cuenta como publicada", () =>
  conApi(
    {
      ...DEFINICIONES,
      "/indicators/definitions/M-03/comparison": { cuerpo: { threshold: 5, rows: [{ sampleSize: 6 }] } },
      "/network/by-region": { cuerpo: { byRegion: [{ region: "Ñuble", total: null }, { region: "Biobío", total: null }] } },
    },
    async (ctx) => {
      const r = await smallN(ctx);
      assert.equal(r.estado, "VERDE", r.detalle.join("\n"));
      assert.ok(r.detalle.some((d) => d.includes("2 suprimida(s)")));
    },
  ));

test("V-05 · una comparación que responde 500 no demuestra que falle cerrado", () =>
  conApi(
    {
      ...DEFINICIONES,
      "/indicators/definitions/M-03/comparison": { status: 500, cuerpo: {} },
      "/network/by-region": { cuerpo: { byRegion: [] } },
    },
    async (ctx) => {
      assert.equal((await smallN(ctx)).estado, "ROJO");
    },
  ));

// ─────────────────────────────────────────────────────────────── V-09

const RAPIDO = {
  ...DEFINICIONES,
  "/indicators/snapshot": { cuerpo: {} },
  "/indicators/definitions/M-03/series": { cuerpo: [] },
  "/indicators/definitions/M-03/aggregate": { cuerpo: {} },
  "/indicators/definitions/M-03/comparison": SIN_K,
  "/network": { cuerpo: {} },
  "/network/by-region": { cuerpo: { byRegion: [] } },
};

test("V-09 · endpoints rápidos, verde", () =>
  conApi(RAPIDO, async (ctx) => {
    ctx.criterios["V-09"] = { ...ctx.criterios["V-09"]!, repeticiones: 3 };
    const r = await latencia(ctx);
    assert.equal(r.estado, "VERDE", r.detalle.join("\n"));
    assert.equal(r.valor, "7/7 endpoints con P95 < 800 ms");
  }));

test("V-09 · un endpoint por encima de 800 ms, rojo", () =>
  conApi({ ...RAPIDO, "/network": { cuerpo: {}, demoraMs: 850 } }, async (ctx) => {
    ctx.criterios["V-09"] = { ...ctx.criterios["V-09"]!, repeticiones: 3 };
    const r = await latencia(ctx);
    assert.equal(r.estado, "ROJO");
    assert.ok(r.detalle.some((d) => d.startsWith("✗ GET /network")), r.detalle.join("\n"));
  }));

test("V-09 · sin sesión territorial, la comparación y by-region no se miden: se dice (#332)", async () => {
  const { api, cerrar } = await apiFalso(RAPIDO);
  try {
    const ctx = contexto({ api, apiTerritorial: null, motivoSinApiTerritorial: "ninguna candidata" });
    ctx.criterios["V-09"] = { ...ctx.criterios["V-09"]!, repeticiones: 3 };
    const r = await latencia(ctx);
    assert.equal(r.valor, "5/5 endpoints con P95 < 800 ms", r.detalle.join("\n"));
    assert.equal(r.detalle.filter((d) => d.includes("sin sesión territorial")).length, 2, r.detalle.join("\n"));
  } finally {
    await cerrar();
  }
});

test("V-09 · un 401 no es una latencia: NO MEDIDO", () =>
  conApi(
    Object.fromEntries(Object.keys(RAPIDO).map((k) => [k, { status: 401, cuerpo: {} }])),
    async (ctx) => {
      ctx.criterios["V-09"] = { ...ctx.criterios["V-09"]!, repeticiones: 3 };
      assert.equal((await latencia(ctx)).estado, "NO MEDIDO");
    },
  ));

// ─────────────────────────────────────────────────────────────── V-06

test("V-06 · compararValor: 0 en conteos, 0,001 en tasas, y ∅ ≠ 0", () => {
  assert.equal(compararValor(4, 4, "conteo", 0.001).ok, true);
  assert.equal(compararValor(4, 5, "conteo", 0.001).ok, false);
  assert.equal(compararValor(0.5, 0.5009, "tasa", 0.001).ok, true);
  assert.equal(compararValor(0.5, 0.502, "tasa", 0.001).ok, false);
  assert.equal(compararValor(null, 0, "duracion_dias", 0.001).ok, false);
  assert.equal(compararValor(null, null, "duracion_dias", 0.001).ok, true);
});

test("V-06 · extraer entiende el selector del snapshot", () => {
  const cuerpo = { indicators: [{ id: "M-03", numerador: 2 }, { id: "M-04", numerador: 0 }] };
  assert.equal(extraer(cuerpo, "indicators[id=M-04].numerador"), 0);
  assert.equal(extraer(cuerpo, "indicators[id=M-99].numerador"), undefined);
});

test("V-06 · sin METRICAS.yml es NO MEDIDO", async () => {
  const ctx = contexto({ env: { ...process.env, VD_METRICAS: "/no/existe/METRICAS.yml" } });
  assert.equal((await reproducirKpis(ctx)).estado, "NO MEDIDO");
});

/**
 * El SQL corre de verdad, con vt_app_runtime y el tenant de ORG_1 (una
 * necesidad en la semilla); el API falso dice 1 o 2.
 */
const conMetricas = async (servido: number, yaml: string, esperado: "VERDE" | "ROJO") => {
  const dir = mkdtempSync(join(tmpdir(), "vd-metricas-"));
  const ruta = join(dir, "METRICAS.yml");
  writeFileSync(ruta, yaml);
  const { conexion, borrar } = await baseDePrueba();
  const { api, cerrar } = await apiFalso({
    "/indicators/snapshot": { cuerpo: { indicators: [{ id: "M-03", numerador: servido }] } },
  });
  try {
    const r = await reproducirKpis(contexto({ conexion, api, env: { ...process.env, VD_METRICAS: ruta } }));
    assert.equal(r.estado, esperado, r.detalle.join("\n"));
  } finally {
    await cerrar();
    await borrar();
    rmSync(dir, { recursive: true, force: true });
  }
};

const M03 = `metricas:
  - id: M-03
    unidad: conteo
    reproduccion:
      endpoint: /indicators/snapshot
      campo: indicators[id=M-03].numerador
      sql: SELECT count(*) FROM need
`;

test("V-06 · el API sirve lo que el SQL recalcula: verde", () => conMetricas(1, M03, "VERDE"));
test("V-06 · el API sirve otra cifra: rojo", () => conMetricas(2, M03, "ROJO"));
test("V-06 · una métrica sin «reproduccion» no cuenta como comprobada", () =>
  conMetricas(1, "metricas:\n  - id: M-03\n    unidad: conteo\n", "ROJO"));
