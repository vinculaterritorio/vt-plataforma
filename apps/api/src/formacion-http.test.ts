/**
 * M08 de punta a punta con PostgreSQL real y dos organizaciones.
 *
 * La pregunta difícil del módulo es RF-003: «agregar brechas compatibles de
 * VARIAS organizaciones». Agrupar la brecha de una empresa con la de otra revela
 * que ambas tienen ese hueco, y eso no lo decide quien agrupa. Aquí se comprueba
 * que agrupar una brecha que su dueña NO compartió se rechaza, y que agrupar la
 * que sí compartió funciona: sin las dos mitades, la primera se cumpliría no
 * dejando agrupar nunca.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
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
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000f301"; // tiene las brechas
const SID_UNACH = "5f000000-0000-4000-8000-00000000f302"; // agrupa y forma

interface Brecha {
  id: string;
  scopeType: string;
  scopeLabel: string | null;
  visibility: string;
  clusterable: boolean;
}
interface Oferta {
  id: string;
  status: string;
}
interface Participacion {
  id: string;
  status: string;
  result: string | null;
  resultNote: string | null;
  completedOn: string | null;
}

describe("M08: formación continua por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  /**
   * Conexión con el rol de la aplicación, para preguntarle a la base cosas que
   * el API no expone: si un control lo impone el motor o sólo el servicio, por
   * HTTP se ve idéntico.
   */
  let runtime: Pool;
  let compartida = "";
  let reservada = "";
  let grupo = "";
  let oferta = "";
  let participacion = "";
  let delatora = "";
  let porCompartir = "";
  let retirable = "";
  let retirable2 = "";
  /** Para acotar la auditoría a esta corrida: `audit_event` es append-only. */
  let arrancoEn = "";

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
    runtime = new Pool({ connectionString: process.env.DATABASE_URL!, max: 1 });
    // audit_event.occurred_at usa el reloj de PostgreSQL. El inicio debe usar
    // ese mismo reloj: un desfase del host excluye eventos iniciales válidos.
    // Conservar el texto evita truncar los microsegundos al pasar por Date.
    const inicio = await migrador.query(`SELECT clock_timestamp()::text AS inicio`);
    arrancoEn = (inicio.rows[0] as { inicio: string }).inicio;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
  });

  afterAll(async () => {
    // En orden de dependencia: los vínculos primero. Borrar de golpe deja el
    // archivo en rojo con todos los tests en verde, que ya pasó aquí.
    //
    // Y con el tenant puesto. Antes esto era un `Pool` pelado como vt_migrator,
    // que NO es superusuario y sí está sujeto a FORCE ROW LEVEL SECURITY: sin
    // `vt.organization_id`, `organization_id = vt_current_org()` es NULL y no
    // borraba ni una fila. Se vio contando antes y después de dos corridas
    // seguidas: 3 brechas, 6 brechas. Los ocho tests en verde las dos veces.
    await migrador.query(`DELETE FROM training_gap_cluster_member WHERE cluster_id IN (
      SELECT id FROM training_gap_cluster WHERE organization_id = $1)`, [ORG_UNACH]);
    await migrador.query(`DELETE FROM training_gap_cluster WHERE organization_id = $1`, [
      ORG_UNACH,
    ]);
    await migrador.query(`DELETE FROM training_offer_gap WHERE offer_id IN (
      SELECT id FROM training_offer WHERE organization_id = $1)`, [ORG_UNACH]);
    await migrador.query(`DELETE FROM training_enrollment WHERE organization_id = $1`, [
      ORG_UNACH,
    ]);
    await migrador.query(`DELETE FROM training_offer WHERE organization_id = $1`, [ORG_UNACH]);
    await migrador.query(`DELETE FROM training_gap WHERE organization_id = $1`, [ORG_UNACH]);
    await migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `DELETE FROM training_gap WHERE organization_id = $1`,
      [ORG_AGRICOLA_LAS_VEGAS],
    );

    // Y se comprueba que borró. Una limpieza que no limpia se ve igual que una
    // que sí: en verde. Cada consulta va con SU tenant —sin tenant el conteo
    // daría cero siempre y este control no controlaría nada—.
    const quedan: string[] = [];
    for (const tabla of [
      "training_gap_cluster_member",
      "training_gap_cluster",
      "training_offer_gap",
      "training_enrollment",
      "training_offer",
      "training_gap",
    ]) {
      for (const org of [ORG_UNACH, ORG_AGRICOLA_LAS_VEGAS]) {
        const r = await migrador.comoOrg(org, `SELECT count(*)::int AS n FROM ${tabla}`);
        const n = (r.rows[0] as { n: number }).n;
        if (n > 0) quedan.push(`${tabla} (${org}): ${n}`);
      }
    }
    await migrador.end();
    await runtime.end();
    await app.close();
    await closePool();
    if (quedan.length > 0) {
      throw new Error(`la limpieza no limpió: ${quedan.join(", ")}`);
    }
  });

  it("una brecha tiene UN ámbito, no dos (RF-002)", async () => {
    const dosAmbitos = await pedir("/training/gaps", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        title: "Las dos cosas",
        scopeType: "sector",
        scopeLabel: "Agroindustria",
        scopeOrganizationId: ORG_AGRICOLA_LAS_VEGAS,
      }),
    });
    expect(dosAmbitos.status).toBe(400);

    const res = await pedir("/training/gaps", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        title: "Manejo de cadena de frío",
        scopeType: "sector",
        scopeLabel: "Agroindustria",
        headcount: 12,
        visibility: "ecosistema",
      }),
    });
    expect(res.status).toBe(201);
    const b = (await res.json()) as Brecha;
    compartida = b.id;
    expect(b.clusterable).toBe(true);
  });

  it("una brecha que no se comparte no es agrupable", async () => {
    const res = await pedir("/training/gaps", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        title: "Uso interno del ERP",
        scopeType: "empresa",
        scopeOrganizationId: ORG_AGRICOLA_LAS_VEGAS,
        visibility: "institucional",
      }),
    });
    expect(res.status).toBe(201);
    const b = (await res.json()) as Brecha;
    reservada = b.id;
    expect(b.clusterable).toBe(false);
  });

  it("agrupar sólo alcanza a lo que su dueña compartió (RF-003)", async () => {
    const g = await pedir("/training/clusters", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ title: "Cadena de frío en Ñuble" }),
    });
    expect(g.status).toBe(201);
    grupo = ((await g.json()) as { id: string }).id;

    // El lado que debe fallar: la reservada ni siquiera se ve desde aquí, así
    // que la respuesta es no-encontrado, no «prohibido» (B3 §33).
    const noComparte = await pedir(`/training/clusters/${grupo}/members`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ gapId: reservada }),
    });
    expect(noComparte.status).toBe(404);

    // El lado que debe pasar: sin él, lo anterior se cumpliría no dejando
    // agrupar nunca.
    const comparte = await pedir(`/training/clusters/${grupo}/members`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ gapId: compartida }),
    });
    expect(comparte.status).toBe(201);
  });

  it("y una brecha PROPIA sin compartir tampoco se agrupa, pero lo explica", async () => {
    // Este caso es el unico que alcanza la comprobacion de `clusterable`: la
    // ajena sin compartir ni se ve, asi que ahi el 404 lo produce RLS. Sin este
    // test la comprobacion era codigo muerto —lo delato el sabotaje: quitarla
    // dejaba los 7 tests en verde—.
    //
    // Y tiene que ser 400, no 404: un no-encontrado mentiria sobre una fila que
    // quien pregunta tiene delante en su propia lista.
    const mia = await pedir("/training/gaps", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        title: "Excel avanzado para la unidad de vinculacion",
        scopeType: "empresa",
        scopeOrganizationId: ORG_UNACH,
        visibility: "institucional",
      }),
    });
    expect(mia.status).toBe(201);
    const propiaReservada = ((await mia.json()) as Brecha).id;

    const res = await pedir(`/training/clusters/${grupo}/members`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ gapId: propiaReservada }),
    });
    expect(res.status).toBe(400);
    const cuerpo = (await res.json()) as { error?: { message?: string } };
    expect(cuerpo.error?.message ?? "").toContain("compartida");
  });

  it("buscar oferta encuentra la vigente ajena y no el borrador ajeno (RF-004)", async () => {
    const o = await pedir("/training/offers", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        title: "Diplomado en cadena de frío",
        modality: "mixta",
        hours: 120,
      }),
    });
    expect(o.status).toBe(201);
    oferta = ((await o.json()) as Oferta).id;

    const enBorrador = await pedir("/training/offers", SID_AGRICOLA);
    const antes = (await enBorrador.json()) as Oferta[];
    expect(antes.some((x) => x.id === oferta)).toBe(false);

    const pub = await pedir(`/training/offers/${oferta}/actions/publish`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(pub.status).toBe(200);

    const despues = await pedir("/training/offers", SID_AGRICOLA);
    const lista = (await despues.json()) as Oferta[];
    expect(lista.some((x) => x.id === oferta)).toBe(true);
  });

  it("relacionar la oferta con la brecha que atiende (RF-005)", async () => {
    const res = await pedir(`/training/offers/${oferta}/gaps`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ gapId: compartida }),
    });
    expect(res.status).toBe(201);
  });

  it("finalizar una participación exige decir cómo terminó (RF-007, RF-008)", async () => {
    const i = await pedir(`/training/offers/${oferta}/enrollments`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ personLabel: "Ana Soto" }),
    });
    expect(i.status).toBe(201);
    const p = (await i.json()) as Participacion;
    participacion = p.id;
    expect(p.status).toBe("inscrita");

    const sinResultado = await pedir(
      `/training/enrollments/${participacion}/actions/complete`,
      SID_UNACH,
      { method: "POST", body: JSON.stringify({}) },
    );
    expect(sinResultado.status).toBe(400);

    const conResultado = await pedir(
      `/training/enrollments/${participacion}/actions/complete`,
      SID_UNACH,
      { method: "POST", body: JSON.stringify({ result: "aprobada" }) },
    );
    expect(conResultado.status).toBe(200);
    const f = (await conResultado.json()) as Participacion;
    expect(f.status).toBe("finalizada");
    expect(f.result).toBe("aprobada");
  });

  it("quién se formó es de quien inscribió, aunque la oferta sea pública", async () => {
    // Que una oferta se vea no hace pública su lista de participantes: son
    // personas identificables.
    const propia = await pedir(`/training/offers/${oferta}/enrollments`, SID_UNACH);
    expect(((await propia.json()) as unknown[]).length).toBe(1);

    const ajena = await pedir(`/training/offers/${oferta}/enrollments`, SID_AGRICOLA);
    expect(((await ajena.json()) as unknown[]).length).toBe(0);
  });

  // ------------------------------------------------------------------ defecto 1
  it("un resultado ya registrado no se reescribe (RF-008)", async () => {
    // Antes respondía 200 las dos veces, la nota de la primera desaparecía y no
    // quedaba evento de que hubiera existido.
    const otraVez = await pedir(
      `/training/enrollments/${participacion}/actions/complete`,
      SID_UNACH,
      {
        method: "POST",
        body: JSON.stringify({ result: "reprobada", note: "me confundí de persona" }),
      },
    );
    expect(otraVez.status).toBe(409);

    const lista = await pedir(`/training/offers/${oferta}/enrollments`, SID_UNACH);
    const p = ((await lista.json()) as Participacion[]).find((x) => x.id === participacion);
    expect(p?.result).toBe("aprobada");
    expect(p?.resultNote).toBe(null);
  });

  it("y lo impone el motor: el UPDATE directo sobre una finalizada revienta", async () => {
    // El 409 de arriba lo da el servicio comprobando antes, y eso es cortesía.
    // Sin este test, quitar el disparador dejaba el anterior en verde y
    // cualquier otro camino a la tabla volvía a perder la nota en silencio.
    const cliente = await runtime.connect();
    try {
      await cliente.query("BEGIN");
      await cliente.query("SELECT set_config('vt.organization_id', $1, true)", [ORG_UNACH]);
      await expect(
        cliente.query(`UPDATE training_enrollment SET result = 'reprobada' WHERE id = $1`, [
          participacion,
        ]),
      ).rejects.toThrow(/finalizada/i);
    } finally {
      await cliente.query("ROLLBACK").catch(() => undefined);
      cliente.release();
    }
  });

  // ------------------------------------------------------------------ defecto 5
  it("una fecha de término ilegible es 400, no 500", async () => {
    const i = await pedir(`/training/offers/${oferta}/enrollments`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ personLabel: "Beto Díaz" }),
    });
    const p = (await i.json()) as Participacion;

    const ilegible = await pedir(`/training/enrollments/${p.id}/actions/complete`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ result: "aprobada", completedOn: "ayer" }),
    });
    expect(ilegible.status).toBe(400);

    // 32 de enero parsea como texto y no como fecha: el formato solo no basta.
    const imposible = await pedir(`/training/enrollments/${p.id}/actions/complete`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ result: "aprobada", completedOn: "2026-02-31" }),
    });
    expect(imposible.status).toBe(400);

    // El lado que debe pasar: sin él, esto se cumpliría rechazando toda fecha.
    const buena = await pedir(`/training/enrollments/${p.id}/actions/complete`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ result: "aprobada", completedOn: "2026-09-01" }),
    });
    expect(buena.status).toBe(200);
    const guardada = await migrador.query(
      `SELECT completed_on::text AS d FROM training_enrollment WHERE id = $1`,
      [p.id],
    );
    expect((guardada.rows[0] as { d: string }).d).toBe("2026-09-01");
  });

  // ------------------------------------------------------------------ defecto 2
  it("no se publica al ecosistema una brecha que señala a OTRA organización", async () => {
    // `clusterable` protege a quien registra la brecha. Esto protege a la
    // organización de la que HABLA el dato, que es la que no tenía voz.
    const delatando = await pedir("/training/gaps", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        title: "Agrícola Las Vegas no sabe hacer trazabilidad",
        scopeType: "empresa",
        scopeOrganizationId: ORG_AGRICOLA_LAS_VEGAS,
        visibility: "ecosistema",
      }),
    });
    expect(delatando.status).toBe(400);

    // Registrarla puertas adentro se sigue pudiendo: el problema es publicarla.
    const adentro = await pedir("/training/gaps", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        title: "Agrícola Las Vegas no sabe hacer trazabilidad",
        scopeType: "empresa",
        scopeOrganizationId: ORG_AGRICOLA_LAS_VEGAS,
        visibility: "institucional",
      }),
    });
    expect(adentro.status).toBe(201);
    delatora = ((await adentro.json()) as Brecha).id;

    // Y tampoco se llega al ecosistema por la puerta de «compartir».
    const compartir = await pedir(`/training/gaps/${delatora}/actions/share`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(compartir.status).toBe(400);

    // La señalada no la ve, porque se quedó dentro.
    const desdeLaSenalada = await pedir("/training/gaps", SID_AGRICOLA);
    const suyas = (await desdeLaSenalada.json()) as { id: string }[];
    expect(suyas.some((g) => g.id === delatora)).toBe(false);
  });

  it("y lo impone el motor: el UPDATE directo a ecosistema revienta", async () => {
    const cliente = await runtime.connect();
    try {
      await cliente.query("BEGIN");
      await cliente.query("SELECT set_config('vt.organization_id', $1, true)", [ORG_UNACH]);
      await expect(
        cliente.query(`UPDATE training_gap SET visibility = 'ecosistema' WHERE id = $1`, [
          delatora,
        ]),
      ).rejects.toThrow(/training_gap_ecosistema_no_senala_a_terceros/);
    } finally {
      await cliente.query("ROLLBACK").catch(() => undefined);
      cliente.release();
    }
  });

  // ------------------------------------------------------------------ defecto 3
  it("marcar una brecha como del ecosistema existe de verdad (RF-002)", async () => {
    // La pantalla lo ordenaba —«hay que marcarla como del ecosistema»— y no
    // había ni endpoint ni botón que lo hiciera.
    const nueva = await pedir("/training/gaps", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        title: "Analítica de datos para equipos de vinculación",
        scopeType: "territorio",
        scopeLabel: "Ñuble",
        headcount: 7,
        visibility: "institucional",
      }),
    });
    expect(nueva.status).toBe(201);
    const antes = (await nueva.json()) as Brecha;
    expect(antes.clusterable).toBe(false);
    porCompartir = antes.id;

    const res = await pedir(`/training/gaps/${porCompartir}/actions/share`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Brecha).clusterable).toBe(true);

    // El lado que debe fallar: compartir la de otra no se puede, y no se le
    // dice que existe.
    const ajena = await pedir(`/training/gaps/${porCompartir}/actions/share`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(ajena.status).toBe(404);
  });

  // ------------------------------------------------------------------ defecto 4
  it("el grupo se puede mirar y se puede deshacer (RF-003)", async () => {
    // Antes devolvía un número y nada más: agrupar mal no tenía vuelta atrás,
    // aunque 0021 concedió el DELETE por escrito justo para eso.
    /*
     * El listado de grupos, con el suyo dentro (#312). Hasta el 05-10-2026
     * `GET /training/clusters` sólo lo pedía el smoke, sin ningún grupo:
     * respondía `[]`, que no compara ni un ítem con el contrato.
     */
    const grupos = await pedir("/training/clusters", SID_UNACH);
    expect(grupos.status).toBe(200);
    expect(((await grupos.json()) as { id: string }[]).map((g) => g.id)).toContain(grupo);

    const dentro = await pedir(`/training/clusters/${grupo}/members`, SID_UNACH);
    expect(dentro.status).toBe(200);
    const miembros = (await dentro.json()) as { id: string; title: string }[];
    expect(miembros.map((m) => m.id)).toContain(compartida);

    const fuera = await pedir(`/training/clusters/${grupo}/members/${compartida}`, SID_UNACH, {
      method: "DELETE",
    });
    expect(fuera.status).toBe(200);

    const despues = await pedir(`/training/clusters/${grupo}/members`, SID_UNACH);
    expect(((await despues.json()) as unknown[]).length).toBe(0);

    // Sacar lo que ya no está no es un éxito silencioso.
    const otraVez = await pedir(
      `/training/clusters/${grupo}/members/${compartida}`,
      SID_UNACH,
      { method: "DELETE" },
    );
    expect(otraVez.status).toBe(404);

    // Y el grupo de otra ni se mira ni se toca.
    const espiando = await pedir(`/training/clusters/${grupo}/members`, SID_AGRICOLA);
    expect(espiando.status).toBe(404);
    const metiendoMano = await pedir(
      `/training/clusters/${grupo}/members/${reservada}`,
      SID_AGRICOLA,
      { method: "DELETE" },
    );
    expect(metiendoMano.status).toBe(404);
  });

  // ------------------------------------------------- retirar del ecosistema
  /**
   * Compartir existía y retirar no, y el motivo escrito era real: al bajar la
   * visibilidad, las agrupaciones que otras organizaciones hicieron con esa
   * brecha dejan de ser legítimas, y RLS no le enseña esas filas a la dueña, así
   * que no podía ni saber cuántas hay.
   *
   * Se resuelve por el primer camino: **retirar arrastra las agrupaciones**, y lo
   * arrastra el motor. El otro camino —negarse mientras haya agrupaciones— le
   * daría a quien agrupa un veto sobre la decisión de la dueña, que es
   * exactamente lo contrario de lo que dice 0021: «la decisión es de quien la
   * registró, no de quien agrupa».
   */
  it("retirar una brecha del ecosistema deshace las agrupaciones y dice cuántas", async () => {
    const nueva = await pedir("/training/gaps", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        title: "Poscosecha de arándanos",
        scopeType: "sector",
        scopeLabel: "Agroindustria",
        headcount: 9,
        visibility: "ecosistema",
      }),
    });
    expect(nueva.status).toBe(201);
    retirable = ((await nueva.json()) as Brecha).id;

    expect(
      (
        await pedir(`/training/clusters/${grupo}/members`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ gapId: retirable }),
        })
      ).status,
    ).toBe(201);

    const res = await pedir(`/training/gaps/${retirable}/actions/withdraw`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(res.status, await res.clone().text()).toBe(200);
    const cuerpo = (await res.json()) as Brecha & { groupingsUndone: number };
    expect(cuerpo.visibility).toBe("institucional");
    expect(cuerpo.clusterable).toBe(false);
    // Cuántas, que es lo que la dueña necesita saber para entender qué rompió.
    expect(cuerpo.groupingsUndone).toBe(1);
    // Y NO de quién: el id del grupo es de otra organización y no sale.
    expect(JSON.stringify(cuerpo)).not.toContain(grupo);

    // Sigue sin poder mirar el grupo ajeno. Retirar le dio un número, no una
    // puerta.
    expect((await pedir(`/training/clusters/${grupo}/members`, SID_AGRICOLA)).status).toBe(404);

    // Del lado de quien agrupó, la brecha se fue del grupo de verdad.
    const dentro = await pedir(`/training/clusters/${grupo}/members`, SID_UNACH);
    expect(((await dentro.json()) as { id: string }[]).some((m) => m.id === retirable)).toBe(
      false,
    );

    // Y la brecha no se borró: se quedó dentro de casa, que es lo que se pidió.
    const suyas = (await (await pedir("/training/gaps", SID_AGRICOLA)).json()) as Brecha[];
    expect(suyas.some((g) => g.id === retirable)).toBe(true);
    const desdeFuera = (await (await pedir("/training/gaps", SID_UNACH)).json()) as Brecha[];
    expect(desdeFuera.some((g) => g.id === retirable), "el ecosistema ya no la ve").toBe(false);
  });

  it("y lo impone el motor: el UPDATE directo también deshace las agrupaciones", async () => {
    // El servicio borra los miembros para poder decir CUÁNTOS. Eso es cortesía.
    // El control es el disparador: sin él este UPDATE revienta contra la clave
    // foránea compuesta —medido: «violates foreign key constraint
    // training_gap_cluster_member_brecha_compartida»— y cualquier otro camino a
    // la tabla se queda sin poder retirar nada.
    const nueva = await pedir("/training/gaps", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        title: "Riego tecnificado",
        scopeType: "territorio",
        scopeLabel: "Ñuble",
        headcount: 4,
        visibility: "ecosistema",
      }),
    });
    retirable2 = ((await nueva.json()) as Brecha).id;
    expect(
      (
        await pedir(`/training/clusters/${grupo}/members`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ gapId: retirable2 }),
        })
      ).status,
    ).toBe(201);

    const cliente = await runtime.connect();
    try {
      await cliente.query("BEGIN");
      await cliente.query("SELECT set_config('vt.organization_id', $1, true)", [
        ORG_AGRICOLA_LAS_VEGAS,
      ]);
      await cliente.query(`UPDATE training_gap SET visibility = 'institucional' WHERE id = $1`, [
        retirable2,
      ]);
      // Con el tenant de quien agrupó, que es la única que ve esas filas.
      await cliente.query("SELECT set_config('vt.organization_id', $1, true)", [ORG_UNACH]);
      const r = await cliente.query(
        `SELECT count(*)::int AS n FROM training_gap_cluster_member WHERE gap_id = $1`,
        [retirable2],
      );
      expect((r.rows[0] as { n: number }).n, "el disparador tenía que barrerlas").toBe(0);
    } finally {
      // Se deshace: la brecha vuelve a estar compartida para el test siguiente.
      await cliente.query("ROLLBACK").catch(() => undefined);
      cliente.release();
    }
  });

  it("retirar la brecha de OTRA organización es 404, y no la retira", async () => {
    // La ve —está en el ecosistema— y aun así no es suya. 404 y no 403 por lo
    // mismo que compartir: decir «prohibido» ya es hablar de una fila ajena.
    const desdeFuera = (await (await pedir("/training/gaps", SID_UNACH)).json()) as Brecha[];
    expect(desdeFuera.some((g) => g.id === retirable2), "la ve, por eso el test vale").toBe(
      true,
    );

    const res = await pedir(`/training/gaps/${retirable2}/actions/withdraw`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(404);

    const fila = await migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `SELECT visibility FROM training_gap WHERE id = $1`,
      [retirable2],
    );
    expect((fila.rows[0] as { visibility: string }).visibility).toBe("ecosistema");
  });

  it("retirar una que nunca se compartió no deshace nada ni inventa un evento", async () => {
    // `reservada` es de Agrícola y nació institucional. Retirarla es un no-op:
    // 200 para que la pantalla no tenga que adivinar el estado, cero
    // agrupaciones deshechas y ningún evento —auditar «la retiró» haría creer
    // que antes la había compartido—.
    const res = await pedir(`/training/gaps/${reservada}/actions/withdraw`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const cuerpo = (await res.json()) as Brecha & { groupingsUndone: number };
    expect(cuerpo.visibility).toBe("institucional");
    expect(cuerpo.groupingsUndone).toBe(0);

    // Con el tenant de Agrícola, que es de quien es la brecha. `audit_event`
    // está aislado por organización: preguntando como UnACh el conteo sería
    // cero pasara lo que pasara, y este control no controlaría nada.
    const eventos = await migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `SELECT count(*)::int AS n FROM audit_event
        WHERE event_type = 'TrainingGapWithdrawn' AND subject_id = $1`,
      [reservada],
    );
    expect((eventos.rows[0] as { n: number }).n).toBe(0);

    // Y el lado que debe pasar: la que sí estaba compartida sí dejó su evento,
    // con el número de agrupaciones deshechas dentro. Sin esto, lo de arriba se
    // cumpliría no auditando nunca.
    const laQueSi = await migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `SELECT detail FROM audit_event
        WHERE event_type = 'TrainingGapWithdrawn' AND subject_id = $1`,
      [retirable],
    );
    expect(laQueSi.rowCount).toBe(1);
    expect((laQueSi.rows[0] as { detail: { groupingsUndone: number } }).detail.groupingsUndone)
      .toBe(1);
  });

  // ------------------------------------------------------------------ defecto 9
  it("cada operación del módulo deja rastro, no sólo registrar la brecha", async () => {
    // De las ocho operaciones sólo `crearBrecha` auditaba. Por eso el defecto 1
    // era además invisible: la nota se perdía y no había dónde mirarlo.
    //
    // Se pregunta por las DOS organizaciones. `audit_event` está aislado por
    // tenant, así que la mitad de las operaciones de este archivo —las que hace
    // Agrícola— no se ven desde UnACh: mirando sólo una, faltaría
    // `TrainingGapWithdrawn` y parecería que la ruta no audita.
    const vistos = new Set<string>();
    for (const org of [ORG_UNACH, ORG_AGRICOLA_LAS_VEGAS]) {
      const r = await migrador.comoOrg(
        org,
        `SELECT DISTINCT event_type FROM audit_event
          WHERE occurred_at >= $1::timestamptz AND event_type LIKE 'Training%'`,
        [arrancoEn],
      );
      for (const f of r.rows) vistos.add((f as { event_type: string }).event_type);
    }
    for (const esperado of [
      "TrainingGapRegistered",
      "TrainingGapShared",
      "TrainingGapWithdrawn",
      "TrainingGapClusterCreated",
      "TrainingGapClustered",
      "TrainingGapUnclustered",
      "TrainingOfferCreated",
      "TrainingOfferPublished",
      "TrainingOfferGapLinked",
      "TrainingEnrollmentCreated",
      "TrainingEnrollmentCompleted",
    ]) {
      expect([...vistos], `falta el evento ${esperado}`).toContain(esperado);
    }

    // El lado que debe fallar: lo rechazado no deja evento. Compartir la brecha
    // delatora se rechazó, y auditarla igual diría que ocurrió algo que no
    // ocurrió.
    const rechazado = await migrador.query(
      `SELECT count(*)::int AS n FROM audit_event
        WHERE event_type = 'TrainingGapShared' AND subject_id = $1`,
      [delatora],
    );
    expect((rechazado.rows[0] as { n: number }).n).toBe(0);
  });

  it("el listado de brechas dice CUANTAS hay, no solo las que caben", async () => {
    /*
     * Este endpoint IGNORABA el `limit` que el frontend ya le mandaba via
     * `conTope`: la pantalla creia estar acotando y no lo estaba. Medido el
     * 12-09-2026 sobre los siete servicios que mandan tope: cinco no lo leian.
     *
     * QUE PRUEBA ESTO Y QUE NO. Prueba que el tope se respeta y que la cabecera
     * viaja: antes del cambio no existia, `Number(null)` es NaN y la comparacion
     * falla. NO prueba que el total sea mayor que la pagina, porque eso exigiria
     * sembrar filas y cada modulo las crea distinto; lo que si se afirma es que
     * el total nunca es MENOR que lo devuelto, que es la mentira que importa.
     */
    const res = await pedir("/training/gaps?limit=1", SID_AGRICOLA);
    expect(res.status).toBe(200);
    const cuerpo = (await res.json()) as unknown[];
    expect(cuerpo.length, "el limite pedido manda sobre el cuerpo").toBeLessThanOrEqual(1);
    const total = Number(res.headers.get("X-Total-Count"));
    expect(Number.isFinite(total), "falta X-Total-Count: la lista corta en silencio").toBe(true);
    expect(total, "el total dice menos de lo que devuelve").toBeGreaterThanOrEqual(cuerpo.length);
    expect(res.headers.get("X-Limit")).toBe("1");
  });
});
