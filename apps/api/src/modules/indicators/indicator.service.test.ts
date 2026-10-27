/**
 * Indicadores — M10. RF-001 a RF-008.
 *
 * El corazón de este archivo es `agregar()`, que es una función pura y por eso
 * se puede probar a fondo. Materializa `data/dimensiones.md` §2, y su trabajo
 * principal es NEGARSE: hay cifras que no se pueden sumar y un tablero que las
 * suma igual no da un número aproximado, da un número que no existe.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import {
  agregar,
  registrarMedicion,
  firmarDefinicion,
  compararEntreOrganizaciones,
  umbralSmallN,
  UNIDADES_AGREGABLES,
} from "./indicator.service";

const ctx: RequestContext = {
  requestId: "req-1",
  correlationId: "corr-1",
  identityId: "id-maria",
  membershipId: "m-1",
  organizationId: "org-A",
  role: "gestor_institucional",
  scope: [],
};

/**
 * La comparación entre organizaciones es analítica del territorio (#332, I-11):
 * la ven el gobierno regional y la administración de la plataforma. Estas
 * pruebas miden su small-N y su orden con la plataforma; la denegación tiene
 * su propio caso.
 */
const ctxPlataforma: RequestContext = { ...ctx, platformAdmin: true };

function fakeTx(responder: (sql: string) => unknown[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  return {
    calls,
    query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return Promise.resolve(responder(sql));
    },
  };
}

const m = (over: Record<string, unknown> = {}) => ({
  definition_id: "def-1",
  code: "M-03",
  unit: "conteo",
  scope_level: "organizacion",
  organization_id: "org-A",
  period_start: "2026-08-01",
  period_end: "2026-08-31",
  value: 10,
  denominator: null,
  sample_size: 10,
  ...over,
});

describe("agregar (RF-006): lo que NO se puede sumar", () => {
  it("dos definiciones distintas nunca se agregan", async () => {
    // Sumar «necesidades registradas» con «desafíos creados» da un número sin
    // nombre. No es una aproximación: no significa nada.
    const r = agregar([m(), m({ definition_id: "def-2", code: "M-04" })]);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/distintas/i);
  });

  it("dos granos distintos tampoco", async () => {
    // Regla 1 de dimensiones.md §2: sumar sólo dentro del mismo grano.
    const r = agregar([m(), m({ scope_level: "plataforma", organization_id: null })]);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/grano|ámbito/i);
  });

  it("ventanas solapadas de LA MISMA organizacion: se contarian dos veces", async () => {
    const r = agregar([
      m({ period_start: "2026-08-01", period_end: "2026-08-31" }),
      m({ period_start: "2026-08-15", period_end: "2026-09-15" }),
    ]);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/solap/i);
  });

  /**
   * Los dos casos de abajo pasan las fechas como `Date`, que es lo que devuelve
   * `pg` para una columna `date`. El resto de este archivo las pasa como texto,
   * y por eso el control de solape parecía correcto durante meses: comparaba
   * `String(fecha)` —«Sat Aug 01 2026 …»— cuyo orden lo manda el nombre del día
   * de la semana. Contra PostgreSQL fallaba en las dos direcciones a la vez.
   *
   * `new Date(a, m, d)` con componentes locales es exactamente cómo `pg`
   * construye una fecha sin hora.
   */
  const dia = (iso: string) => {
    const [a, m, d] = iso.split("-").map(Number);
    return new Date(a!, m! - 1, d!);
  };

  it("con fechas de pg (Date), un solape sigue siendo un solape", async () => {
    // «Sat Aug 15» > «Mon Aug 31» como texto: este par se declaraba disjunto y
    // quince días se contaban dos veces.
    const r = agregar([
      m({ period_start: dia("2026-08-01"), period_end: dia("2026-08-31"), value: 10 }),
      m({ period_start: dia("2026-08-15"), period_end: dia("2026-09-15"), value: 4 }),
    ]);
    expect(r.ok, `agregó ${r.value} sumando ventanas que se pisan`).toBe(false);
    expect(r.reason).toMatch(/solap/i);
  });

  it("con fechas de pg (Date), dos meses disjuntos se siguen sumando", async () => {
    // El otro lado: «Mon Jun 01» <= «Tue Mar 31» como texto los declaraba
    // solapados, y el tablero se negaba a sumar marzo con junio.
    const r = agregar([
      m({ period_start: dia("2026-03-01"), period_end: dia("2026-03-31"), value: 7 }),
      m({ period_start: dia("2026-06-01"), period_end: dia("2026-06-30"), value: 3 }),
    ]);
    expect(r.ok, r.reason).toBe(true);
    expect(r.value).toBe(10);
  });

  it("pero el mismo mes en DOS organizaciones si se suma: es para lo que sirve", async () => {
    // El lado que debe pasar, y el que la primera version rechazaba por error:
    // agosto de UnACh y agosto de Agricola no se pisan, y sumarlos es
    // exactamente el caso de uso principal de agregar.
    const r = agregar([m({ value: 4 }), m({ value: 6, organization_id: "org-B" })]);
    expect(r.ok).toBe(true);
    expect(r.value).toBe(10);
  });

  it("una mediana NO se agrega, y decirlo es más útil que devolver un número", async () => {
    // La mediana de dos medianas no es la mediana del conjunto. Promediarlas da
    // una cifra que nadie puede reproducir desde los datos.
    const r = agregar([
      m({ unit: "duracion_dias", value: 12 }),
      m({ unit: "duracion_dias", value: 30, organization_id: "org-B" }),
    ]);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/mediana/i);
    expect(UNIDADES_AGREGABLES).not.toContain("duracion_dias");
  });

  it("una tasa sin denominador no se agrega", async () => {
    // Promediar porcentajes de poblaciones distintas da un número que no
    // existe: 50 % de 2 y 10 % de 1000 no son «30 %».
    const r = agregar([
      m({ unit: "tasa", value: 0.5, denominator: null }),
      m({ unit: "tasa", value: 0.1, denominator: null, organization_id: "org-B" }),
    ]);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/denominador/i);
  });

  it("una lista vacía no es cero: no hay nada que agregar", async () => {
    // Devolver 0 haría que un tablero mostrara «0 necesidades» cuando lo cierto
    // es «no se ha medido».
    const r = agregar([]);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/nada que agregar|sin mediciones/i);
  });
});

describe("agregar (RF-006): lo que SÍ", () => {
  it("suma conteos del mismo indicador y grano", async () => {
    const r = agregar([
      m({ value: 10 }),
      m({ value: 7, organization_id: "org-B" }),
    ]);
    expect(r.ok).toBe(true);
    expect(r.value).toBe(17);
    expect(r.parts).toBe(2);
  });

  it("una tasa se recompone sumando numeradores y denominadores, no promediando", async () => {
    // 1 de 2 y 100 de 1000 dan 101/1002, no la media de 0,5 y 0,1.
    const r = agregar([
      m({ unit: "tasa", value: 1, denominator: 2 }),
      m({ unit: "tasa", value: 100, denominator: 1000, organization_id: "org-B" }),
    ]);
    expect(r.ok).toBe(true);
    expect(r.value).toBeCloseTo(101 / 1002, 6);
    expect(r.value, "la media aritmetica seria 0.3, y estaria mal").not.toBeCloseTo(0.3, 2);
  });

  it("una sola medición se agrega a sí misma sin cambiarla", async () => {
    const r = agregar([m({ value: 42 })]);
    expect(r.ok).toBe(true);
    expect(r.value).toBe(42);
  });

  it("suma también los tamaños de muestra: hacen falta para el umbral", async () => {
    const r = agregar([
      m({ value: 10, sample_size: 3 }),
      m({ value: 7, sample_size: 4, organization_id: "org-B" }),
    ]);
    expect(r.sampleSize).toBe(7);
  });
});

describe("comparaciones (RF-007, RF-008)", () => {
  it("#332: una membresía institucional sin relación de gobierno regional recibe 403", async () => {
    const tx = fakeTx(() => [
      { organization_id: "org-5", legal_name: "Cinco", value: 1, sample_size: 5 },
    ]);
    await expect(
      compararEntreOrganizaciones(tx, ctx, "M-03", "2026-08-01", "2026-08-31", { umbral: 5 }),
    ).rejects.toMatchObject({ code: "VT_AUTH_FORBIDDEN" });
    expect(
      tx.calls.some((c) => /indicator_measurement/i.test(c.sql)),
      "no se leyó ninguna medición",
    ).toBe(false);
  });

  /*
   * P-16, decidida el 28-09-2026 (#245): k = 5. Hasta entonces, sin umbral se
   * denegaba con 400 porque la cifra estaba [VACÍO]; ahora el suelo es 5 y
   * ningún llamante lo rebaja. Frontera k-1 / k / k+1 sobre `sample_size`.
   */
  it("sin umbral, k = 5: n = 4 se esconde, n = 5 y n = 6 se publican (P-16)", async () => {
    const tx = fakeTx(() => [
      { organization_id: "org-4", legal_name: "Cuatro", value: 1, sample_size: 4 },
      { organization_id: "org-5", legal_name: "Cinco", value: 1, sample_size: 5 },
      { organization_id: "org-6", legal_name: "Seis", value: 1, sample_size: 6 },
    ]);
    const r = await compararEntreOrganizaciones(tx, ctxPlataforma, "M-03", "2026-08-01", "2026-08-31", {
      umbral: undefined,
    });
    expect(r.threshold).toBe(5);
    expect(r.rows.map((x) => x.organizationId).sort()).toEqual(["org-5", "org-6"]);
    expect(r.hiddenBySmallN).toBe(1);
  });

  it("un umbral menor que 5 NO rebaja la protección: con 1, n = 4 sigue escondida", async () => {
    const tx = fakeTx(() => [
      { organization_id: "org-4", legal_name: "Cuatro", value: 1, sample_size: 4 },
    ]);
    const r = await compararEntreOrganizaciones(tx, ctxPlataforma, "M-03", "2026-08-01", "2026-08-31", {
      umbral: 1,
    });
    expect(r.threshold).toBe(5);
    expect(r.rows).toEqual([]);
    expect(r.hiddenBySmallN).toBe(1);
  });

  it("con umbral, esconde las organizaciones por debajo y dice cuántas escondió", async () => {
    // No basta con filtrar: si la lista pasa de cinco filas a tres sin decir
    // nada, quien la lee cree que sólo hay tres.
    const tx = fakeTx(() => [
      { organization_id: "org-A", legal_name: "UnACh", value: 10, sample_size: 12 },
      { organization_id: "org-B", legal_name: "Agrícola", value: 3, sample_size: 2 },
    ]);
    const r = await compararEntreOrganizaciones(tx, ctxPlataforma, "M-03", "2026-08-01", "2026-08-31", {
      umbral: 5,
    });
    expect(r.rows.length).toBe(1);
    expect(r.rows[0]!.organizationId).toBe("org-A");
    expect(r.hiddenBySmallN).toBe(1);
  });

  it("NO ordena por valor ni numera puestos (RF-008)", async () => {
    // «Evitar rankings simplistas por defecto». Ordenar de mayor a menor ES el
    // ranking: la lista comunica una jerarquía aunque no lleve numeros.
    // Alfa lleva el valor BAJO y Beta el alto: asi el orden alfabetico y el
    // descendente por valor son DISTINTOS. La primera version de este test
    // ponia Alfa=99 y Beta=3, con lo que ambos ordenes coincidian y el test
    // pasaba igual aunque el servicio ordenara por valor. Era vacuo.
    const tx = fakeTx(() => [
      { organization_id: "org-B", legal_name: "Beta", value: 99, sample_size: 30 },
      { organization_id: "org-A", legal_name: "Alfa", value: 3, sample_size: 30 },
    ]);
    const r = await compararEntreOrganizaciones(tx, ctxPlataforma, "M-03", "2026-08-01", "2026-08-31", {
      umbral: 5,
    });
    expect(r.rows.map((x) => x.organizationName), "orden alfabetico, no por valor").toEqual([
      "Alfa",
      "Beta",
    ]);
    expect(r.rows[0]).not.toHaveProperty("rank");
    expect(r.ranked).toBe(false);
  });

  it("cada fila es una medición: lleva su periodo y, dentro de una organización, va por periodo", async () => {
    // CONTRA de la integración (27-10-2026): con mediciones mensuales una
    // organización sale una vez por mes, y sin el periodo eran filas idénticas.
    // Septiembre lleva el valor BAJO: por periodo y por valor dan órdenes distintos.
    const tx = fakeTx(() => [
      { organization_id: "org-A", legal_name: "Alfa", period_start: "2026-10-01", period_end: "2026-10-31", value: 9, sample_size: 30 },
      { organization_id: "org-A", legal_name: "Alfa", period_start: "2026-09-01", period_end: "2026-09-30", value: 2, sample_size: 30 },
    ]);
    const r = await compararEntreOrganizaciones(tx, ctxPlataforma, "M-03", "2026-09-01", "2026-10-31", {
      umbral: 5,
    });
    expect(r.rows.map((x) => [x.periodStart, x.periodEnd])).toEqual([
      ["2026-09-01", "2026-09-30"],
      ["2026-10-01", "2026-10-31"],
    ]);
  });

  it("#323: sin periodo, o con un día que no existe, es validación y NO se consulta nada", async () => {
    for (const [desde, hasta, nombra] of [
      [undefined, undefined, /«from» y «to»/],
      ["2026-08-01", undefined, /«to»/],
      ["", "2026-08-31", /«from»/],
      ["2026-02-31", "2026-08-31", /«from».*AAAA-MM-DD/],
      ["2026-08-01", "31-08-2026", /«to».*AAAA-MM-DD/],
    ] as const) {
      const tx = fakeTx(() => [{ id: "def-1" }]);
      await expect(
        compararEntreOrganizaciones(tx, ctxPlataforma, "M-03", desde, hasta, { umbral: 5 }),
        `${String(desde)} · ${String(hasta)}`,
      ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED", message: expect.stringMatching(nombra) });
      expect(tx.calls, "se valida antes de abrir nada").toEqual([]);
    }
  });

  it("#323: un código que no existe es NOT_FOUND, no una comparación vacía", async () => {
    const tx = fakeTx(() => []);
    await expect(
      compararEntreOrganizaciones(tx, ctxPlataforma, "NO-EXISTE", "2026-08-01", "2026-08-31", { umbral: 5 }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
    expect(
      tx.calls.some((c) => c.sql.includes("FROM indicator_measurement")),
      "no se comparan mediciones de un indicador que no existe",
    ).toBe(false);
  });

  it("la consulta pide el orden a la base por nombre, no por valor", async () => {
    // La definición existe; mediciones, ninguna.
    const tx = fakeTx((sql) => (sql.includes("FROM indicator_definition WHERE code") ? [{ id: "def-1" }] : []));
    await compararEntreOrganizaciones(tx, ctxPlataforma, "M-03", "2026-08-01", "2026-08-31", {
      umbral: 5,
    });
    const sel = tx.calls.find((c) => c.sql.includes("FROM indicator_measurement"))!;
    expect(sel.sql).toContain("ORDER BY");
    expect(sel.sql).not.toMatch(/ORDER BY[^;]*value/i);
  });
});

describe("umbralSmallN — k = 5 (P-16, #245)", () => {
  it("sin variable, rige k = 5, el valor que fijó el dueño", async () => {
    expect(umbralSmallN({})).toBe(5);
  });

  it("la variable puede ENDURECERLO", async () => {
    expect(umbralSmallN({ VT_SMALL_N_THRESHOLD: "7" })).toBe(7);
  });

  it("la variable NO puede rebajarlo: 4, 1, 0, negativo o basura dejan 5", async () => {
    // Un 1 en una variable que nadie revisa desactivaría la protección que el
    // dueño decidió. Por debajo de 5 es otra decisión (P-16), no configuración.
    for (const v of ["4", "1", "0", "-3", "no", "", "4.5"]) {
      expect(umbralSmallN({ VT_SMALL_N_THRESHOLD: v }), v).toBe(5);
    }
  });
});

describe("registrar medición (RF-002, RF-003)", () => {
  const definicion = { id: "def-1", code: "M-03", scope_level: "organizacion" };

  it("el nivel se copia de la definición, no del input", async () => {
    // La clave foránea compuesta lo exige; enviarlo desde fuera sólo abre la
    // puerta a un 500 con el nombre de la restriccion dentro.
    const tx = fakeTx((sql) =>
      /FROM indicator_definition/.test(sql) ? [definicion] : [{ id: "med-1" }],
    );
    await registrarMedicion(tx, ctx, {
      code: "M-03",
      periodStart: "2026-08-01",
      periodEnd: "2026-08-31",
      value: 12,
      source: "consulta sobre need",
      scopeLevel: "plataforma",
    } as never);
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO indicator_measurement"))!;
    expect(ins.params).toContain("organizacion");
    expect(ins.params).not.toContain("plataforma");
  });

  it("sin fuente no se registra", async () => {
    const tx = fakeTx((sql) =>
      /FROM indicator_definition/.test(sql) ? [definicion] : [{ id: "med-1" }],
    );
    await expect(
      registrarMedicion(tx, ctx, {
        code: "M-03",
        periodStart: "2026-08-01",
        periodEnd: "2026-08-31",
        value: 12,
        source: "  ",
      }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("un indicador que no existe es 404", async () => {
    const tx = fakeTx(() => []);
    await expect(
      registrarMedicion(tx, ctx, {
        code: "M-99",
        periodStart: "2026-08-01",
        periodEnd: "2026-08-31",
        value: 1,
        source: "consulta",
      }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  it("una definición retirada no admite mediciones nuevas", async () => {
    const tx = fakeTx((sql) =>
      /FROM indicator_definition/.test(sql)
        ? [{ ...definicion, status: "retirada" }]
        : [{ id: "med-1" }],
    );
    await expect(
      registrarMedicion(tx, ctx, {
        code: "M-03",
        periodStart: "2026-08-01",
        periodEnd: "2026-08-31",
        value: 1,
        source: "consulta",
      }),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });
});

describe("firmar definición (RF-001)", () => {
  // Una propuesta con las seis piezas (0015 + I-31, #314 G4c).
  const completa = {
    id: "def-1",
    code: "M-03",
    status: "propuesta",
    formula_numerator: "x",
    formula_denominator: "y",
    exclusions: "las de prueba",
    window_label: "Mes",
    freshness_hours: 24,
    source_ref: "Estrategia §11.25",
  };
  const conDefinicion = (def: Record<string, unknown>, actualizadas: unknown[] = [{ id: "def-1", code: "M-03" }]) =>
    fakeTx((sql) =>
      /^SELECT \* FROM indicator_definition/.test(sql.trim())
        ? [def]
        : /UPDATE indicator_definition/.test(sql)
          ? actualizadas
          : [],
    );

  it("sella quién y cuándo desde el contexto, sólo sobre una propuesta, y deja el evento", async () => {
    const tx = conDefinicion(completa);
    await firmarDefinicion(tx, ctx, "M-03");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE indicator_definition"))!;
    expect(upd.params).toContain("id-maria");
    expect(upd.sql).toContain("signed_at");
    expect(upd.sql).toMatch(/AND status = 'propuesta'/);
    const ev = tx.calls.find((c) => c.sql.includes("INSERT INTO auth_event"))!;
    expect(ev.sql).toContain("IndicatorDefinitionSigned");
    // Sólo identificadores: la identidad, el código del catálogo y la petición.
    expect(ev.params).toEqual(["id-maria", "M-03", "corr-1"]);
  });

  it("una definición sin numerador o sin ventana no se firma", async () => {
    // El CHECK de la base ya lo impide, pero reventaria con el nombre de la
    // restriccion dentro. Aqui se dice qué falta.
    const tx = conDefinicion({ ...completa, formula_numerator: null }, []);
    await expect(firmarDefinicion(tx, ctx, "M-03")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
    await expect(firmarDefinicion(tx, ctx, "M-03")).rejects.toThrow(/numerador/i);
  });

  it("#314 G4c: sin denominador, exclusiones, frescura ni fuente no se firma, y dice las cuatro", async () => {
    const tx = conDefinicion(
      { ...completa, formula_denominator: null, exclusions: "   ", freshness_hours: null, source_ref: "" },
      [],
    );
    const error = await firmarDefinicion(tx, ctx, "M-03").catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: "VT_VALIDATION_FAILED",
      details: [
        { field: "formulaDenominator" },
        { field: "exclusions" },
        { field: "freshnessHours" },
        { field: "sourceRef" },
      ],
    });
    expect(String((error as Error).message)).toMatch(
      /el denominador, las exclusiones, la frescura y la fuente/,
    );
    expect(tx.calls.some((c) => c.sql.includes("UPDATE"))).toBe(false);
  });

  it("firmar dos veces es 409", async () => {
    const tx = conDefinicion({ ...completa, status: "firmada" }, []);
    await expect(firmarDefinicion(tx, ctx, "M-03")).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
  });

  it("#314 G4c: una retirada no se vuelve a firmar (409) y no se intenta el UPDATE", async () => {
    const tx = conDefinicion({ ...completa, status: "retirada", signed_by: "id-otra" });
    await expect(firmarDefinicion(tx, ctx, "M-03")).rejects.toMatchObject({ code: "VT_CONFLICT" });
    expect(tx.calls.some((c) => c.sql.includes("UPDATE"))).toBe(false);
    expect(tx.calls.some((c) => c.sql.includes("auth_event"))).toBe(false);
  });

  it("#314 G4c: si el UPDATE no toca ninguna fila es 409, sin evento", async () => {
    const tx = conDefinicion(completa, []);
    await expect(firmarDefinicion(tx, ctx, "M-03")).rejects.toMatchObject({ code: "VT_CONFLICT" });
    expect(tx.calls.some((c) => c.sql.includes("auth_event"))).toBe(false);
  });

  it("#314 G4c: el 404 no repite el código pedido", async () => {
    const tx = fakeTx(() => []);
    const error = await firmarDefinicion(tx, ctx, "<b>ZQ-ECO</b>").catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "VT_NOT_FOUND" });
    expect(String((error as Error).message)).not.toContain("ZQ-ECO");
  });
});
