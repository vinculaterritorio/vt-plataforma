/**
 * ADR-043, comprobado contra el motor y no contra el documento.
 *
 * El ADR dice dos cosas y las dos son la misma defensa vista por sus dos lados:
 *
 *   «Se definen dos roles con propósitos separados, y **ninguno es superusuario**»
 *   «todas las tablas con datos de tenant declaran FORCE ROW LEVEL SECURITY, de
 *    modo que la política se aplique **incluso a su propietario**»
 *
 * Poner FORCE y darle superusuario al dueño es no poner nada: un superusuario
 * evade RLS antes de que la política se consulte.
 *
 * Este archivo existe porque la deriva ya ocurrió y nadie la vio. En la base de
 * desarrollo, `docker-compose.yml` arranca PostgreSQL con
 * `POSTGRES_USER: vt_migrator`, y la imagen oficial hace SUPERUSUARIO a ese
 * usuario. Medido el 05-09-2026: en `vt_dev`, `vt_migrator` tenía
 * `rolsuper = t` y `rolbypassrls = t`.
 *
 * La consecuencia no fue teórica. Toda la suite del API prepara y limpia sus
 * fixtures con una conexión de migrador, y sobre esa base esas escrituras
 * evadían RLS sin que nadie lo pidiera. Sobre una base construida como manda el
 * ADR, ocho archivos se pusieron en rojo —tres de ellos sólo en su `afterAll`,
 * con todos sus tests en verde—. La suite estaba verde porque el entorno
 * incumplía el ADR.
 *
 * Si este test falla en tu máquina, la base local es la que hay que rehacer:
 *
 *     docker compose down -v && docker compose up -d postgres
 *
 * y volver a sembrar. No se arregla relajando la comprobación.
 */
import { describe, it, expect, afterAll } from "vitest";
import { Pool } from "pg";

const cadena = process.env.DATABASE_MIGRATION_URL;
const pool = new Pool({ connectionString: cadena });

afterAll(async () => {
  await pool.end();
});

describe("ADR-043 · la RLS sólo protege si nadie puede evadirla", () => {
  it("ni el migrador ni el rol de la aplicación son superusuario ni evaden RLS", async () => {
    const { rows } = await pool.query<{
      rolname: string;
      rolsuper: boolean;
      rolbypassrls: boolean;
    }>(
      `SELECT rolname, rolsuper, rolbypassrls
         FROM pg_roles
        WHERE rolname IN ('vt_migrator', 'vt_app', 'vt_app_runtime')
        ORDER BY rolname`,
    );

    expect(rows.length, "faltan roles del ADR-043 en esta base").toBe(3);

    const infractores = rows
      .filter((r) => r.rolsuper || r.rolbypassrls)
      .map((r) => `${r.rolname}(${r.rolsuper ? "superusuario " : ""}${r.rolbypassrls ? "bypassrls" : ""})`.trim());

    expect(
      infractores,
      "ADR-043 exige que ninguno lo sea; con superusuario, FORCE ROW LEVEL SECURITY no protege nada. " +
        "Rehaz la base local: docker compose down -v && docker compose up -d postgres",
    ).toEqual([]);
  });

  it("toda tabla con RLS la fuerza también para su propietario", async () => {
    const { rows } = await pool.query<{ relname: string }>(
      `SELECT relname
         FROM pg_class
        WHERE relkind = 'r'
          AND relnamespace = 'public'::regnamespace
          AND relrowsecurity
          AND NOT relforcerowsecurity
        ORDER BY relname`,
    );

    expect(
      rows.map((r) => r.relname),
      "las tablas son de vt_migrator: sin FORCE, su dueño lee y escribe por encima de la política",
    ).toEqual([]);
  });

  it("hay tablas con RLS que proteger, y no son cuatro", async () => {
    // Sin esta comprobación las dos de arriba pasan en una base vacía, que es
    // como una suite recortada: mide el recorte.
    const { rows } = await pool.query<{ n: string }>(
      `SELECT count(*)::text AS n
         FROM pg_class
        WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace AND relrowsecurity`,
    );
    expect(Number(rows[0]!.n), "¿esta base tiene el esquema aplicado?").toBeGreaterThanOrEqual(40);
  });
});
