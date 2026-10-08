/**
 * La tabla de administración de plataforma lleva el umbral small-N — #282
 * (P-16). DECISIÓN DEL DUEÑO del 06-10-2026, opción A: «suprimir celdas por
 * debajo de 5 también ahí». Del 02-10 al 06-10 rigió una interina que no lo
 * aplicaba; estas pruebas afirmaban entonces lo contrario.
 *
 * ─────────────────────────────────────────────────────────── QUÉ SE MIDE
 *
 * `GET /admin/organizations/audit` enseña miembros activos y necesidades POR
 * ORGANIZACIÓN. P-16 fija k = 5 para «toda vista comparativa
 * interinstitucional», y esta tabla compara organizaciones:
 *
 *   1. ningún recuento bajo k sale con número, y lo suprimido es `null`, nunca
 *      0: la celda existe y lo que se calla es cuánto;
 *   2. la respuesta SE ROTULA: dato operativo, no publicable, umbral aplicado;
 *   3. NADIE MÁS la reutiliza: `listOrganizationsAdmin` sólo la llama el
 *      controlador de plataforma.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { closePool, withPlatformContext, withTx } from "@vt/auth";
import { migradorConTenant } from "./pruebas/migrador-con-tenant";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { CLASIFICACION_TABLA_DE_PLATAFORMA, listOrganizationsAdmin } from "./modules/admin/admin.service";
import { K_SMALL_N } from "./common/small-n";
import { CARLA_VT_IDENTITY } from "./mocks/mock-corpus";

/**
 * Con la AUTORIDAD DE PLATAFORMA, que es como la sirve la ruta
 * (`comoPlataforma`). Sin ella `membership` no se lee desde la 0075: todos los
 * recuentos de miembros dan 0, el umbral los vuelve null, y una prueba que sólo
 * mire «lo que está bajo k es null» pasa sin haber medido nada. Así estuvieron
 * estas pruebas hasta el 07-10-2026 (hallazgo de QA).
 */
const comoPlataforma = <T>(f: (t: Parameters<Parameters<typeof withPlatformContext>[2]>[0]) => Promise<T>): Promise<T> =>
  withTx((tx) => withPlatformContext(tx, CARLA_VT_IDENTITY, f));

/**
 * Todos los `.ts` de producción bajo `src`, sin las pruebas. Las rutas salen de
 * `__dirname` y de lo que el propio directorio lista: ninguna entrada externa.
 */
const fuentes = (dir: string): string[] =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (statSync(ruta).isDirectory()) return fuentes(ruta);
    return /\.ts$/.test(nombre) && !/\.test\.ts$/.test(nombre) ? [ruta] : [];
  });

describe("#282 · la tabla de plataforma lleva el umbral small-N y no es publicable", () => {
  /*
   * La autoridad de plataforma la pone la prueba: en una base recién construida
   * nadie figura en `platform_admin`, y sin ella todo recuento de miembros sale
   * null y el caso de «k miembros» falla por la razón equivocada (hallazgo del
   * constructor de #333, 07-10-2026: pasaba sólo donde Carla ya administraba).
   */
  let admins: Pool | undefined;
  let restaurarAdmins: (() => Promise<void>) | undefined;
  beforeAll(async () => {
    admins = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    restaurarAdmins = await aislarPlatformAdmin(admins, [CARLA_VT_IDENTITY]);
  });

  afterAll(async () => {
    // Si `beforeAll` falló, ninguna de las dos existe: sin los `?.` esto lanzaba
    // TypeError y los pools quedaban abiertos. Reponer va primero; cerrar, siempre.
    try {
      await restaurarAdmins?.();
    } finally {
      await admins?.end();
      await closePool();
    }
  });

  it("la respuesta se rotula: operativa, no publicable, con umbral, sólo para platform.admin", async () => {
    const lista = await comoPlataforma((tx) => listOrganizationsAdmin(tx, 1, 100));

    expect(lista.clasificacion).toBe(CLASIFICACION_TABLA_DE_PLATAFORMA);
    expect(lista.clasificacion).toMatchObject({
      naturaleza: "dato_operativo",
      publicable: false,
      umbralSmallN: "aplicado",
      audiencia: "platform.admin",
    });
    // El k aplicado es el de la única fuente, no un 5 escrito aquí.
    expect(lista.clasificacion.k).toBe(K_SMALL_N);
    // Y lo dice en palabras, para quien pinte la tabla.
    expect(lista.clasificacion.aviso).toMatch(/no (es|son) publicable/i);
  });

  it("el rótulo no es decorativo: ningún recuento bajo k sale con número, y lo suprimido es null", async () => {
    const lista = await comoPlataforma((tx) => listOrganizationsAdmin(tx, 1, 100));
    // Lo que hay de verdad, contado aparte y sin pasar por el servicio: si el
    // corpus no tuviera ninguna organización bajo k, esta prueba no mediría nada.
    const reales = await comoPlataforma(async (tx) => {
      const r = await tx.query(
        `SELECT o.id, COUNT(DISTINCT m.id) FILTER (WHERE m.status = 'active')::int AS miembros
           FROM organization o LEFT JOIN membership m ON m.organization_id = o.id
          GROUP BY o.id`,
      );
      return new Map((r as unknown as { id: string; miembros: number }[]).map((f) => [f.id, f.miembros]));
    });
    const bajoK = lista.data.filter((o) => (reales.get(o.organizationId) ?? 0) < K_SMALL_N);
    expect(bajoK.length, "el supuesto: el corpus tiene organizaciones con menos de k miembros").toBeGreaterThan(0);
    for (const o of bajoK) expect(o.totalMembers, `${o.organizationName}: bajo k, se calla`).toBeNull();

    for (const columna of ["totalMembers", "totalNeeds"] as const) {
      for (const o of lista.data) {
        const v = o[columna];
        // Nunca 0 ni un número bajo k: o alcanza el umbral, o es null.
        if (v !== null) expect(v, `${columna} de ${o.organizationName}`).toBeGreaterThanOrEqual(K_SMALL_N);
      }
    }
  });

  /*
   * Los dos lados del umbral, con datos puestos por la prueba (QA, 07-10-2026).
   * La anterior pasa también si `totalMembers` sale SIEMPRE null —un conteo en
   * cero por RLS, por ejemplo—: sólo mira lo que queda bajo k. Aquí una
   * organización con k miembros activos tiene que salir con su k, y otra con
   * k - 1, callada. No depende del corpus.
   */
  it("con k miembros activos sale el número; con k - 1, null", async () => {
    const migrador = migradorConTenant("00000000-0000-0000-0000-000000000000");
    const marca = `QA282-${Date.now()}`;
    const personas: string[] = [];
    const organizaciones: string[] = [];
    const alta = async (nombre: string, miembros: number): Promise<string> => {
      const org = (
        await migrador.sinTenant<{ id: string }>(
          `INSERT INTO organization (legal_name, kind) VALUES ($1, 'empresa') RETURNING id`,
          [nombre],
        )
      ).rows[0]!.id;
      organizaciones.push(org);
      for (let i = 0; i < miembros; i++) {
        const persona = (
          await migrador.sinTenant<{ id: string }>(`INSERT INTO person (full_name) VALUES ($1) RETURNING id`, [
            `${nombre} ${i + 1}`,
          ])
        ).rows[0]!.id;
        personas.push(persona);
        const identidad = (
          await migrador.sinTenant<{ id: string }>(`INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`, [
            persona,
          ])
        ).rows[0]!.id;
        // comoOrg: desde 0073 (#254) membership se escribe con el inquilino de su organización.
        await migrador.comoOrg(
          org,
          `INSERT INTO membership (vt_identity_id, organization_id, role) VALUES ($1, $2, 'representante_empresarial')`,
          [identidad, org],
        );
      }
      return org;
    };
    try {
      const justa = await alta(`${marca} justa`, K_SMALL_N);
      const corta = await alta(`${marca} corta`, K_SMALL_N - 1);
      // Página de 100 por nombre: se buscan las dos entre todas las páginas.
      const filas = await comoPlataforma(async (tx) => {
        const todas = [];
        for (let pagina = 1; ; pagina++) {
          const lista = await listOrganizationsAdmin(tx, pagina, 100);
          todas.push(...lista.data);
          if (pagina * 100 >= lista.meta.total) break;
        }
        return todas;
      });
      expect(filas.find((o) => o.organizationId === justa)?.totalMembers, "k miembros: se publica").toBe(K_SMALL_N);
      const laCorta = filas.find((o) => o.organizationId === corta);
      expect(laCorta, "la organización corta está en la lista").toBeDefined();
      expect(laCorta!.totalMembers, "k - 1 miembros: se calla").toBeNull();
      // Sin necesidades: null, no 0.
      expect(laCorta!.totalNeeds).toBeNull();
    } finally {
      for (const org of organizaciones) {
        await migrador.comoOrg(org, `DELETE FROM membership WHERE organization_id = $1`, [org]).catch(() => undefined);
      }
      for (const persona of personas) {
        await migrador.sinTenant(`DELETE FROM vt_identity WHERE person_id = $1`, [persona]).catch(() => undefined);
        await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [persona]).catch(() => undefined);
      }
      for (const org of organizaciones) {
        await migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [org]).catch(() => undefined);
      }
      await migrador.end();
    }
  });

  it("ninguna otra ruta ni exportación reutiliza esas cifras: sólo el controlador de plataforma", () => {
    const raiz = __dirname;
    const quienLaUsa = fuentes(raiz)
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      .filter((ruta) => /\blistOrganizationsAdmin\b/.test(readFileSync(ruta, "utf8")))
      .map((ruta) => relative(raiz, ruta).split(sep).join("/"))
      .sort();

    expect(quienLaUsa).toEqual([
      "controllers/platform-admin.controller.ts",
      "modules/admin/admin.service.ts",
    ]);
  });

  it("y en ese controlador la sirve UNA ruta, detrás de platform.admin", () => {
    const controlador = readFileSync(join(__dirname, "controllers/platform-admin.controller.ts"), "utf8");
    const usos = controlador.match(/listOrganizationsAdmin\(/g) ?? [];
    expect(usos.length).toBe(1);
    const ruta = controlador.slice(
      controlador.indexOf('@Get("organizations/audit")'),
      controlador.indexOf("listOrganizationsAdmin("),
    );
    expect(ruta).toContain('@RequirePolicy("platform.admin")');
    expect(ruta, "pasa por la autoridad de plataforma, no por un contexto").toContain("comoPlataforma(");
  });
});
