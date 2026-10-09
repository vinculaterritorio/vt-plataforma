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
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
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
const MEMBERSHIP_DIEGO_UNACH = "00000000-0000-4000-8000-000000000017";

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
    await migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, `DELETE FROM capability WHERE id = '${CAP_AGRICOLA_PREVIA}'`).catch(() => {});
    await migrador.comoOrg(ORG_CORFO_ESTADO, `DELETE FROM capability WHERE id = '${CAP_ESTADO_PREVIA}'`).catch(() => {});
    await migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, `DELETE FROM membership WHERE id = '${MEMBERSHIP_AGRICOLA_GESTOR}'`).catch(() => {});
    await migrador.comoOrg(ORG_CORFO_ESTADO, `DELETE FROM membership WHERE id = '${MEMBERSHIP_ESTADO_GESTOR}'`).catch(() => {});
    await migrador.sinTenant(`
      DELETE FROM vt_session WHERE vt_identity_id = '${GESTOR_NO_UNIV_IDENTITY}';
      DELETE FROM audit_event WHERE actor_identity = '${GESTOR_NO_UNIV_IDENTITY}';
      DELETE FROM vt_identity WHERE id = '${GESTOR_NO_UNIV_IDENTITY}';
      DELETE FROM person WHERE id = '${GESTOR_NO_UNIV_PERSON}';
      DELETE FROM organization WHERE id = '${ORG_CORFO_ESTADO}';
    `).catch(() => {});
    await migrador.comoOrg(ORG_UNACH, `
      DELETE FROM vt_session WHERE vt_identity_id = '${DIEGO_VT_IDENTITY}';
      DELETE FROM audit_event WHERE actor_identity = '${DIEGO_VT_IDENTITY}';
      DELETE FROM membership WHERE id = '${MEMBERSHIP_DIEGO_UNACH}';
      DELETE FROM vt_identity WHERE id = '${DIEGO_VT_IDENTITY}';
      DELETE FROM person WHERE id = '${DIEGO_PERSON}';
    `);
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
    expect(errAuto.error.message, "qué pasó").toMatch(/registraste tú/i);
    expect(errAuto.error.message, "y qué hacer").toMatch(/otra persona con el rol de gestor institucional/i);
    expect(errAuto.error.message, "con un solo gestor, quién da el rol").toMatch(/administración de la plataforma/i);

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
   * Concilio del 09-10-2026 (`gobernanza/gates/CONCILIO_2026-10-09_ACTA.md`),
   * «Lo que se hace», punto 1: las pruebas que acreditan que el control de dos
   * personas existe. María y Diego son gestoras institucionales de la MISMA
   * universidad; cada prueba lleva el lado que debe pasar, o se cumpliría con
   * un servicio que lo prohíbe todo.
   */
  describe("#344 punto 2, concilio del 09-10: el control de dos personas se impone", () => {
    const sello = async (id: string) =>
      (
        await migrador.comoOrg(
          ORG_UNACH,
          `SELECT validation_status, validated_at, validated_by FROM capability WHERE id = $1`,
          [id],
        )
      ).rows[0] as {
        validation_status: string;
        validated_at: Date | null;
        validated_by: string | null;
      };

    const ediciones = async (id: string) =>
      (
        await migrador.comoOrg(
          ORG_UNACH,
          `SELECT detail FROM audit_event
            WHERE event_type = 'CapabilityUpdated' AND subject_id = $1
            ORDER BY occurred_at`,
          [id],
        )
      ).rows as { detail: Record<string, unknown> }[];

    const dictaminar = (id: string, sid: string, status: string) =>
      pedir(`/capabilities/${id}/validation`, sid, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });

    const editar = (id: string, sid: string, cuerpo: Record<string, unknown>) =>
      pedir(`/capabilities/${id}`, sid, { method: "PATCH", body: JSON.stringify(cuerpo) });

    it("quien editó por última vez la capacidad de otra tampoco la valida ni la rechaza (I-15)", async () => {
      const deMaria = (await (
        await crear(SID_UNACH, { subjectType: "organizacion", title: "Registrada por María" })
      ).json()) as Capacidad;

      // Diego reescribe la capacidad de María…
      const edicion = await editar(deMaria.id, SID_UNACH_REVISOR, {
        title: "Reescrita entera por Diego",
        description: "Texto que María no escribió",
      });
      expect(edicion.status).toBe(200);
      const trasEditar = (await edicion.json()) as Capacidad;

      // …y no puede sellar su propio texto: ni validarlo ni rechazarlo.
      for (const estado of ["validada", "rechazada"]) {
        const res = await dictaminar(deMaria.id, SID_UNACH_REVISOR, estado);
        expect(res.status, `Diego manda «${estado}» sobre lo que él editó`).toBe(403);
        const err = (await res.json()) as { error: { code: string; message: string } };
        expect(err.error.code).toBe("VT_AUTH_FORBIDDEN");
        expect(err.error.message, "sin identificadores internos").not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
      }
      const fila = await sello(deMaria.id);
      expect(fila.validation_status).toBe("declarada");
      expect(fila.validated_by).toBeNull();
      // La proyección se lo había dicho ya al guardar, sin nombrar a nadie.
      expect(trasEditar.puedeValidar).toBe(false);
      expect(trasEditar.motivoNoPuedeValidar).toBeTruthy();

      // El lado que debe pasar: cuando la última edición ya no es de Diego, él
      // vuelve a ser un tercero y sí puede dictaminar.
      expect(
        (await editar(deMaria.id, SID_UNACH, { title: "Vuelta a escribir por María" })).status,
      ).toBe(200);
      const ahoraSi = await dictaminar(deMaria.id, SID_UNACH_REVISOR, "validada");
      expect(ahoraSi.status).toBe(200);
      expect((await sello(deMaria.id)).validated_by).toBe(DIEGO_VT_IDENTITY);
    });

    it("la autora no revierte el rechazo que dictaminó otra persona (I-15)", async () => {
      const deMaria = (await (
        await crear(SID_UNACH, { subjectType: "organizacion", title: "Para rechazar" })
      ).json()) as Capacidad;
      expect((await dictaminar(deMaria.id, SID_UNACH_REVISOR, "rechazada")).status).toBe(200);

      // Ni devolviéndola a «declarada» ni saltando a «en revisión».
      for (const estado of ["declarada", "en_revision"]) {
        const res = await dictaminar(deMaria.id, SID_UNACH, estado);
        expect(res.status, `María manda «${estado}» sobre su rechazada`).toBe(403);
        const err = (await res.json()) as { error: { code: string; message: string } };
        expect(err.error.code).toBe("VT_AUTH_FORBIDDEN");
      }
      const fila = await sello(deMaria.id);
      expect(fila.validation_status, "el rechazo sigue en pie").toBe("rechazada");
      expect(fila.validated_by).toBe(DIEGO_VT_IDENTITY);

      // El lado que debe pasar: quien dictaminó sí puede retirar su dictamen.
      expect((await dictaminar(deMaria.id, SID_UNACH_REVISOR, "declarada")).status).toBe(200);
      expect((await sello(deMaria.id)).validation_status).toBe("declarada");
    });

    it("la autora no quita el sello que puso otra persona (I-15)", async () => {
      const deMaria = (await (
        await crear(SID_UNACH, { subjectType: "organizacion", title: "Para sellar" })
      ).json()) as Capacidad;
      expect((await dictaminar(deMaria.id, SID_UNACH_REVISOR, "validada")).status).toBe(200);

      const res = await dictaminar(deMaria.id, SID_UNACH, "declarada");
      expect(res.status).toBe(403);
      const err = (await res.json()) as { error: { code: string; message: string } };
      expect(err.error.code).toBe("VT_AUTH_FORBIDDEN");

      const fila = await sello(deMaria.id);
      expect(fila.validation_status, "el sello sigue puesto").toBe("validada");
      expect(fila.validated_by).toBe(DIEGO_VT_IDENTITY);
      expect(fila.validated_at).toBeTruthy();

      // El lado que debe pasar: quien selló sí puede quitar su sello.
      expect((await dictaminar(deMaria.id, SID_UNACH_REVISOR, "declarada")).status).toBe(200);
      expect((await sello(deMaria.id)).validated_by).toBeNull();
    });

    it("guardar sin cambiar nada no anula el sello, no escribe y no audita (I-13 modificada)", async () => {
      const cuerpo = {
        subjectType: "unidad",
        subjectUnit: "Facultad de Agronomía",
        title: "Laboratorio de suelos",
        description: "Análisis físico y químico",
        taxonomyId: null,
      };
      const deMaria = (await (
        await crear(SID_UNACH, { ...cuerpo, taxonomyId: undefined })
      ).json()) as Capacidad;
      expect((await dictaminar(deMaria.id, SID_UNACH_REVISOR, "validada")).status).toBe(200);
      const antes = await sello(deMaria.id);

      // La página envía siempre sus campos, cambien o no. Y un espacio de más
      // no es un cambio: el servicio ya lo recorta al guardar.
      for (const igual of [cuerpo, { ...cuerpo, title: "  Laboratorio de suelos  " }]) {
        const res = await editar(deMaria.id, SID_UNACH, igual);
        expect(res.status).toBe(200);
        expect(((await res.json()) as Capacidad).validationStatus).toBe("validada");
      }

      const despues = await sello(deMaria.id);
      expect(despues.validation_status).toBe("validada");
      expect(despues.validated_by, "el sello es de quien lo puso").toBe(DIEGO_VT_IDENTITY);
      expect(despues.validated_at).toEqual(antes.validated_at);
      expect(await ediciones(deMaria.id), "sin cambio no hay evento").toHaveLength(0);
    });

    it("un cambio real sobre una capacidad «en revisión» la devuelve a «declarada» (I-13 modificada)", async () => {
      const deMaria = (await (
        await crear(SID_UNACH, { subjectType: "organizacion", title: "Para revisar" })
      ).json()) as Capacidad;
      // La autora sí puede pedir revisión de la suya.
      expect((await dictaminar(deMaria.id, SID_UNACH, "en_revision")).status).toBe(200);

      // Sin cambio real, sigue en revisión…
      const igual = await editar(deMaria.id, SID_UNACH, { title: "Para revisar" });
      expect(igual.status).toBe(200);
      expect(((await igual.json()) as Capacidad).validationStatus).toBe("en_revision");

      // …y con uno, lo que se pidió revisar ya no es lo que hay.
      const res = await editar(deMaria.id, SID_UNACH, { title: "Para revisar, corregida" });
      expect(res.status).toBe(200);
      expect(((await res.json()) as Capacidad).validationStatus).toBe("declarada");
      expect((await sello(deMaria.id)).validation_status).toBe("declarada");

      // Un solo evento de edición —el que cambió algo— y con su código.
      const eventos = await ediciones(deMaria.id);
      expect(eventos).toHaveLength(1);
      expect(eventos[0]!.detail).toEqual({
        subjectId: deMaria.id,
        code: "revision_reiniciada",
        previous: "en_revision",
      });
    });

    it("anular un sello editando deja el código en la bitácora, y quién editó en la fila", async () => {
      const deMaria = (await (
        await crear(SID_UNACH, { subjectType: "organizacion", title: "Sellada y luego editada" })
      ).json()) as Capacidad;
      expect((await dictaminar(deMaria.id, SID_UNACH_REVISOR, "validada")).status).toBe(200);

      const res = await editar(deMaria.id, SID_UNACH, { description: "Texto nuevo de María" });
      expect(res.status).toBe(200);
      expect(((await res.json()) as Capacidad).validationStatus).toBe("declarada");

      const eventos = await ediciones(deMaria.id);
      expect(eventos).toHaveLength(1);
      expect(eventos[0]!.detail).toEqual({
        subjectId: deMaria.id,
        code: "sello_anulado",
        previous: "validada",
      });
      expect(JSON.stringify(eventos[0]!.detail), "códigos, no el texto").not.toMatch(/Texto nuevo/);

      const fila = (
        await migrador.comoOrg(ORG_UNACH, `SELECT updated_by, validated_by FROM capability WHERE id = $1`, [
          deMaria.id,
        ])
      ).rows[0] as { updated_by: string | null; validated_by: string | null };
      expect(fila.updated_by).toBe(MARIA_VT_IDENTITY);
      expect(fila.validated_by).toBeNull();
    });

    it("la proyección le dice a cada una qué puede hacer, sin nombrar a nadie", async () => {
      const deMaria = (await (
        await crear(SID_UNACH, { subjectType: "organizacion", title: "Para la proyección" })
      ).json()) as Capacidad & Record<string, unknown>;
      // Recién registrada: nace sin editor y se puede pedir su revisión.
      expect(deMaria.puedePedirRevision).toBe(true);
      expect(deMaria.puedeQuitarValidacion).toBe(false);

      expect((await dictaminar(deMaria.id, SID_UNACH_REVISOR, "validada")).status).toBe(200);
      const leer = async (sid: string) =>
        (await (await pedir(`/capabilities/${deMaria.id}`, sid)).json()) as Record<string, unknown>;

      const paraMaria = await leer(SID_UNACH);
      expect(paraMaria.puedeQuitarValidacion, "el sello es de Diego").toBe(false);
      expect(paraMaria.motivoNoPuedeQuitarValidacion).toMatch(/quitar la validación/i);
      expect(paraMaria.puedePedirRevision).toBe(false);

      const paraDiego = await leer(SID_UNACH_REVISOR);
      expect(paraDiego.puedeQuitarValidacion).toBe(true);
      expect(paraDiego.motivoNoPuedeQuitarValidacion).toBeNull();

      for (const dto of [paraMaria, paraDiego]) {
        const json = JSON.stringify(dto);
        expect(json).not.toContain(DIEGO_VT_IDENTITY);
        expect(json).not.toContain(MARIA_VT_IDENTITY);
        expect(json).not.toMatch(/createdBy|updatedBy|validatedBy/);
      }

      // Desde otra organización, compartida: nada de esto, ni motivo.
      await pedir(`/capabilities/${deMaria.id}/visibility`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({ visibility: "ecosistema" }),
      });
      const paraUbb = (await (
        await pedir(`/capabilities/${deMaria.id}`, SID_UBB)
      ).json()) as Record<string, unknown>;
      expect(paraUbb).toMatchObject({
        puedeValidar: false,
        motivoNoPuedeValidar: null,
        puedePedirRevision: false,
        puedeQuitarValidacion: false,
        motivoNoPuedeQuitarValidacion: null,
      });
    });
  });
});
