/**
 * M09 de punta a punta con PostgreSQL real.
 *
 * Lo que aquí se mide y no se puede medir con un `tx` falso: que el nombre de
 * una persona de OTRA organización no sale por la consulta. `person` no está
 * bajo RLS, así que el recorte lo hace un `CASE WHEN` dentro del SQL; con un
 * doble, ese SQL nunca se ejecuta y el test no probaría nada.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { MIN_ACTA, MIN_ACUERDO } from "@vt/contracts";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_UNACH = "5f000000-0000-4000-8000-00000000a001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000a002";

/**
 * Una SEGUNDA persona de UnACh, colega de María y ajena a la reunión. Sin ella
 * RF-007 no se puede probar: con una sola cuenta por organización, «lo ve todo
 * el instituto» y «lo ven sus participantes» dan el mismo resultado y el
 * requisito parece cumplido esté implementado o no.
 */
const SID_COLEGA = "5f000000-0000-4000-8000-00000000a003";
const PERSONA_COLEGA = "a9990000-0000-4000-8000-0000000009c1";
const IDENT_COLEGA = "a9990000-0000-4000-8000-0000000009c2";
const MEMB_COLEGA = "a9990000-0000-4000-8000-0000000009c3";

interface Reunion {
  id: string;
  title: string;
  subjectType: string | null;
}
interface Participante {
  fullName: string | null;
  externalLabel: string | null;
  organizationName: string | null;
  role: string;
}

describe("M09: reuniones por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let proyecto = "";
  /** Proyecto de UnACh SIN fila en `project_organization` para Agrícola (negativo RF-002). */
  let proyectoSoloUnach = "";

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const crearReunion = async (sid: string, cuerpo: Record<string, unknown>) =>
    pedir("/meetings", sid, { method: "POST", body: JSON.stringify(cuerpo) });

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

    // El colega de María. `person`, `vt_identity` y `membership` son el plano de
    // identidad global (ADR-045) y no llevan RLS: se siembran sin tenant.
    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
    await migrador.sinTenant(
      `INSERT INTO person (id, full_name) VALUES ($1, 'Colega de Vinculación')
         ON CONFLICT (id) DO NOTHING`,
      [PERSONA_COLEGA],
    );
    await migrador.sinTenant(
      `INSERT INTO vt_identity (id, person_id) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`,
      [IDENT_COLEGA, PERSONA_COLEGA],
    );
    // comoOrg y no sinTenant: desde 0073 (#254) membership se escribe con el
    // inquilino de su organización, también para vt_migrator.
    await migrador.comoOrg(
      ORG_UNACH,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role)
       VALUES ($1, $2, $3, 'gestor_institucional') ON CONFLICT (id) DO NOTHING`,
      [MEMB_COLEGA, IDENT_COLEGA, ORG_UNACH],
    );
    await svc.registerFixture(SID_COLEGA, {
      identityId: IDENT_COLEGA,
      organizationId: ORG_UNACH,
      membershipId: MEMB_COLEGA,
    });

    // Todo lo que preparan y limpian estos fixtures es de UnACh: el proyecto, sus
    // reuniones y su co-ejecución. `project_organization` no lleva tenant propio
    // y su política mira al proyecto, así que la fila de Agrícola también entra
    // con el tenant de UnACh puesto.

    // Un proyecto de UnACh con Agrícola como co-ejecutora: es lo que hace
    // alcanzable a Rodrigo desde una reunión de UnACh. Desde la 0128 (D13) el
    // participante SÍ lee el proyecto compartido vía `project_organization`.
    const p = (
      await migrador.query(
        `INSERT INTO project (organization_id, created_by, title)
         VALUES ($1, $2, 'Proyecto con reuniones') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    proyecto = p.id;
    await migrador.query(
      `INSERT INTO project_organization (project_id, organization_id, role)
       VALUES ($1, $2, 'coejecutora')`,
      [proyecto, ORG_AGRICOLA_LAS_VEGAS],
    );

    // Segundo proyecto de UnACh sin participación de Agrícola: sirve al negativo
    // RF-002 (tras 0128 el compartido ya no es 404 para la co-ejecutora).
    const pSolo = (
      await migrador.query(
        `INSERT INTO project (organization_id, created_by, title)
         VALUES ($1, $2, 'Proyecto solo UnACh (sin Agrícola)') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    proyectoSoloUnach = pSolo.id;
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM meeting WHERE organization_id = $1`, [ORG_UNACH]);
    await migrador.query(`DELETE FROM project WHERE id = $1`, [proyecto]);
    await migrador.query(`DELETE FROM project WHERE id = $1`, [proyectoSoloUnach]);
    // El colega se retira en orden inverso al que se sembró, y eso incluye lo
    // que APUNTA a él. Las dos veces que este afterAll se rompió, el archivo
    // salió ROJO con todos sus tests en verde —«Tests 18 passed / Test Files 1
    // failed»—, que es la forma más silenciosa de romper una suite:
    //   · `vt_session.active_membership_id` → su sesión;
    //   · `audit_event.actor_identity` → lo que registró mientras el control
    //     todavía no existía, y lo que registrará el día que se rompa.
    await migrador.sinTenant(`DELETE FROM vt_session WHERE active_membership_id = $1`, [
      MEMB_COLEGA,
    ]);
    await migrador.query(`DELETE FROM audit_event WHERE actor_identity = $1`, [IDENT_COLEGA]);
    await migrador.comoOrg(ORG_UNACH, `DELETE FROM membership WHERE id = $1`, [MEMB_COLEGA]);
    await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [IDENT_COLEGA]);
    await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [PERSONA_COLEGA]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("una reunión cuelga de un proyecto visible (RF-001, RF-002)", async () => {
    const res = await crearReunion(SID_UNACH, {
      title: "Kickoff con la cooperativa",
      heldAt: "2026-09-01T15:00:00.000Z",
      subjectType: "project",
      subjectId: proyecto,
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as Reunion).subjectType).toBe("project");
  });

  it("y de un proyecto que no se ve, no (RF-002)", async () => {
    // Tras 0128 Agrícola SÍ ve el proyecto compartido (co-ejecutora). El negativo
    // usa un segundo proyecto de UnACh SIN fila en project_organization para
    // Agrícola: existe, pero desde Agrícola es 404 indistinguible. Con un uuid
    // inventado el 404 vendría de que no existe y el test no probaría nada.
    const res = await crearReunion(SID_AGRICOLA, {
      title: "Intrusa",
      heldAt: "2026-09-01T15:00:00.000Z",
      subjectType: "project",
      subjectId: proyectoSoloUnach,
    });
    expect(res.status).toBe(404);
  });

  it("RF-003: el nombre de alguien de otra organización NO se resuelve", async () => {
    // Rodrigo es alcanzable —Agrícola co-ejecuta el proyecto— así que se puede
    // ANOTAR que asistió. Lo que no sale es su nombre: `person.full_name` es
    // CL-2 y el sistema no revela nombres que quien pregunta no supiera ya.
    const reunion = (await (
      await crearReunion(SID_UNACH, {
        title: "Con la co-ejecutora",
        heldAt: "2026-09-02T15:00:00.000Z",
        subjectType: "project",
        subjectId: proyecto,
      })
    ).json()) as Reunion;

    const propio = await pedir(`/meetings/${reunion.id}/participants`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: MEMBERSHIP_MARIA_UNACH, role: "convoca" }),
    });
    expect(propio.status).toBe(201);

    const ajeno = await pedir(`/meetings/${reunion.id}/participants`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: MEMBERSHIP_RODRIGO_AGRICOLA }),
    });
    expect(ajeno.status, "es alcanzable: co-ejecuta el proyecto").toBe(201);

    const lista = (await ajeno.json()) as Participante[];
    const dePropia = lista.find((p) => p.role === "convoca")!;
    const deAjena = lista.find((p) => p.role === "asistente")!;

    expect(dePropia.fullName, "de mi organización, sí").toBeTruthy();
    expect(deAjena.fullName, "de otra organización, no").toBeNull();
    expect(deAjena.organizationName, "pero sí de dónde venía").toBeTruthy();
    expect(JSON.stringify(lista)).not.toMatch(/Rodrigo/i);

    /*
     * Y la LECTURA dice lo mismo que la escritura (#312). Hasta el 05-10-2026
     * ninguna suite pedía `GET /meetings/{id}/participants` con éxito: la
     * pantalla lo usa al abrir la reunión, y su respuesta no se había comparado
     * nunca con el contrato. El recorte del nombre ajeno tiene que valer también
     * aquí, que es por donde se vuelve a mirar.
     */
    const leida = await pedir(`/meetings/${reunion.id}/participants`, SID_UNACH);
    expect(leida.status).toBe(200);
    const deVuelta = (await leida.json()) as Participante[];
    expect(deVuelta).toEqual(lista);
    expect(JSON.stringify(deVuelta)).not.toMatch(/Rodrigo/i);
  });

  it("una membresía NO alcanzable se rechaza: sería un traductor de uuid a nombre", async () => {
    // Sin proyecto que las relacione, Carla de la UBB no es alcanzable desde una
    // reunión de UnACh.
    const suelta = (
      /*
       * Una de fuera: desde la 0075 (#263) `membership` no se lee sin
       * autoridad, así que se pregunta a cada organización con su inquilino.
       *
       * VIGENTE y con `ORDER BY`, añadido el 08-09-2026. Sin lo primero podía
       * tocarle la membresía REVOCADA del corpus, y entonces esta prueba pasaba
       * POR EL MOTIVO EQUIVOCADO: inalcanzable por estar revocada, no por ser de
       * otra organización sin proyecto que la relacione, que es lo que dice
       * defender. Sin lo segundo, cuál toca depende del orden FÍSICO de las
       * filas — su hermana de `practicas-http.test.ts` se puso roja justo así el
       * día que una escritura nueva sobre `membership` movió esas filas de sitio.
       */
      await migrador.leerEnCadaOrganizacion<{ id: string }>(
        `SELECT id FROM membership
          WHERE organization_id NOT IN ($1, $2)
            AND status = 'active'
            AND valid_from <= now()
            AND (valid_until IS NULL OR valid_until > now())
          ORDER BY id
          LIMIT 1`,
        [ORG_UNACH, ORG_AGRICOLA_LAS_VEGAS],
      )
    ).sort((a, b) => a.id.localeCompare(b.id))[0] as { id: string } | undefined;
    expect(suelta?.id, "hace falta una membresía VIGENTE de otra organización").toBeTruthy();

    const reunion = (await (
      await crearReunion(SID_UNACH, { title: "Suelta", heldAt: "2026-09-03T15:00:00.000Z" })
    ).json()) as Reunion;

    const res = await pedir(`/meetings/${reunion.id}/participants`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: suelta!.id }),
    });
    // 404 y no 400 desde la 0075 (#263, ADR-077): sin proyecto que la
    // relacione, la base no deja ver esa membresía, y la respuesta es la misma
    // que ante una que no existe. Sigue diciendo qué hacer.
    expect(res.status).toBe(404);
    expect(((await res.json()) as any).error.message).toMatch(/nombre/i);
  });

  it("quien no tiene cuenta se anota por su nombre (RF-003)", async () => {
    const reunion = (await (
      await crearReunion(SID_UNACH, { title: "Con la comunidad", heldAt: "2026-09-04T15:00:00.000Z" })
    ).json()) as Reunion;

    const res = await pedir(`/meetings/${reunion.id}/participants`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        externalLabel: "Presidenta de la cooperativa",
        role: "contraparte",
      }),
    });
    expect(res.status).toBe(201);
    const lista = (await res.json()) as Participante[];
    expect(lista[0]!.externalLabel).toBe("Presidenta de la cooperativa");
    expect(lista[0]!.fullName).toBeNull();
  });

  it("acuerdos: nacen abiertos, se cierran con fecha y no dos veces (RF-004, RF-009)", async () => {
    const reunion = (await (
      await crearReunion(SID_UNACH, { title: "Con acuerdos", heldAt: "2026-09-05T15:00:00.000Z" })
    ).json()) as Reunion;

    const corto = await pedir(`/meetings/${reunion.id}/agreements`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ description: "hablar" }),
    });
    expect(corto.status, "un acuerdo sin enunciar no se puede exigir").toBe(400);
    expect(((await corto.json()) as { error: { message: string } }).error.message).toContain(
      `al menos ${MIN_ACUERDO} caracteres`,
    );

    const res = await pedir(`/meetings/${reunion.id}/agreements`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        description: "La cooperativa entrega el listado de socios antes del 15.",
        dueOn: "2026-09-15",
      }),
    });
    expect(res.status).toBe(201);
    const acuerdo = (await res.json()) as { id: string; status: string; completedAt: string | null };
    expect(acuerdo.status).toBe("abierto");
    expect(acuerdo.completedAt).toBeNull();

    const cierre = await pedir(`/meeting-agreements/${acuerdo.id}/actions/close`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ status: "cumplido" }),
    });
    expect(cierre.status).toBe(200);
    expect(((await cierre.json()) as { completedAt: string }).completedAt).toBeTruthy();

    const otra = await pedir(`/meeting-agreements/${acuerdo.id}/actions/close`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ status: "incumplido" }),
    });
    expect(otra.status).toBe(409);
  });

  it("el plazo de un acuerdo sale como DÍA y no como instante", async () => {
    // `due_on` es un `date`: un día de calendario, no un momento. `pg` lo
    // entrega como Date a medianoche LOCAL del proceso y al serializar sale
    // «2026-09-15T03:00:00.000Z» con el API en Chile, o «…T00:00:00.000Z» con el
    // API en UTC. Las dos cosas se corren un día en algún navegador, y la
    // segunda se corre un día en el navegador de Chillán, que es el que importa.
    // Es el mismo corte que M13 ya hizo en `comoDia` de funding.controller.ts.
    const reunion = (await (
      await crearReunion(SID_UNACH, { title: "Con plazo", heldAt: "2026-09-07T15:00:00.000Z" })
    ).json()) as Reunion;

    const acuerdo = (await (
      await pedir(`/meetings/${reunion.id}/agreements`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({
          description: "La cooperativa entrega el listado de socios antes del 15.",
          dueOn: "2026-09-15",
        }),
      })
    ).json()) as { id: string; dueOn: string | null };
    expect(acuerdo.dueOn, "al crearlo").toBe("2026-09-15");

    // Y al releerlo: dos caminos distintos hacia el mismo campo, y uno solo
    // arreglado dejaría la pantalla contando dos fechas para el mismo plazo.
    const lista = (await (
      await pedir(`/meetings/${reunion.id}/agreements`, SID_UNACH)
    ).json()) as { id: string; dueOn: string | null }[];
    expect(lista.find((a) => a.id === acuerdo.id)?.dueOn, "al listarlos").toBe("2026-09-15");

    // Y al cerrarlo, que es el tercero.
    const cerrado = (await (
      await pedir(`/meeting-agreements/${acuerdo.id}/actions/close`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({ status: "cumplido" }),
      })
    ).json()) as { dueOn: string | null };
    expect(cerrado.dueOn, "al cerrarlo").toBe("2026-09-15");
  });

  it("actas: se emiten versiones, no se reescriben (RF-008)", async () => {
    const reunion = (await (
      await crearReunion(SID_UNACH, { title: "Con actas", heldAt: "2026-09-06T15:00:00.000Z" })
    ).json()) as Reunion;

    // #280: un acta por debajo del mínimo dice cuánto falta, no sólo «necesita contenido».
    const corta = await pedir(`/meetings/${reunion.id}/minutes`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ content: `  ${"x".repeat(MIN_ACTA - 1)}  ` }),
    });
    expect(corta.status).toBe(400);
    expect(((await corta.json()) as { error: { message: string } }).error.message).toContain(
      `al menos ${MIN_ACTA} caracteres`,
    );

    const v1 = await pedir(`/meetings/${reunion.id}/minutes`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ content: "Acta de la sesión, versión inicial." }),
    });
    expect(((await v1.json()) as { version: number }).version).toBe(1);

    const v2 = await pedir(`/meetings/${reunion.id}/minutes`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ content: "Acta corregida tras revisión de la contraparte." }),
    });
    expect(((await v2.json()) as { version: number }).version).toBe(2);

    // Las dos siguen ahí: corregir no borra lo anterior.
    const todas = (await (
      await pedir(`/meetings/${reunion.id}/minutes`, SID_UNACH)
    ).json()) as { version: number }[];
    expect(todas.map((m) => m.version)).toEqual([2, 1]);

    // Y la base tampoco deja reescribirla, aunque el servicio quisiera.
    //
    // Esto se comprobaba con `SET ROLE vt_app_runtime; UPDATE ...` desde el
    // migrador, y sobre una base como manda ADR-043 eso ya no mide nada: a
    // vt_migrator se le concede vt_app_runtime con INHERIT FALSE y SET FALSE,
    // así que el SET ROLE se rechaza ANTES del UPDATE y el error que sale es
    // «permission denied to set role», que también casaba con el regex. Verde
    // sin haber tocado meeting_minutes. Se mira el permiso directamente, y por
    // los dos lados: lo que el append-only concede y lo que niega.
    const permisos = (
      await migrador.sinTenant<{
        selecciona: boolean;
        inserta: boolean;
        actualiza: boolean;
        borra: boolean;
      }>(
        `SELECT has_table_privilege('vt_app_runtime', 'meeting_minutes', 'SELECT') AS selecciona,
                has_table_privilege('vt_app_runtime', 'meeting_minutes', 'INSERT') AS inserta,
                has_table_privilege('vt_app_runtime', 'meeting_minutes', 'UPDATE') AS actualiza,
                has_table_privilege('vt_app_runtime', 'meeting_minutes', 'DELETE') AS borra`,
      )
    ).rows[0]!;
    expect(permisos.selecciona, "un acta se lee").toBe(true);
    expect(permisos.inserta, "y se emite otra versión").toBe(true);
    expect(permisos.actualiza, "meeting_minutes no tiene UPDATE concedido").toBe(false);
    expect(permisos.borra, "ni DELETE: un acta no se retira").toBe(false);
  });

  it("un identificador con forma de basura contesta 404, no 500", async () => {
    // `SELECT … WHERE id = $1` con algo que no es uuid revienta en PostgreSQL
    // con «invalid input syntax for type uuid» y sale como 500. Dos motivos
    // para no dejarlo: un 500 en la pantalla no dice nada al que lo ve, y —lo
    // que importa— el error cambia según la FORMA del identificador, así que un
    // 404 pasa a distinguirse de un 500 y eso ya filtra qué identificadores
    // tienen forma válida. Es el mismo corte que M06 hace en `leerConvenio`.
    const rutas: [string, RequestInit][] = [
      ["/meetings?subjectType=project&subjectId=no-es-uuid", {}],
      ["/meetings/no-es-uuid/participants", {}],
      ["/meetings/no-es-uuid/agreements", {}],
      ["/meetings/no-es-uuid/minutes", {}],
      [
        "/meeting-agreements/no-es-uuid/actions/close",
        { method: "POST", body: JSON.stringify({ status: "cumplido" }) },
      ],
    ];
    for (const [ruta, init] of rutas) {
      const res = await pedir(ruta, SID_UNACH, init);
      expect(res.status, ruta).not.toBe(500);
    }

    // Y el filtro por objeto con un id mal formado no revienta: devuelve nada,
    // que es lo que hay que enseñar cuando no hay nada.
    const filtrada = await pedir(
      "/meetings?subjectType=project&subjectId=no-es-uuid",
      SID_UNACH,
    );
    expect(filtrada.status).toBe(200);
    expect((await filtrada.json()) as Reunion[]).toEqual([]);
  });

  it("una reunión sin fecha válida se rechaza antes de llegar a la base", async () => {
    // `heldAt` era el único campo que `crearReunion` exigía sin validar: llegaba
    // crudo al INSERT y PostgreSQL lo rechazaba con un 500.
    const res = await crearReunion(SID_UNACH, {
      title: "Cuando fue",
      heldAt: "ayer por la tarde",
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error.message).toMatch(/fecha/i);
  });

  it("anotar dos veces a la misma persona es un conflicto, no una caída", async () => {
    // El DDL lo impide —`meeting_participant_unico`— y hasta ahora la violación
    // de la restricción subía tal cual: 500. Quien minuta hace justo esto,
    // porque no ve si ya la había anotado.
    const reunion = (await (
      await crearReunion(SID_UNACH, {
        title: "Con repetido",
        heldAt: "2026-09-08T15:00:00.000Z",
      })
    ).json()) as Reunion;

    const primera = await pedir(`/meetings/${reunion.id}/participants`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: MEMBERSHIP_MARIA_UNACH }),
    });
    expect(primera.status, "el lado que debe pasar").toBe(201);

    const segunda = await pedir(`/meetings/${reunion.id}/participants`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: MEMBERSHIP_MARIA_UNACH }),
    });
    expect(segunda.status).toBe(409);
    expect(((await segunda.json()) as any).error.message).toMatch(/ya (está|esta)/i);
  });

  // ───────────────────────────────────────── RF-007: controlar visibilidad
  //
  // `visibility` acepta 'participantes' y hasta ahora no lo imponía nadie: RLS
  // sólo separa organizaciones y ninguna consulta miraba el campo. Era
  // exactamente lo que la migración 0013 se había prohibido a sí misma —«una
  // etiqueta que promete un límite que no impone»— por tercera vez en el
  // repositorio.
  //
  // El límite: una reunión reservada la alcanzan quien la registró y quienes
  // figuran como participantes. Lo demás de la organización, no.
  describe("RF-007: una reunión reservada es de sus participantes", () => {
    let reservada = "";
    let abierta = "";

    beforeAll(async () => {
      reservada = ((await (
        await crearReunion(SID_UNACH, {
          title: "Reservada a sus participantes",
          heldAt: "2026-09-09T15:00:00.000Z",
          visibility: "participantes",
        })
      ).json()) as Reunion).id;
      await pedir(`/meetings/${reservada}/participants`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({ membershipId: MEMBERSHIP_MARIA_UNACH, role: "convoca" }),
      });
      await pedir(`/meetings/${reservada}/minutes`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({ content: "Acta reservada: lo que se dijo no sale de aquí." }),
      });

      abierta = ((await (
        await crearReunion(SID_UNACH, {
          title: "Abierta al instituto",
          heldAt: "2026-09-10T15:00:00.000Z",
        })
      ).json()) as Reunion).id;
    });

    it("EL LADO QUE DEBE PASAR: lo institucional lo sigue viendo todo el instituto", async () => {
      // Sin esto el control estaría «probado» por una implementación que
      // esconde todas las reuniones, que es la forma más fácil de pasar.
      const lista = (await (await pedir("/meetings", SID_COLEGA)).json()) as Reunion[];
      expect(lista.some((m) => m.id === abierta), "la abierta").toBe(true);
      expect((await pedir(`/meetings/${abierta}/minutes`, SID_COLEGA)).status).toBe(200);
    });

    it("y quien participa alcanza la suya", async () => {
      const lista = (await (await pedir("/meetings", SID_UNACH)).json()) as Reunion[];
      expect(lista.some((m) => m.id === reservada)).toBe(true);
      expect((await pedir(`/meetings/${reservada}/minutes`, SID_UNACH)).status).toBe(200);
    });

    it("EL LADO QUE DEBE FALLAR: el colega que no participa no la ve ni en la lista", async () => {
      const lista = (await (await pedir("/meetings", SID_COLEGA)).json()) as Reunion[];
      expect(lista.some((m) => m.id === reservada)).toBe(false);
    });

    it("ni alcanza su acta, sus acuerdos o sus participantes conociendo el id", async () => {
      // «Aunque conozca su identificador» es el caso rector de ADR-003: que no
      // salga en la lista no es un control, es una omisión.
      for (const cola of ["minutes", "agreements", "participants"]) {
        const res = await pedir(`/meetings/${reservada}/${cola}`, SID_COLEGA);
        expect(res.status, cola).toBe(404);
      }
    });

    it("ni le cuelga un acuerdo o una versión del acta", async () => {
      const acuerdo = await pedir(`/meetings/${reservada}/agreements`, SID_COLEGA, {
        method: "POST",
        body: JSON.stringify({ description: "Un acuerdo que no le corresponde poner." }),
      });
      expect(acuerdo.status).toBe(404);

      const acta = await pedir(`/meetings/${reservada}/minutes`, SID_COLEGA, {
        method: "POST",
        body: JSON.stringify({ content: "Una versión del acta escrita desde fuera." }),
      });
      expect(acta.status).toBe(404);
    });

    it("ni cierra un acuerdo suyo conociendo el id del acuerdo", async () => {
      // `cerrarAcuerdo` localiza por el id del ACUERDO, no por el de la reunión:
      // sin comprobar la reunión, la puerta de atrás quedaba abierta.
      const acuerdo = (await (
        await pedir(`/meetings/${reservada}/agreements`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ description: "La contraparte entrega el listado firmado." }),
        })
      ).json()) as { id: string };

      const res = await pedir(`/meeting-agreements/${acuerdo.id}/actions/close`, SID_COLEGA, {
        method: "POST",
        body: JSON.stringify({ status: "cumplido" }),
      });
      expect(res.status).toBe(404);

      // Y quien sí participa lo cierra: el otro lado.
      const suyo = await pedir(`/meeting-agreements/${acuerdo.id}/actions/close`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({ status: "cumplido" }),
      });
      expect(suyo.status).toBe(200);
    });
  });

  it("la reunión de otra organización no se ve (RLS)", async () => {
    const res = await pedir("/meetings", SID_AGRICOLA);
    expect(res.status).toBe(200);
    const filas = (await res.json()) as Reunion[];
    expect(filas.every((m) => m.title !== "Kickoff con la cooperativa")).toBe(true);
  });

  it("el listado dice CUANTAS reuniones hay, no solo las que caben", async () => {
    /*
     * Tercero de la tanda. Misma forma que convenios y proyectos —decision del
     * dueno del 12-09-2026—: `X-Total-Count` mas `limit`/`offset`.
     *
     * Este listado es el mas enredado de los tres: sus parametros son dinamicos
     * —$1 es siempre la identidad, y el filtro por sujeto anade $2 y $3—, asi que
     * el LIMIT no puede ir con un numero fijo.
     */
    for (const n of ["Paginacion reunion uno", "Paginacion reunion dos", "Paginacion reunion tres"]) {
      await crearReunion(SID_UNACH, { title: n, heldAt: "2026-09-01T15:00:00.000Z" });
    }

    const res = await pedir("/meetings?limit=2", SID_UNACH);
    expect(res.status).toBe(200);
    expect(((await res.json()) as unknown[]).length, "el limite manda sobre el cuerpo").toBe(2);
    expect(
      Number(res.headers.get("X-Total-Count")),
      "sin esta cabecera, una pagina llena y una lista completa se leen igual",
    ).toBeGreaterThanOrEqual(3);
    expect(res.headers.get("X-Limit")).toBe("2");
  });

  it("y un id de sujeto mal formado sigue dando cero, tambien en el total", async () => {
    /*
     * La consulta tiene una salida temprana: con un `subjectId` que no es uuid
     * devuelve [] en vez de dejar que el `=` de PostgreSQL reviente con un 500.
     * El contador TIENE que respetarla. Si no, la pantalla ensena cero filas y a
     * la vez dice «de 47», que es afirmar que hay 47 escondidas que no existen.
     */
    const res = await pedir("/meetings?subjectType=project&subjectId=no-es-uuid", SID_UNACH);
    expect(res.status).toBe(200);
    expect(((await res.json()) as unknown[]).length).toBe(0);
    expect(
      Number(res.headers.get("X-Total-Count")),
      "el total ignora la salida temprana: dice que hay filas donde no las hay",
    ).toBe(0);
  });

});
