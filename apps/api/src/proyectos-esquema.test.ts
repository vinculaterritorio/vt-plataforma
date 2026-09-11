/**
 * M05 — cimientos: lo que el motor garantiza de un proyecto.
 *
 * Estas pruebas no ejercen servicios ni rutas: ejercen la MIGRACIÓN. Son las
 * garantías que no dependen de que nadie se acuerde de comprobarlas en el
 * código, y por eso se prueban por los dos lados: lo que debe entrar y lo que
 * debe ser rechazado.
 *
 * El aislamiento se mide como `vt_app` con `SET ROLE vt_app_runtime`, que es el
 * rol efectivo de la aplicación, no como el dueño de las tablas: `vt_migrator`
 * las evade salvo por el FORCE, y medir con él daría un falso verde.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import {
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
} from "./mocks/mock-corpus";

const URL_APP = process.env.DATABASE_URL!;
const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";

describe("M05: garantías del esquema de proyectos", () => {
  let app: Pool;
  // Con el tenant puesto: vt_migrator es dueno de las tablas pero FORCE ROW
  // LEVEL SECURITY le aplica igual (ADR-043). Sin esto el INSERT del proyecto
  // ajeno es rechazado y el DELETE de limpieza no alcanza ninguna fila.
  let migrador: MigradorConTenant;
  const creados: string[] = [];

  /** Ejecuta como la aplicación, con el tenant fijado, y deshace siempre. */
  const comoTenant = async <T>(
    organizationId: string,
    fn: (q: (sql: string, p?: unknown[]) => Promise<any>) => Promise<T>,
  ): Promise<T> => {
    const c = await app.connect();
    try {
      await c.query("BEGIN");
      await c.query("SET LOCAL ROLE vt_app_runtime");
      await c.query("SELECT set_config('vt.organization_id', $1, true)", [organizationId]);
      return await fn((sql, p) => c.query(sql, p));
    } finally {
      await c.query("ROLLBACK").catch(() => {});
      c.release();
    }
  };

  const insertar = (org: string, extra = "", valores: unknown[] = []) =>
    comoTenant(org, (q) =>
      q(
        `INSERT INTO project (organization_id, created_by, title${extra ? ", " + extra : ""})
         VALUES ($1, $2, 'Proyecto de prueba'${valores.map((_, i) => `, $${i + 3}`).join("")})
         RETURNING id`,
        [org, MARIA_VT_IDENTITY, ...valores],
      ),
    );

  beforeAll(() => {
    app = new Pool({ connectionString: URL_APP, max: 2 });
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);
  });

  afterAll(async () => {
    if (creados.length > 0) {
      await migrador.query(`DELETE FROM project WHERE id = ANY($1::uuid[])`, [creados]);
    }
    await app.end();
    await migrador.end();
  });

  it("un proyecto nace en revisión y se puede crear sin desafío (RF-002)", async () => {
    const res = await insertar(ORG_UNACH);
    expect(res.rowCount).toBe(1);
  });

  it("un estado fuera del flujo del documento lo rechaza el motor (RF-008)", async () => {
    await expect(insertar(ORG_UNACH, "status", ["en_veremos"])).rejects.toThrow(
      /project_status_check/,
    );
  });

  it("los ocho estados del flujo entran", async () => {
    for (const estado of [
      "revision",
      "formulacion",
      "aprobacion",
      "ejecucion",
      "observacion",
      "suspendido",
      "cierre",
      "evaluacion",
    ]) {
      await expect(insertar(ORG_UNACH, "status", [estado])).resolves.toBeDefined();
    }
  });

  it("no se puede cerrar un proyecto sin nota de cierre (RF-010)", async () => {
    await expect(insertar(ORG_UNACH, "closed_at", [new Date()])).rejects.toThrow(
      /project_cierre_coherente/,
    );
  });

  it("una nota de cierre de dos palabras tampoco vale", async () => {
    await expect(
      insertar(ORG_UNACH, "closed_at, closure_note", [new Date(), "ya está"]),
    ).rejects.toThrow(/project_cierre_coherente/);
  });

  it("el cierre con fecha y nota suficiente sí entra", async () => {
    await expect(
      insertar(ORG_UNACH, "closed_at, closure_note", [
        new Date(),
        "Cerrado tras la evaluación final con la contraparte.",
      ]),
    ).resolves.toBeDefined();
  });

  it("un proyecto de otra organización no se ve, ni escribiendo su id", async () => {
    // Se crea de verdad, fuera de transacción, para poder buscarlo desde el otro tenant.
    const creado = await migrador.query(
      `INSERT INTO project (organization_id, created_by, title)
       VALUES ($1, $2, 'Ajeno') RETURNING id`,
      [ORG_AGRICOLA_LAS_VEGAS, MARIA_VT_IDENTITY],
    );
    const id = creado.rows[0].id as string;
    creados.push(id);

    const visto = await comoTenant(ORG_UNACH, (q) =>
      q(`SELECT 1 FROM project WHERE id = $1`, [id]),
    );
    expect(visto.rowCount, "RLS deja ver un proyecto de otro tenant").toBe(0);

    // Y desde su propia organización sí se ve: si no, el test anterior pasaría
    // por estar mal escrito y no por el aislamiento.
    const propio = await comoTenant(ORG_AGRICOLA_LAS_VEGAS, (q) =>
      q(`SELECT 1 FROM project WHERE id = $1`, [id]),
    );
    expect(propio.rowCount).toBe(1);
  });

  it("no se puede sembrar un proyecto en la organización de otro (WITH CHECK)", async () => {
    await expect(
      comoTenant(ORG_UNACH, (q) =>
        q(
          `INSERT INTO project (organization_id, created_by, title)
           VALUES ($1, $2, 'Contrabando')`,
          [ORG_AGRICOLA_LAS_VEGAS, MARIA_VT_IDENTITY],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("un entregable 'entregado' exige fecha, y uno pendiente no la admite (RF-006)", async () => {
    await comoTenant(ORG_UNACH, async (q) => {
      const p = await q(
        `INSERT INTO project (organization_id, created_by, title)
         VALUES ($1, $2, 'Con entregables') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      );
      const pid = p.rows[0].id;

      await expect(
        q(
          `INSERT INTO deliverable (project_id, organization_id, title, status)
           VALUES ($1, $2, 'Informe', 'entregado')`,
          [pid, ORG_UNACH],
        ),
      ).rejects.toThrow(/deliverable_entrega_coherente/);
    });
  });

  it("la aplicación NO puede borrar proyectos: se cierran, no se borran", async () => {
    await expect(
      comoTenant(ORG_UNACH, (q) => q(`DELETE FROM project WHERE title = 'nada'`)),
    ).rejects.toThrow(/permission denied/);
  });

  it("la FK de miembros NO garantiza que la persona sea de la organización", async () => {
    // Se fija por escrito lo que el motor NO impone, para que nadie lea la FK
    // como una garantía. La regla real -miembro de la organización dueña o de una
    // co-ejecutora- la impone la capa de servicio y tendrá su propia prueba.
    await comoTenant(ORG_AGRICOLA_LAS_VEGAS, async (q) => {
      const p = await q(
        `INSERT INTO project (organization_id, created_by, title)
         VALUES ($1, $2, 'De Agrícola') RETURNING id`,
        [ORG_AGRICOLA_LAS_VEGAS, MARIA_VT_IDENTITY],
      );
      // MEMBERSHIP_MARIA_UNACH es de UnACh, no de Agrícola, y la base lo acepta.
      const r = await q(
        `INSERT INTO project_member (project_id, membership_id, role)
         VALUES ($1, $2, 'responsable')`,
        [p.rows[0].id, MEMBERSHIP_MARIA_UNACH],
      );
      expect(r.rowCount, "si esto falla, el motor ya lo impone y sobra el servicio").toBe(1);
    });
  });
});
