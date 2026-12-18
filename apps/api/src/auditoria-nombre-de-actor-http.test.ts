/**
 * El historial sirve el NOMBRE de quien actuó sólo a quien administra — #287
 * (H-71-01). RATIFICADO POR EL PROPIETARIO el 06-10-2026, tras la decisión
 * interina del 02-10-2026.
 *
 * ─────────────────────────────────────────────────────────── QUÉ SE CIERRA
 *
 * `GET /audit/{tipo}/{id}` devolvía `actorDisplayName` —`person.full_name`, un
 * dato personal (CL-2, `data/privacidad.md` §1)— a CUALQUIERA con `audit.view`,
 * que es cualquier rol con contexto, mientras el contrato decía de `AuditEvent`
 * que el nombre estaba retirado del cable (CB2-7). Uno de los dos mentía.
 *
 * La interina: el nombre lo recibe quien administra la organización (los
 * mismos roles que administran sus membresías, y por tanto ya ven quién es
 * quién) o la plataforma. Para el resto el evento dice QUÉ CLASE de actor fue
 * —persona, asistente o sistema— y con qué rol, sin nombre.
 *
 * ──────────────────────────────────────────── QUÉ SE MIDE, POR LOS DOS LADOS
 *
 *   · el MISMO evento, leído por dos sesiones de la misma organización: una lo
 *     ve con nombre y la otra no. Si las dos lo vieran igual no se mediría el
 *     control sino el dato;
 *   · «sin nombre» es sin la CLAVE, no con `null`: un `null` no distingue «no
 *     te lo digo» de «no hubo persona»;
 *   · y quien no ve el nombre sigue viendo la bitácora: tipo de actor y rol.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { migradorConTenant } from "./pruebas/migrador-con-tenant";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { verNombreDelActor } from "./guards/policy.guard";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UNACH,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";

/** María, gestora institucional de UnACh: administra la organización. */
const SID_GESTORA = "28700000-0000-4000-8000-000000000001";
/** María, en su otra membresía de UnACh: representante empresarial. No administra. */
const SID_REPRESENTANTE = "28700000-0000-4000-8000-000000000002";
/** Rodrigo, representante empresarial de la Agrícola: su único rol allí. */
const SID_RODRIGO = "28700000-0000-4000-8000-000000000003";

interface Evento {
  eventType: string;
  actorKind: string;
  actorRole: string | null;
  actorDisplayName?: string | null;
  performedByAi: boolean;
  occurredAt: string;
}

describe("#287 · el nombre del actor en el historial, sólo para quien administra (ratificado)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migradorPlano: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;
  const migradorUnach = migradorConTenant(ORG_UNACH);
  const migradorAgricola = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS);
  let needUnach: string;
  let needAgricola: string;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { "content-type": "application/json", cookie: `vt_sid=${sid}` },
    });

  const historial = async (id: string, sid: string): Promise<Evento[]> => {
    const r = await pedir(`/audit/need/${id}`, sid);
    expect(r.status, `historial de ${id}`).toBe(200);
    return (await r.json()) as Evento[];
  };

  const crearNecesidad = async (sid: string): Promise<string> => {
    const r = await pedir("/needs", sid, {
      method: "POST",
      body: JSON.stringify({ communeCut: "16301", sectorCode: "salud", title: `Historial 287 ${Date.now().toString(36)}` }),
    });
    expect(r.status, "la necesidad de la prueba se crea").toBe(201);
    return ((await r.json()) as { id: string }).id;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migradorPlano = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    // Nadie administra la plataforma mientras corre: si María o Rodrigo lo
    // hicieran en la base de quien lanza la suite, «sin nombre» saldría rojo
    // por un motivo que no es el control.
    restaurarAdmins = await aislarPlatformAdmin(migradorPlano, []);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_GESTORA, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_REPRESENTANTE, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
    });
    await svc.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });

    // La de la empresa nace con su evento de creación, firmado por quien la crea.
    needAgricola = await crearNecesidad(SID_RODRIGO);

    // #333 (0085): la de la UnACh ya no se puede CREAR por HTTP —una universidad
    // no registra necesidades, tampoco con la membresía de representante
    // empresarial que María tiene ahí—. Se planta como una necesidad ANTERIOR a
    // la regla (pruebas/anterior-a-la-regla.ts) y su evento lo deja el camino
    // real que sí sigue abierto: la gestora la edita, y eso queda firmado por ella.
    needUnach = (
      await migradorUnach.anteriorALaRegla<{ id: string }>(
        ORG_UNACH,
        `INSERT INTO need (organization_id, created_by, title) VALUES ($1, $2, $3) RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY, `Historial 287 ${Date.now().toString(36)} de la UnACh`],
      )
    ).rows[0]!.id;
    const edicion = await pedir(`/needs/${needUnach}`, SID_GESTORA, {
      method: "PATCH",
      body: JSON.stringify({ description: "Editada por la gestora para dejar su evento." }),
    });
    expect(edicion.status, "la gestora edita la necesidad de su universidad").toBe(200);
  });

  afterAll(async () => {
    try {
      if (needUnach) await migradorUnach.query(`DELETE FROM need WHERE id = $1`, [needUnach]);
      if (needAgricola) await migradorAgricola.query(`DELETE FROM need WHERE id = $1`, [needAgricola]);
    } finally {
      await restaurarAdmins?.();
      await migradorUnach.end();
      await migradorAgricola.end();
      await migradorPlano.end();
      await app.close();
      await closePool();
    }
  });

  it("quien administra la organización ve el nombre de quien actuó", async () => {
    const eventos = await historial(needUnach, SID_GESTORA);

    expect(eventos.length).toBeGreaterThan(0);
    expect(eventos[0]!.actorDisplayName).toBe("María Fuentes");
    expect(eventos[0]!.actorKind).toBe("persona");
  });

  it("el MISMO evento, para quien no administra: sin nombre, y sin la clave", async () => {
    const eventos = await historial(needUnach, SID_REPRESENTANTE);

    expect(eventos.length).toBeGreaterThan(0);
    for (const e of eventos) {
      expect(Object.keys(e), "ni la clave: un null no dice «no te lo digo»").not.toContain("actorDisplayName");
      expect(JSON.stringify(e), "el nombre no sale por ningún otro campo").not.toMatch(/María|Fuentes/);
    }
    // La bitácora sigue diciendo qué pasó y qué clase de actor fue.
    expect(eventos[0]!.eventType).toBeTruthy();
    expect(eventos[0]!.actorKind).toBe("persona");
  });

  it("sin nombre, la bitácora dice el ROL de quien actuó", async () => {
    const eventos = await historial(needAgricola, SID_RODRIGO);

    expect(eventos.length).toBeGreaterThan(0);
    expect(Object.keys(eventos[0]!)).not.toContain("actorDisplayName");
    expect(eventos[0]!.actorKind).toBe("persona");
    expect(eventos[0]!.actorRole).toBe("representante_empresarial");
    expect(JSON.stringify(eventos)).not.toMatch(/Rodrigo|Pérez/);
  });

  it("si la persona tiene DOS roles en la organización, no se adivina con cuál actuó", async () => {
    // María es gestora institucional Y representante empresarial de UnACh, y el
    // evento guarda la identidad, no la membresía. Elegir uno sería inventarlo.
    const eventos = await historial(needUnach, SID_REPRESENTANTE);
    expect(eventos[0]!.actorRole).toBeNull();
  });

  /*
   * La autoridad de plataforma es OTRO eje que el rol (LEARN-003). La misma
   * sesión de Rodrigo —representante empresarial, que arriba no veía nombres—
   * los ve en cuanto administra la plataforma, y deja de verlos al dejar de
   * hacerlo. El modo «actuar como» no sirve para medirlo: una sesión con
   * organización y sin membresía la rechaza `vt_session_contexto_coherente`.
   */
  it("quien administra la plataforma también ve el nombre, sea cual sea su rol", async () => {
    await migradorPlano.query(`INSERT INTO platform_admin (vt_identity_id) VALUES ($1)`, [
      RODRIGO_VT_IDENTITY,
    ]);
    try {
      const eventos = await historial(needAgricola, SID_RODRIGO);
      expect(eventos.length).toBeGreaterThan(0);
      expect(eventos[0]!.actorDisplayName).toBe("Rodrigo Pérez");
      expect(eventos[0]!.actorRole).toBe("representante_empresarial");
    } finally {
      await migradorPlano.query(`DELETE FROM platform_admin WHERE vt_identity_id = $1`, [
        RODRIGO_VT_IDENTITY,
      ]);
    }
    const despues = await historial(needAgricola, SID_RODRIGO);
    expect(Object.keys(despues[0]!), "sin la autoridad, vuelve a no verse").not.toContain("actorDisplayName");
  });

  it("la regla, sin HTTP: administra la organización o la plataforma; nada más", () => {
    const base = {
      requestId: "r",
      correlationId: "c",
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      scope: [],
    };
    const con = (role: string, extra: Record<string, unknown> = {}) =>
      verNombreDelActor({ ...base, membershipId: "m", role, ...extra });

    expect(con("gestor_institucional")).toBe(true);
    expect(con("gestor_regional")).toBe(true);
    expect(con("representante_empresarial")).toBe(false);
    // Un rol fuera del catálogo no administra nada.
    expect(con("")).toBe(false);
    expect(con("admin")).toBe(false);
    // Un rol que administra, pero sin membresía activa, tampoco.
    expect(verNombreDelActor({ ...base, membershipId: "", role: "gestor_institucional" })).toBe(false);
    // La plataforma, con o sin membresía en la organización que observa.
    expect(con("", { platformAdmin: true })).toBe(true);
    expect(con("representante_empresarial", { platformAdmin: true })).toBe(true);
  });
});
