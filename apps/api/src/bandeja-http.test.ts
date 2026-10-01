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
import { escucharEnLoopback } from "./pruebas/escuchar";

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
    await escucharEnLoopback(app);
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

    /*
     * Y una fila de cada uno de los OTROS TRES módulos — añadido el 07-09-2026.
     *
     * La cabecera de esta suite prometía probar «que la bandeja junta de verdad
     * lo que dicen los cuatro módulos», y el fixture sembraba proyectos y nada
     * más. Con eso, borrar tres de las cuatro llamadas del `Promise.all` del
     * controlador dejaba la suite en verde: lo que se medía era un módulo.
     */
    await migrador.query(
      `INSERT INTO challenge (organization_id, created_by, title, objective, scope, status)
       VALUES ($1, $2, $3, 'objetivo', 'alcance', 'submitted')`,
      [ORG_UNACH, MARIA_VT_IDENTITY, `${MARCA} desafio por revisar`],
    );

    const reunion = (
      await migrador.query<{ id: string }>(
        `INSERT INTO meeting (organization_id, title, held_at) VALUES ($1, $2, now()) RETURNING id`,
        [ORG_UNACH, `${MARCA} reunion`],
      )
    ).rows[0]!.id;

    await migrador.query(
      `INSERT INTO meeting_agreement (organization_id, meeting_id, description, due_on, status)
       VALUES ($1, $2, $3, (now() - interval '5 days')::date, 'abierto')`,
      [ORG_UNACH, reunion, `${MARCA} acuerdo de reunion`],
    );

    await migrador.query(
      `INSERT INTO agreement (organization_id, title, status, valid_from, valid_until)
       VALUES ($1, $2, 'vigente', (now() - interval '300 days')::date, (now() + interval '20 days')::date)`,
      [ORG_UNACH, `${MARCA} convenio que caduca`],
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
    // En orden de dependencia: el acuerdo cuelga de la reunión.
    await migrador.query(`DELETE FROM meeting_agreement WHERE description LIKE $1`, [`${MARCA}%`]);
    await migrador.query(`DELETE FROM meeting WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.query(`DELETE FROM agreement WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.query(`DELETE FROM challenge WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.query(`DELETE FROM project WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("trae los pendientes con su plazo y su urgencia", async () => {
    const b = await bandeja();
    // Sólo los proyectos: los otros tres módulos tienen su propio caso.
    const nuestros = mios(b).filter((i) => i.tipo === "project");

    expect(nuestros).toHaveLength(3);
    const porTitulo = Object.fromEntries(nuestros.map((i) => [i.titulo, i]));

    expect(porTitulo[`${MARCA} proyecto atrasado`]!.urgencia).toBe("atrasado");
    expect(porTitulo[`${MARCA} proyecto que vence`]!.urgencia).toBe("por_vencer");
    expect(porTitulo[`${MARCA} proyecto lejano`]!.urgencia).toBe("sin_plazo");
    for (const i of nuestros) expect(i.plazo).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("junta los CUATRO módulos, y no sólo el que se sembró primero", async () => {
    const tipos = new Set(mios(await bandeja()).map((i) => i.tipo));
    // Si el controlador dejara de preguntar a uno de los cuatro, aquí falta uno.
    expect([...tipos].sort()).toEqual(
      ["agreement", "challenge", "meeting_agreement", "project"],
    );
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
    const nuestros = mios(await bandeja()).filter((i) => i.tipo === "project");
    expect(nuestros.map((i) => i.titulo)).toEqual([
      `${MARCA} proyecto atrasado`,
      `${MARCA} proyecto que vence`,
      `${MARCA} proyecto lejano`,
    ]);
  });

  it("y el orden es GLOBAL, no por módulo: lo atrasado de cualquiera va arriba", async () => {
    // El acuerdo de reunión venció hace cinco días y el proyecto hace diez: los
    // dos son de módulos distintos y los dos tienen que salir por delante de lo
    // que sólo está por vencer. Si el controlador ordenara dentro de cada
    // módulo en vez de sobre la lista entera, esto se rompe.
    const nuestros = mios(await bandeja());
    const atrasados = nuestros.filter((i) => i.urgencia === "atrasado").map((i) => i.tipo);
    expect(atrasados.sort()).toEqual(["meeting_agreement", "project"]);
    expect(nuestros.slice(0, 2).every((i) => i.urgencia === "atrasado")).toBe(true);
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
