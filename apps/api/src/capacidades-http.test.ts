/**
 * M02 de punta a punta, con PostgreSQL real y las DOS políticas RLS activas.
 *
 * Es la primera familia de rutas cuyo GET cruza el tenant a propósito, así que
 * lo que aquí se mide no es «RLS aísla» sino «RLS deja pasar exactamente lo que
 * debe y nada más». Las pruebas unitarias del servicio comprueban el recorte de
 * datos personales con un `tx` falso; éstas lo comprueban con la base de verdad,
 * que es donde el JOIN a `person` —tabla SIN RLS— podría delatar un nombre.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Client } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_CARLA_UBB,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
  ORG_UNACH,
  ORG_UBB,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { afirmarSinResiduos, borrarBitacoraDeActores } from "./pruebas/sin-residuos";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_UNACH = "5f000000-0000-4000-8000-00000000c001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000c002";
const SID_SIN_CONTEXTO = "5f000000-0000-4000-8000-00000000c003";
const SID_UBB = "5f000000-0000-4000-8000-00000000c004";
const SID_ST_NUBLE = "5f000000-0000-4000-8000-00000000c005";
const SID_UNACH_REP = "5f000000-0000-4000-8000-00000000c006";
const SID_UNACH_REVISOR = "5f000000-0000-4000-8000-00000000c007";
const DIEGO_VT_IDENTITY = "00000000-0000-4000-8000-000000000034";
const DIEGO_PERSON = "00000000-0000-4000-8000-000000000024";
// El 017 lo ocupa la membresía de Carla en la territorial de Chillán (seed).
const MEMBERSHIP_DIEGO_UNACH = "00000000-0000-4000-8000-0000000000d4";
// Una TERCERA gestora de la misma universidad: ni registra ni edita las
// capacidades de estas pruebas. Sin ella, «quien editó por última vez tampoco
// valida» se cumpliría con un servicio que no deja validar a nadie.
const SID_UNACH_TERCERA = "5f000000-0000-4000-8000-00000000c00a";
const ELENA_VT_IDENTITY = "00000000-0000-4000-8000-000000000035";
const ELENA_PERSON = "00000000-0000-4000-8000-000000000025";
const MEMBERSHIP_ELENA_UNACH = "00000000-0000-4000-8000-00000000001a";

const ORG_CORFO_ESTADO = "00000000-0000-4000-8000-000000000061";
const GESTOR_NO_UNIV_IDENTITY = "00000000-0000-4000-8000-000000000038";
const GESTOR_NO_UNIV_PERSON = "00000000-0000-4000-8000-000000000028";
const MEMBERSHIP_AGRICOLA_GESTOR = "00000000-0000-4000-8000-000000000018";
const MEMBERSHIP_ESTADO_GESTOR = "00000000-0000-4000-8000-000000000019";
const CAP_AGRICOLA_PREVIA = "70000000-0000-4000-8000-000000000001";
const CAP_ESTADO_PREVIA = "70000000-0000-4000-8000-000000000002";
const SID_AGRICOLA_GESTOR = "5f000000-0000-4000-8000-00000000c008";
const SID_ESTADO_GESTOR = "5f000000-0000-4000-8000-00000000c009";

interface Capacidad {
  id: string;
  title: string;
  personName: string | null;
  personId?: string;
  ownedByMe: boolean;
  visibility: string;
  validationStatus: string;
  organizationName: string;
  puedeValidar?: boolean;
  motivoNoPuedeValidar?: string | null;
  puedeRetirarDictamen?: boolean;
  motivoNoPuedeRetirarDictamen?: string | null;
  createdBy?: string;
}

describe("M02: capacidades por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  // Con el tenant puesto: `capability` declara FORCE ROW LEVEL SECURITY
  // (ADR-043), asi que ni siquiera vt_migrator, su dueno, ve una fila sin
  // `vt.organization_id`. El tenant por defecto es UNACH, que es de quien
  // son las capacidades que este archivo lee de vuelta desde la base.
  let migrador: MigradorConTenant;
  const creadas: string[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const crear = async (sid: string, cuerpo: Record<string, unknown>) => {
    const res = await pedir("/capabilities", sid, {
      method: "POST",
      body: JSON.stringify(cuerpo),
    });
    if (res.status === 201) creadas.push(((await res.clone().json()) as { id: string }).id);
    return res;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
    await svc.registerFixture(SID_UBB, {
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
    });
    await svc.registerFixture(SID_ST_NUBLE, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
    });
    await svc.registerFixture(SID_UNACH_REP, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
    });
    await svc.registerFixture(SID_SIN_CONTEXTO, { identityId: MARIA_VT_IDENTITY });

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
    await migrador.comoOrg(ORG_UNACH, `
      INSERT INTO person (id, full_name)
      VALUES ('${DIEGO_PERSON}', 'Diego Validador')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO vt_identity (id, person_id)
      VALUES ('${DIEGO_VT_IDENTITY}', '${DIEGO_PERSON}')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
      VALUES ('${MEMBERSHIP_DIEGO_UNACH}', '${DIEGO_VT_IDENTITY}', '${ORG_UNACH}', 'gestor_institucional', 'active')
      ON CONFLICT (id) DO NOTHING;
    `);
    await svc.registerFixture(SID_UNACH_REVISOR, {
      identityId: DIEGO_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_DIEGO_UNACH,
    });

    await migrador.comoOrg(ORG_UNACH, `
      INSERT INTO person (id, full_name)
      VALUES ('${ELENA_PERSON}', 'Elena Tercera')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO vt_identity (id, person_id)
      VALUES ('${ELENA_VT_IDENTITY}', '${ELENA_PERSON}')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
      VALUES ('${MEMBERSHIP_ELENA_UNACH}', '${ELENA_VT_IDENTITY}', '${ORG_UNACH}', 'gestor_institucional', 'active')
      ON CONFLICT (id) DO NOTHING;
    `);
    await svc.registerFixture(SID_UNACH_TERCERA, {
      identityId: ELENA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_ELENA_UNACH,
    });

    // A4: Sembrar organización 'estado' e identidad para gestor no universitario
    await migrador.sinTenant(`
      INSERT INTO organization (id, legal_name, kind, comuna_cut)
      VALUES ('${ORG_CORFO_ESTADO}', 'CORFO Ñuble', 'estado', '16101')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO person (id, full_name)
      VALUES ('${GESTOR_NO_UNIV_PERSON}', 'Gestor No Universitario')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO vt_identity (id, person_id)
      VALUES ('${GESTOR_NO_UNIV_IDENTITY}', '${GESTOR_NO_UNIV_PERSON}')
      ON CONFLICT (id) DO NOTHING;
    `);

    // A4: Sembrar membresías 'gestor_institucional' en empresa y estado con anteriorALaRegla
    await migrador.anteriorALaRegla(
      ORG_AGRICOLA_LAS_VEGAS,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ('${MEMBERSHIP_AGRICOLA_GESTOR}', '${GESTOR_NO_UNIV_IDENTITY}', '${ORG_AGRICOLA_LAS_VEGAS}', 'gestor_institucional', 'active')
       ON CONFLICT (id) DO NOTHING;`,
    );
    await migrador.anteriorALaRegla(
      ORG_CORFO_ESTADO,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ('${MEMBERSHIP_ESTADO_GESTOR}', '${GESTOR_NO_UNIV_IDENTITY}', '${ORG_CORFO_ESTADO}', 'gestor_institucional', 'active')
       ON CONFLICT (id) DO NOTHING;`,
    );

    // A4: Sembrar capacidades preexistentes en cada organización
    await migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `INSERT INTO capability (id, organization_id, subject_type, title, description, visibility, validation_status, created_by)
       VALUES ('${CAP_AGRICOLA_PREVIA}', '${ORG_AGRICOLA_LAS_VEGAS}', 'organizacion', 'Capacidad Agrícola Previa', 'Descripción original', 'institucional', 'declarada', '${GESTOR_NO_UNIV_IDENTITY}')
       ON CONFLICT (id) DO NOTHING;`,
    );
    await migrador.comoOrg(
      ORG_CORFO_ESTADO,
      `INSERT INTO capability (id, organization_id, subject_type, title, description, visibility, validation_status, created_by)
       VALUES ('${CAP_ESTADO_PREVIA}', '${ORG_CORFO_ESTADO}', 'organizacion', 'Capacidad Estado Previa', 'Descripción original', 'institucional', 'declarada', '${GESTOR_NO_UNIV_IDENTITY}')
       ON CONFLICT (id) DO NOTHING;`,
    );

    await svc.registerFixture(SID_AGRICOLA_GESTOR, {
      identityId: GESTOR_NO_UNIV_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_AGRICOLA_GESTOR,
    });
    await svc.registerFixture(SID_ESTADO_GESTOR, {
      identityId: GESTOR_NO_UNIV_IDENTITY,
      organizationId: ORG_CORFO_ESTADO,
      membershipId: MEMBERSHIP_ESTADO_GESTOR,
    });
  });

  afterAll(async () => {
    if (creadas.length > 0) {
      // Se crean capacidades de las organizaciones y el DELETE solo alcanza
      // las de la activa: sin este bucle la limpieza dejaria a medias las ajenas.
      for (const org of [ORG_UNACH, ORG_UBB, ORG_AGRICOLA_LAS_VEGAS, ORG_CORFO_ESTADO]) {
        await migrador.comoOrg(org, `DELETE FROM capability WHERE id = ANY($1::uuid[])`, [
          creadas,
        ]);
      }
    }
    /*
     * El gestor no universitario y su organización «estado» (A4). Sin `.catch`
     * (#404): hasta el 19-10 cada borrado lo llevaba y se tragaba el error de
     * la membresía —«violates foreign key constraint
     * vt_session_active_membership_id_fkey»: la sesión fixture apunta a ella—,
     * y con él caían la identidad, la persona y la organización, que quedaban
     * tras cada corrida y tumbaban VT-SEC-SDLC-001. El orden es el de las
     * claves foráneas, de la hoja a la raíz: capacidades → sesiones → membresías
     * → bitácora (con el inquilino de cada organización) → identidad → persona → organización.
     */
    await migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, `DELETE FROM capability WHERE id = '${CAP_AGRICOLA_PREVIA}'`);
    await migrador.comoOrg(ORG_CORFO_ESTADO, `DELETE FROM capability WHERE id = '${CAP_ESTADO_PREVIA}'`);
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = '${GESTOR_NO_UNIV_IDENTITY}'`);
    await migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, `DELETE FROM membership WHERE id = '${MEMBERSHIP_AGRICOLA_GESTOR}'`);
    await migrador.comoOrg(ORG_CORFO_ESTADO, `DELETE FROM membership WHERE id = '${MEMBERSHIP_ESTADO_GESTOR}'`);
    // `audit_event` lleva RLS forzada: sin inquilino, el DELETE por actor borraba 0 filas.
    await borrarBitacoraDeActores(migrador, [GESTOR_NO_UNIV_IDENTITY]);
    await migrador.sinTenant(`
      DELETE FROM vt_identity WHERE id = '${GESTOR_NO_UNIV_IDENTITY}';
      DELETE FROM person WHERE id = '${GESTOR_NO_UNIV_PERSON}';
      DELETE FROM organization WHERE id = '${ORG_CORFO_ESTADO}';
    `);
    await migrador.comoOrg(ORG_UNACH, `
      DELETE FROM vt_session WHERE vt_identity_id = '${DIEGO_VT_IDENTITY}';
      DELETE FROM audit_event WHERE actor_identity = '${DIEGO_VT_IDENTITY}';
      DELETE FROM membership WHERE id = '${MEMBERSHIP_DIEGO_UNACH}';
      DELETE FROM vt_identity WHERE id = '${DIEGO_VT_IDENTITY}';
      DELETE FROM person WHERE id = '${DIEGO_PERSON}';
    `);
    await migrador.comoOrg(ORG_UNACH, `
      DELETE FROM vt_session WHERE vt_identity_id = '${ELENA_VT_IDENTITY}';
      DELETE FROM audit_event WHERE actor_identity = '${ELENA_VT_IDENTITY}';
      DELETE FROM membership WHERE id = '${MEMBERSHIP_ELENA_UNACH}';
      DELETE FROM vt_identity WHERE id = '${ELENA_VT_IDENTITY}';
      DELETE FROM person WHERE id = '${ELENA_PERSON}';
    `);
    await afirmarSinResiduos(migrador, "capacidades-http", {
      personas: [GESTOR_NO_UNIV_PERSON, DIEGO_PERSON, ELENA_PERSON],
      identidades: [GESTOR_NO_UNIV_IDENTITY, DIEGO_VT_IDENTITY, ELENA_VT_IDENTITY],
      organizaciones: [ORG_CORFO_ESTADO],
    });
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("una capacidad nace declarada e institucional (RF-001, RF-005, RF-007)", async () => {
    const res = await crear(SID_UNACH, {
      subjectType: "organizacion",
      title: "Laboratorio de agroindustria",
    });
    expect(res.status).toBe(201);
    const c = (await res.json()) as Capacidad;
    expect(c.validationStatus, "no se estrena validada").toBe("declarada");
    expect(c.visibility, "ni compartida sin que alguien lo decida").toBe("institucional");
    expect(c.organizationName).toBeTruthy();
  });

  it("lo institucional de otra organización NO se ve; lo de ecosistema SÍ", async () => {
    const ajenaReservada = (await (
      await crear(SID_UBB, { subjectType: "organizacion", title: "Costos internos" })
    ).json()) as Capacidad;

    const ajenaCompartida = (await (
      await crear(SID_UBB, { subjectType: "organizacion", title: "Packing con frío" })
    ).json()) as Capacidad;
    await pedir(`/capabilities/${ajenaCompartida.id}/visibility`, SID_UBB, {
      method: "PATCH",
      body: JSON.stringify({ visibility: "ecosistema" }),
    });

    const vistas = (await (await pedir("/capabilities", SID_UNACH)).json()) as Capacidad[];
    const ids = vistas.map((c) => c.id);
    expect(ids, "compartida con el ecosistema").toContain(ajenaCompartida.id);
    expect(ids, "reservada a su institución").not.toContain(ajenaReservada.id);

    // Y por id directo tampoco: si no, el listado sería la única puerta.
    expect((await pedir(`/capabilities/${ajenaReservada.id}`, SID_UNACH)).status).toBe(404);
    expect((await pedir(`/capabilities/${ajenaCompartida.id}`, SID_UNACH)).status).toBe(200);
  });

  it("RF-006: el nombre de una persona no cruza la organización", async () => {
    // Con PostgreSQL de verdad: `person` NO está bajo RLS, así que el JOIN trae
    // el nombre y quien tiene que recortarlo es el servicio. Un uuid inventado
    // no serviría —daría 400 por clave foránea—: la persona es real.
    const persona = (
      await migrador.sinTenant(
        `SELECT p.id FROM person p
           JOIN vt_identity vi ON vi.person_id = p.id
          WHERE vi.id = $1`,
        [CARLA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    expect(persona?.id, "hace falta una persona real para que el test valga").toBeTruthy();

    const suya = (await (
      await crear(SID_UBB, {
        subjectType: "persona",
        subjectPersonId: persona.id,
        title: "Manejo de cadena de frío",
      })
    ).json()) as Capacidad;
    await pedir(`/capabilities/${suya.id}/visibility`, SID_UBB, {
      method: "PATCH",
      body: JSON.stringify({ visibility: "ecosistema" }),
    });

    // Desde fuera: la capacidad sí, la persona no.
    const desdeFuera = (await (
      await pedir(`/capabilities/${suya.id}`, SID_UNACH)
    ).json()) as Capacidad;
    expect(desdeFuera.title).toBe("Manejo de cadena de frío");
    expect(desdeFuera.ownedByMe).toBe(false);
    expect(desdeFuera.personName, "el nombre es CL-2").toBeNull();
    expect(desdeFuera.personId, "y el uuid es reidentificable").toBeUndefined();
    expect(JSON.stringify(desdeFuera)).not.toMatch(/Carla/i);

    // Desde dentro sí, o el requisito se cumpliría no mostrando nombres nunca.
    const desdeDentro = (await (
      await pedir(`/capabilities/${suya.id}`, SID_UBB)
    ).json()) as Capacidad;
    expect(desdeDentro.ownedByMe).toBe(true);
    expect(desdeDentro.personName).toBeTruthy();

    // Y por el LISTADO, que es la única puerta que usa la pantalla: el detalle
    // por id no lo llama nadie desde el navegador, así que comprobar sólo ahí
    // dejaría sin cubrir el camino real.
    const listaFuera = (await (
      await pedir("/capabilities", SID_UNACH)
    ).json()) as Capacidad[];
    const enLaLista = listaFuera.find((c) => c.id === suya.id)!;
    expect(enLaLista, "la compartida tiene que estar en la lista").toBeTruthy();
    expect(enLaLista.personName).toBeNull();
    expect(enLaLista.personId).toBeUndefined();
    expect(JSON.stringify(listaFuera)).not.toMatch(/Carla/i);

    const listaDentro = (await (
      await pedir("/capabilities", SID_UBB)
    ).json()) as Capacidad[];
    expect(listaDentro.find((c) => c.id === suya.id)!.personName).toBeTruthy();
  });

  it("no se valida ni se comparte una capacidad ajena, aunque se vea (RF-005)", async () => {
    const ajena = (await (
      await crear(SID_UBB, { subjectType: "organizacion", title: "Suya y compartida" })
    ).json()) as Capacidad;
    await pedir(`/capabilities/${ajena.id}/visibility`, SID_UBB, {
      method: "PATCH",
      body: JSON.stringify({ visibility: "ecosistema" }),
    });
    expect((await pedir(`/capabilities/${ajena.id}`, SID_UNACH)).status, "se ve").toBe(200);

    // Se ve y no se toca. Sin la comprobación del servicio, el UPDATE afectaría
    // cero filas y la aplicación respondería éxito sobre nada.
    expect(
      (
        await pedir(`/capabilities/${ajena.id}/validation`, SID_UNACH, {
          method: "PATCH",
          body: JSON.stringify({ status: "validada" }),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await pedir(`/capabilities/${ajena.id}/visibility`, SID_UNACH, {
          method: "PATCH",
          body: JSON.stringify({ visibility: "institucional" }),
        })
      ).status,
    ).toBe(404);

    // Y sigue compartida: el intento no la cambió a medias.
    const despues = (await (
      await pedir(`/capabilities/${ajena.id}`, SID_UBB)
    ).json()) as Capacidad;
    expect(despues.visibility).toBe("ecosistema");
  });

  it("validar sella quién y cuándo, y exige segregación de funciones (RF-005, #344)", async () => {
    const mia = (await (
      await crear(SID_UNACH, { subjectType: "organizacion", title: "Para validar" })
    ).json()) as Capacidad;

    // Quien la registró no puede validarla ella misma (segregación de funciones)
    const resAuto = await pedir(`/capabilities/${mia.id}/validation`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ status: "validada" }),
    });
    expect(resAuto.status).toBe(403);
    const errAuto = (await resAuto.json()) as { error: { code: string; message: string } };
    expect(errAuto.error.code).toBe("VT_AUTH_FORBIDDEN");
    // Qué pasó y qué hacer, en palabras de quien lo lee: no la jerga del control.
    expect(errAuto.error.message).toMatch(/registraste tú/i);
    expect(errAuto.error.message).toMatch(/otra persona gestora/i);

    // Otro gestor institucional de la misma universidad sí puede validarla
    const res = await pedir(`/capabilities/${mia.id}/validation`, SID_UNACH_REVISOR, {
      method: "PATCH",
      body: JSON.stringify({ status: "validada" }),
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Capacidad).validationStatus).toBe("validada");

    const fila = (
      await migrador.query(
        `SELECT validated_at, validated_by FROM capability WHERE id = $1`,
        [mia.id],
      )
    ).rows[0] as { validated_at: Date | null; validated_by: string | null };
    expect(fila.validated_at, "el CHECK lo exige, pero se comprueba igual").toBeTruthy();
    expect(fila.validated_by).toBe(DIEGO_VT_IDENTITY);
  });

  it("«regional» se rechaza diciendo por qué, no con un 400 mudo (RF-007)", async () => {
    const mia = (await (
      await crear(SID_UNACH, { subjectType: "organizacion", title: "Para regional" })
    ).json()) as Capacidad;

    const res = await pedir(`/capabilities/${mia.id}/visibility`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ visibility: "regional" }),
    });
    expect(res.status).toBe(400);
    const cuerpo = (await res.json()) as { error: { message: string } };
    expect(cuerpo.error.message, "quien lo lee tiene que entender que no es su errata").toMatch(
      /regi[oó]n/i,
    );
  });

  it("un filtro con valor inexistente es 400, no una lista vacía (RF-003)", async () => {
    const res = await pedir("/capabilities?validationStatus=casi", SID_UNACH);
    expect(res.status).toBe(400);
  });

  it("el texto de búsqueda no se interpola (RF-003)", async () => {
    // Aquí RLS ya no acota al tenant, así que una interpolación no la repara
    // nadie. Si el texto llegara al SQL, esto tumbaría la tabla.
    const res = await pedir(
      `/capabilities?q=${encodeURIComponent("'; DROP TABLE capability; --")}`,
      SID_UNACH,
    );
    expect(res.status).toBe(200);
    expect((await res.json()) as unknown[]).toEqual([]);

    const viva = await migrador.sinTenant(`SELECT to_regclass('public.capability') AS t`);
    expect(viva.rows[0].t, "la tabla sigue ahí").toBe("capability");
  });

  it("el texto de la caja es texto, no un patrón (RF-003)", async () => {
    // Medido el 05-09-2026: `?q=%` devolvía la tabla entera, porque `%` es el
    // comodín de ILIKE y llegaba sin escapar. Quien busque «100%» no está
    // pidiendo «todo».
    await crear(SID_UNACH, { subjectType: "organizacion", title: "Rendimiento del 100% en secado" });

    const comodin = await pedir("/capabilities?q=%25", SID_UNACH);
    expect(comodin.status).toBe(200);
    const conPorcentaje = (await comodin.json()) as Capacidad[];
    // Un `%` busca un `%`: sólo salen las que lo llevan escrito.
    expect(conPorcentaje.length, "algo tiene que salir, o no probaría nada").toBeGreaterThan(0);
    expect(
      conPorcentaje.every((c) => `${c.title} ${c.description ?? ""}`.includes("%")),
      `el comodín listó filas sin «%»: ${conPorcentaje.map((c) => c.title).join(" | ")}`,
    ).toBe(true);

    // El lado que debe pasar, o esto se cumpliría no encontrando nunca nada.
    const literal = await pedir(`/capabilities?q=${encodeURIComponent("100% en secado")}`, SID_UNACH);
    const halladas = (await literal.json()) as Capacidad[];
    expect(halladas.map((c) => c.title)).toContain("Rendimiento del 100% en secado");
  });

  it("«sólo las mías» deja fuera lo compartido por otros (RF-003)", async () => {
    const ajena = (await (
      await crear(SID_UBB, { subjectType: "organizacion", title: "Compartida para el filtro" })
    ).json()) as Capacidad;
    await pedir(`/capabilities/${ajena.id}/visibility`, SID_UBB, {
      method: "PATCH",
      body: JSON.stringify({ visibility: "ecosistema" }),
    });

    // Sin el filtro está —es el motivo de existir del módulo—…
    const todas = (await (await pedir("/capabilities", SID_UNACH)).json()) as Capacidad[];
    expect(todas.map((c) => c.id)).toContain(ajena.id);
    // …y con el filtro no está ninguna que no sea de la casa.
    const mias = (await (await pedir("/capabilities?onlyMine=true", SID_UNACH)).json()) as Capacidad[];
    expect(mias.map((c) => c.id)).not.toContain(ajena.id);
    expect(mias.every((c) => c.ownedByMe), "ninguna ajena se cuela").toBe(true);
    expect(mias.length, "y no es que devuelva la lista vacía").toBeGreaterThan(0);
  });

  it("sin contexto activo el guard deniega antes de tocar dominio", async () => {
    const res = await pedir("/capabilities", SID_SIN_CONTEXTO);
    expect(res.status).toBe(403);
  });

  it("un id malformado responde como uno ajeno: 404 y sin texto del driver", async () => {
    // Medido el 05-09-2026: los tres daban 500 VT_INTERNAL_ERROR con «invalid
    // input syntax for type uuid» en el log. Dos problemas en uno: la forma del
    // id cambiaba la respuesta —así se distingue lo que existe de lo que no,
    // contra B3 §33— y el 500 le dice al cliente «vuelve luego» sobre algo que
    // no va a mejorar nunca.
    const rutas: [string, RequestInit][] = [
      ["/capabilities/no-es-uuid", {}],
      [
        "/capabilities/no-es-uuid/validation",
        { method: "PATCH", body: JSON.stringify({ status: "validada" }) },
      ],
      [
        "/capabilities/no-es-uuid/visibility",
        { method: "PATCH", body: JSON.stringify({ visibility: "ecosistema" }) },
      ],
    ];
    for (const [ruta, init] of rutas) {
      const res = await pedir(ruta, SID_UNACH, init);
      const cuerpo = await res.text();
      expect(res.status, ruta).toBe(404);
      expect(cuerpo, ruta).not.toMatch(/invalid input syntax|22P02/i);
    }
  });

  it("un taxonomyId que no es uuid es 400, no 500 (RF-003)", async () => {
    const res = await pedir("/capabilities?taxonomyId=no-es-uuid", SID_UNACH);
    expect(res.status).toBe(400);
    expect(await res.text()).not.toMatch(/invalid input syntax|22P02/i);
  });

  it("clasificar con una categoría inexistente es 400, no 500 (RF-002)", async () => {
    // El FK reventaba con «violates foreign key constraint
    // capability_taxonomy_id_fkey»: un 500 y, en el log, el nombre de la
    // restricción.
    const res = await crear(SID_UNACH, {
      subjectType: "organizacion",
      title: "Con categoría fantasma",
      taxonomyId: "11111111-1111-4111-8111-111111111111",
    });
    expect(res.status).toBe(400);
    expect(await res.text()).not.toMatch(/foreign key|fkey/i);
  });

  it("RF-006, lado de escritura: la persona tiene que ser de la organización activa", async () => {
    // El recorte de lectura mira `capability.organization_id`. Sin esta
    // comprobación, la escritura lo esquiva entero: basta apuntar a la persona
    // de OTRA organización para que la fila sea propia —`ownedByMe: true`— y el
    // nombre, que es CL-2, salga en la respuesta. Medido el 05-09-2026: 201 con
    // "personName":"Rodrigo Pérez" y su uuid.
    const ajena = (
      await migrador.sinTenant(
        `SELECT p.id FROM person p
           JOIN vt_identity vi ON vi.person_id = p.id
          WHERE vi.id = $1`,
        [RODRIGO_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    const propia = (
      await migrador.sinTenant(
        `SELECT p.id FROM person p
           JOIN vt_identity vi ON vi.person_id = p.id
          WHERE vi.id = $1`,
        [MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    expect(ajena?.id && propia?.id, "el test necesita las dos personas").toBeTruthy();

    // El lado que debe fallar.
    const res = await crear(SID_UNACH, {
      subjectType: "persona",
      subjectPersonId: ajena.id,
      title: "Persona que no es de aquí",
    });
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json()), "ni de rebote").not.toMatch(/Rodrigo/i);

    // Una persona que no existe responde IGUAL: la forma del error no puede
    // decir si el uuid corresponde a alguien.
    const fantasma = await crear(SID_UNACH, {
      subjectType: "persona",
      subjectPersonId: "22222222-2222-4222-8222-222222222222",
      title: "Persona inexistente",
    });
    expect(fantasma.status).toBe(400);

    // Y el lado que debe pasar, o la regla se cumpliría prohibiéndolo todo.
    const buena = await crear(SID_UNACH, {
      subjectType: "persona",
      subjectPersonId: propia.id,
      title: "Persona de la casa",
    });
    expect(buena.status).toBe(201);
    expect(((await buena.json()) as Capacidad).personName).toBeTruthy();
  });

  it("el listado de capacidades dice CUANTAS hay, no solo las que caben", async () => {
    /*
     * Este endpoint IGNORABA el `limit` que el frontend ya le mandaba via
     * `conTope`: la pantalla creia estar acotando y no lo estaba. Medido el
     * 12-09-2026 sobre los siete servicios que mandan tope: cinco no lo leian.
     *
     * QUE PRUEBA ESTO Y QUE NO. Prueba que el tope se respeta y que la cabecera
     * viaja en la casa propia: antes del cambio no existia, `Number(null)` es
     * NaN y la comparacion falla. NO prueba que el total sea mayor que la
     * pagina, porque eso exigiria sembrar filas y cada modulo las crea
     * distinto; lo que si se afirma es que el total nunca es MENOR que lo
     * devuelto, que es la mentira que importa.
     *
     * El listado del ecosistema NO manda `X-Total-Count` (#99). Esa cifra
     * cruza instituciones y P-16 no fijó umbral: un «1» publicaría que una
     * sola capacidad —si es de persona, una sola persona— es todo lo visible.
     */
    const ecosistema = await pedir("/capabilities?limit=1", SID_UNACH);
    expect(ecosistema.status).toBe(200);
    const delEcosistema = (await ecosistema.json()) as unknown[];
    expect(delEcosistema.length, "el limite pedido manda sobre el cuerpo").toBeLessThanOrEqual(1);
    expect(ecosistema.headers.get("X-Total-Count"), "el total entre instituciones no se publica").toBeNull();
    expect(ecosistema.headers.get("X-Limit")).toBe("1");

    const res = await pedir("/capabilities?limit=1&onlyMine=true", SID_UNACH);
    expect(res.status).toBe(200);
    const cuerpo = (await res.json()) as unknown[];
    expect(cuerpo.length, "el limite pedido manda sobre el cuerpo").toBeLessThanOrEqual(1);
    const total = Number(res.headers.get("X-Total-Count"));
    expect(Number.isFinite(total), "falta X-Total-Count en la casa propia: la lista corta en silencio").toBe(true);
    expect(total, "el total dice menos de lo que devuelve").toBeGreaterThanOrEqual(cuerpo.length);
  });

  describe("#330: sólo una universidad crea y edita capacidades", () => {
    it("una empresa recibe 403 al intentar crear una capacidad", async () => {
      const res = await crear(SID_AGRICOLA, {
        subjectType: "organizacion",
        title: "Capacidad no autorizada de empresa",
      });
      expect(res.status).toBe(403);
      const err = (await res.json()) as { error: { code: string; message: string } };
      expect(err.error.code).toBe("VT_AUTH_FORBIDDEN");
      expect(err.error.message).toMatch(/corresponde a las universidades/i);
    });

    it("una empresa recibe 403 al intentar editar validación o visibilidad", async () => {
      const fakeId = "00000000-0000-4000-8000-000000000099";
      const resVal = await pedir(`/capabilities/${fakeId}/validation`, SID_AGRICOLA, {
        method: "PATCH",
        body: JSON.stringify({ status: "validada" }),
      });
      expect(resVal.status).toBe(403);

      const resVis = await pedir(`/capabilities/${fakeId}/visibility`, SID_AGRICOLA, {
        method: "PATCH",
        body: JSON.stringify({ visibility: "ecosistema" }),
      });
      expect(resVis.status).toBe(403);
    });

    it("un operador (Secretaría Técnica) recibe 403 al intentar crear", async () => {
      const res = await crear(SID_ST_NUBLE, {
        subjectType: "organizacion",
        title: "Capacidad no autorizada de operador",
      });
      expect(res.status).toBe(403);
      const err = (await res.json()) as { error: { code: string; message: string } };
      expect(err.error.code).toBe("VT_AUTH_FORBIDDEN");
    });

    it("representante empresarial en una universidad recibe 403 por rol indebido", async () => {
      const res = await crear(SID_UNACH_REP, {
        subjectType: "organizacion",
        title: "Capacidad rechazada por rol",
      });
      expect(res.status).toBe(403);
      const err = (await res.json()) as { error: { code: string; message: string } };
      expect(err.error.code).toBe("VT_AUTH_FORBIDDEN");
      expect(err.error.message).toMatch(/corresponde a las universidades/i);
    });

    it.each([
      {
        tipo: "empresa",
        sid: SID_AGRICOLA_GESTOR,
        capId: CAP_AGRICOLA_PREVIA,
        orgId: ORG_AGRICOLA_LAS_VEGAS,
        tituloOrig: "Capacidad Agrícola Previa",
      },
      {
        tipo: "estado",
        sid: SID_ESTADO_GESTOR,
        capId: CAP_ESTADO_PREVIA,
        orgId: ORG_CORFO_ESTADO,
        tituloOrig: "Capacidad Estado Previa",
      },
    ])(
      "A4: gestor_institucional en organización $tipo recibe 403 en las 4 rutas de escritura y la fila queda intacta",
      async ({ sid, capId, orgId, tituloOrig }) => {
        // 1. POST /capabilities
        const resPost = await crear(sid, {
          subjectType: "organizacion",
          title: "Intento no permitido de crear",
        });
        expect(resPost.status).toBe(403);
        const errPost = (await resPost.json()) as { error: { code: string; message: string } };
        expect(errPost.error.code).toBe("VT_AUTH_FORBIDDEN");
        expect(errPost.error.message).toMatch(/las capacidades las registra y mantiene una universidad/i);

        // 2. PATCH /capabilities/:id (edición de contenido)
        const resPatch = await pedir(`/capabilities/${capId}`, sid, {
          method: "PATCH",
          body: JSON.stringify({ title: "Intento no permitido de modificar" }),
        });
        expect(resPatch.status).toBe(403);
        const errPatch = (await resPatch.json()) as { error: { code: string; message: string } };
        expect(errPatch.error.code).toBe("VT_AUTH_FORBIDDEN");
        expect(errPatch.error.message).toMatch(/las capacidades las registra y mantiene una universidad/i);

        // 3. PATCH /capabilities/:id/validation (validación)
        const resVal = await pedir(`/capabilities/${capId}/validation`, sid, {
          method: "PATCH",
          body: JSON.stringify({ status: "validada" }),
        });
        expect(resVal.status).toBe(403);
        const errVal = (await resVal.json()) as { error: { code: string; message: string } };
        expect(errVal.error.code).toBe("VT_AUTH_FORBIDDEN");
        expect(errVal.error.message).toMatch(/las capacidades las registra y mantiene una universidad/i);

        // 4. PATCH /capabilities/:id/visibility (visibilidad)
        const resVis = await pedir(`/capabilities/${capId}/visibility`, sid, {
          method: "PATCH",
          body: JSON.stringify({ visibility: "ecosistema" }),
        });
        expect(resVis.status).toBe(403);
        const errVis = (await resVis.json()) as { error: { code: string; message: string } };
        expect(errVis.error.code).toBe("VT_AUTH_FORBIDDEN");
        expect(errVis.error.message).toMatch(/las capacidades las registra y mantiene una universidad/i);

        // Fila intacta en la base de datos
        const resBd = await migrador.comoOrg(
          orgId,
          `SELECT title, description, visibility, validation_status FROM capability WHERE id = $1`,
          [capId],
        );
        expect(resBd.rows[0].title).toBe(tituloOrig);
        expect(resBd.rows[0].description).toBe("Descripción original");
        expect(resBd.rows[0].visibility).toBe("institucional");
        expect(resBd.rows[0].validation_status).toBe("declarada");
      },
    );
  });

  describe("#344: edición de capacidades desde su fila", () => {
    it("editar título, descripción, tipo y unidad actualiza la capacidad propia", async () => {
      const creada = (await (
        await crear(SID_UNACH, {
          subjectType: "organizacion",
          title: "Laboratorio inicial",
          description: "Descripción previa",
        })
      ).json()) as Capacidad;

      const res = await pedir(`/capabilities/${creada.id}`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({
          title: "Laboratorio actualizado",
          description: "Nueva descripción",
          subjectType: "unidad",
          subjectUnit: "Facultad de Ingeniería",
        }),
      });
      expect(res.status).toBe(200);
      const actualizada = (await res.json()) as Capacidad & {
        subjectUnit: string;
        description: string;
      };
      expect(actualizada.title).toBe("Laboratorio actualizado");
      expect(actualizada.description).toBe("Nueva descripción");
      expect(actualizada.subjectUnit).toBe("Facultad de Ingeniería");
    });

    it("I-13: editar el contenido de una capacidad validada la devuelve a declarada y limpia la firma", async () => {
      const creada = (await (
        await crear(SID_UNACH, {
          subjectType: "organizacion",
          title: "Laboratorio para validar y editar",
        })
      ).json()) as Capacidad;

      // Diego la valida
      const resVal = await pedir(`/capabilities/${creada.id}/validation`, SID_UNACH_REVISOR, {
        method: "PATCH",
        body: JSON.stringify({ status: "validada" }),
      });
      expect(resVal.status).toBe(200);
      const valFila = (
        await migrador.comoOrg(
          ORG_UNACH,
          `SELECT validation_status, validated_at, validated_by FROM capability WHERE id = $1`,
          [creada.id],
        )
      ).rows[0];
      expect(valFila.validation_status).toBe("validada");
      expect(valFila.validated_by).toBe(DIEGO_VT_IDENTITY);
      expect(valFila.validated_at).toBeTruthy();

      // María edita el título
      const resEdit = await pedir(`/capabilities/${creada.id}`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({ title: "Laboratorio editado tras validar" }),
      });
      expect(resEdit.status).toBe(200);

      const postEditFila = (
        await migrador.comoOrg(
          ORG_UNACH,
          `SELECT validation_status, validated_at, validated_by FROM capability WHERE id = $1`,
          [creada.id],
        )
      ).rows[0];
      expect(postEditFila.validation_status).toBe("declarada");
      expect(postEditFila.validated_by).toBeNull();
      expect(postEditFila.validated_at).toBeNull();
    });

    it("M2: PATCH subjectType='persona' sobre una capacidad que no es de persona responde 400", async () => {
      const creada = (await (
        await crear(SID_UNACH, {
          subjectType: "organizacion",
          title: "Capacidad no persona",
        })
      ).json()) as Capacidad;

      const res = await pedir(`/capabilities/${creada.id}`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({ subjectType: "persona" }),
      });
      expect(res.status).toBe(400);
      const err = (await res.json()) as { error: { code: string; message: string } };
      expect(err.error.code).toBe("VT_VALIDATION_FAILED");
      expect(err.error.message).toMatch(/no se puede cambiar el tipo a persona/i);
    });

    it("M5: la proyección expone puedeValidar y motivoNoPuedeValidar, sin exponer createdBy", async () => {
      const creada = (await (
        await crear(SID_UNACH, {
          subjectType: "organizacion",
          title: "Capacidad para maker checker dto",
        })
      ).json()) as Capacidad;

      // Lectura por la autora (María)
      const resAutora = await pedir(`/capabilities/${creada.id}`, SID_UNACH);
      expect(resAutora.status).toBe(200);
      const dtoAutora = (await resAutora.json()) as Capacidad;
      expect(dtoAutora.puedeValidar).toBe(false);
      expect(dtoAutora.motivoNoPuedeValidar).toMatch(/registraste tú/i);
      expect(dtoAutora.createdBy).toBeUndefined();

      // Lectura por otro gestor institucional (Diego)
      const resRevisor = await pedir(`/capabilities/${creada.id}`, SID_UNACH_REVISOR);
      expect(resRevisor.status).toBe(200);
      const dtoRevisor = (await resRevisor.json()) as Capacidad;
      expect(dtoRevisor.puedeValidar).toBe(true);
      expect(dtoRevisor.motivoNoPuedeValidar).toBeNull();
      expect(dtoRevisor.createdBy).toBeUndefined();
    });

    it("editar con título vacío responde 400 VT_VALIDATION_FAILED", async () => {
      const creada = (await (
        await crear(SID_UNACH, {
          subjectType: "organizacion",
          title: "Para título vacío",
        })
      ).json()) as Capacidad;

      const res = await pedir(`/capabilities/${creada.id}`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({ title: "   " }),
      });
      expect(res.status).toBe(400);
      const err = (await res.json()) as { error: { code: string; message: string } };
      expect(err.error.code).toBe("VT_VALIDATION_FAILED");
      expect(err.error.message).toMatch(/título/i);
    });

    it("editar una capacidad ajena responde 404 VT_NOT_FOUND", async () => {
      const ajena = (await (
        await crear(SID_UBB, {
          subjectType: "organizacion",
          title: "Capacidad de UBB",
        })
      ).json()) as Capacidad;

      const res = await pedir(`/capabilities/${ajena.id}`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({ title: "Intento de usurpar" }),
      });
      expect(res.status).toBe(404);
    });

    it("editar desde una empresa responde 403 VT_AUTH_FORBIDDEN", async () => {
      const creada = (await (
        await crear(SID_UNACH, {
          subjectType: "organizacion",
          title: "Capacidad para empresa",
        })
      ).json()) as Capacidad;

      const res = await pedir(`/capabilities/${creada.id}`, SID_AGRICOLA, {
        method: "PATCH",
        body: JSON.stringify({ title: "Empresa editando" }),
      });
      expect(res.status).toBe(403);
    });
  });

  /**
   * Concilio del 09-10-2026 (acta en `gobernanza/gates/`), objeción de CONTRA:
   * «el consejo va a ratificar I-13 a I-15 como un control de dos personas que
   * el código no impone». Estas cuatro pruebas se escribieron ANTES de tocar
   * el servicio, para fallar sobre el código de ese día.
   *
   * Personas: María registra, Diego es otro gestor de la misma universidad y
   * Elena una tercera que ni registra ni edita. Todas las lecturas de la base
   * van con el inquilino de la universidad: `capability` y `audit_event`
   * llevan FORCE ROW LEVEL SECURITY.
   */
  describe("#344 punto 2, concilio del 09-10: el control de dos personas lo impone el código", () => {
    interface Sello {
      validation_status: string;
      validated_by: string | null;
      validated_at: Date | null;
    }
    const selloDe = async (id: string): Promise<Sello> =>
      (
        await migrador.comoOrg(
          ORG_UNACH,
          `SELECT validation_status, validated_by, validated_at FROM capability WHERE id = $1`,
          [id],
        )
      ).rows[0] as Sello;

    const eventosDe = async (id: string) =>
      (
        await migrador.comoOrg(
          ORG_UNACH,
          `SELECT event_type, actor_identity, detail FROM audit_event
            WHERE subject_type = 'capability' AND subject_id = $1 ORDER BY id`,
          [id],
        )
      ).rows as { event_type: string; actor_identity: string; detail: Record<string, unknown> }[];

    const dictaminar = (id: string, sid: string, status: string) =>
      pedir(`/capabilities/${id}/validation`, sid, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });

    const denegado = async (res: Response, queDice: RegExp) => {
      expect(res.status).toBe(403);
      const cuerpo = (await res.json()) as { error: { code: string; message: string } };
      expect(cuerpo.error.code).toBe("VT_AUTH_FORBIDDEN");
      expect(cuerpo.error.message).toMatch(queDice);
      // Qué pasó y qué hacer, sin identificadores internos.
      expect(cuerpo.error.message).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
      expect(cuerpo.error.message).not.toMatch(/created_by|validated_by|last_edited_by/);
    };

    it("1 · quien editó por última vez no valida: otra gestora reescribe la capacidad de la autora y no sella su propio texto", async () => {
      const deMaria = (await (
        await crear(SID_UNACH, {
          subjectType: "organizacion",
          title: "Laboratorio de suelos",
          description: "Análisis de suelos agrícolas",
        })
      ).json()) as Capacidad;

      // Diego, que no la registró, la reescribe entera.
      const reescrita = await pedir(`/capabilities/${deMaria.id}`, SID_UNACH_REVISOR, {
        method: "PATCH",
        body: JSON.stringify({
          title: "Servicio de consultoría de Diego",
          description: "Texto que María no escribió",
          subjectType: "unidad",
          subjectUnit: "Unidad de Diego",
          taxonomyId: null,
        }),
      });
      expect(reescrita.status, "editar la capacidad de una colega sí se puede").toBe(200);

      // Y pretende validar —o rechazar— el texto que acaba de escribir él.
      await denegado(await dictaminar(deMaria.id, SID_UNACH_REVISOR, "validada"), /editaste/i);
      await denegado(await dictaminar(deMaria.id, SID_UNACH_REVISOR, "rechazada"), /editaste/i);

      const trasElIntento = await selloDe(deMaria.id);
      expect(trasElIntento.validation_status, "el intento no la dejó sellada").toBe("declarada");
      expect(trasElIntento.validated_by).toBeNull();

      // La autora sigue sin poder: la segregación contra quien registró no se pierde.
      await denegado(await dictaminar(deMaria.id, SID_UNACH, "validada"), /registraste/i);

      // El lado que debe pasar: una tercera persona, que ni registró ni editó.
      const porTercera = await dictaminar(deMaria.id, SID_UNACH_TERCERA, "validada");
      expect(porTercera.status).toBe(200);
      const sellada = await selloDe(deMaria.id);
      expect(sellada.validation_status).toBe("validada");
      expect(sellada.validated_by).toBe(ELENA_VT_IDENTITY);
    });

    it("2 · la autora no revierte un rechazo ajeno mandando «declarada»", async () => {
      const mia = (await (
        await crear(SID_UNACH, { subjectType: "organizacion", title: "Rechazada por un colega" })
      ).json()) as Capacidad;

      expect((await dictaminar(mia.id, SID_UNACH_REVISOR, "rechazada")).status).toBe(200);
      const rechazada = await selloDe(mia.id);
      expect(rechazada.validation_status).toBe("rechazada");
      expect(rechazada.validated_by).toBe(DIEGO_VT_IDENTITY);

      // La autora devuelve su capacidad a «declarada» sin haber cambiado nada.
      await denegado(await dictaminar(mia.id, SID_UNACH, "declarada"), /rechazo/i);
      // Ni por el rodeo de «pedir revisión», que borraría el mismo sello.
      await denegado(await dictaminar(mia.id, SID_UNACH, "en_revision"), /rechazo/i);

      const despues = await selloDe(mia.id);
      expect(despues.validation_status, "el rechazo sigue en pie").toBe("rechazada");
      expect(despues.validated_by).toBe(DIEGO_VT_IDENTITY);
      expect(despues.validated_at?.getTime()).toBe(rechazada.validated_at?.getTime());

      // El lado que debe pasar: quien dictaminó sí retira su propio dictamen.
      expect((await dictaminar(mia.id, SID_UNACH_REVISOR, "declarada")).status).toBe(200);
      expect((await selloDe(mia.id)).validation_status).toBe("declarada");
    });

    it("3 · la autora no quita el sello de validación que puso otra persona", async () => {
      const mia = (await (
        await crear(SID_UNACH, { subjectType: "organizacion", title: "Validada por un colega" })
      ).json()) as Capacidad;

      expect((await dictaminar(mia.id, SID_UNACH_REVISOR, "validada")).status).toBe(200);
      const validada = await selloDe(mia.id);
      expect(validada.validated_by).toBe(DIEGO_VT_IDENTITY);

      // «Quitar validación», pulsado por la autora.
      await denegado(await dictaminar(mia.id, SID_UNACH, "declarada"), /validaci[oó]n/i);
      await denegado(await dictaminar(mia.id, SID_UNACH, "en_revision"), /validaci[oó]n/i);

      const despues = await selloDe(mia.id);
      expect(despues.validation_status, "el sello sigue en pie").toBe("validada");
      expect(despues.validated_by).toBe(DIEGO_VT_IDENTITY);
      expect(despues.validated_at?.getTime()).toBe(validada.validated_at?.getTime());

      // El lado que debe pasar: una tercera persona, que podría dictaminar, sí la quita.
      expect((await dictaminar(mia.id, SID_UNACH_TERCERA, "declarada")).status).toBe(200);
      const quitada = await selloDe(mia.id);
      expect(quitada.validation_status).toBe("declarada");
      expect(quitada.validated_by).toBeNull();
    });

    it("4 · un PATCH idéntico sobre una validada no anula nada: sigue validada, con su sello y sin evento", async () => {
      // Los cinco campos que la página de edición envía SIEMPRE, cambie algo o no.
      const contenido = {
        title: "Planta piloto de secado",
        description: "Secado de fruta a baja temperatura",
        subjectType: "unidad",
        subjectUnit: "Facultad de Ingeniería",
        taxonomyId: null,
      };
      const mia = (await (await crear(SID_UNACH, contenido)).json()) as Capacidad;
      expect((await dictaminar(mia.id, SID_UNACH_REVISOR, "validada")).status).toBe(200);
      const antes = await selloDe(mia.id);
      const eventosAntes = await eventosDe(mia.id);

      const identico = await pedir(`/capabilities/${mia.id}`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify(contenido),
      });
      expect(identico.status).toBe(200);
      expect(((await identico.json()) as Capacidad).validationStatus).toBe("validada");

      const despues = await selloDe(mia.id);
      expect(despues.validation_status, "guardar sin cambiar nada no reinicia el estado").toBe("validada");
      expect(despues.validated_by).toBe(DIEGO_VT_IDENTITY);
      expect(despues.validated_at?.getTime()).toBe(antes.validated_at?.getTime());
      expect(
        (await eventosDe(mia.id)).map((e) => e.event_type),
        "no se escribió nada: no hay evento de edición ni de sello anulado",
      ).toEqual(eventosAntes.map((e) => e.event_type));

      // Tampoco con espacios de más: la página recorta, y otro cliente puede no hacerlo.
      const conEspacios = await pedir(`/capabilities/${mia.id}`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({ ...contenido, title: `  ${contenido.title}  ` }),
      });
      expect(conEspacios.status).toBe(200);
      expect((await selloDe(mia.id)).validation_status).toBe("validada");

      // El lado contrario, o esto se cumpliría con un servicio que nunca reinicia:
      // un valor que SÍ difiere anula el sello y lo deja escrito en la bitácora.
      const distinto = await pedir(`/capabilities/${mia.id}`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({ ...contenido, description: "Secado de fruta y hortalizas" }),
      });
      expect(distinto.status).toBe(200);
      expect(((await distinto.json()) as Capacidad).validationStatus).toBe("declarada");
      const anulada = await selloDe(mia.id);
      expect(anulada.validation_status).toBe("declarada");
      expect(anulada.validated_by).toBeNull();
      expect(anulada.validated_at).toBeNull();

      const nuevos = (await eventosDe(mia.id)).slice(eventosAntes.length);
      expect(nuevos.map((e) => e.event_type)).toEqual(["CapabilityUpdated"]);
      expect(nuevos[0]!.actor_identity).toBe(MARIA_VT_IDENTITY);
      expect(nuevos[0]!.detail).toMatchObject({
        code: "sello_anulado",
        from: "validada",
        to: "declarada",
      });
    });

    /**
     * H-1 del CONTRA de la segunda vuelta (13-10-2026). La proyección decidía
     * por su cuenta —quién registró, quién editó, quién selló— y el guard decide
     * además por ROL y TIPO de organización. El contrato dice que
     * `puedeValidar` «es la misma decisión que toma PATCH»: aquí se mide que lo
     * sea, comparando el campo con el 403 que de verdad sale.
     */
    describe("H-1 · lo que dice la pantalla es lo que decide el guard", () => {
      const mensajeDel403 = async (res: Response) => {
        expect(res.status).toBe(403);
        const cuerpo = (await res.json()) as { error: { code: string; message: string } };
        expect(cuerpo.error.code).toBe("VT_AUTH_FORBIDDEN");
        return cuerpo.error.message;
      };

      it("en una EMPRESA, la autora que selló su propia capacidad no ve «puede quitar»: el guard le niega toda escritura", async () => {
        // Existen: la copia de producción del 08-10 trae 2 capacidades de una
        // empresa validadas por quien las registró, congeladas por I-9. La
        // aplicación ya no deja crearlas: se planta como migrador.
        const AUTOSELLADA = randomUUID();
        await migrador.comoOrg(
          ORG_AGRICOLA_LAS_VEGAS,
          `INSERT INTO capability (id, organization_id, subject_type, title, validation_status,
                                   created_by, validated_by, validated_at)
           VALUES ($1, $2, 'organizacion', 'Sellada por su autora en una empresa', 'validada', $3, $3, now())`,
          [AUTOSELLADA, ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY],
        );
        creadas.push(AUTOSELLADA);

        const res = await pedir(`/capabilities/${AUTOSELLADA}`, SID_AGRICOLA);
        expect(res.status, "leerla sí puede: es de su organización").toBe(200);
        const dto = (await res.json()) as Capacidad;
        expect(dto.ownedByMe).toBe(true);
        expect(dto.puedeRetirarDictamen, "el guard responde 403 a todo capability.update fuera de una universidad").toBe(false);
        expect(dto.puedeValidar).toBe(false);

        for (const motivo of [dto.motivoNoPuedeValidar, dto.motivoNoPuedeRetirarDictamen]) {
          expect(motivo, "si no puede, se le dice por qué").toBeTruthy();
          // No se le habla como si su organización fuera una universidad con
          // gestoras: en una empresa el único rol es el suyo (0085), así que
          // «que la plataforma incorpore a otra persona gestora» no es un paso.
          expect(motivo).not.toMatch(/tu universidad/i);
          expect(motivo).not.toMatch(/gestora/i);
          expect(motivo).not.toMatch(/incorpore/i);
          expect(motivo).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
        }

        // Y es EXACTAMENTE lo que el servidor contesta si lo intenta.
        expect(await mensajeDel403(await dictaminar(AUTOSELLADA, SID_AGRICOLA, "declarada"))).toBe(
          dto.motivoNoPuedeRetirarDictamen,
        );
        expect(await mensajeDel403(await dictaminar(AUTOSELLADA, SID_AGRICOLA, "validada"))).toBe(
          dto.motivoNoPuedeValidar,
        );

        // En el listado, que es la puerta que usa la pantalla, lo mismo.
        const lista = (await (
          await pedir(
            `/capabilities?onlyMine=true&q=${encodeURIComponent("Sellada por su autora en una empresa")}`,
            SID_AGRICOLA,
          )
        ).json()) as Capacidad[];
        const enLista = lista.find((c) => c.id === AUTOSELLADA)!;
        expect(enLista.puedeRetirarDictamen).toBe(false);
        expect(enLista.puedeValidar).toBe(false);
        expect(enLista.motivoNoPuedeRetirarDictamen).toBe(dto.motivoNoPuedeRetirarDictamen);

        // La fila sigue como estaba: ni se tocó ni se decide aquí qué hacer con ella.
        const fila = (
          await migrador.comoOrg(
            ORG_AGRICOLA_LAS_VEGAS,
            `SELECT validation_status, validated_by FROM capability WHERE id = $1`,
            [AUTOSELLADA],
          )
        ).rows[0];
        expect(fila.validation_status).toBe("validada");
        expect(fila.validated_by).toBe(RODRIGO_VT_IDENTITY);

        // El otro caso que existe en producción: «gestor institucional» en una
        // empresa (membresía anterior a la 0085). No registró ni selló esta
        // capacidad, y aun así no puede validarla: su organización no es una
        // universidad.
        const delGestor = (await (
          await pedir(`/capabilities/${AUTOSELLADA}`, SID_AGRICOLA_GESTOR)
        ).json()) as Capacidad;
        expect(delGestor.puedeValidar).toBe(false);
        expect(delGestor.puedeRetirarDictamen).toBe(false);
        expect(delGestor.motivoNoPuedeValidar).not.toMatch(/tu universidad|gestora/i);
        expect(
          await mensajeDel403(await dictaminar(AUTOSELLADA, SID_AGRICOLA_GESTOR, "rechazada")),
        ).toBe(delGestor.motivoNoPuedeValidar);
      });

      it("en una UNIVERSIDAD, un rol que sólo lee no ve «puede validar» ni «puede quitar»", async () => {
        // María entra aquí con su membresía de representante empresarial en la
        // universidad (anterior a la 0085): tiene `capability.view` y nada más.
        const deDiego = (await (
          await crear(SID_UNACH_REVISOR, { subjectType: "organizacion", title: "Para quien sólo lee" })
        ).json()) as Capacidad;
        const vista = async () =>
          (await (await pedir(`/capabilities/${deDiego.id}`, SID_UNACH_REP)).json()) as Capacidad;

        const declarada = await vista();
        expect(declarada.ownedByMe).toBe(true);
        expect(declarada.puedeValidar, "ni la registró ni la editó, pero su rol no dictamina").toBe(false);
        expect(declarada.puedeRetirarDictamen).toBe(false);
        expect(declarada.motivoNoPuedeRetirarDictamen, "no hay dictamen: no hay motivo que dar").toBeNull();
        expect(await mensajeDel403(await dictaminar(deDiego.id, SID_UNACH_REP, "validada"))).toBe(
          declarada.motivoNoPuedeValidar,
        );

        expect((await dictaminar(deDiego.id, SID_UNACH_TERCERA, "validada")).status).toBe(200);
        const validada = await vista();
        expect(validada.puedeRetirarDictamen).toBe(false);
        expect(await mensajeDel403(await dictaminar(deDiego.id, SID_UNACH_REP, "declarada"))).toBe(
          validada.motivoNoPuedeRetirarDictamen,
        );

        // El lado que debe pasar: con el rol que sí mantiene capacidades, la
        // misma persona ve lo que le toca por no haberla registrado ni editado.
        const comoGestora = (await (
          await pedir(`/capabilities/${deDiego.id}`, SID_UNACH)
        ).json()) as Capacidad;
        expect(comoGestora.puedeValidar).toBe(true);
        expect(comoGestora.puedeRetirarDictamen).toBe(true);
      });
    });

    it("«Quitar validación» llega decidido del servidor: a cada persona, si puede y por qué no", async () => {
      const mia = (await (
        await crear(SID_UNACH, { subjectType: "organizacion", title: "Para el botón de quitar" })
      ).json()) as Capacidad;
      const vista = async (sid: string) =>
        (await (await pedir(`/capabilities/${mia.id}`, sid)).json()) as Capacidad;

      // Sin dictamen no hay nada que retirar, para nadie, y no hay motivo que dar.
      for (const sid of [SID_UNACH, SID_UNACH_REVISOR]) {
        const dto = await vista(sid);
        expect(dto.puedeRetirarDictamen).toBe(false);
        expect(dto.motivoNoPuedeRetirarDictamen).toBeNull();
      }

      expect((await dictaminar(mia.id, SID_UNACH_REVISOR, "validada")).status).toBe(200);

      const deLaAutora = await vista(SID_UNACH);
      expect(deLaAutora.puedeRetirarDictamen, "la autora no quita el sello ajeno").toBe(false);
      expect(deLaAutora.motivoNoPuedeRetirarDictamen).toMatch(/validaci[oó]n/i);
      expect(deLaAutora.motivoNoPuedeRetirarDictamen).toMatch(/registraste tú/i);
      // Y lo que la pantalla dice es lo que el servidor hace.
      const negado = await dictaminar(mia.id, SID_UNACH, "declarada");
      expect(negado.status).toBe(403);
      expect(((await negado.json()) as { error: { message: string } }).error.message).toBe(
        deLaAutora.motivoNoPuedeRetirarDictamen,
      );

      for (const sid of [SID_UNACH_REVISOR, SID_UNACH_TERCERA]) {
        const dto = await vista(sid);
        expect(dto.puedeRetirarDictamen, "quien selló y una tercera sí").toBe(true);
        expect(dto.motivoNoPuedeRetirarDictamen).toBeNull();
      }

      // Y en el listado, que es la puerta que usa la pantalla. Buscada por su
      // título: que la prueba no dependa de cuántas capacidades tenga la base.
      const lista = (await (
        await pedir(
          `/capabilities?onlyMine=true&q=${encodeURIComponent("Para el botón de quitar")}`,
          SID_UNACH,
        )
      ).json()) as Capacidad[];
      const enLista = lista.find((c) => c.id === mia.id)!;
      expect(enLista.puedeRetirarDictamen).toBe(false);
      expect(enLista.motivoNoPuedeRetirarDictamen).toBe(deLaAutora.motivoNoPuedeRetirarDictamen);
    });

    /**
     * Una universidad PROPIA de la prueba, con exactamente `n` gestoras y una
     * sesión para cada una. Se retira entera al terminar.
     *
     * No se usa una del seed: los mensajes que se miden dependen de CUÁNTAS
     * gestoras hay, y cuántas le quedan a una del seed depende de lo que otras
     * suites hayan dejado. Cada DELETE va con su inquilino: sin él, bajo RLS
     * forzada borra cero filas y no avisa.
     */
    const conUniversidadPropia = async (
      n: number,
      cuerpo: (sids: string[]) => Promise<void>,
    ): Promise<void> => {
      const org = randomUUID();
      const gente = Array.from({ length: n }, () => ({
        persona: randomUUID(),
        identidad: randomUUID(),
        membresia: randomUUID(),
        sid: randomUUID(),
      }));
      await migrador.sinTenant(
        `INSERT INTO organization (id, legal_name, kind, comuna_cut) VALUES ($1, $2, 'universidad', '16101')`,
        [org, `Universidad de prueba ${org.slice(0, 8)}`],
      );
      try {
        for (const [i, g] of gente.entries()) {
          await migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [
            g.persona,
            `Gestora de prueba ${i + 1}`,
          ]);
          await migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [
            g.identidad,
            g.persona,
          ]);
          await migrador.comoOrg(
            org,
            `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
             VALUES ($1, $2, $3, 'gestor_institucional', 'active')`,
            [g.membresia, g.identidad, org],
          );
          await app.get(SessionService).registerFixture(g.sid, {
            identityId: g.identidad,
            organizationId: org,
            membershipId: g.membresia,
          });
        }
        await cuerpo(gente.map((g) => g.sid));
      } finally {
        await migrador.comoOrg(org, `DELETE FROM capability WHERE organization_id = $1`, [org]);
        await migrador.comoOrg(org, `DELETE FROM audit_event WHERE organization_id = $1`, [org]);
        for (const g of gente) {
          await migrador.comoOrg(org, `DELETE FROM vt_session WHERE vt_identity_id = $1`, [g.identidad]);
          await migrador.comoOrg(org, `DELETE FROM membership WHERE id = $1`, [g.membresia]);
          await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [g.identidad]);
          await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [g.persona]);
        }
        await migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [org]);
      }
    };

    const registrarEn = async (sid: string, title: string) =>
      (await (
        await pedir("/capabilities", sid, {
          method: "POST",
          body: JSON.stringify({ subjectType: "organizacion", title }),
        })
      ).json()) as Capacidad;

    it("H-10 · a la última editora no se la manda a «otra persona gestora» cuando la única otra es la autora", async () => {
      // Tres gestoras y ninguna más: A registra, B la edita, C la valida. Quien
      // puede quitar esa validación es C. Decirle a B «u otra persona gestora»
      // era mandarla a A, que tampoco puede.
      await conUniversidadPropia(3, async ([sidA, sidB, sidC]) => {
        const deA = await registrarEn(sidA!, "Registrada, editada y validada por tres");
        expect(
          (
            await pedir(`/capabilities/${deA.id}`, sidB!, {
              method: "PATCH",
              body: JSON.stringify({ description: "Editada por B" }),
            })
          ).status,
        ).toBe(200);
        expect((await dictaminar(deA.id, sidC!, "validada")).status).toBe(200);

        const negado = await dictaminar(deA.id, sidB!, "declarada");
        expect(negado.status).toBe(403);
        const mensaje = ((await negado.json()) as { error: { message: string } }).error.message;
        expect(mensaje).toMatch(/editaste tú por última vez/i);
        expect(mensaje).toMatch(/puede quitarla quien la validó\./i);
        expect(mensaje).not.toMatch(/otra persona gestora|persona gestora que no/i);
        expect(mensaje).toMatch(/edítala/i);

        // La pantalla le dice lo mismo, antes de que lo intente.
        const deB = (await (await pedir(`/capabilities/${deA.id}`, sidB!)).json()) as Capacidad;
        expect(deB.puedeRetirarDictamen).toBe(false);
        expect(deB.motivoNoPuedeRetirarDictamen).toBe(mensaje);
        // A la autora, igual: tampoco se la manda a B.
        const deLaAutora = (await (await pedir(`/capabilities/${deA.id}`, sidA!)).json()) as Capacidad;
        expect(deLaAutora.motivoNoPuedeRetirarDictamen).toMatch(/registraste tú/i);
        expect(deLaAutora.motivoNoPuedeRetirarDictamen).toMatch(/puede quitarla quien la validó\./i);

        // Y el paso que se les ofrece existe: quien la validó sí la quita.
        expect((await dictaminar(deA.id, sidC!, "declarada")).status).toBe(200);
      });
    });

    it("una fila anterior al control, sellada por su propia autora: ella puede quitarse esa validación, no volver a dársela", async () => {
      // Existen: en la copia de producción del 08-10 hay 2 capacidades validadas
      // por quien las registró. La aplicación ya no deja crearlas, así que se
      // planta como migrador, con el inquilino de la universidad.
      const HEREDADA = randomUUID();
      await migrador.comoOrg(
        ORG_UNACH,
        `INSERT INTO capability (id, organization_id, subject_type, title, validation_status,
                                 created_by, validated_by, validated_at)
         VALUES ($1, $2, 'organizacion', 'Sellada por su autora', 'validada', $3, $3, now())`,
        [HEREDADA, ORG_UNACH, MARIA_VT_IDENTITY],
      );
      creadas.push(HEREDADA);

      const dto = (await (await pedir(`/capabilities/${HEREDADA}`, SID_UNACH)).json()) as Capacidad;
      expect(dto.puedeValidar).toBe(false);
      expect(dto.puedeRetirarDictamen, "es su propio dictamen").toBe(true);

      expect((await dictaminar(HEREDADA, SID_UNACH, "declarada")).status).toBe(200);
      const quitada = await selloDe(HEREDADA);
      expect(quitada.validation_status).toBe("declarada");
      expect(quitada.validated_by).toBeNull();
      // Queda menos validada, no más: dársela de nuevo sigue negado.
      await denegado(await dictaminar(HEREDADA, SID_UNACH, "validada"), /registraste/i);
    });

    it("P3b · con una sola gestora el motivo dice el paso real: que la plataforma incorpore a otra", async () => {
      await conUniversidadPropia(1, async ([sidUnica]) => {
        const suya = await registrarEn(sidUnica!, "De una universidad con una gestora");
        expect(suya.puedeValidar).toBe(false);
        expect(suya.motivoNoPuedeValidar).toMatch(/registraste tú/i);
        expect(suya.motivoNoPuedeValidar).toMatch(/no tiene otra persona gestora que pueda/i);
        expect(suya.motivoNoPuedeValidar).toMatch(/administración de la plataforma/i);
        expect(suya.motivoNoPuedeValidar).toMatch(/queda sin validar/i);

        // El 403 dice lo mismo que la pantalla.
        const negado = await dictaminar(suya.id, sidUnica!, "validada");
        expect(negado.status).toBe(403);
        expect(((await negado.json()) as { error: { message: string } }).error.message).toBe(
          suya.motivoNoPuedeValidar,
        );
        // Y sigue pudiendo pedir revisión (I-15): quedar sin validar no es quedar bloqueada.
        expect((await dictaminar(suya.id, sidUnica!, "en_revision")).status).toBe(200);
      });

      // El lado contrario: donde sí hay más gestoras, no se manda a nadie a la plataforma.
      const deMaria = (await (
        await crear(SID_UNACH, { subjectType: "organizacion", title: "De una universidad con tres" })
      ).json()) as Capacidad;
      expect(deMaria.motivoNoPuedeValidar).toMatch(/tiene que hacerlo otra persona gestora de tu universidad/i);
      expect(deMaria.motivoNoPuedeValidar).not.toMatch(/plataforma/i);
    });

    it("I-14 · sin autora no se valida, y el mensaje no promete que alguien lo resolverá", async () => {
      const SIN_AUTORA = randomUUID();
      await migrador.comoOrg(
        ORG_UNACH,
        `INSERT INTO capability (id, organization_id, subject_type, title)
         VALUES ($1, $2, 'organizacion', 'Sin constancia de quién la registró')`,
        [SIN_AUTORA, ORG_UNACH],
      );
      creadas.push(SIN_AUTORA);

      const dto = (await (
        await pedir(`/capabilities/${SIN_AUTORA}`, SID_UNACH_REVISOR)
      ).json()) as Capacidad;
      expect(dto.puedeValidar).toBe(false);
      expect(dto.motivoNoPuedeValidar).toMatch(/no consta quién registró/i);
      // Ninguna ruta de plataforma valida capacidades: no se dice que «lo resuelve».
      expect(dto.motivoNoPuedeValidar).not.toMatch(/plataforma|resolver/i);

      for (const estado of ["validada", "rechazada"]) {
        const negado = await dictaminar(SIN_AUTORA, SID_UNACH_REVISOR, estado);
        expect(negado.status).toBe(403);
        expect(((await negado.json()) as { error: { message: string } }).error.message).toBe(
          dto.motivoNoPuedeValidar,
        );
      }
      expect((await selloDe(SIN_AUTORA)).validation_status).toBe("declarada");
    });

    it("validar decide con la fila bloqueada: una edición en curso de la misma persona no se cuela por delante", async () => {
      /*
       * La carrera: Diego guarda una edición de la capacidad de María y, antes de
       * que esa transacción confirme, pide validarla. Sin `FOR UPDATE` la
       * validación LEE la fila de antes —el texto todavía es de María—, pasa el
       * control, y su UPDATE espera al de la edición y se aplica encima: Diego
       * sella el texto que acaba de escribir. Con el bloqueo, la lectura espera
       * y decide sobre lo que quedó confirmado.
       *
       * La edición en curso se imita con una transacción abierta que hace las
       * mismas escrituras que `actualizarCapacidad` y no confirma hasta que la
       * petición de validar está esperando SU bloqueo.
       *
       * «Su» bloqueo, y no cualquiera (H-3 del CONTRA): la primera versión
       * preguntaba `SELECT 1 FROM pg_locks WHERE NOT granted`, que se cumple
       * con cualquier espera de cualquier base del clúster —otra corrida, un
       * autovacuum—, y entonces la prueba confirmaba la edición antes de que la
       * validación hubiera llegado a la fila: verde sin haber medido la carrera.
       * Ahora se exige a la vez:
       *   · que la espera sea por la TRANSACCIÓN de la edición (`transactionid`
       *     = su xid: así se espera una fila que otro tiene tomada);
       *   · que quien espera esté en ESTA base (`datname = current_database()`);
       *   · y que lo que espera sea una consulta sobre `capability`.
       * El texto de la consulta ajena sólo lo ve quien comparte usuario con esa
       * sesión, así que se mira con la conexión del API (`DATABASE_URL`), no
       * con la del migrador. Si en algún entorno no se viera, la prueba se
       * pondría ROJA («no llegó a esperar»), nunca verde.
       */
      const deMaria = (await (
        await crear(SID_UNACH, { subjectType: "organizacion", title: "Para la carrera" })
      ).json()) as Capacidad;

      const edicion = new Client({ connectionString: URL_MIGRADOR });
      const vigia = new Client({ connectionString: process.env.DATABASE_URL! });
      await edicion.connect();
      await vigia.connect();
      try {
        await edicion.query("BEGIN");
        await edicion.query("SELECT set_config('vt.organization_id', $1, true)", [ORG_UNACH]);
        const tocadas = await edicion.query(
          `UPDATE capability SET title = 'Texto de Diego', last_edited_by = $2, updated_at = now()
            WHERE id = $1`,
          [deMaria.id, DIEGO_VT_IDENTITY],
        );
        expect(tocadas.rowCount, "la edición en curso tiene que tener la fila tomada").toBe(1);
        const xidDeLaEdicion = (
          await edicion.query(`SELECT pg_current_xact_id()::xid::text AS xid`)
        ).rows[0].xid as string;

        const validando = dictaminar(deMaria.id, SID_UNACH_REVISOR, "validada");

        // Hasta que la petición esté de verdad esperando a ESTA edición.
        let enEspera: { pid: number; query: string } | undefined;
        for (let i = 0; i < 100 && !enEspera; i += 1) {
          await new Promise((r) => setTimeout(r, 50));
          enEspera = (
            await vigia.query(
              `SELECT a.pid, a.query
                 FROM pg_locks l
                 JOIN pg_stat_activity a ON a.pid = l.pid
                WHERE NOT l.granted
                  AND l.locktype = 'transactionid'
                  AND l.transactionid::text = $1
                  AND a.datname = current_database()
                  AND a.pid <> pg_backend_pid()
                  AND a.query ~* '\\mcapability\\M'`,
              [xidDeLaEdicion],
            )
          ).rows[0] as { pid: number; query: string } | undefined;
        }
        expect(
          enEspera,
          "la validación no llegó a esperar a la edición: la prueba no mediría la carrera",
        ).toBeDefined();
        // Y lo que espera es la LECTURA, no la escritura: si quien esperase
        // fuese el UPDATE, el control ya habría pasado con la fila de antes.
        expect(enEspera!.query, "espera la lectura con bloqueo, antes de decidir").toMatch(
          /SELECT \* FROM capability WHERE id = \$1 FOR UPDATE/,
        );

        await edicion.query("COMMIT");
        await denegado(await validando, /editaste/i);
      } finally {
        await edicion.query("ROLLBACK").catch(() => undefined);
        await edicion.end();
        await vigia.end();
      }

      const fila = await selloDe(deMaria.id);
      expect(fila.validation_status, "Diego no selló el texto que acababa de escribir").toBe(
        "declarada",
      );
      expect(fila.validated_by).toBeNull();
    });

    const ultimaEditoraDe = async (id: string): Promise<string | null> =>
      (
        await migrador.comoOrg(ORG_UNACH, `SELECT last_edited_by FROM capability WHERE id = $1`, [id])
      ).rows[0].last_edited_by as string | null;

    it("quién escribió el contenido sólo lo mueven registrar y editar de verdad: ni la visibilidad, ni un dictamen, ni guardar sin cambios", async () => {
      const contenido = {
        title: "Ensayos de materiales",
        description: "Ensayos de tracción y compresión",
        subjectType: "organizacion",
        subjectUnit: null,
        taxonomyId: null,
      };
      const deMaria = (await (await crear(SID_UNACH, contenido)).json()) as Capacidad;
      expect(await ultimaEditoraDe(deMaria.id), "quien registra escribió el contenido").toBe(
        MARIA_VT_IDENTITY,
      );

      // Elena guarda sin cambiar nada: no pasa a ser editora, y sigue pudiendo validar.
      const sinCambios = await pedir(`/capabilities/${deMaria.id}`, SID_UNACH_TERCERA, {
        method: "PATCH",
        body: JSON.stringify(contenido),
      });
      expect(sinCambios.status).toBe(200);
      expect(await ultimaEditoraDe(deMaria.id)).toBe(MARIA_VT_IDENTITY);

      // Diego cambia un valor: ahora el texto es suyo.
      const editada = await pedir(`/capabilities/${deMaria.id}`, SID_UNACH_REVISOR, {
        method: "PATCH",
        body: JSON.stringify({ ...contenido, description: "Ensayos destructivos y no destructivos" }),
      });
      expect(editada.status).toBe(200);
      expect(await ultimaEditoraDe(deMaria.id)).toBe(DIEGO_VT_IDENTITY);

      // Lo que NO puede blanquearlo. Si un cambio de visibilidad moviera la
      // columna, borraría que el texto es de Diego y Diego podría validarlo.
      const visibilidad = await pedir(`/capabilities/${deMaria.id}/visibility`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({ visibility: "ecosistema" }),
      });
      expect(visibilidad.status).toBe(200);
      expect((await dictaminar(deMaria.id, SID_UNACH_TERCERA, "rechazada")).status).toBe(200);
      expect((await dictaminar(deMaria.id, SID_UNACH_TERCERA, "declarada")).status).toBe(200);
      expect((await dictaminar(deMaria.id, SID_UNACH, "en_revision")).status).toBe(200);
      expect(await ultimaEditoraDe(deMaria.id), "sigue siendo de quien lo escribió").toBe(
        DIEGO_VT_IDENTITY,
      );
      await denegado(await dictaminar(deMaria.id, SID_UNACH_REVISOR, "validada"), /editaste/i);

      // Y la pantalla dice lo mismo que el servidor, a cada persona lo suyo,
      // sin decirle a nadie quién registró ni quién editó.
      const vista = async (sid: string) =>
        (await (await pedir(`/capabilities/${deMaria.id}`, sid)).json()) as Capacidad & {
          lastEditedBy?: string;
          validatedBy?: string;
        };
      const deDiego = await vista(SID_UNACH_REVISOR);
      expect(deDiego.puedeValidar).toBe(false);
      expect(deDiego.motivoNoPuedeValidar).toMatch(/editaste/i);
      const deLaAutora = await vista(SID_UNACH);
      expect(deLaAutora.puedeValidar).toBe(false);
      expect(deLaAutora.motivoNoPuedeValidar).toMatch(/registraste/i);
      const deElena = await vista(SID_UNACH_TERCERA);
      expect(deElena.puedeValidar).toBe(true);
      expect(deElena.motivoNoPuedeValidar).toBeNull();
      for (const dto of [deDiego, deLaAutora, deElena]) {
        expect(dto.lastEditedBy).toBeUndefined();
        expect(dto.createdBy).toBeUndefined();
        expect(dto.validatedBy).toBeUndefined();
        expect(JSON.stringify(dto)).not.toContain(DIEGO_VT_IDENTITY);
        expect(JSON.stringify(dto)).not.toContain(MARIA_VT_IDENTITY);
      }
    });

    /**
     * El campo que la web necesita para decir, al volver al listado, que su
     * edición anuló un sello. Sin él lo deducía comparando el estado que cargó
     * con el que recibe, y eso falla justo cuando más importa: si alguien valida
     * entre la carga y el guardado, los dos estados son «declarada» y el sello
     * que se anuló no se ve.
     */
    it("la respuesta de editar dice qué anuló —el mismo código de la bitácora—, y sólo la de editar", async () => {
      type Editada = Capacidad & { validacionAnulada?: string | null };
      const editar = async (id: string, sid: string, cuerpo: Record<string, unknown>) => {
        const res = await pedir(`/capabilities/${id}`, sid, {
          method: "PATCH",
          body: JSON.stringify(cuerpo),
        });
        expect(res.status).toBe(200);
        return (await res.json()) as Editada;
      };
      const ultimoCodigoEnBitacora = async (id: string) =>
        (await eventosDe(id)).filter((e) => e.event_type === "CapabilityUpdated").at(-1)?.detail.code;

      const mia = (await (
        await crear(SID_UNACH, { subjectType: "organizacion", title: "Para el aviso de anulación" })
      ).json()) as Editada;
      expect("validacionAnulada" in mia, "registrar no es editar: el campo no viaja").toBe(false);

      // Editar una declarada no anula nada.
      const sinNadaQueAnular = await editar(mia.id, SID_UNACH, { description: "Primera versión" });
      expect(sinNadaQueAnular.validacionAnulada).toBeNull();

      // Validada, y un PATCH con los mismos valores: no se escribió nada.
      expect((await dictaminar(mia.id, SID_UNACH_REVISOR, "validada")).status).toBe(200);
      const identico = await editar(mia.id, SID_UNACH, { description: "Primera versión" });
      expect(identico.validationStatus).toBe("validada");
      expect(identico.validacionAnulada).toBeNull();

      // Un valor que difiere sobre la validada: sello anulado.
      const sobreValidada = await editar(mia.id, SID_UNACH, { description: "Segunda versión" });
      expect(sobreValidada.validationStatus).toBe("declarada");
      expect(sobreValidada.validacionAnulada).toBe("sello_anulado");
      expect(await ultimoCodigoEnBitacora(mia.id), "es el código que quedó en la bitácora").toBe(
        sobreValidada.validacionAnulada,
      );

      // Sobre una rechazada, lo mismo.
      expect((await dictaminar(mia.id, SID_UNACH_REVISOR, "rechazada")).status).toBe(200);
      const sobreRechazada = await editar(mia.id, SID_UNACH, { description: "Tercera versión" });
      expect(sobreRechazada.validacionAnulada).toBe("sello_anulado");

      // Sobre una en revisión: no había sello, había una revisión pedida.
      expect((await dictaminar(mia.id, SID_UNACH, "en_revision")).status).toBe(200);
      const sobreEnRevision = await editar(mia.id, SID_UNACH, { description: "Cuarta versión" });
      expect(sobreEnRevision.validationStatus).toBe("declarada");
      expect(sobreEnRevision.validacionAnulada).toBe("revision_anulada");
      expect(await ultimoCodigoEnBitacora(mia.id)).toBe("revision_anulada");

      // EL CASO PARA EL QUE EXISTE. La autora abre la página con la capacidad
      // «declarada»; mientras edita, otra gestora la valida; la autora guarda.
      // Antes y después ve «declarada», y aun así su edición anuló un sello.
      const loQueCargo = (await (await pedir(`/capabilities/${mia.id}`, SID_UNACH)).json()) as Editada;
      expect(loQueCargo.validationStatus).toBe("declarada");
      expect("validacionAnulada" in loQueCargo, "leer tampoco lo trae").toBe(false);
      expect((await dictaminar(mia.id, SID_UNACH_TERCERA, "validada")).status).toBe(200);
      const alGuardar = await editar(mia.id, SID_UNACH, { description: "Quinta versión" });
      expect(alGuardar.validationStatus, "comparando estados no se nota nada").toBe(
        loQueCargo.validationStatus,
      );
      expect(alGuardar.validacionAnulada, "y el servidor sí lo dice").toBe("sello_anulado");

      // Ni el listado lo trae: es un dato de UNA edición, no de la capacidad.
      const lista = (await (
        await pedir(
          `/capabilities?onlyMine=true&q=${encodeURIComponent("Para el aviso de anulación")}`,
          SID_UNACH,
        )
      ).json()) as Editada[];
      expect(lista.length).toBeGreaterThan(0);
      expect(lista.every((c) => !("validacionAnulada" in c))).toBe(true);
    });

    /**
     * LÍMITES CONOCIDOS, SIN DECISIÓN. Estas dos pruebas NO afirman que el
     * comportamiento sea el deseado: dejan escrito lo que el control de dos
     * personas hace HOY en dos casos que el CONTRA señaló (H-2 y H-9) y que
     * nadie ha decidido cerrar. Son del dueño. Si se decide otra cosa, estas
     * pruebas se pondrán rojas y habrá que cambiarlas a conciencia: es para lo
     * que están.
     */
    describe("límites conocidos, sin decisión (H-2 y H-9 del CONTRA)", () => {
      it("LÍMITE CONOCIDO (H-2) · la autora edita su rechazada y la devuelve al mismo texto: queda «declarada»", async () => {
        const original = {
          title: "Texto que fue rechazado",
          description: "Tal cual lo vio quien lo rechazó",
          subjectType: "organizacion",
          subjectUnit: null,
          taxonomyId: null,
        };
        const mia = (await (await crear(SID_UNACH, original)).json()) as Capacidad;
        expect((await dictaminar(mia.id, SID_UNACH_REVISOR, "rechazada")).status).toBe(200);

        // No puede desdecir el rechazo sin tocar el texto: eso sí está cerrado.
        await denegado(await dictaminar(mia.id, SID_UNACH, "declarada"), /rechazo/i);

        // Pero con dos ediciones —cambiar algo y devolverlo— el MISMO texto que
        // se rechazó vuelve a estar «declarada», y puede pedir su revisión.
        const editar = (cuerpo: Record<string, unknown>) =>
          pedir(`/capabilities/${mia.id}`, SID_UNACH, { method: "PATCH", body: JSON.stringify(cuerpo) });
        expect((await editar({ ...original, description: "Un cambio cualquiera" })).status).toBe(200);
        expect((await editar(original)).status).toBe(200);

        const hoy = await selloDe(mia.id);
        expect(hoy.validation_status, "LO QUE PASA HOY: el rechazo ya no figura en la fila").toBe("declarada");
        expect(hoy.validated_by).toBeNull();
        const comoQuedo = (await (await pedir(`/capabilities/${mia.id}`, SID_UNACH)).json()) as Capacidad & {
          description: string | null;
        };
        expect(comoQuedo.title).toBe(original.title);
        expect(comoQuedo.description).toBe(original.description);
        expect((await dictaminar(mia.id, SID_UNACH, "en_revision")).status).toBe(200);

        // Lo que SÍ queda, y es lo único que hoy lo delata: la bitácora guarda
        // que hubo un rechazo y que una edición de la autora lo anuló.
        const anulaciones = (await eventosDe(mia.id)).filter((e) => e.detail.code === "sello_anulado");
        expect(anulaciones).toHaveLength(1);
        expect(anulaciones[0]!.detail).toMatchObject({ from: "rechazada", to: "declarada" });
        expect(anulaciones[0]!.actor_identity).toBe(MARIA_VT_IDENTITY);
        // Y sigue sin poder validarla ella.
        await denegado(await dictaminar(mia.id, SID_UNACH, "validada"), /registraste/i);
      });

      it("LÍMITE CONOCIDO (H-9) · A registra, B la reescribe, C toca un campo menor, y B valida su propio texto", async () => {
        const deMaria = (await (
          await crear(SID_UNACH, {
            subjectType: "organizacion",
            title: "Registrada por A",
            description: "Texto de A",
          })
        ).json()) as Capacidad;
        const editar = (sid: string, cuerpo: Record<string, unknown>) =>
          pedir(`/capabilities/${deMaria.id}`, sid, { method: "PATCH", body: JSON.stringify(cuerpo) });

        // B (Diego) la reescribe entera: mientras sea la última editora, no valida.
        expect(
          (await editar(SID_UNACH_REVISOR, { title: "Reescrita por B", description: "Texto de B" })).status,
        ).toBe(200);
        await denegado(await dictaminar(deMaria.id, SID_UNACH_REVISOR, "validada"), /editaste/i);

        // C (Elena) cambia sólo la disponibilidad. Ahora la última editora es C.
        expect((await editar(SID_UNACH_TERCERA, { availability: "Los martes" })).status).toBe(200);
        expect(await ultimaEditoraDe(deMaria.id)).toBe(ELENA_VT_IDENTITY);

        // LO QUE PASA HOY: sólo se recuerda a la ÚLTIMA editora, así que B
        // valida un título y una descripción que escribió B.
        const validada = await dictaminar(deMaria.id, SID_UNACH_REVISOR, "validada");
        expect(validada.status, "LO QUE PASA HOY: B sella su propio texto").toBe(200);
        const fila = await selloDe(deMaria.id);
        expect(fila.validation_status).toBe("validada");
        expect(fila.validated_by).toBe(DIEGO_VT_IDENTITY);

        // Lo que sí aguanta: hacen falta TRES personas, y la bitácora guarda
        // las dos ediciones con quién firmó cada una.
        const ediciones = (await eventosDe(deMaria.id)).filter((e) => e.event_type === "CapabilityUpdated");
        expect(ediciones.map((e) => e.actor_identity)).toEqual([DIEGO_VT_IDENTITY, ELENA_VT_IDENTITY]);
      });
    });

    it("I-13 también desde «en revisión»: un cambio real la devuelve a declarada; uno idéntico, no", async () => {
      const contenido = {
        title: "Asesoría en riego tecnificado",
        description: "Diseño de sistemas de riego",
        subjectType: "organizacion",
        subjectUnit: null,
        taxonomyId: null,
      };
      const mia = (await (await crear(SID_UNACH, contenido)).json()) as Capacidad;
      // La autora pide revisión (I-15).
      expect((await dictaminar(mia.id, SID_UNACH, "en_revision")).status).toBe(200);
      const eventosAntes = await eventosDe(mia.id);

      const identico = await pedir(`/capabilities/${mia.id}`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify(contenido),
      });
      expect(identico.status).toBe(200);
      expect((await selloDe(mia.id)).validation_status, "la revisión pedida sigue pedida").toBe(
        "en_revision",
      );
      expect(await eventosDe(mia.id)).toHaveLength(eventosAntes.length);

      // La revisión se pidió sobre un texto; si el texto cambia, hay que pedirla otra vez.
      const distinto = await pedir(`/capabilities/${mia.id}`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({ ...contenido, title: "Asesoría en riego y drenaje" }),
      });
      expect(distinto.status).toBe(200);
      expect((await selloDe(mia.id)).validation_status).toBe("declarada");
      const nuevos = (await eventosDe(mia.id)).slice(eventosAntes.length);
      expect(nuevos.map((e) => e.event_type)).toEqual(["CapabilityUpdated"]);
      expect(nuevos[0]!.detail).toMatchObject({
        code: "revision_anulada",
        from: "en_revision",
        to: "declarada",
      });
    });
  });
});
