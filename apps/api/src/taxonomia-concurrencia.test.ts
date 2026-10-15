/**
 * #314 G4a (I-31, concilio del 15-10-2026): dos traslados concurrentes de la
 * taxonomía no dejan un ciclo.
 *
 * El CONTRA lo encontró leyendo `moverNodo`: la comprobación de ciclo recorría
 * el árbol con lecturas sueltas y después escribía, sin nada que impidiera a
 * otro traslado hacer lo mismo en medio. Con a y b hermanos, «a bajo b» y
 * «b bajo a» a la vez veían cada uno el árbol de antes del otro, los dos
 * pasaban la comprobación y quedaba a -> b -> a, que la base no puede impedir
 * (sólo prohíbe que un nodo sea su propio padre).
 *
 * La prueba abre DOS transacciones de verdad, con dos conexiones del pool: la
 * primera traslada y NO confirma; la segunda intenta el traslado inverso. Sin
 * el candado la segunda termina sin esperar y el árbol queda con ciclo; con él,
 * espera a que la primera confirme, ve su resultado y rechaza.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import type { RequestContext } from "@vt/contracts";
import { closePool, withPlatformContext, withTx } from "@vt/auth";
import * as taxonomia from "./modules/capabilities/taxonomy.service";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { CARLA_VT_IDENTITY } from "./mocks/mock-corpus";

const MARCA = `zq314-${Date.now().toString(36)}`;

const CARLA: RequestContext = {
  requestId: "r-314",
  correlationId: "c-314",
  identityId: CARLA_VT_IDENTITY,
  membershipId: "",
  organizationId: "",
  role: "",
  scope: [],
  platformAdmin: true,
};

describe("#314 G4a · el traslado de la taxonomía va bajo candado", () => {
  let migrador: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;
  let a = "";
  let b = "";

  beforeAll(async () => {
    migrador = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    restaurarAdmins = await aislarPlatformAdmin(migrador, [CARLA_VT_IDENTITY]);
    const crear = (sufijo: string) =>
      withTx((tx) =>
        withPlatformContext(tx, CARLA_VT_IDENTITY, (t) =>
          taxonomia.crearNodo(t, CARLA, { code: `${MARCA}-${sufijo}`, label: `Nodo ${sufijo} de la prueba 314` }),
        ),
      );
    a = String((await crear("a")).id);
    b = String((await crear("b")).id);
  });

  afterAll(async () => {
    try {
      await migrador.query(
        `UPDATE capability_taxonomy SET parent_id = NULL WHERE code LIKE $1`,
        [`${MARCA}%`],
      );
      await migrador.query(`DELETE FROM capability_taxonomy WHERE code LIKE $1`, [`${MARCA}%`]);
    } finally {
      await restaurarAdmins?.();
      await migrador.end();
      await closePool();
    }
  });

  it("«a bajo b» y «b bajo a» a la vez: la segunda espera, ve la primera y rechaza el ciclo", async () => {
    let confirmar!: () => void;
    const puedeConfirmar = new Promise<void>((r) => (confirmar = r));
    let primeraMovio!: () => void;
    const movio = new Promise<void>((r) => (primeraMovio = r));

    // Primera transacción: traslada a bajo b y se queda abierta.
    const primera = withTx((tx) =>
      withPlatformContext(tx, CARLA_VT_IDENTITY, async (t) => {
        const fila = await taxonomia.moverNodo(t, CARLA, a, b);
        primeraMovio();
        await puedeConfirmar;
        return fila;
      }),
    );
    await movio;

    // Segunda: el traslado inverso, mientras la primera sigue sin confirmar.
    let segundaTermino = false;
    const segunda = withTx((tx) =>
      withPlatformContext(tx, CARLA_VT_IDENTITY, (t) => taxonomia.moverNodo(t, CARLA, b, a)),
    ).then(
      (fila) => {
        segundaTermino = true;
        return { ok: true as const, fila };
      },
      (error: unknown) => {
        segundaTermino = true;
        return { ok: false as const, error };
      },
    );

    // Con el candado la segunda no puede avanzar mientras la primera no confirme.
    // Se mira y se confirma igual: si la aserción fallara con la primera abierta,
    // su candado de fila colgaría la limpieza.
    await new Promise((r) => setTimeout(r, 400));
    const esperaba = !segundaTermino;
    confirmar();
    await primera;
    const resultado = await segunda;
    expect(esperaba, "la segunda terminó sin esperar a la primera: no hay candado").toBe(true);
    expect(resultado.ok, "la segunda escribió b bajo a con a ya bajo b: ciclo").toBe(false);
    if (!resultado.ok) expect(String((resultado.error as Error).message)).toMatch(/ciclo/);

    // Y el árbol guardado no tiene ciclo: a cuelga de b, b sigue en la raíz.
    const filas = (
      await migrador.query<{ id: string; parent_id: string | null }>(
        `SELECT id, parent_id FROM capability_taxonomy WHERE id = ANY($1::uuid[])`,
        [[a, b]],
      )
    ).rows;
    const padre = Object.fromEntries(filas.map((f) => [f.id, f.parent_id]));
    expect(padre[a]).toBe(b);
    expect(padre[b]).toBeNull();
  });

  /*
   * CONTRA R2 (15-10-2026): el recorrido hacia la raíz tenía un tope de 64
   * saltos y, al agotarlo, decía «no desciende». Con 66 nodos en cadena se
   * colgó la raíz de la hoja más honda y quedó un ciclo guardado (medido).
   */
  it("una cadena de 66: colgar la raíz de la hoja más honda se rechaza y no deja ciclo", async () => {
    const ids: string[] = [];
    let padre: string | null = null;
    for (let i = 0; i < 66; i++) {
      const n = await withTx((tx) =>
        withPlatformContext(tx, CARLA_VT_IDENTITY, (t) =>
          taxonomia.crearNodo(t, CARLA, { code: `${MARCA}-cadena-${i}`, label: `Eslabón ${i}`, parentId: padre }),
        ),
      );
      ids.push(String(n.id));
      padre = String(n.id);
    }
    await expect(
      withTx((tx) =>
        withPlatformContext(tx, CARLA_VT_IDENTITY, (t) => taxonomia.moverNodo(t, CARLA, ids[0]!, ids[65]!)),
      ),
    ).rejects.toThrow(/ciclo/);
    const raiz = await migrador.query<{ parent_id: string | null }>(
      `SELECT parent_id FROM capability_taxonomy WHERE id = $1`,
      [ids[0]],
    );
    expect(raiz.rows[0]!.parent_id).toBeNull();

    // Y el lado que debe pasar: mover la hoja honda a la raíz, sí.
    const hoja = await withTx((tx) =>
      withPlatformContext(tx, CARLA_VT_IDENTITY, (t) => taxonomia.moverNodo(t, CARLA, ids[65]!, null)),
    );
    expect(hoja.parent_id).toBeNull();
  });
});
