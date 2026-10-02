/**
 * B-04 — la aplicación recuerda dónde estabas trabajando.
 *
 * «Al reabrir la aplicación, recuperar el último contexto usado» (WF-02). El
 * contrato lo declara desde el merge del 08-09-2026 como
 * `Session.lastOrganizationId`, y la API no lo devolvía: una propiedad descrita
 * y jamás emitida. No estaba en el `required` del esquema, así que su ausencia
 * no ponía roja ninguna puerta — por eso llevaba días sin verse.
 *
 * LO QUE ESTA PRUEBA MIDE, Y POR QUÉ SON DOS COSAS
 *
 * 1. Que activar un contexto lo recuerda.
 * 2. Que el recuerdo SOBREVIVE A OTRA SESIÓN de la misma identidad.
 *
 * La segunda es la que importa y la que separa esta implementación de la de
 * `origin/main`. Allí el dato se guardaba dentro de la fila de sesión; aquí vive
 * en `membership.last_organization_id` (migración 0048), colgado de la
 * IDENTIDAD. La diferencia se nota porque en esta rama el cambio de contexto
 * ROTA el sid —`rotarYFijar`, defensa contra fijación de sesión—: si el recuerdo
 * viviera en la sesión, se perdería en el mismo acto de crearlo.
 *
 * Se ponen rojas sin el cambio: la primera porque `lastOrganizationId` llega
 * `undefined`, la segunda porque llega `null`.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  ORG_UNACH,
  ORG_ST_NUBLE,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_PRIMERA = "b0400000-0000-4000-8000-00000000b001";
const SID_SEGUNDA = "b0400000-0000-4000-8000-00000000b002";
const SID_TERCERA = "b0400000-0000-4000-8000-00000000b003";

interface Sesion {
  identityId: string;
  lastOrganizationId: string | null;
  activeContext: { organizationId: string } | null;
}

describe("B-04 · la aplicación recuerda el último contexto usado", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  const sesion = async (sid: string): Promise<Sesion> => {
    const r = await fetch(`${baseUrl}/api/v1/session`, { headers: { cookie: `vt_sid=${sid}` } });
    expect(r.status, "la sesión de prueba no está viva").toBe(200);
    return (await r.json()) as Sesion;
  };

  const activar = (sid: string, membershipId: string) =>
    fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: JSON.stringify({ membershipId }),
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);

    // La memoria es del corpus compartido, así que se parte de cero A PROPÓSITO:
    // si otra suite dejó una organización recordada, la primera comprobación
    // pasaría sin que este código hubiera hecho nada.
    // En TODAS sus organizaciones: desde 0073 (#254) membership se escribe sólo
    // con el tenant de cada una, y con el de UnACh la de …002 quedaba recordada.
    await olvidarContextos();

    // Dos sesiones SIN contexto: la segunda hace de «reabrir la aplicación».
    // Sin `organizationId` ni `membershipId`, que van juntos o no van:
    // `vt_session_contexto_coherente` (migración 0004) lo impone.
    const svc = app.get(SessionService);
    for (const sid of [SID_PRIMERA, SID_SEGUNDA, SID_TERCERA]) {
      await svc.registerFixture(sid, {
        identityId: MARIA_VT_IDENTITY,
        displayName: "María Fuentes",
      });
    }
  });

  const olvidarContextos = () =>
    migrador.enCadaOrganizacionDe(
      "vt_identity_id = $1",
      [MARIA_VT_IDENTITY],
      `UPDATE membership SET last_organization_id = NULL, last_used_at = NULL
        WHERE vt_identity_id = $1 AND organization_id = vt_current_org()`,
    );

  afterAll(async () => {
    await olvidarContextos();
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("sin haber activado nada nunca, no recuerda ninguna organización", async () => {
    const s = await sesion(SID_PRIMERA);
    expect(s.activeContext, "la sesión de partida no debía traer contexto").toBeNull();
    expect(
      s.lastOrganizationId,
      "recuerda una organización que esta identidad no activó en esta prueba",
    ).toBeNull();
  });

  it("activar un contexto lo recuerda, y la respuesta ya lo dice", async () => {
    const r = await activar(SID_PRIMERA, MEMBERSHIP_MARIA_UNACH);
    expect(r.status, "no se pudo activar el contexto de UnACh").toBe(200);

    const filas = await migrador.query<{ last_organization_id: string | null }>(
      `SELECT last_organization_id FROM membership WHERE id = $1`,
      [MEMBERSHIP_MARIA_UNACH],
    );
    expect(
      filas.rows[0]?.last_organization_id,
      "la organización no quedó escrita en membership: la mitad servidor de B-04 no corrió",
    ).toBe(ORG_UNACH);
  });

  it("y OTRA sesión de la misma identidad lo recupera: sobrevive a la rotación del sid", async () => {
    // `SID_SEGUNDA` se acuñó antes de activar nada y nunca activó un contexto.
    // Si el recuerdo viviera en la fila de sesión —como en origin/main—, aquí
    // llegaría null.
    const s = await sesion(SID_SEGUNDA);
    expect(s.activeContext, "esta sesión no debía tener contexto propio").toBeNull();
    expect(
      s.lastOrganizationId,
      "el recuerdo no cruzó de una sesión a otra: está guardado en el sitio equivocado",
    ).toBe(ORG_UNACH);
  });

  it("cambiar de contexto mueve el recuerdo, no lo acumula", async () => {
    /*
     * Se activa con `SID_SEGUNDA` y NO con `SID_PRIMERA`, y el motivo merece
     * quedar escrito: activar un contexto ROTA el sid —`rotarYFijar`, defensa
     * contra fijación de sesión—, así que el identificador con el que se activó
     * queda revocado en el acto. Reusarlo devuelve 401, no 200. Se descubrió
     * aquí: la primera versión de esta prueba lo reusaba y fallaba con
     * «expected 401 to be 200».
     *
     * Es también un aviso para cualquier cliente: hay que seguir la cookie que
     * devuelve la activación, no conservar la anterior.
     */
    const r = await activar(SID_SEGUNDA, MEMBERSHIP_MARIA_ST_NUBLE);
    expect(r.status, "no se pudo cambiar a Secretaría Técnica Ñuble").toBe(200);

    // Y se LEE con una tercera sesión, por el mismo motivo: la segunda acaba de
    // rotar y su sid ya no vale.
    const s = await sesion(SID_TERCERA);
    expect(
      s.lastOrganizationId,
      "sigue recordando la organización anterior tras cambiar de contexto",
    ).toBe(ORG_ST_NUBLE);

    // Y la de UnACh dejó de ser la última: se comprueba por el lado que debe
    // fallar, no sólo por el que debe pasar.
    // Con la identidad (0075, #263): el máximo es sobre TODAS sus membresías;
    // con el inquilino de la UnACh sólo vería las de la UnACh y el cero no
    // mediría nada.
    const cuantas = await migrador.comoIdentidad<{ n: string }>(
      MARIA_VT_IDENTITY,
      `SELECT count(*)::text AS n FROM membership
        WHERE vt_identity_id = $1 AND last_organization_id = $2
          AND last_used_at = (SELECT max(last_used_at) FROM membership WHERE vt_identity_id = $1)`,
      [MARIA_VT_IDENTITY, ORG_UNACH],
    );
    expect(
      Number(cuantas.rows[0]!.n),
      "UnACh sigue siendo la más reciente después de haber cambiado a Ñuble",
    ).toBe(0);
  });
});
