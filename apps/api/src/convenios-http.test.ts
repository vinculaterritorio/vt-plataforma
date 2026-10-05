/**
 * M06 de punta a punta con PostgreSQL real.
 *
 * Lo que aquí se mide y no se puede medir con un doble: que un convenio aparece
 * como **vencido sin que nadie haya ejecutado nada**. Su `status` guardado sigue
 * diciendo `vigente`; lo que cambió es la fecha de hoy. Ése es todo el diseño de
 * RF-006, y sólo se ve comparando los dos campos en la misma respuesta.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { MIN_MOTIVO_TERMINO_CONVENIO } from "@vt/contracts";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { diaEnChile, diaEnChileSQL } from "./modules/agreements/agreement.service";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_UNACH = "5f000000-0000-4000-8000-00000000b001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000b002";
const MOTIVO = "Termino anticipado por acuerdo de las partes.";

interface Convenio {
  id: string;
  title: string;
  status: string;
  effectiveStatus: string;
  validUntil: string | null;
}

/** Una fecha desplazada desde hoy, en formato de día. */
const enDias = (n: number) => {
  const d = new Date();
  /*
   * setUTCDate y no setDate, y no es un detalle de estilo.
   *
   * La línea de abajo formatea en UTC (`toISOString`). Haciendo la aritmética en
   * hora LOCAL y el formato en UTC, los dos marcos se cruzan: medido el
   * 06-09-2026 a las 20:04 en UTC-3, `enDias(-1)` devolvía "2026-09-06" —el
   * MISMO día que `hoy()` en el servicio— así que un plazo «de ayer» no cerraba
   * y la prueba del plazo vencido recibía 201 en vez de 409.
   *
   * No era un defecto del producto: el servicio compara bien. Era esta función,
   * y sólo falla dentro de una ventana horaria, que es la peor forma de fallar
   * —pasa toda la mañana y se rompe de noche—.
   */
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

describe("M06: convenios por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  // Con el tenant puesto: vt_migrator es dueño de las tablas, pero `agreement`,
  // `agreement_project` y `project` declaran FORCE ROW LEVEL SECURITY (ADR-043),
  // así que la política le aplica igual. Sin esto el INSERT del proyecto es
  // rechazado y los DELETE de limpieza no alcanzan ninguna fila.
  let migrador: MigradorConTenant;
  let proyectoUnach = "";

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const crear = async (sid: string, cuerpo: Record<string, unknown>) =>
    pedir("/agreements", sid, { method: "POST", body: JSON.stringify(cuerpo) });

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

    // Casi todos los datos de este archivo son de UnACh; el único convenio de
    // Agrícola se limpia con `.comoOrg()` en su propio test.
    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
    const p = (
      await migrador.query(
        `INSERT INTO project (organization_id, created_by, title)
         VALUES ($1, $2, 'Proyecto amparado') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    proyectoUnach = p.id;
  });

  afterAll(async () => {
    // `file_asset` no cuelga de `agreement` con ON DELETE CASCADE: `subject_id`
    // no es clave foranea, por la decision de 0016. Los documentos se borran
    // antes y a mano, o cada corrida deja basura en la base.
    await migrador.query(
      `DELETE FROM file_asset WHERE subject_type = 'agreement' AND organization_id = $1`,
      [ORG_UNACH],
    );
    await migrador.query(`DELETE FROM agreement WHERE organization_id = $1`, [ORG_UNACH]);
    const proyectoBorrado = await migrador.query(`DELETE FROM project WHERE id = $1`, [
      proyectoUnach,
    ]);
    // Un DELETE que no alcanza ninguna fila no da error: sin esto, un tenant
    // equivocado dejaría la limpieza en silencio y la basura en la base.
    expect(proyectoBorrado.rowCount, "la limpieza tiene que alcanzar el proyecto").toBe(1);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("nace en borrador: registrar no es firmar (RF-001)", async () => {
    const res = await crear(SID_UNACH, { title: "Convenio marco con la cooperativa" });
    expect(res.status).toBe(201);
    const c = (await res.json()) as Convenio;
    expect(c.status).toBe("borrador");
    expect(c.effectiveStatus).toBe("borrador");
  });

  it("no se activa sin fechas, y con ellas queda vigente (RF-003)", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Con fechas" })).json()) as Convenio;

    const sinFechas = await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(sinFechas.status).toBe(400);

    const conFechas = await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-30), validUntil: enDias(300) }),
    });
    expect(conFechas.status).toBe(200);
    const activo = (await conFechas.json()) as Convenio;
    expect(activo.status).toBe("vigente");
    expect(activo.effectiveStatus).toBe("vigente");
  });

  it("VENCIDO aparece solo, sin que nadie ejecute nada (RF-006)", async () => {
    // Es el diseño entero del módulo en una aserción: el `status` guardado sigue
    // diciendo `vigente`; lo que cambió es la fecha de hoy.
    const c = (await (await crear(SID_UNACH, { title: "Caducado" })).json()) as Convenio;
    await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-400), validUntil: enDias(-10) }),
    });

    const lista = (await (await pedir("/agreements", SID_UNACH)).json()) as Convenio[];
    const caducado = lista.find((x) => x.id === c.id)!;
    expect(caducado.status, "lo guardado no cambia").toBe("vigente");
    expect(caducado.effectiveStatus, "lo que es hoy, sí").toBe("vencido");

    // Y la base sigue sin admitir que se guarde: el CHECK lo impide.
    await expect(
      migrador.query(`UPDATE agreement SET status = 'vencido' WHERE id = $1`, [c.id]),
      "vencido no es un estado guardable",
    ).rejects.toThrow(/agreement_status_check|check constraint/i);
  });

  it("uno que empieza mañana no está vigente todavía", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Futuro" })).json()) as Convenio;
    await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(10), validUntil: enDias(400) }),
    });
    const lista = (await (await pedir("/agreements", SID_UNACH)).json()) as Convenio[];
    expect(lista.find((x) => x.id === c.id)!.effectiveStatus).toBe("por_comenzar");
  });

  it("terminar manda sobre las fechas y exige motivo", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Para terminar" })).json()) as Convenio;
    await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-10), validUntil: enDias(300) }),
    });

    const corto = await pedir(`/agreements/${c.id}/actions/terminate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ reason: "corto" }),
    });
    expect(corto.status).toBe(400);
    // #280: el mensaje dice el mínimo, el mismo número que anuncia la pantalla.
    expect(((await corto.json()) as { error: { message: string } }).error.message).toContain(
      `al menos ${MIN_MOTIVO_TERMINO_CONVENIO} caracteres`,
    );
    // Y se mide recortado: relleno de espacios no llega.
    const relleno = await pedir(`/agreements/${c.id}/actions/terminate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ reason: `   ${"x".repeat(MIN_MOTIVO_TERMINO_CONVENIO - 1)}   ` }),
    });
    expect(relleno.status).toBe(400);

    const bien = await pedir(`/agreements/${c.id}/actions/terminate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ reason: MOTIVO }),
    });
    expect(bien.status).toBe(200);
    const terminado = (await bien.json()) as Convenio;
    // Su ventana llega hasta dentro de 300 días y aun así NO está vigente.
    expect(terminado.effectiveStatus).toBe("terminado");

    expect(
      (
        await pedir(`/agreements/${c.id}/actions/terminate`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ reason: MOTIVO }),
        })
      ).status,
    ).toBe(409);
  });

  it("los que vencen pronto se listan; los lejanos no (RF-007)", async () => {
    const pronto = (await (await crear(SID_UNACH, { title: "Vence pronto" })).json()) as Convenio;
    await pedir(`/agreements/${pronto.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-10), validUntil: enDias(20) }),
    });
    const lejos = (await (await crear(SID_UNACH, { title: "Vence lejos" })).json()) as Convenio;
    await pedir(`/agreements/${lejos.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-10), validUntil: enDias(500) }),
    });

    const avisos = (await (
      await pedir("/agreements/expiring?days=60", SID_UNACH)
    ).json()) as Convenio[];
    const ids = avisos.map((a) => a.id);
    expect(ids).toContain(pronto.id);
    expect(ids, "500 días no es «pronto»").not.toContain(lejos.id);
  });

  it("un proyecto que no se ve no se relaciona (RF-005)", async () => {
    // El proyecto EXISTE y es de UnACh; desde Agrícola no se ve. Con un uuid
    // inventado el 404 vendría de que no existe.
    const c = (await (await crear(SID_AGRICOLA, { title: "De Agrícola" })).json()) as Convenio;
    const res = await pedir(`/agreements/${c.id}/projects`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ projectId: proyectoUnach }),
    });
    expect(res.status, "la clave foránea lo aceptaría").toBe(404);
    // Este convenio es de Agrícola, no de UnACh: con el tenant por defecto el
    // DELETE no alcanzaría ninguna fila y la limpieza sería un no-op silencioso.
    const borrado = await migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `DELETE FROM agreement WHERE id = $1`,
      [c.id],
    );
    expect(borrado.rowCount, "la limpieza tiene que alcanzar su fila").toBe(1);
  });

  it("con los dos visibles se relaciona, y se puede desligar", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Con proyecto" })).json()) as Convenio;
    expect(
      (
        await pedir(`/agreements/${c.id}/projects`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ projectId: proyectoUnach }),
        })
      ).status,
    ).toBe(201);

    const fila = await migrador.query(
      `SELECT 1 FROM agreement_project WHERE agreement_id = $1 AND project_id = $2`,
      [c.id, proyectoUnach],
    );
    expect(fila.rowCount).toBe(1);

    expect(
      (await pedir(`/agreements/${c.id}/projects/${proyectoUnach}`, SID_UNACH, { method: "DELETE" }))
        .status,
    ).toBe(200);

    // Y desligar lo que ya no esta tampoco es un exito silencioso. Era un
    // DELETE a ciegas que respondia 200 aunque no alcanzara ninguna fila: el
    // mismo defecto que su gemelo de las partes evita desde que existe, y
    // dejarlos con respuestas distintas para el mismo caso engana a quien lea
    // uno de los dos.
    expect(
      (await pedir(`/agreements/${c.id}/projects/${proyectoUnach}`, SID_UNACH, { method: "DELETE" }))
        .status,
    ).toBe(404);

    // Y un id torcido es 404 y no 500, igual que en las partes.
    expect(
      (await pedir(`/agreements/${c.id}/projects/no-soy-un-uuid`, SID_UNACH, { method: "DELETE" }))
        .status,
    ).toBe(404);
  });

  it("las partes se listan con su nombre (RF-002)", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Con partes" })).json()) as Convenio;
    const res = await pedir(`/agreements/${c.id}/organizations`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ organizationId: ORG_AGRICOLA_LAS_VEGAS, role: "firmante" }),
    });
    expect(res.status).toBe(201);
    const partes = (await res.json()) as { organizationName: string }[];
    expect(partes[0]!.organizationName, "un uuid no lo lee nadie").toBeTruthy();

    /*
     * Leerlas de vuelta CON filas, y sacar una dejando otra (#312). Hasta el
     * 05-10-2026 el `GET` y el `DELETE` de las partes sólo se pedían con el
     * convenio ya vacío: respondían `[]`, y un arreglo vacío no compara ni un
     * ítem con el esquema del contrato. La envoltura de `fetch` valida aquí las
     * dos respuestas con su fila.
     */
    expect(
      (
        await pedir(`/agreements/${c.id}/organizations`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ organizationId: ORG_UBB, role: "patrocinador" }),
        })
      ).status,
    ).toBe(201);
    const leidas = await pedir(`/agreements/${c.id}/organizations`, SID_UNACH);
    expect(leidas.status).toBe(200);
    const dos = (await leidas.json()) as { organizationId: string; role: string }[];
    expect(dos.map((p) => p.organizationId).sort()).toEqual([ORG_AGRICOLA_LAS_VEGAS, ORG_UBB].sort());

    const fuera = await pedir(`/agreements/${c.id}/organizations/${ORG_UBB}`, SID_UNACH, {
      method: "DELETE",
    });
    expect(fuera.status).toBe(200);
    const queda = (await fuera.json()) as { organizationId: string; role: string }[];
    expect(queda).toHaveLength(1);
    expect(queda[0]).toMatchObject({ organizationId: ORG_AGRICOLA_LAS_VEGAS, role: "firmante" });
  });

  // ---------------------------------------------------------------- RF-002
  it("una parte relacionada por error se desliga, y sacarla dos veces no es un éxito", async () => {
    // El mismo argumento que desligar un proyecto: relacionar una parte por
    // error y no poder deshacerlo dejaría una relación falsa para siempre, y
    // ahí no hay nada firmado que proteger. 0017 concedió el DELETE sobre
    // `agreement_organization` por escrito; no había ruta que lo usara.
    const c = (await (await crear(SID_UNACH, { title: "Parte equivocada" })).json()) as Convenio;
    expect(
      (
        await pedir(`/agreements/${c.id}/organizations`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ organizationId: ORG_AGRICOLA_LAS_VEGAS, role: "adherente" }),
        })
      ).status,
    ).toBe(201);

    const fuera = await pedir(
      `/agreements/${c.id}/organizations/${ORG_AGRICOLA_LAS_VEGAS}`,
      SID_UNACH,
      { method: "DELETE" },
    );
    expect(fuera.status, await fuera.clone().text()).toBe(200);

    // Y se fue de verdad de la base, no sólo de la respuesta.
    const quedan = await migrador.query(
      `SELECT count(*)::int AS n FROM agreement_organization WHERE agreement_id = $1`,
      [c.id],
    );
    expect((quedan.rows[0] as { n: number }).n).toBe(0);
    expect(((await (await pedir(`/agreements/${c.id}/organizations`, SID_UNACH)).json()) as
      unknown[]).length).toBe(0);

    // Sacar lo que ya no está devolvería 200 con un DELETE a ciegas, y quien
    // llama creería que deshizo algo.
    const otraVez = await pedir(
      `/agreements/${c.id}/organizations/${ORG_AGRICOLA_LAS_VEGAS}`,
      SID_UNACH,
      { method: "DELETE" },
    );
    expect(otraVez.status).toBe(404);
  });

  it("la parte de un convenio ajeno responde 404, no 403, y no la borra", async () => {
    // 404 y no 403 por lo mismo que el resto del módulo (B3 §33): un
    // «prohibido» confirmaría que ese convenio existe. Y el segundo `expect`
    // es el que importa: un 404 que además borró la fila sería mucho peor que
    // un 403 honesto.
    const c = (await (await crear(SID_UNACH, { title: "Con contraparte" })).json()) as Convenio;
    await pedir(`/agreements/${c.id}/organizations`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ organizationId: ORG_AGRICOLA_LAS_VEGAS, role: "firmante" }),
    });

    const ajeno = await pedir(
      `/agreements/${c.id}/organizations/${ORG_AGRICOLA_LAS_VEGAS}`,
      SID_AGRICOLA,
      { method: "DELETE" },
    );
    expect(ajeno.status).toBe(404);

    const siguen = await migrador.query(
      `SELECT count(*)::int AS n FROM agreement_organization WHERE agreement_id = $1`,
      [c.id],
    );
    expect((siguen.rows[0] as { n: number }).n, "el 404 no puede haber borrado").toBe(1);
  });

  it("ni el convenio ni la organización aguantan un id torcido: 404 y no 500", async () => {
    // Los dos son uuid: «no-soy-un-uuid» revienta en PostgreSQL con «invalid
    // input syntax» y sale como 500, y que el error cambie según la forma del
    // id ya dice si existe (B3 §33).
    //
    // Los DOS ids, y no sólo el de la organización. Con uno solo, quitar la
    // llamada a `leerConvenio` de `desligarParte` dejaba los 27 tests en verde:
    // el 404 lo producía RLS de rebote, porque `agreement_organization` se
    // filtra por su convenio y el DELETE no alcanzaba ninguna fila. Lo delató
    // el sabotaje.
    const c = (await (await crear(SID_UNACH, { title: "Con id torcido" })).json()) as Convenio;

    const orgTorcida = await pedir(
      `/agreements/${c.id}/organizations/no-soy-un-uuid`,
      SID_UNACH,
      { method: "DELETE" },
    );
    expect(orgTorcida.status, await orgTorcida.clone().text()).toBe(404);

    const convenioTorcido = await pedir(
      `/agreements/no-soy-un-uuid/organizations/${ORG_AGRICOLA_LAS_VEGAS}`,
      SID_UNACH,
      { method: "DELETE" },
    );
    expect(convenioTorcido.status, await convenioTorcido.clone().text()).toBe(404);
  });

  /**
   * La decisión: **no se impide quedarse sin ninguna parte**, y este test es su
   * fundamento medido, no una opinión.
   *
   * El congelado (ANX-08 hoja 4) dice «relacionar múltiples organizaciones en un
   * convenio»: es una capacidad, no una cardinalidad mínima. Y el módulo ya
   * fabrica convenios con cero partes por dos puertas —registrar y activar—, así
   * que prohibir la tercera sería impedir llegar a un estado que él mismo
   * produce, y dejaría clavada para siempre la primera parte que alguien sumó
   * por error: justo lo que este DELETE viene a arreglar.
   *
   * Que «cero partes» no es «convenio sin nadie» lo sostiene `agreement.
   * organization_id`, que siempre consta y es quien lo gobierna.
   *
   * Si el negocio quisiera un mínimo, el sitio no es el servicio: sería un
   * disparador al pasar a `vigente` y otro al borrar la última —un CHECK no
   * puede mirar otra tabla—. Nadie ha tomado esa decisión, e inventarla desde el
   * servicio la dejaría rodeable por SQL directo.
   */
  it("un convenio sin ninguna parte se registra y se pone vigente igual (RF-002, RF-003)", async () => {
    const c = (await (
      await crear(SID_UNACH, { title: "Convenio sin contrapartes" })
    ).json()) as Convenio;
    expect(((await (await pedir(`/agreements/${c.id}/organizations`, SID_UNACH)).json()) as
      unknown[]).length).toBe(0);

    const act = await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-1), validUntil: enDias(90) }),
    });
    expect(act.status, await act.clone().text()).toBe(200);
    expect((await act.json()).effectiveStatus).toBe("vigente");
  });

  // ------------------------------------------------------------- defecto 1
  it("reactivar un convenio terminado responde 409, no un 500 (05-09-2026)", async () => {
    // `activarConvenio` era la única de las tres transiciones que no miraba el
    // estado actual: el UPDATE salía y el CHECK agreement_terminacion_coherente
    // —que exige terminated_on y motivo si y sólo si status='terminado'—
    // reventaba con VT_INTERNAL_ERROR. Su gemela `terminarConvenio` ya responde
    // 409 en el caso espejo. Sólo se ve contra PostgreSQL real: un `tx` falso no
    // tiene CHECKs.
    const c = (await (await crear(SID_UNACH, { title: "Resurrección" })).json()) as Convenio;
    await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-30), validUntil: enDias(30) }),
    });
    expect(
      (
        await pedir(`/agreements/${c.id}/actions/terminate`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ reason: MOTIVO }),
        })
      ).status,
    ).toBe(200);

    const revivir = await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-30), validUntil: enDias(30) }),
    });
    expect(revivir.status, await revivir.text()).toBe(409);

    // Y no quedó a medias: la base sigue diciendo terminado.
    const fila = await migrador.query(`SELECT status FROM agreement WHERE id = $1`, [c.id]);
    expect(fila.rows[0]!.status).toBe("terminado");
  });

  // ------------------------------------------------------------- defecto 2
  it("el día de la base es el de Chile y no el de UTC (05-09-2026)", async () => {
    // El instante está pinchado a propósito en la franja que rompía: 22:30 del
    // 14 en Santiago es ya el 15 en UTC. Se evalúa la MISMA expresión que usa
    // `porVencer`, no una parecida.
    const noche = await migrador.sinTenant(
      `SELECT ${diaEnChileSQL("$1::timestamptz")}::text AS chile,
              ($1::timestamptz AT TIME ZONE 'UTC')::date::text AS utc`,
      ["2026-06-15T02:30:00Z"],
    );
    expect(noche.rows[0]!.chile, "en Chile todavía es el 14").toBe("2026-06-14");
    expect(noche.rows[0]!.utc, "en UTC ya es el 15: ése era el error").toBe("2026-06-15");

    // El lado que debe coincidir: a mediodía los dos husos dan el mismo día. Sin
    // él, una expresión que restara siempre un día se vería igual de verde.
    const mediodia = await migrador.sinTenant(
      `SELECT ${diaEnChileSQL("$1::timestamptz")}::text AS chile,
              ($1::timestamptz AT TIME ZONE 'UTC')::date::text AS utc`,
      ["2026-06-15T12:00:00Z"],
    );
    expect(mediodia.rows[0]!.chile).toBe("2026-06-15");
    expect(mediodia.rows[0]!.utc).toBe("2026-06-15");
  });

  it("el reloj del proceso y el de la base coinciden en qué día es en Chile", async () => {
    // `estadoEfectivo` lo calcula en Node y `porVencer` en PostgreSQL. Si los
    // dos no dieran el mismo día, la lista y el aviso se contradirían durante
    // horas cada noche, que es el defecto de origen con otro disfraz.
    const enLaBase = await migrador.sinTenant(`SELECT ${diaEnChileSQL()}::text AS hoy`);
    expect(enLaBase.rows[0]!.hoy).toBe(diaEnChile(new Date()));
  });

  it("terminar fecha el cierre en el día de Chile, no en el de UTC", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Cerrado hoy" })).json()) as Convenio;
    await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-10), validUntil: enDias(300) }),
    });
    expect(
      (
        await pedir(`/agreements/${c.id}/actions/terminate`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ reason: MOTIVO }),
        })
      ).status,
    ).toBe(200);

    const fila = await migrador.query(
      `SELECT terminated_on::text AS dia FROM agreement WHERE id = $1`,
      [c.id],
    );
    expect(fila.rows[0]!.dia, "nunca un día que en Chile todavía no ha llegado").toBe(
      diaEnChile(new Date()),
    );
  });

  it("el aviso de vencimiento corta por el día de Chile (RF-007)", async () => {
    // Con ventana cero: lo que vence HOY en Chile entra; lo que vence mañana, no.
    // Bajo CURRENT_DATE en UTC, entre las 20:00 y medianoche el «mañana» de
    // Chile ES el CURRENT_DATE de la base y se colaba en el aviso.
    const hoyCL = diaEnChile(new Date());
    const mananaCL = diaEnChile(new Date(Date.now() + 86_400_000));

    const hoyMismo = (await (await crear(SID_UNACH, { title: "Vence hoy CL" })).json()) as Convenio;
    await pedir(`/agreements/${hoyMismo.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-30), validUntil: hoyCL }),
    });
    const manana = (await (await crear(SID_UNACH, { title: "Vence mañana CL" })).json()) as Convenio;
    await pedir(`/agreements/${manana.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-30), validUntil: mananaCL }),
    });

    const ids = ((await (await pedir("/agreements/expiring?days=0", SID_UNACH)).json()) as Convenio[])
      .map((a) => a.id);
    expect(ids, "el que vence hoy en Chile tiene que avisar").toContain(hoyMismo.id);
    expect(ids, "el de mañana no vence hoy, ni siquiera de noche").not.toContain(manana.id);
  });

  // ------------------------------------------------- RF-005: ver los proyectos
  it("los proyectos amparados se pueden LISTAR, no solo relacionar (RF-005)", async () => {
    // Sin este GET la pantalla no puede ensenar nada: relacionar a ciegas y no
    // poder comprobarlo es peor que no tener la funcion.
    const c = (await (await crear(SID_UNACH, { title: "Con proyecto visible" })).json()) as Convenio;
    const vacio = await pedir(`/agreements/${c.id}/projects`, SID_UNACH);
    expect(vacio.status).toBe(200);
    expect(await vacio.json()).toEqual([]);

    await pedir(`/agreements/${c.id}/projects`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ projectId: proyectoUnach }),
    });
    const uno = (await (await pedir(`/agreements/${c.id}/projects`, SID_UNACH)).json()) as {
      projectId: string;
      title: string;
    }[];
    expect(uno).toHaveLength(1);
    expect(uno[0]!.projectId).toBe(proyectoUnach);
    expect(uno[0]!.title, "un uuid no lo lee nadie").toBe("Proyecto amparado");

    // Y al desligar vuelve a estar vacio: el lado que debe quedar sin nada.
    await pedir(`/agreements/${c.id}/projects/${proyectoUnach}`, SID_UNACH, { method: "DELETE" });
    expect(await (await pedir(`/agreements/${c.id}/projects`, SID_UNACH)).json()).toEqual([]);
  });

  it("los proyectos de un convenio ajeno no se listan", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Ajeno" })).json()) as Convenio;
    expect((await pedir(`/agreements/${c.id}/projects`, SID_AGRICOLA)).status).toBe(404);
  });

  // --------------------------------------------------- RF-004: los documentos
  it("se adjunta un documento al convenio y se lee de vuelta (RF-004)", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Con papeles" })).json()) as Convenio;
    expect(await (await pedir(`/agreements/${c.id}/documents`, SID_UNACH)).json()).toEqual([]);

    const subir = await pedir(`/agreements/${c.id}/documents`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        fileName: "convenio-firmado.txt",
        mimeType: "text/plain",
        contentBase64: Buffer.from("Texto del convenio firmado.").toString("base64"),
      }),
    });
    expect(subir.status, await subir.clone().text()).toBe(201);
    const meta = (await subir.json()) as { id: string; sizeBytes: number; fileName: string };
    expect(meta.sizeBytes).toBe(27);

    const lista = (await (await pedir(`/agreements/${c.id}/documents`, SID_UNACH)).json()) as {
      id: string;
    }[];
    expect(lista.map((d) => d.id)).toEqual([meta.id]);

    const bytes = await pedir(`/agreements/${c.id}/documents/${meta.id}/content`, SID_UNACH);
    expect(bytes.status).toBe(200);
    expect(await bytes.text()).toBe("Texto del convenio firmado.");
    expect(bytes.headers.get("content-disposition")).toContain("convenio-firmado.txt");
  });

  it("las versiones son el orden de carga, y una carga NO reemplaza (RF-004)", async () => {
    // 0017 decidio que no hay columna de version: `file_asset` es append-only y
    // el orden por fecha ES el historial. Si una segunda carga pisara a la
    // primera, esa decision seria mentira.
    const c = (await (await crear(SID_UNACH, { title: "Con dos versiones" })).json()) as Convenio;
    const subir = (texto: string) =>
      pedir(`/agreements/${c.id}/documents`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({
          fileName: "convenio.txt",
          mimeType: "text/plain",
          contentBase64: Buffer.from(texto).toString("base64"),
        }),
      });
    const v1 = (await (await subir("Primera version.")).json()) as { id: string };
    const v2 = (await (await subir("Segunda version, con la adenda.")).json()) as { id: string };
    expect(v2.id).not.toBe(v1.id);

    const lista = (await (await pedir(`/agreements/${c.id}/documents`, SID_UNACH)).json()) as {
      id: string;
    }[];
    expect(
      lista.map((d) => d.id),
      "de la mas antigua a la mas nueva",
    ).toEqual([v1.id, v2.id]);
  });

  it("y el camino que usa el navegador: multipart, no JSON", async () => {
    // La pantalla sube con FormData (`apiClient.postForm`). Probar solo el
    // fallback JSON dejaria sin ejercitar justo el camino de produccion: el
    // interceptor de multer, el nombre del campo `file` y el mime que pone el
    // navegador.
    const c = (await (await crear(SID_UNACH, { title: "Desde el navegador" })).json()) as Convenio;
    const form = new FormData();
    form.append(
      "file",
      new Blob(["Contenido subido por multipart."], { type: "text/plain" }),
      "desde-el-navegador.txt",
    );
    // Sin `content-type`: lo pone `fetch` con el boundary. Fijarlo a
    // application/json —lo que hace `pedir` por defecto— rompe el parseo.
    const res = await fetch(`${baseUrl}/api/v1/agreements/${c.id}/documents`, {
      method: "POST",
      headers: { cookie: `vt_sid=${SID_UNACH}` },
      body: form,
    });
    expect(res.status, await res.clone().text()).toBe(201);
    const meta = (await res.json()) as { id: string; fileName: string; mimeType: string };
    expect(meta.fileName).toBe("desde-el-navegador.txt");
    expect(meta.mimeType).toBe("text/plain");

    const bytes = await pedir(`/agreements/${c.id}/documents/${meta.id}/content`, SID_UNACH);
    expect(await bytes.text()).toBe("Contenido subido por multipart.");
  });

  it("un tipo de archivo no admitido es 400, no un 500 al leerlo", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Con ejecutable" })).json()) as Convenio;
    const res = await pedir(`/agreements/${c.id}/documents`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        fileName: "convenio.exe",
        mimeType: "application/x-msdownload",
        contentBase64: Buffer.from("MZ").toString("base64"),
      }),
    });
    expect(res.status).toBe(400);
  });

  it("los documentos de un convenio ajeno no se ven ni se tocan", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Papeles privados" })).json()) as Convenio;
    const meta = (await (
      await pedir(`/agreements/${c.id}/documents`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({
          fileName: "privado.txt",
          mimeType: "text/plain",
          contentBase64: Buffer.from("Solo de UnACh.").toString("base64"),
        }),
      })
    ).json()) as { id: string };

    expect((await pedir(`/agreements/${c.id}/documents`, SID_AGRICOLA)).status).toBe(404);
    expect(
      (await pedir(`/agreements/${c.id}/documents/${meta.id}/content`, SID_AGRICOLA)).status,
    ).toBe(404);
    expect(
      (
        await pedir(`/agreements/${c.id}/documents`, SID_AGRICOLA, {
          method: "POST",
          body: JSON.stringify({
            fileName: "colado.txt",
            mimeType: "text/plain",
            contentBase64: Buffer.from("No deberia entrar.").toString("base64"),
          }),
        })
      ).status,
    ).toBe(404);
  });

  it("un documento de OTRO convenio no se descarga por la ruta de este", async () => {
    // Los dos son de UnACh: RLS no separa nada aqui. Lo que separa es el AND
    // sobre subject_id, y sin el, el id de un documento serviria en cualquier
    // convenio de la organizacion.
    const a = (await (await crear(SID_UNACH, { title: "Convenio A" })).json()) as Convenio;
    const b = (await (await crear(SID_UNACH, { title: "Convenio B" })).json()) as Convenio;
    const doc = (await (
      await pedir(`/agreements/${a.id}/documents`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({
          fileName: "de-a.txt",
          mimeType: "text/plain",
          contentBase64: Buffer.from("Pertenece al A.").toString("base64"),
        }),
      })
    ).json()) as { id: string };

    expect(
      (await pedir(`/agreements/${a.id}/documents/${doc.id}/content`, SID_UNACH)).status,
    ).toBe(200);
    expect(
      (await pedir(`/agreements/${b.id}/documents/${doc.id}/content`, SID_UNACH)).status,
    ).toBe(404);
  });

  it("el convenio de otra organizacion no se ve (RLS)", async () => {
    const lista = (await (await pedir("/agreements", SID_AGRICOLA)).json()) as Convenio[];
    expect(lista.every((c) => c.title !== "Convenio marco con la cooperativa")).toBe(true);
  });

  it("el listado dice CUANTOS convenios hay, no solo los que caben", async () => {
    /*
     * Hasta el 12-09-2026 `GET /agreements` devolvia TODOS los convenios de la
     * organizacion, sin tope y sin decir cuantos eran. Medido en una base de
     * laboratorio con 50.000 filas: 277 ms, la ordenacion se iba a DISCO (6,7 MB
     * de merge externo) y la respuesta pesaba 22 MB — con las columnas de texto
     * VACIAS, o sea que con resumenes reales es mas.
     *
     * 22 MB no es lentitud: es una pantalla que no carga.
     *
     * Se paginan con la forma que ya usaban `needs`, `organizations` y
     * `admin/persons` —cabecera `X-Total-Count` mas `limit`/`offset`— y no con un
     * `{data, meta}`, que cambiaria la forma del cuerpo y rompería a la vez a
     * todos los clientes. La cabecera es compatible hacia atras: quien no la mire
     * sigue recibiendo un array.
     */
    await crear(SID_UNACH, { title: "Paginacion uno" });
    await crear(SID_UNACH, { title: "Paginacion dos" });
    await crear(SID_UNACH, { title: "Paginacion tres" });

    const res = await pedir("/agreements?limit=2", SID_UNACH);
    expect(res.status).toBe(200);
    const cuerpo = (await res.json()) as unknown[];
    expect(cuerpo.length, "el limite pedido manda sobre el cuerpo").toBe(2);
    expect(
      Number(res.headers.get("X-Total-Count")),
      "sin esta cabecera, una pagina llena y una lista completa se leen igual",
    ).toBeGreaterThanOrEqual(3);
    expect(res.headers.get("X-Limit")).toBe("2");
    expect(res.headers.get("X-Offset")).toBe("0");
  });

  it("y sin limit sigue devolviendo un array, como antes", async () => {
    // La compatibilidad hacia atras no se afirma: se comprueba. Quien no sepa de
    // paginacion recibe lo mismo que recibia, solo que acotado.
    const res = await pedir("/agreements", SID_UNACH);
    expect(res.status).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
    expect(res.headers.get("X-Limit")).toBe("100");
  });

});
