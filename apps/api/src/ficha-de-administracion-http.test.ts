/**
 * #392 — la ficha de administración llega a quien administra SIN membresías.
 * HTTP real, PG real.
 *
 * Hallazgo H5 del CONTRA de #355: la pantalla `admin/organizations/[id]` pedía
 * su ficha a `GET /organizations/:id`, que exige contexto activo de inquilino
 * (`organization.view`). Un administrador de plataforma sin membresías no tiene
 * ninguno que activar: recibía 403 «Activa un contexto para continuar», y con
 * la ficha caída no se pintaba tampoco la sección de observación regional
 * (#355), que no necesita contexto.
 *
 * La salida es la del patrón del repo —una RUTA de plataforma, no un alcance
 * cruzado en la ruta pública—: `GET /admin/organizations/:id` bajo
 * `platform.admin`, hermana de `PATCH /admin/organizations/:id` y de
 * `GET /admin/organizations/:id/regional-observation`. Este fichero mide:
 *
 *   F  LA FICHA llega: `platform.admin` SIN membresías ni contexto responde
 *      200 con la misma forma que la ficha pública (`OrganizationProfile`),
 *      región resuelta por el CATÁLOGO cuando la organización declara comuna,
 *      y por el texto heredado cuando no.
 *   A  AUDIT no se escribe: leer no deja evento en la organización leída.
 *   Q  QUIÉN NO: sin sesión 401; con sesión pero sin `platform.admin` —con
 *      contexto activo de verdad— 403 `VT_AUTH_FORBIDDEN`. La ruta pública
 *      sigue exigiendo contexto: el administrador sin membresías recibe ahí
 *      el 403 `VT_CONTEXT_INVALID` de siempre, que es lo que #392 corrige.
 *   N  «NO EXISTE»: id que no es uuid o de una organización que no está →
 *      404 `VT_NOT_FOUND`, mismo cuerpo que la ficha pública (#310).
 *   R  REGRESIÓN DE ORDEN: `GET /admin/organizations/audit` es de dos segmentos
 *      y sigue respondiendo 200 —si `organizations/:id` se registrara antes en
 *      el controlador, «audit» casaría como id y el listado daría 404.
 *
 * Limpieza: borra sólo lo que inserta (dos organizaciones propias, la persona
 * e identidad del administrador, sus sesiones) y devuelve `platform_admin` a
 * como estaba con el candado compartido de siempre.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import {
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";

const MARCA = `a392-${Date.now().toString(36)}`;
const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/** El administrador de ESTA prueba: identidad propia, SIN membresías. */
const ADMIN = {
  persona: "00000000-0000-4000-8000-0000000392a1",
  identidad: "00000000-0000-4000-8000-0000000392b1",
};
const SID_ADMIN = "39200000-0000-4000-8000-000000000001";
/** Control: identidad del corpus con contexto activo y sin platform.admin. */
const SID_GESTOR = "39200000-0000-4000-8000-000000000002";

interface ErrorDelApi {
  error: { code: string; message: string };
}
interface Ficha {
  id: string;
  legalName: string;
  kind: string;
  abbreviation: string | null;
  region: string | null;
  comuna: string | null;
  comunaCut: string | null;
  email: string | null;
  website: string | null;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

describe("#392 · la ficha de administración sin membresías (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let restaurarPlataforma: (() => Promise<void>) | undefined;

  /** Con comuna del catálogo: la región se resuelve por JOIN, no por texto. */
  let conComuna: string;
  /** Sin comuna: la región es el texto libre heredado. */
  let sinComuna: string;
  let cutDePrueba: string;
  let regionDePrueba: string;
  let comunaDePrueba: string;

  const pedir = (ruta: string, sid?: string) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      headers: sid ? { cookie: `vt_sid=${sid}` } : {},
    });
  const json = async <T>(res: Response) => (await res.json()) as T;

  beforeAll(async () => {
    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 2 });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const sesiones = app.get(SessionService);
    // Persona e identidad del administrador ANTES de aislar: la inserción en
    // `platform_admin` lleva clave foránea a `vt_identity`.
    await migrador.query(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [
      ADMIN.persona,
      `${MARCA} Administración Apellido`,
    ]);
    await migrador.query(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [
      ADMIN.identidad,
      ADMIN.persona,
    ]);
    restaurarPlataforma = await aislarPlatformAdmin(migrador, [ADMIN.identidad]);
    await sesiones.registerFixture(SID_ADMIN, {
      identityId: ADMIN.identidad,
      displayName: `${MARCA} Administración`,
    });
    await sesiones.registerFixture(SID_GESTOR, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });

    // Una comuna del catálogo (migración 0057) para probar la resolución de región.
    const catalogo = await migrador.query<{ cut: string; comuna: string; region: string }>(
      `SELECT c.cut, c.nombre AS comuna, r.nombre_corto AS region
         FROM comuna c JOIN region r ON r.codigo = c.region_codigo
        ORDER BY c.cut LIMIT 1`,
    );
    const fila = catalogo.rows[0]!;
    cutDePrueba = fila.cut;
    comunaDePrueba = fila.comuna;
    regionDePrueba = fila.region;

    conComuna = (
      await migrador.query<{ id: string }>(
        `INSERT INTO organization (legal_name, kind, comuna_cut, email, description)
         VALUES ($1, 'estado', $2, $3, $4) RETURNING id`,
        [`${MARCA} Organismo con comuna`, cutDePrueba, `contacto@${MARCA}.invalid`, `Descripción de ${MARCA}.`],
      )
    ).rows[0]!.id;
    sinComuna = (
      await migrador.query<{ id: string }>(
        `INSERT INTO organization (legal_name, kind, region) VALUES ($1, 'empresa', $2) RETURNING id`,
        [`${MARCA} Empresa sin comuna`, `Región de prueba ${MARCA}`],
      )
    ).rows[0]!.id;
  }, 20_000);

  afterAll(async () => {
    try {
      await migrador.query(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [ADMIN.identidad]);
      await migrador.query(`DELETE FROM audit_event WHERE organization_id = ANY($1::uuid[])`, [
        [conComuna, sinComuna],
      ]);
      await migrador.query(`DELETE FROM organization WHERE id = ANY($1::uuid[])`, [
        [conComuna, sinComuna],
      ]);
    } finally {
      try {
        await restaurarPlataforma?.();
      } finally {
        await migrador.query(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [ADMIN.identidad]);
        await migrador.query(`DELETE FROM vt_identity WHERE id = $1`, [ADMIN.identidad]);
        await migrador.query(`DELETE FROM person WHERE id = $1`, [ADMIN.persona]);
        await migrador.end();
        await app.close();
        await closePool();
      }
    }
  });

  it("F1 · quien administra SIN membresías abre la ficha: 200, misma forma que la pública, región por catálogo", async () => {
    const res = await pedir(`/admin/organizations/${conComuna}`, SID_ADMIN);
    expect(res.status, await res.clone().text()).toBe(200);
    const ficha = await json<Ficha>(res);
    expect(Object.keys(ficha).sort()).toEqual([
      "abbreviation", "comuna", "comunaCut", "createdAt", "description", "email",
      "id", "kind", "legalName", "region", "updatedAt", "website",
    ]);
    expect(ficha).toMatchObject({
      id: conComuna,
      legalName: `${MARCA} Organismo con comuna`,
      kind: "estado",
      comuna: comunaDePrueba,
      comunaCut: cutDePrueba,
      // La región la pone el CATÁLOGO (JOIN por comuna), no el texto heredado.
      region: regionDePrueba,
      email: `contacto@${MARCA}.invalid`,
      description: `Descripción de ${MARCA}.`,
    });
  });

  it("F2 · la ficha de una organización sin comuna trae la región heredada, y cruza organizaciones", async () => {
    const res = await pedir(`/admin/organizations/${sinComuna}`, SID_ADMIN);
    expect(res.status, await res.clone().text()).toBe(200);
    const ficha = await json<Ficha>(res);
    expect(ficha).toMatchObject({
      id: sinComuna,
      kind: "empresa",
      comuna: null,
      comunaCut: null,
      region: `Región de prueba ${MARCA}`,
    });
  });

  it("A1 · leer no escribe: la bitácora de la organización leída queda vacía", async () => {
    const eventos = await migrador.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM audit_event WHERE organization_id = $1`,
      [conComuna],
    );
    expect(eventos.rows[0]?.n).toBe("0");
  });

  it("Q1 · sin sesión: 401; con sesión y contexto pero sin plataforma: 403", async () => {
    const anonima = await pedir(`/admin/organizations/${conComuna}`);
    expect(anonima.status).toBe(401);
    expect((await json<ErrorDelApi>(anonima)).error.code).toBe("VT_AUTH_REQUIRED");

    const delGestor = await pedir(`/admin/organizations/${conComuna}`, SID_GESTOR);
    expect(delGestor.status).toBe(403);
    const cuerpo = await json<ErrorDelApi>(delGestor);
    expect(cuerpo.error.code).toBe("VT_AUTH_FORBIDDEN");
    expect(cuerpo.error.message).toMatch(/administra la plataforma/);
  });

  it("Q2 · control del propio issue: la ruta pública sigue pidiendo contexto, el administrador sin membresías recibe 403", async () => {
    const res = await pedir(`/organizations/${conComuna}`, SID_ADMIN);
    expect(res.status).toBe(403);
    const cuerpo = await json<ErrorDelApi>(res);
    expect(cuerpo.error.code).toBe("VT_CONTEXT_INVALID");
    expect(cuerpo.error.message).toMatch(/Activa un contexto/);
  });

  it("N1 · id que no es uuid o de una que no existe: 404, mismo cuerpo que la ficha pública", async () => {
    for (const id of ["no-es-un-uuid", "00000000-0000-4000-8000-0000000392ff"]) {
      const res = await pedir(`/admin/organizations/${id}`, SID_ADMIN);
      expect(res.status, id).toBe(404);
      const cuerpo = await json<ErrorDelApi>(res);
      expect(cuerpo.error.code).toBe("VT_NOT_FOUND");
      expect(cuerpo.error.message).toBe("Esa organización no está en el directorio.");
      const publica = await pedir(`/organizations/${id}`, SID_GESTOR);
      expect(publica.status, id).toBe(404);
      expect(JSON.stringify(await publica.json()).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>")).toBe(
        JSON.stringify(cuerpo).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>"),
      );
    }
  });

  it("R1 · regresión de orden: el listado `organizations/audit` sigue vivo —no lo traga `:id`", async () => {
    const res = await pedir("/admin/organizations/audit", SID_ADMIN);
    expect(res.status, await res.clone().text()).toBe(200);
    const cuerpo = await json<{ data: unknown[]; meta: { page: number; limit: number } }>(res);
    expect(Array.isArray(cuerpo.data)).toBe(true);
    expect(cuerpo.meta).toMatchObject({ page: 1, limit: 100 });
  });
});
