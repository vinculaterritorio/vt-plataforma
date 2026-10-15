/**
 * #333 — rol y tipo de organización van atados, y una necesidad la registra una
 * empresa (decisión interina I-4 del 07-10-2026, migración 0085).
 *
 * Por HTTP, con PostgreSQL real y con el contexto REAL de cada ruta: la sesión
 * es una fila de `vt_session` y el tipo de la organización lo lee el servidor
 * por el mismo JOIN que el nombre. Ninguna prueba se lo dice.
 *
 * QUÉ SE MIDE
 *
 *  A · `need.create`: una empresa crea; el MISMO rol en una universidad recibe
 *      403 con una frase que dice qué pasó y qué hacer, y no queda ninguna fila.
 *      La membresía de la universidad es una ANTERIOR a la regla, plantada aquí
 *      como las que hay en producción. La segunda barrera se mide aparte,
 *      llamando al servicio sin pasar por el guard.
 *  B · El API informa el tipo en la sesión, en cada opción de contexto y al
 *      activar, y lo que mande el cliente no cuenta (ADR-026).
 *  C · Dar, invitar, cambiar, reactivar y traspasar con un rol que no es el del
 *      tipo: 400 o 409 con mensaje, y la base sin cambios. Con el rol que
 *      corresponde, pasa.
 *  D · El ingreso no concede una invitación fuera de regla, no pierde las demás
 *      por ella y deja constancia.
 *  E · La tabla del código y la de la base son la misma.
 *
 * LAS FILAS «ANTERIORES A LA REGLA» se plantan con el disparador de la 0085
 * apagado, como dueño de la tabla y dentro de una transacción que lo vuelve a
 * encender. El rol de la aplicación no puede hacerlo (lo mide
 * `db/tests/rol-y-tipo-de-organizacion.sql`, 333-18).
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool, withPlatformContext, withTx, withTenantContext } from "@vt/auth";
import {
  DomainError,
  ROL_POR_TIPO_DE_ORGANIZACION,
  TIPOS_DE_ORGANIZACION,
  rolQueCorrespondeAlTipo,
  type RequestContext,
} from "@vt/contracts";
import { AppModule } from "./app.module";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { validarContraContrato } from "./pruebas/contrato";
import { enOrganizacion } from "./pruebas/en-organizacion";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { enTransaccion } from "./db/pool";
import * as needService from "./modules/needs/need.service";
import { insertActiveMembership } from "./db/admin-membership.repository";
import { updateOrganization } from "./db/platform-admin.repository";
import { disparadoresDeLaReglaEncendidos } from "./pruebas/anterior-a-la-regla";
import {
  concederMembresiasPendientes,
  invitacionesVivasDe,
} from "./db/membresia-pendiente.repository";
import {
  CODIGO_ROL_NO_CORRESPONDE_AL_TIPO,
  registrarInvitacionesFueraDeRegla,
} from "./auth/auth.events";
import { conLaReglaDeLaBase } from "./common/rol-y-tipo";
import {
  CARLA_VT_IDENTITY,
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_ST_NUBLE,
  ORG_UBB,
  ORG_UNACH,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const RUN = `r333-${Date.now().toString(36)}`;

/** Rodrigo como representante empresarial en la UnACh: la fila que no encaja. */
const M_LEGADO = "33300000-0000-4000-8000-0000000000a1";
/** Carla, con el MISMO defecto, cuando ya tiene además el rol que corresponde (C3b). */
const M_LEGADO_DE_CARLA = "33300000-0000-4000-8000-0000000000a2";
/** La persona del bloque D: entra con dos invitaciones, una fuera de regla. */
const PERSONA_INVITADA = "33300000-0000-4000-8000-0000000000b1";
const IDENTIDAD_INVITADA = "33300000-0000-4000-8000-0000000000b2";
const CORREO_INVITADA = "invitada-333@ejemplo.cl";
const INVITACION_FUERA_DE_REGLA = "33300000-0000-4000-8000-0000000000c1";
const INVITACION_VALIDA = "33300000-0000-4000-8000-0000000000c2";

const SID_EMPRESA = "33300000-0000-4000-8000-00000000d001";
const SID_LEGADO = "33300000-0000-4000-8000-00000000d002";
const SID_GESTORA = "33300000-0000-4000-8000-00000000d003";
const SID_REGIONAL = "33300000-0000-4000-8000-00000000d004";
const SID_PARA_ACTIVAR = "33300000-0000-4000-8000-00000000d005";

interface Sobre {
  error?: { code?: string; message?: string; details?: Array<Record<string, string>> };
}

/** Un mensaje para una persona no lleva ids del catálogo, SQLSTATE ni nombres de la base. */
function esParaUnaPersona(mensaje: string | undefined): void {
  expect(mensaje, "la respuesta trae un mensaje").toBeTruthy();
  expect(mensaje, "sin ids en snake_case").not.toMatch(/[a-z]_[a-z]/);
  expect(mensaje, "sin códigos ni nombres internos").not.toMatch(/23514|VT_|\bkind\b|constraint|trigger/i);
}

describe("#333: rol y tipo de organización van atados (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let reponerPlataforma: (() => Promise<void>) | undefined;

  const necesidadesCreadas: string[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  /** Membresías de una persona en una organización, leídas con su inquilino. */
  const membresias = async (organizationId: string, vtIdentityId: string) =>
    (
      await enOrganizacion<{ id: string; role: string; status: string }>(
        migrador,
        organizationId,
        `SELECT id, role, status FROM membership
          WHERE organization_id = $1 AND vt_identity_id = $2 ORDER BY role`,
        [organizationId, vtIdentityId],
      )
    ).rows;

  /**
   * Planta una membresía ANTERIOR a la regla: con el disparador apagado, como
   * dueño de la tabla, y lo vuelve a encender en la misma transacción.
   */
  async function plantarMembresiaAnterior(
    id: string,
    vtIdentityId: string,
    organizationId: string,
    role: string,
  ): Promise<void> {
    const cliente = await migrador.connect();
    try {
      await cliente.query("BEGIN");
      await cliente.query(
        "ALTER TABLE membership DISABLE TRIGGER membership_rol_corresponde_al_tipo",
      );
      await cliente.query("SELECT set_config('vt.organization_id', $1, true)", [organizationId]);
      await cliente.query(
        `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
         VALUES ($1, $2, $3, $4, 'active')
         ON CONFLICT (id) DO UPDATE SET status = 'active', valid_until = NULL, role = EXCLUDED.role`,
        [id, vtIdentityId, organizationId, role],
      );
      await cliente.query(
        "ALTER TABLE membership ENABLE TRIGGER membership_rol_corresponde_al_tipo",
      );
      await cliente.query("COMMIT");
    } catch (e) {
      await cliente.query("ROLLBACK").catch(() => undefined);
      throw e;
    } finally {
      cliente.release();
    }
  }

  async function limpiar(): Promise<void> {
    for (const org of [ORG_UNACH, ORG_UBB, ORG_AGRICOLA_LAS_VEGAS, ORG_ST_NUBLE]) {
      await enOrganizacion(
        migrador,
        org,
        `DELETE FROM vt_session WHERE active_membership_id IN (
           SELECT id FROM membership WHERE organization_id = $1
              AND (id = $2 OR vt_identity_id = $3
                   OR (vt_identity_id = $4 AND organization_id = $5)
                   OR (vt_identity_id = $6 AND organization_id = $5)))`,
        [org, M_LEGADO, IDENTIDAD_INVITADA, RODRIGO_VT_IDENTITY, ORG_UNACH, CARLA_VT_IDENTITY],
      ).catch(() => undefined);
      await enOrganizacion(
        migrador,
        org,
        `DELETE FROM membership WHERE organization_id = $1
            AND (id = $2 OR vt_identity_id = $3
                 OR (vt_identity_id = $4 AND organization_id = $5)
                 OR (vt_identity_id = $6 AND organization_id = $5)
                 OR (vt_identity_id = $6 AND organization_id = $7))`,
        [
          org,
          M_LEGADO,
          IDENTIDAD_INVITADA,
          RODRIGO_VT_IDENTITY,
          ORG_UNACH,
          CARLA_VT_IDENTITY,
          ORG_AGRICOLA_LAS_VEGAS,
        ],
      ).catch(() => undefined);
    }
    await migrador
      .query(`DELETE FROM membership_pendiente WHERE lower(email) = $1 OR email LIKE $2`, [
        CORREO_INVITADA,
        "%333-http@ejemplo.cl",
      ])
      .catch(() => undefined);
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 2 });
    await limpiar();

    // María administra la plataforma mientras dure el archivo (bloque C). Desde
    // #342 (L-196) el bloque C ENTERO depende de esto, no sólo C8: dar, cambiar,
    // invitar, sustituir, revocar y reactivar por `/admin/memberships` ya no son
    // de la gestora de la organización sino de quien administra la plataforma.
    // Sin esta línea cada caso respondería 403 antes de llegar a la regla de #333.
    reponerPlataforma = await aislarPlatformAdmin(migrador, [MARIA_VT_IDENTITY]);

    await plantarMembresiaAnterior(M_LEGADO, RODRIGO_VT_IDENTITY, ORG_UNACH, "representante_empresarial");

    await migrador.query(
      `INSERT INTO person (id, full_name) VALUES ($1, 'Persona invitada 333') ON CONFLICT (id) DO NOTHING`,
      [PERSONA_INVITADA],
    );
    await migrador.query(
      `INSERT INTO vt_identity (id, person_id) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`,
      [IDENTIDAD_INVITADA, PERSONA_INVITADA],
    );

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_EMPRESA, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_LEGADO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_UNACH,
      membershipId: M_LEGADO,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_GESTORA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_REGIONAL, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
      role: "gestor_regional",
    });
    // Rodrigo, todavía sin contexto elegido: lo activa una prueba del bloque B.
    await svc.registerFixture(SID_PARA_ACTIVAR, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
    });
  });

  afterAll(async () => {
    try {
      for (const id of necesidadesCreadas) {
        await enOrganizacion(migrador, ORG_AGRICOLA_LAS_VEGAS, `DELETE FROM field_origin WHERE subject_id = $1`, [id]).catch(() => undefined);
        await enOrganizacion(migrador, ORG_AGRICOLA_LAS_VEGAS, `DELETE FROM need WHERE id = $1`, [id]).catch(() => undefined);
      }
      await limpiar();
      await migrador.query(`DELETE FROM vt_identity WHERE id = $1`, [IDENTIDAD_INVITADA]).catch(() => undefined);
      await migrador.query(`DELETE FROM person WHERE id = $1`, [PERSONA_INVITADA]).catch(() => undefined);
    } finally {
      await reponerPlataforma?.();
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  // ─────────────────────────────────────────────────────────────── A · crear
  describe("A · crear una necesidad", () => {
    it("A1 · un representante empresarial en una EMPRESA la crea (201)", async () => {
      const res = await pedir("/needs", SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({ title: `${RUN} de la empresa`, description: "texto de origen" }),
      });
      expect(res.status).toBe(201);
      const necesidad = (await res.json()) as { id: string; status: string };
      necesidadesCreadas.push(necesidad.id);
      expect(necesidad.status).toBe("draft");
    });

    it("A2 · el MISMO rol en una UNIVERSIDAD recibe 403 con qué pasó y qué hacer, y no queda ninguna fila", async () => {
      const antes = await enOrganizacion<{ n: number }>(
        migrador,
        ORG_UNACH,
        `SELECT count(*)::int AS n FROM need WHERE organization_id = $1`,
        [ORG_UNACH],
      );

      const res = await pedir("/needs", SID_LEGADO, {
        method: "POST",
        body: JSON.stringify({ title: `${RUN} de la universidad`, description: "no debe existir" }),
      });
      expect(res.status, "con el rol que antes bastaba, en una universidad").toBe(403);
      const cuerpo = (await res.json()) as Sobre;
      validarContraContrato("post", "/needs", 403, cuerpo);
      expect(cuerpo.error?.code).toBe("VT_AUTH_FORBIDDEN");
      expect(cuerpo.error?.message).toMatch(/las registra una empresa/i);
      expect(cuerpo.error?.message, "dice qué hacer").toMatch(/cambia a ese contexto|pídeselo/i);
      esParaUnaPersona(cuerpo.error?.message);

      const despues = await enOrganizacion<{ n: number }>(
        migrador,
        ORG_UNACH,
        `SELECT count(*)::int AS n FROM need WHERE organization_id = $1`,
        [ORG_UNACH],
      );
      expect(despues.rows[0]!.n, "la universidad no ganó ninguna necesidad").toBe(antes.rows[0]!.n);
    });

    it("A3 · lo que mande el cliente no cambia el tipo de su organización (ADR-026)", async () => {
      const res = await pedir("/needs", SID_LEGADO, {
        method: "POST",
        headers: { "x-organization-kind": "empresa", "x-vt-organization-kind": "empresa" },
        body: JSON.stringify({
          title: `${RUN} con tipo declarado por el cliente`,
          description: "no debe existir",
          organizationKind: "empresa",
          kind: "empresa",
          organizationId: ORG_AGRICOLA_LAS_VEGAS,
        }),
      });
      expect(res.status).toBe(403);
      expect(((await res.json()) as Sobre).error?.code).toBe("VT_AUTH_FORBIDDEN");
    });

    it("A4 · SEGUNDA BARRERA: el servicio, sin pasar por el guard, lo rechaza la base y sale como 403", async () => {
      // El contexto que tendría la petición de A2 si el guard no existiera.
      const ctx: RequestContext = {
        requestId: `${RUN}-a4`,
        correlationId: `${RUN}-a4`,
        identityId: RODRIGO_VT_IDENTITY,
        membershipId: M_LEGADO,
        organizationId: ORG_UNACH,
        role: "representante_empresarial",
        scope: [],
      };
      const intento = enTransaccion((tx) =>
        needService.crearNecesidad(tx, ctx, { title: `${RUN} sin guard`, description: "no debe existir" }),
      );
      await expect(intento).rejects.toBeInstanceOf(DomainError);
      await expect(intento).rejects.toMatchObject({ code: "VT_AUTH_FORBIDDEN" });
      const error = (await intento.catch((e: unknown) => e)) as DomainError;
      expect(error.message).toMatch(/las registra una empresa/i);
      esParaUnaPersona(error.message);

      const filas = await enOrganizacion<{ n: number }>(
        migrador,
        ORG_UNACH,
        `SELECT count(*)::int AS n FROM need WHERE organization_id = $1 AND title LIKE $2`,
        [ORG_UNACH, `${RUN}%`],
      );
      expect(filas.rows[0]!.n, "ninguna necesidad de esta corrida en la universidad").toBe(0);
    });

    it("A5 · una gestora institucional en su universidad sigue recibiendo el 403 de siempre", async () => {
      const res = await pedir("/needs", SID_GESTORA, {
        method: "POST",
        body: JSON.stringify({ title: `${RUN} de la gestora`, description: "no debe existir" }),
      });
      expect(res.status).toBe(403);
      expect(((await res.json()) as Sobre).error?.message).toMatch(/corresponde a la industria/i);
    });
  });

  // ─────────────────────────────────────────────── B · sesión y contextos
  describe("B · el API informa el tipo de la organización", () => {
    it("B1 · GET /session lo trae en el contexto activo, y cumple el contrato", async () => {
      for (const [sid, tipo] of [
        [SID_EMPRESA, "empresa"],
        [SID_LEGADO, "universidad"],
        [SID_REGIONAL, "operador"],
      ] as const) {
        const res = await pedir("/session", sid);
        expect(res.status).toBe(200);
        const sesion = (await res.json()) as { activeContext: { organizationKind?: string } | null };
        validarContraContrato("get", "/session", 200, sesion);
        expect(sesion.activeContext?.organizationKind).toBe(tipo);
      }
    });

    it("B2 · GET /contexts lo trae en CADA opción, igual que en la base", async () => {
      const res = await pedir("/contexts", SID_LEGADO);
      expect(res.status).toBe(200);
      const opciones = (await res.json()) as Array<{
        organizationId: string;
        organizationKind?: string;
        role: string;
      }>;
      validarContraContrato("get", "/contexts", 200, opciones);
      expect(opciones.length, "Rodrigo tiene dos contextos: su empresa y la universidad").toBe(2);

      const enBase = await migrador.query<{ id: string; kind: string }>(
        `SELECT id, kind FROM organization WHERE id = ANY($1::uuid[])`,
        [opciones.map((o) => o.organizationId)],
      );
      const tipoDe = new Map(enBase.rows.map((f) => [f.id, f.kind]));
      for (const opcion of opciones) {
        expect(opcion.organizationKind, `tipo de ${opcion.organizationId}`).toBe(
          tipoDe.get(opcion.organizationId),
        );
      }
      expect(opciones.map((o) => o.organizationKind).sort()).toEqual(["empresa", "universidad"]);
    });

    it("B3 · activar un contexto responde con el tipo de ESE contexto", async () => {
      const res = await pedir("/contexts/actions/activate", SID_PARA_ACTIVAR, {
        method: "POST",
        body: JSON.stringify({ membershipId: MEMBERSHIP_RODRIGO_AGRICOLA }),
      });
      expect(res.status).toBe(200);
      const sesion = (await res.json()) as { activeContext: { organizationKind?: string; organizationId: string } };
      validarContraContrato("post", "/contexts/actions/activate", 200, sesion);
      expect(sesion.activeContext.organizationId).toBe(ORG_AGRICOLA_LAS_VEGAS);
      expect(sesion.activeContext.organizationKind).toBe("empresa");
    });
  });

  // ─────────────────────────────── C · dar, invitar, cambiar, reactivar, traspasar
  describe("C · una membresía sólo se da con el rol del tipo de su organización", () => {
    it("C1 · alta en una universidad con rol empresarial: 400, con el campo y la frase, y sin fila", async () => {
      const res = await pedir("/admin/memberships", SID_GESTORA, {
        method: "POST",
        body: JSON.stringify({ vtIdentityId: CARLA_VT_IDENTITY, role: "representante_empresarial" }),
      });
      expect(res.status).toBe(400);
      const cuerpo = (await res.json()) as Sobre;
      validarContraContrato("post", "/admin/memberships", 400, cuerpo);
      expect(cuerpo.error?.code).toBe("VT_VALIDATION_FAILED");
      expect(cuerpo.error?.details?.[0]?.field).toBe("role");
      expect(cuerpo.error?.message).toMatch(/una universidad/);
      expect(cuerpo.error?.message).toMatch(/Gestor institucional/);
      esParaUnaPersona(cuerpo.error?.message);
      expect(await membresias(ORG_UNACH, CARLA_VT_IDENTITY)).toEqual([]);
    });

    it("C2 · en una secretaría técnica el rol es gestor regional: los otros dos, 400", async () => {
      for (const role of ["gestor_institucional", "representante_empresarial"]) {
        const res = await pedir("/admin/memberships", SID_REGIONAL, {
          method: "POST",
          body: JSON.stringify({ vtIdentityId: CARLA_VT_IDENTITY, role }),
        });
        expect(res.status, role).toBe(400);
        expect(((await res.json()) as Sobre).error?.message).toMatch(/Gestor regional/);
      }
      expect(await membresias(ORG_ST_NUBLE, CARLA_VT_IDENTITY)).toEqual([]);
    });

    it("C3 · con el rol que corresponde, el alta pasa (201) y cambiarle el rol a otro, no (400)", async () => {
      const alta = await pedir("/admin/memberships", SID_GESTORA, {
        method: "POST",
        body: JSON.stringify({ vtIdentityId: CARLA_VT_IDENTITY, role: "gestor_institucional" }),
      });
      expect(alta.status).toBe(201);
      const creada = (await alta.json()) as { membershipId: string; role: string };
      expect(creada.role).toBe("gestor_institucional");

      const cambio = await pedir(`/admin/memberships/${creada.membershipId}/role`, SID_GESTORA, {
        method: "PATCH",
        body: JSON.stringify({ role: "representante_empresarial" }),
      });
      expect(cambio.status).toBe(400);
      const cuerpo = (await cambio.json()) as Sobre;
      validarContraContrato("patch", "/admin/memberships/{id}/role", 400, cuerpo);
      expect(cuerpo.error?.details?.[0]?.field).toBe("role");
      esParaUnaPersona(cuerpo.error?.message);
      expect(await membresias(ORG_UNACH, CARLA_VT_IDENTITY)).toEqual([
        { id: creada.membershipId, role: "gestor_institucional", status: "active" },
      ]);
    });

    it("C3b · poner en regla a quien YA tiene el rol que corresponde: 409 «revoca la que sobra», no 500", async () => {
      // Carla tiene desde C3 su membresía de gestora institucional en la UnACh.
      // Se le planta además una anterior a la regla (representante empresarial):
      // es el caso de María en el corpus (…011 y …016). Cambiarle el rol a ésta
      // choca con la clave única (persona, organización, rol).
      await plantarMembresiaAnterior(M_LEGADO_DE_CARLA, CARLA_VT_IDENTITY, ORG_UNACH, "representante_empresarial");
      const res = await pedir(`/admin/memberships/${M_LEGADO_DE_CARLA}/role`, SID_GESTORA, {
        method: "PATCH",
        body: JSON.stringify({ role: "gestor_institucional" }),
      });
      expect(res.status).toBe(409);
      const cuerpo = (await res.json()) as Sobre;
      validarContraContrato("patch", "/admin/memberships/{id}/role", 409, cuerpo);
      expect(cuerpo.error?.code).toBe("VT_CONFLICT");
      expect(cuerpo.error?.message).toMatch(/revoca la que sobra/);
      esParaUnaPersona(cuerpo.error?.message);
      // No cambió nada: siguen las dos, cada una con su rol.
      expect((await membresias(ORG_UNACH, CARLA_VT_IDENTITY)).map((m) => m.role).sort()).toEqual([
        "gestor_institucional",
        "representante_empresarial",
      ]);
      // Y la salida que el mensaje indica funciona: la que sobra se revoca.
      const revocar = await pedir(`/admin/memberships/${M_LEGADO_DE_CARLA}/actions/revoke`, SID_GESTORA, { method: "POST" });
      expect(revocar.status).toBe(200);
    });

    it("C4 · invitar por correo con un rol que no corresponde: 400 y ninguna invitación", async () => {
      const correo = `fuera-de-regla-333-http@ejemplo.cl`;
      const res = await pedir("/admin/memberships/invitations", SID_GESTORA, {
        method: "POST",
        body: JSON.stringify({ email: correo, role: "gestor_regional" }),
      });
      expect(res.status).toBe(400);
      const cuerpo = (await res.json()) as Sobre;
      validarContraContrato("post", "/admin/memberships/invitations", 400, cuerpo);
      expect(cuerpo.error?.details?.[0]?.field).toBe("role");
      const vivas = await migrador.query(`SELECT 1 FROM membership_pendiente WHERE lower(email) = $1`, [correo]);
      expect(vivas.rowCount).toBe(0);

      const buena = await pedir("/admin/memberships/invitations", SID_GESTORA, {
        method: "POST",
        body: JSON.stringify({ email: `en-regla-333-http@ejemplo.cl`, role: "gestor_institucional" }),
      });
      expect(buena.status, "con el rol de una universidad, la invitación entra").toBe(201);
    });

    it("C5 · la membresía ANTERIOR a la regla no se traspasa: 409, y el sucesor no hereda el rol", async () => {
      const res = await pedir(`/admin/memberships/${M_LEGADO}/actions/replace`, SID_GESTORA, {
        method: "POST",
        body: JSON.stringify({ successorIdentityId: CARLA_VT_IDENTITY, reason: "traspaso de prueba 333" }),
      });
      expect(res.status).toBe(409);
      const cuerpo = (await res.json()) as Sobre;
      validarContraContrato("post", "/admin/memberships/{id}/actions/replace", 409, cuerpo);
      expect(cuerpo.error?.message).toMatch(/no se puede traspasar/);
      expect(cuerpo.error?.message, "dice con qué rol dar de alta").toMatch(/Gestor institucional/);
      esParaUnaPersona(cuerpo.error?.message);

      // Carla no gana una membresía de representante empresarial por el traspaso:
      // la única que tiene con ese rol es la que se le plantó y revocó en C3b.
      const deCarla = await membresias(ORG_UNACH, CARLA_VT_IDENTITY);
      expect(deCarla.filter((m) => m.role === "representante_empresarial")).toEqual([
        { id: M_LEGADO_DE_CARLA, role: "representante_empresarial", status: "revoked" },
      ]);
      const legado = (await membresias(ORG_UNACH, RODRIGO_VT_IDENTITY)).find((m) => m.id === M_LEGADO);
      expect(legado?.status, "el saliente sigue como estaba").toBe("active");
    });

    it("C6 · sí se puede REVOCAR; lo que no se puede es reactivarla (409) ni volver a darla (400)", async () => {
      const revocar = await pedir(`/admin/memberships/${M_LEGADO}/actions/revoke`, SID_GESTORA, { method: "POST" });
      expect(revocar.status, "una membresía que no encaja tiene que poder retirarse").toBe(200);

      const reactivar = await pedir(`/admin/memberships/${M_LEGADO}/actions/reactivate`, SID_GESTORA, { method: "POST" });
      expect(reactivar.status).toBe(409);
      const cuerpo = (await reactivar.json()) as Sobre;
      validarContraContrato("post", "/admin/memberships/{id}/actions/reactivate", 409, cuerpo);
      expect(cuerpo.error?.message).toMatch(/no se puede reactivar/);
      expect(cuerpo.error?.message).toMatch(/Gestor institucional/);
      esParaUnaPersona(cuerpo.error?.message);

      // La otra puerta a la misma fila: el alta, que reactiva una revocada del mismo rol.
      const alta = await pedir("/admin/memberships", SID_GESTORA, {
        method: "POST",
        body: JSON.stringify({ vtIdentityId: RODRIGO_VT_IDENTITY, role: "representante_empresarial" }),
      });
      expect(alta.status).toBe(400);

      const legado = (await membresias(ORG_UNACH, RODRIGO_VT_IDENTITY)).find((m) => m.id === M_LEGADO);
      expect(legado, "la fila sigue existiendo: no se borra").toBeDefined();
      expect(legado?.status).toBe("revoked");
      expect(legado?.role, "y no se corrige sola").toBe("representante_empresarial");
    });

    it("C7 · con la membresía revocada, su sesión ya no da ese contexto", async () => {
      const res = await pedir("/session", SID_LEGADO);
      expect(res.status).toBe(200);
      expect(((await res.json()) as { activeContext: unknown }).activeContext).toBeNull();
    });

    it("C8 · plataforma: asignar a una universidad con rol empresarial es 400; a la empresa, 200", async () => {
      const mal = await pedir(`/admin/persons/${PERSONA_INVITADA}/actions/assign-organization`, SID_GESTORA, {
        method: "POST",
        body: JSON.stringify({ organizationId: ORG_UNACH, role: "representante_empresarial" }),
      });
      expect(mal.status).toBe(400);
      const cuerpo = (await mal.json()) as Sobre;
      validarContraContrato("post", "/admin/persons/{id}/actions/assign-organization", 400, cuerpo);
      expect(cuerpo.error?.details?.[0]?.field).toBe("role");
      esParaUnaPersona(cuerpo.error?.message);
      expect(await membresias(ORG_UNACH, IDENTIDAD_INVITADA)).toEqual([]);

      const bien = await pedir(`/admin/persons/${PERSONA_INVITADA}/actions/assign-organization`, SID_GESTORA, {
        method: "POST",
        body: JSON.stringify({ organizationId: ORG_AGRICOLA_LAS_VEGAS, role: "representante_empresarial" }),
      });
      expect(bien.status).toBe(200);
      expect(((await bien.json()) as { resultado: string }).resultado).toBe("creada");
    });

    it("C9 · SEGUNDA BARRERA: una escritura que no preguntó la rechaza la base, y sale como 409 y no como 500", async () => {
      const ctx: RequestContext = {
        requestId: `${RUN}-c9`,
        correlationId: `${RUN}-c9`,
        identityId: MARIA_VT_IDENTITY,
        membershipId: MEMBERSHIP_MARIA_UNACH,
        organizationId: ORG_UNACH,
        role: "gestor_institucional",
        scope: [],
      };
      // El INSERT de `POST /admin/memberships`, sin el `exigirRolDelTipo` de delante.
      const intento = conLaReglaDeLaBase(() =>
        withTx((tx) =>
          withTenantContext(tx, ctx, (t) =>
            insertActiveMembership(t, ORG_UNACH, IDENTIDAD_INVITADA, "representante_empresarial"),
          ),
        ),
      );
      await expect(intento).rejects.toMatchObject({ code: "VT_CONFLICT" });
      const error = (await intento.catch((e: unknown) => e)) as DomainError;
      expect(error).toBeInstanceOf(DomainError);
      esParaUnaPersona(error.message);
      expect(await membresias(ORG_UNACH, IDENTIDAD_INVITADA)).toEqual([]);
    });
  });

  // ───────────────────────────────────────────────────── D · el ingreso
  describe("D · el ingreso y una invitación anterior a la regla", () => {
    it("D1 · concede la que encaja, se salta la que no, no la consume y deja constancia", async () => {
      // Dos invitaciones vivas del mismo correo. La primera no pasó por el API:
      // es una fila anterior a la regla (hoy el alta por correo la rechaza, C4).
      await migrador.query(
        `INSERT INTO membership_pendiente (id, organization_id, email, role, invitada_por) VALUES
           ($1, $2, $5, 'representante_empresarial', $6),
           ($3, $4, $5, 'gestor_institucional', $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          INVITACION_FUERA_DE_REGLA,
          ORG_UNACH,
          INVITACION_VALIDA,
          ORG_UBB,
          CORREO_INVITADA,
          MARIA_VT_IDENTITY,
          CARLA_VT_IDENTITY,
        ],
      );

      const concedidas = await concederMembresiasPendientes(IDENTIDAD_INVITADA, CORREO_INVITADA, true);
      expect(concedidas.map((c) => ({ organizationId: c.organizationId, role: c.role }))).toEqual([
        { organizationId: ORG_UBB, role: "gestor_institucional" },
      ]);

      // La que no encaja: ni membresía ni consumida. Sigue a la vista de quien invitó.
      expect(await membresias(ORG_UNACH, IDENTIDAD_INVITADA)).toEqual([]);
      const pendiente = await migrador.query<{ concedida_a: string | null }>(
        `SELECT concedida_a FROM membership_pendiente WHERE id = $1`,
        [INVITACION_FUERA_DE_REGLA],
      );
      expect(pendiente.rows[0]?.concedida_a).toBeNull();

      const saltadas = await invitacionesVivasDe(CORREO_INVITADA, true, { soloFueraDeRegla: true });
      expect(saltadas).toEqual([
        { invitacionId: INVITACION_FUERA_DE_REGLA, organizationId: ORG_UNACH, role: "representante_empresarial" },
      ]);

      const cuantasHabia = async () =>
        (
          await enOrganizacion<{ n: number }>(
            migrador,
            ORG_UNACH,
            `SELECT count(*)::int AS n FROM audit_event
              WHERE organization_id = $1 AND event_type = 'MembershipInvitationNotApplied'
                AND subject_id = $2`,
            [ORG_UNACH, INVITACION_FUERA_DE_REGLA],
          )
        ).rows[0]!.n;
      const antes = await cuantasHabia();

      const cuantas = await registrarInvitacionesFueraDeRegla(IDENTIDAD_INVITADA, CORREO_INVITADA, true);
      // UNA vez por invitación: la primera llamada anota (salvo que ya constara de
      // una corrida anterior sobre la misma base; la bitácora no se borra).
      expect(cuantas).toBe(antes === 0 ? 1 : 0);
      expect(await cuantasHabia()).toBe(1);
      // Los ingresos siguientes no dejan otra fila ni vuelven a avisar.
      for (let ingreso = 0; ingreso < 3; ingreso += 1) {
        expect(await registrarInvitacionesFueraDeRegla(IDENTIDAD_INVITADA, CORREO_INVITADA, true)).toBe(0);
      }
      expect(await cuantasHabia(), "una sola constancia por invitación, entre cuantos ingresos haya").toBe(1);

      const constancia = await enOrganizacion<{ detail: Record<string, unknown> }>(
        migrador,
        ORG_UNACH,
        `SELECT detail FROM audit_event
          WHERE organization_id = $1 AND event_type = 'MembershipInvitationNotApplied'
            AND subject_id = $2
          ORDER BY occurred_at DESC LIMIT 1`,
        [ORG_UNACH, INVITACION_FUERA_DE_REGLA],
      );
      expect(constancia.rows[0]?.detail).toMatchObject({
        organizationId: ORG_UNACH,
        role: "representante_empresarial",
        code: CODIGO_ROL_NO_CORRESPONDE_AL_TIPO,
      });
      // La bitácora no lleva el correo (data/privacidad.md §2).
      expect(JSON.stringify(constancia.rows[0]?.detail)).not.toContain(CORREO_INVITADA);
    });
  });

  // ───────────────────────────── F · el tipo de una organización no cambia
  describe("F · el tipo de una organización no cambia con membresías sin revocar o con necesidades", () => {
    const tipoDe = async (id: string) =>
      (await migrador.query<{ kind: string }>(`SELECT kind FROM organization WHERE id = $1`, [id])).rows[0]!.kind;
    const cambiarTipo = (id: string, kind: string) =>
      pedir(`/admin/organizations/${id}`, SID_GESTORA, { method: "PATCH", body: JSON.stringify({ kind }) });

    it("F1 · pasar a EMPRESA una universidad con miembros: 409 con qué hacer, y el tipo no cambia", async () => {
      // Era la forma de rodear la regla: con la UnACh convertida en empresa, su
      // membresía antigua de representante empresarial volvía a registrar.
      const res = await cambiarTipo(ORG_UNACH, "empresa");
      expect(res.status).toBe(409);
      const cuerpo = (await res.json()) as Sobre;
      validarContraContrato("patch", "/admin/organizations/{id}", 409, cuerpo);
      expect(cuerpo.error?.code).toBe("VT_CONFLICT");
      expect(cuerpo.error?.message).toMatch(/No se cambió el tipo/);
      // Con la CUENTA: es lo que distingue la pregunta del API —que sabe cuántas
      // hay— del rechazo de la base traducido, que no lo sabe (F5). Sin esto,
      // quitar la pregunta del controlador dejaría esta prueba en verde.
      expect(cuerpo.error?.message).toMatch(/tiene \d+ membresías? sin revocar/);
      esParaUnaPersona(cuerpo.error?.message);
      expect(await tipoDe(ORG_UNACH)).toBe("universidad");
    });

    it("F2 · y al revés: una empresa con miembros y necesidades no pasa a universidad", async () => {
      const res = await cambiarTipo(ORG_AGRICOLA_LAS_VEGAS, "universidad");
      expect(res.status).toBe(409);
      expect(((await res.json()) as Sobre).error?.message).toMatch(/necesidad/);
      expect(await tipoDe(ORG_AGRICOLA_LAS_VEGAS)).toBe("empresa");
    });

    it("F3 · mandar el MISMO tipo, o editar el resto de la ficha, sigue pasando", async () => {
      expect((await cambiarTipo(ORG_UNACH, "universidad")).status).toBe(200);
      const res = await pedir(`/admin/organizations/${ORG_UNACH}`, SID_GESTORA, {
        method: "PATCH",
        body: JSON.stringify({ abbreviation: "UnACh" }),
      });
      expect(res.status).toBe(200);
    });

    it("F4 · una organización sin miembros ni necesidades sí se puede corregir de tipo", async () => {
      const alta = await pedir("/admin/organizations", SID_GESTORA, {
        method: "POST",
        body: JSON.stringify({ legalName: `Organización ${RUN} mal tipada`, kind: "universidad" }),
      });
      expect(alta.status).toBe(201);
      const { organizationId } = (await alta.json()) as { organizationId: string };
      try {
        const res = await cambiarTipo(organizationId, "empresa");
        expect(res.status).toBe(200);
        expect(await tipoDe(organizationId)).toBe("empresa");
      } finally {
        await enOrganizacion(migrador, organizationId, `DELETE FROM audit_event WHERE organization_id = $1`, [organizationId]).catch(() => undefined);
        await migrador.query(`DELETE FROM organization WHERE id = $1`, [organizationId]).catch(() => undefined);
      }
    });

    it("F5 · SEGUNDA BARRERA: el UPDATE del repositorio, sin la pregunta y SIN inquilino, lo rechaza la base (409, no 500)", async () => {
      // El camino real de `PATCH /admin/organizations/:id` es `withTx` sin
      // inquilino y, desde #388, con el alcance de plataforma. `membership` y
      // `need` llevan RLS forzada: un disparador que contara sin fijar el
      // inquilino vería 0 filas y dejaría pasar el cambio.
      const intento = conLaReglaDeLaBase(() =>
        withTx((tx) => withPlatformContext(tx, MARIA_VT_IDENTITY, (t) => updateOrganization(t, ORG_UNACH, { kind: "empresa" }))),
      );
      await expect(intento).rejects.toMatchObject({ code: "VT_CONFLICT" });
      const error = (await intento.catch((e: unknown) => e)) as DomainError;
      expect(error).toBeInstanceOf(DomainError);
      expect(error.message).toMatch(/No se cambió el tipo/);
      esParaUnaPersona(error.message);
      expect(await tipoDe(ORG_UNACH)).toBe("universidad");
    });

    it("F6 · #388: sin el alcance de plataforma, el mismo UPDATE lo rechaza la base, y el API lo dice como 403 con qué hacer", async () => {
      // Lo que cerraba el hueco A2: el rol de la aplicación, sin plataforma, no
      // escribe el tipo, la región ni el nombre legal de ninguna organización.
      for (const ficha of [{ kind: "empresa" }, { region: "Ñuble" }, { legalName: `Otro nombre ${RUN}` }] as const) {
        const crudo = await withTx((tx) => updateOrganization(tx, ORG_UNACH, ficha)).catch((e: unknown) => e);
        expect(crudo, JSON.stringify(ficha)).toMatchObject({ code: "42501", constraint: "organization_autoridad_solo_plataforma" });
        const traducido = await conLaReglaDeLaBase(() => withTx((tx) => updateOrganization(tx, ORG_UNACH, ficha))).catch((e: unknown) => e);
        expect(traducido).toBeInstanceOf(DomainError);
        expect(traducido, JSON.stringify(ficha)).toMatchObject({ code: "VT_AUTH_FORBIDDEN" });
        expect((traducido as DomainError).message).toMatch(/sólo los cambia la administración de la plataforma/);
        esParaUnaPersona((traducido as DomainError).message);
      }
      expect(await tipoDe(ORG_UNACH)).toBe("universidad");
    });

    it("F7 · #388: PATCH /admin/organizations/:id con la región: 200 para la administración (con plataforma) y 403 para quien no lo es", async () => {
      const alta = await pedir("/admin/organizations", SID_GESTORA, {
        method: "POST",
        body: JSON.stringify({ legalName: `Organización ${RUN} sin región`, kind: "empresa" }),
      });
      expect(alta.status).toBe(201);
      const { organizationId } = (await alta.json()) as { organizationId: string };
      const regionDe = async () =>
        (await migrador.query<{ region: string | null }>(`SELECT region FROM organization WHERE id = $1`, [organizationId])).rows[0]!.region;
      try {
        const ajena = await pedir(`/admin/organizations/${organizationId}`, SID_EMPRESA, {
          method: "PATCH",
          body: JSON.stringify({ region: "Ñuble" }),
        });
        expect(ajena.status).toBe(403);
        expect(await regionDe()).toBeNull();
        const res = await pedir(`/admin/organizations/${organizationId}`, SID_GESTORA, {
          method: "PATCH",
          body: JSON.stringify({ region: "Ñuble" }),
        });
        expect(res.status).toBe(200);
        expect(await regionDe()).toBe("Ñuble");
      } finally {
        await enOrganizacion(migrador, organizationId, `DELETE FROM audit_event WHERE organization_id = $1`, [organizationId]).catch(() => undefined);
        await migrador.query(`DELETE FROM organization WHERE id = $1`, [organizationId]).catch(() => undefined);
      }
    });
  });

  // ──────────────────────────────────────── G · los fixtures no dejan nada apagado
  describe("G · las filas anteriores a la regla se plantan sin dejar la barrera apagada", () => {
    it("G1 · después de plantar, los disparadores de la 0085 siguen encendidos", async () => {
      expect(await disparadoresDeLaReglaEncendidos(migrador)).toBe(true);
    });
  });

  // ──────────────────────────────────────── E · una sola tabla, dos sitios
  describe("E · la regla del código es la de la base", () => {
    it("E1 · vt_rol_que_corresponde_al_tipo y ROL_POR_TIPO_DE_ORGANIZACION dicen lo mismo, tipo por tipo", async () => {
      const tipos = [...TIPOS_DE_ORGANIZACION, "fundacion", ""];
      for (const tipo of tipos) {
        const enBase = await migrador.query<{ rol: string | null }>(
          `SELECT vt_rol_que_corresponde_al_tipo($1) AS rol`,
          [tipo],
        );
        expect(enBase.rows[0]!.rol, `tipo «${tipo}»`).toBe(rolQueCorrespondeAlTipo(tipo));
      }
      // Y la tabla cubre exactamente el CHECK de organization.kind.
      const check = await migrador.query<{ def: string }>(
        `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
          WHERE conrelid = 'public.organization'::regclass AND conname = 'organization_kind_check'`,
      );
      const delCheck = [...check.rows[0]!.def.matchAll(/'([a-z]+)'::text/g)].map((m) => m[1]).sort();
      expect(delCheck).toEqual(Object.keys(ROL_POR_TIPO_DE_ORGANIZACION).sort());
    });
  });
});
