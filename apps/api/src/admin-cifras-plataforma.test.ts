/**
 * #286 (H-71-08) — las cifras de plataforma no pueden salir en cero con datos.
 *
 * `need` lleva FORCE RLS por organización. Contada o unida sin inquilino, el
 * motor devuelve cero filas y la pantalla de administración pinta un 0 que
 * parece un dato. Las pruebas de `admin.controller.test.ts` sólo miran que el
 * campo exista y sea un número: con 0 pasaban igual.
 *
 * Aquí se compara contra lo que hay: la semilla trae necesidades, así que un
 * total de cero ES el defecto.
 */
import "reflect-metadata";
import { describe, it, expect, afterAll } from "vitest";
import { closePool, withPlatformContext, withTx } from "@vt/auth";
import {
  calculatePlatformMetrics,
  listOrganizationsAdmin,
  DEFINICION_CONTEOS_PLATAFORMA,
} from "./modules/admin/admin.service";
import {
  MARIA_VT_IDENTITY,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UNACH,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";
import { celdaPublicable, umbralSmallN } from "./common/small-n";
import { migradorConTenant } from "./pruebas/migrador-con-tenant";

describe("#286 · cifras de plataforma bajo RLS", () => {
  afterAll(async () => {
    await closePool();
  });

  it("la lista de organizaciones cuenta las necesidades de cada una, no cero", async () => {
    /*
     * La prueba pone lo que su último supuesto necesita: una organización con
     * al menos k necesidades. La semilla NO lo da (una por organización), y
     * hasta el 07-10-2026 esto pasaba sólo si otro fichero había dejado antes
     * necesidades sin limpiar —en la UnACh, con la membresía de representante
     * empresarial que desde #333 ya no registra—. Sobre una base recién
     * construida, a solas, fallaba. Las necesidades van en una empresa, que es
     * donde se registran, y se retiran al final.
     */
    const umbral = umbralSmallN(process.env);
    const marca = `cifras-286-${Date.now().toString(36)}`;
    await withTx(async (tx) => {
      await tx.query(`SELECT set_config('vt.organization_id', $1, true)`, [ORG_AGRICOLA_LAS_VEGAS]);
      await tx.query(
        `INSERT INTO need (organization_id, created_by, title)
         SELECT $1, $2, $3 || ' ' || g FROM generate_series(1, $4::int) g`,
        [ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY, marca, umbral],
      );
    });
    try {
    const { lista, metricas } = await withTx(async (tx) => ({
      lista: await listOrganizationsAdmin(tx, 1, 100),
      metricas: await calculatePlatformMetrics(tx),
    }));

    // La semilla tiene necesidades: si esto es 0, la prueba no mide nada.
    expect(metricas.totalNeeds).toBeGreaterThan(0);

    // Lo que hay de verdad, contado aparte: organización por organización con
    // el inquilino fijado, que es la única forma de leer `need` bajo FORCE RLS.
    expect(lista.meta.total).toBeLessThanOrEqual(100);
    const reales = await withTx(async (tx) => {
      const salida: number[] = [];
      for (const o of lista.data) {
        await tx.query(`SELECT set_config('vt.organization_id', $1, true)`, [o.organizationId]);
        const r = (await tx.query(`SELECT COUNT(*)::int AS n FROM need WHERE organization_id = $1`, [
          o.organizationId,
        ])) as unknown as { n: number }[];
        salida.push(Number(r[0]?.n ?? 0));
      }
      return salida;
    });
    // Las dos vistas cuentan lo mismo: la suma real por organización es el
    // total de plataforma.
    expect(reales.reduce((a, b) => a + b, 0)).toBe(metricas.totalNeeds);
    expect(reales[lista.data.findIndex((o) => o.organizationId === ORG_UNACH)]).toBeGreaterThan(0);

    // Desde #282 (dueño, 06-10-2026) la tabla lleva umbral small-N: lo que sale
    // es EXACTAMENTE la cuenta real pasada por el umbral, ni más ni menos.
    // Un conteo en cero por RLS daría todo null y no casaría con esto.
    const k = umbralSmallN(process.env);
    const esperado = reales.map((total) => celdaPublicable(total, k));
    expect(lista.data.map((o) => o.totalNeeds)).toEqual(esperado);
    expect(
      esperado.some((c) => c !== null),
      "el supuesto: hay al menos una celda publicable; si no, esta prueba no distingue el cero",
    ).toBe(true);
    } finally {
      // Desde la 0106 (#335, I-21) la aplicación no borra necesidades: la
      // limpieza va como el propietario, con el inquilino (FORCE).
      const migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS);
      try {
        await migrador.query(`DELETE FROM need WHERE organization_id = $1 AND title LIKE $2`, [
          ORG_AGRICOLA_LAS_VEGAS,
          `${marca}%`,
        ]);
      } finally {
        await migrador.end();
      }
    }
  });

  /*
   * #315 — los cuatro conteos se parecen a M-01…M-04 y no lo son. La respuesta
   * lo dice ella misma, y lo que dice se comprueba contra la base: un texto
   * que describe una consulta es tan falso como un rótulo si la consulta hace
   * otra cosa.
   *
   * La distinción con el diccionario va en `noEquivaleA`, que es para quien
   * audita y ninguna pantalla pinta. Los cuatro textos SÍ se pintan, como pie
   * de cada tarjeta del panel: dicen qué cuenta la cifra y nada más.
   */
  const CUATRO = ["totalNeeds", "totalChallenges", "totalUsers", "totalOrganizations"] as const;

  it("la respuesta dice qué es cada conteo: bruto, sin ventana, sin exclusiones", async () => {
    const metricas = await withTx((tx) => calculatePlatformMetrics(tx));
    expect(metricas.definicion).toBe(DEFINICION_CONTEOS_PLATAFORMA);
    expect(metricas.definicion).toMatchObject({
      naturaleza: "conteo_bruto",
      ventana: "ninguna",
      exclusiones: "ninguna",
    });
    // A qué indicador del diccionario se parece cada uno sin serlo. Exacto: una
    // clave de más o de menos es una cifra sin distinguir.
    expect(metricas.definicion.noEquivaleA).toEqual({
      totalNeeds: "M-03",
      totalChallenges: "M-04",
      totalUsers: "M-02",
      totalOrganizations: "M-01",
    });
  });

  it("el texto de cada conteo se puede leer en pantalla: sin códigos del diccionario ni jerga", () => {
    const JERGA: [string, RegExp][] = [
      ["un código de indicador", /\bM-\d+/i],
      ["otro identificador interno", /\b(?:P|VT|ADR|LEARN|H|L)-\d+|#\d+/],
      [
        "inglés o un nombre de tabla",
        /\b(?:tenants?|snapshots?|memberships?|needs?|challenges?|organizations?|identity|audit\w*|status|rls)\b/i,
      ],
      [
        "jerga de datos",
        /\b(?:inquilinos?|filas?|tablas?|identidad(?:es)?|bruto|kpi|m[ée]tricas?|indicador(?:es)?|diccionario)\b/i,
      ],
      ["un nombre de campo", /\b[a-z]+[A-Z]\w*|\w+_\w+/],
    ];
    const hallazgos: string[] = [];
    for (const campo of CUATRO) {
      const texto: string = DEFINICION_CONTEOS_PLATAFORMA[campo];
      for (const [que, patron] of JERGA) {
        const m = texto.match(patron);
        if (m) hallazgos.push(`${campo} lleva ${que}: «${m[0]}»`);
      }
    }
    expect(hallazgos).toEqual([]);
  });

  it("cada texto dice su universo, que no hay ventana y qué incluye que se supondría excluido", () => {
    for (const campo of CUATRO) {
      const texto: string = DEFINICION_CONTEOS_PLATAFORMA[campo];
      expect(texto, `${campo}: universo`).toMatch(/todas las organizaciones/i);
      expect(texto, `${campo}: sin ventana`).toMatch(/desde el inicio/i);
      expect(texto, `${campo}: sin exclusiones`).toMatch(/de prueba/i);
    }
    expect(DEFINICION_CONTEOS_PLATAFORMA.totalNeeds).toMatch(/archivadas/);
    expect(DEFINICION_CONTEOS_PLATAFORMA.totalChallenges).toMatch(/cerrados/);
    for (const estado of [/suspendidas/, /revocadas/, /vencidas/]) {
      expect(DEFINICION_CONTEOS_PLATAFORMA.totalUsers).toMatch(estado);
    }
    // No mide actividad, y lo dice sin nombrar el indicador de actividad.
    expect(DEFINICION_CONTEOS_PLATAFORMA.totalUsers).toMatch(/no indica/i);
    expect(DEFINICION_CONTEOS_PLATAFORMA.totalOrganizations).toMatch(/tengan o no/);
  });

  it("totalUsers es lo que su definición dice: identidades con membresía en CUALQUIER estado", async () => {
    // Con la autoridad de plataforma, que es con la que corre la ruta: sin
    // ella `membership` no se lee desde la 0075.
    const { metricas, todas, activas } = await withTx((tx) =>
      withPlatformContext(tx, MARIA_VT_IDENTITY, async (t) => {
        const contar = async (sql: string) => {
          const r = (await t.query(sql)) as unknown as { rows?: { n: number }[] } | { n: number }[];
          return Number((Array.isArray(r) ? r : (r.rows ?? []))[0]?.n ?? 0);
        };
        return {
          metricas: await calculatePlatformMetrics(t),
          todas: await contar(`SELECT count(DISTINCT vt_identity_id)::int AS n FROM membership`),
          activas: await contar(
            `SELECT count(DISTINCT vt_identity_id)::int AS n FROM membership WHERE status = 'active'`,
          ),
        };
      }),
    );
    expect(todas, "sin membresías legibles la prueba no mide nada").toBeGreaterThan(0);
    expect(metricas.totalUsers).toBe(todas);
    // No es «con membresía activa», y mucho menos «usuarios activos».
    expect(metricas.totalUsers).toBeGreaterThanOrEqual(activas);
  });

  it("no deja el inquilino fijado al terminar", async () => {
    const despues = await withTx(async (tx) => {
      await listOrganizationsAdmin(tx, 1, 100);
      const r = (await tx.query(
        `SELECT current_setting('vt.organization_id', true) AS org`,
      )) as unknown as { rows?: { org: string | null }[] } | { org: string | null }[];
      const filas = Array.isArray(r) ? r : (r.rows ?? []);
      return filas[0]?.org ?? "";
    });
    expect(despues).toBe("");
  });
});
