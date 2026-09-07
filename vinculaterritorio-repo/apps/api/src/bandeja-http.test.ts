/**
 * La bandeja de trabajo por HTTP — VT-CORE-RF-001, VT-UX-WQ-001,
 * VT-UX-NEXT-001, VT-UX-STATE-001.
 *
 * La forma y el orden tienen su propia suite; esto prueba lo que aquélla no
 * puede: que la bandeja **junta de verdad** lo que dicen los cuatro módulos, que
 * cada pendiente trae escrita su siguiente acción, y que el resumen cuadra con
 * la lista que devuelve.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import { MARIA_VT_IDENTITY, MEMBERSHIP_MARIA_UNACH, ORG_UNACH } from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID = "ba4d0000-0000-4000-8000-00000000ba01";
const MARCA = `bandeja-${Date.now().toString(36)}`;

interface Pendiente {
  tipo: string;
  id: string;
  titulo: string;
  estado: string;
  siguienteAccion: string;
  plazo: string | null;
  urgencia: string;
}
interface Bandeja {
  items: Pendiente[];
  resumen: { total: number; atrasados: number; porVencer: number };
}

describe("VT-CORE-RF-001 · la bandeja de trabajo", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  const pedir = (ruta: string) =>
    fetch(`${baseUrl}/api/v1${ruta}`, { headers: { cookie: `vt_sid=${SID}` } });

  const bandeja = async () => {
    const res = await pedir("/work-queue");
    expect(res.status, await res.clone().text()).toBe(200);
    return (await res.json()) as Bandeja;
  };

  const mios = (b: Bandeja) => b.items.filter((i) => i.titulo.startsWith(MARCA));

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);

    // Un proyecto atrasado y otro que vence pronto. Las fechas se calculan en la
    // BASE con `now()`: hacerlo en Node y formatear aquí es el cruce de marcos
    // que ya rompió una prueba de este repositorio.
    await migrador.query(
      `INSERT INTO project (organization_id, created_by, title, status, deadline)
       VALUES ($1, $2, $3, 'ejecucion', (now() - interval '10 days')::date),
              ($1, $2, $4, 'ejecucion', (now() + interval '3 days')::date),
              ($1, $2, $5, 'ejecucion', (now() + interval '200 days')::date)`,
      [
        ORG_UNACH,
        MARIA_VT_IDENTITY,
        `${MARCA} proyecto atrasado`,
        `${MARCA} proyecto que vence`,
        `${MARCA} proyecto lejano`,
      ],
    );

    const svc = app.get(SessionService);
    await svc.registerFixture(SID, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM project WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("trae los pendientes con su plazo y su urgencia", async () => {
    const b = await bandeja();
    const nuestros = mios(b);

    expect(nuestros).toHaveLength(3);
    const porTitulo = Object.fromEntries(nuestros.map((i) => [i.titulo, i]));

    expect(porTitulo[`${MARCA} proyecto atrasado`]!.urgencia).toBe("atrasado");
    expect(porTitulo[`${MARCA} proyecto que vence`]!.urgencia).toBe("por_vencer");
    expect(porTitulo[`${MARCA} proyecto lejano`]!.urgencia).toBe("sin_plazo");
    for (const i of nuestros) expect(i.plazo).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("cada pendiente dice qué falta hacer, escrito y no implícito", async () => {
    const nuestros = mios(await bandeja());
    for (const i of nuestros) {
      // Ni vacío ni una etiqueta de botón: una frase que se entienda sin
      // conocer el modelo. Hasta hoy esto sólo existía como «qué botones quedan
      // habilitados», que obliga a deducir de la interfaz lo que el sistema ya
      // sabe.
      expect(i.siguienteAccion.length, i.titulo).toBeGreaterThan(20);
      expect(i.siguienteAccion).toMatch(/\s/);
    }
  });

  it("lo atrasado va primero, y lo lejano después de lo que vence", async () => {
    const nuestros = mios(await bandeja());
    expect(nuestros.map((i) => i.titulo)).toEqual([
      `${MARCA} proyecto atrasado`,
      `${MARCA} proyecto que vence`,
      `${MARCA} proyecto lejano`,
    ]);
  });

  it("el resumen cuadra con la lista: si contara aparte, una de las dos mentiría", async () => {
    const b = await bandeja();
    expect(b.resumen.total).toBe(b.items.length);
    expect(b.resumen.atrasados).toBe(b.items.filter((i) => i.urgencia === "atrasado").length);
    expect(b.resumen.porVencer).toBe(b.items.filter((i) => i.urgencia === "por_vencer").length);
    expect(b.resumen.atrasados).toBeGreaterThan(0);
  });

  it("un proyecto cerrado deja de ser un pendiente aunque su plazo pasara", async () => {
    await migrador.query(
      `UPDATE project SET closed_at = now(), closure_note = 'cerrado por la prueba de la bandeja', status = 'cierre'
        WHERE title = $1`,
      [`${MARCA} proyecto atrasado`],
    );

    const titulos = mios(await bandeja()).map((i) => i.titulo);
    expect(titulos).not.toContain(`${MARCA} proyecto atrasado`);
    expect(titulos).toContain(`${MARCA} proyecto que vence`);
  });

  it("sin sesión no hay bandeja: es lo del tenant, no un tablero público", async () => {
    const res = await fetch(`${baseUrl}/api/v1/work-queue`);
    expect(res.status).toBe(401);
  });
});
