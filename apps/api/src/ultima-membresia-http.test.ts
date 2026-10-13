/**
 * #337 — la aplicación recuerda la última MEMBRESÍA, no sólo la última organización.
 *
 * «Último contexto usado» (WF-02, brecha B-04): un contexto es una membresía.
 * Hasta el 13-10-2026 el servidor contestaba con la ORGANIZACIÓN
 * (`Session.lastOrganizationId`) y `GET /contexts` mandaba `lastUsed: false` en
 * todas las opciones, así que el cliente abría «la primera membresía de esa
 * organización». Medido en navegador el 05-10 (#321), tres corridas de tres:
 * María salió como gestora institucional de su universidad y volvió como
 * representante empresarial de la MISMA organización, con la pantalla diciendo
 * «Abriendo tu último contexto…».
 *
 * El dato estaba en la base desde la 0048: `fijarContexto` escribe
 * `membership.last_used_at` en la fila de la membresía que se activa. Lo que
 * faltaba era decirlo. No hay columna nueva ni migración.
 *
 * QUÉ MIDE, POR LOS DOS LADOS
 *
 *   1. Con dos membresías en la misma organización, el servidor dice la que se
 *      usó —en `GET /session` y marcándola en `GET /contexts`— y sólo ésa. Se
 *      prueba en los DOS sentidos: con uno solo, la mitad de las veces pasaría
 *      por el orden de la lista y no por el arreglo.
 *   2. Si esa membresía ya no está activa (revocada, suspendida o vencida), el
 *      servidor la sigue recordando pero no la ofrece: ninguna opción queda
 *      marcada, y en particular NO la otra membresía de la misma organización.
 *      Quien decide qué abrir es el servidor; sin marca, la pantalla pregunta.
 *   3. Sin dato, o si el servidor no puede decir cuál fue (dos con la misma
 *      fecha), tampoco marca ninguna: no adivina.
 *
 * LO QUE NO MIDE: que la pantalla abra la marcada y diga qué pasó cuando no hay
 * ninguna. Eso es de la web (`apps/web/src/__tests__/ultimo-contexto.test.tsx`)
 * y del navegador (`apps/web/e2e/auto-activate-last-context.spec.ts`).
 *
 * María es la persona del corpus con dos membresías en la UnACh
 * (`db/seed-dev.sql`): …011 gestora institucional y …016 representante
 * empresarial. La segunda es ANTERIOR a la regla de #333 —desde la 0085 una
 * universidad sólo da el rol de gestor institucional—, que es justo el caso que
 * existe en producción. Por eso la que se revoca y se repone aquí es la …011:
 * la base no deja devolverle la vigencia a una membresía fuera de regla.
 */
import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_ST_NUBLE,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

interface Sesion {
  identityId: string;
  activeContext: { membershipId: string; organizationId: string; role: string } | null;
  lastOrganizationId: string | null;
  lastMembershipId: string | null;
  lastMembershipAvailable: boolean;
}

interface Opcion {
  membershipId: string;
  organizationId: string;
  role: string;
  lastUsed: boolean;
}

describe("#337 · el servidor recuerda la última MEMBRESÍA y la dice", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let sesiones: SessionService;

  /** Una sesión nueva y SIN contexto: es como se llega al volver a entrar. */
  const entrar = async (identityId: string = MARIA_VT_IDENTITY): Promise<string> => {
    const sid = randomUUID();
    await sesiones.registerFixture(sid, { identityId });
    return sid;
  };

  const sesion = async (sid: string): Promise<Sesion> => {
    const r = await fetch(`${baseUrl}/api/v1/session`, { headers: { cookie: `vt_sid=${sid}` } });
    expect(r.status, "la sesión de prueba no está viva").toBe(200);
    return (await r.json()) as Sesion;
  };

  const contextos = async (sid: string): Promise<Opcion[]> => {
    const r = await fetch(`${baseUrl}/api/v1/contexts`, { headers: { cookie: `vt_sid=${sid}` } });
    expect(r.status, "no se pudieron leer los contextos").toBe(200);
    return (await r.json()) as Opcion[];
  };

  const activar = (sid: string, membershipId: string) =>
    fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: JSON.stringify({ membershipId }),
    });

  /** Entra, activa esa membresía y se va: deja escrito cuál fue la última. */
  const usar = async (membershipId: string, identityId: string = MARIA_VT_IDENTITY) => {
    const r = await activar(await entrar(identityId), membershipId);
    expect(r.status, `no se pudo activar ${membershipId}`).toBe(200);
  };

  /**
   * Vuelve a entrar y pregunta al servidor las dos cosas que la pantalla
   * pregunta. La marca se devuelve como LISTA a propósito: «una sola» se afirma
   * contando, no tomando la primera que salga.
   */
  const volver = async (identityId: string = MARIA_VT_IDENTITY) => {
    const sid = await entrar(identityId);
    const s = await sesion(sid);
    const opciones = await contextos(sid);
    expect(s.activeContext, "la sesión de vuelta no debía traer contexto").toBeNull();
    for (const o of opciones) {
      expect(typeof o.lastUsed, `lastUsed de ${o.membershipId} no es un booleano`).toBe("boolean");
    }
    return { sid, sesion: s, opciones, marcadas: opciones.filter((o) => o.lastUsed).map((o) => o.membershipId) };
  };

  const olvidar = (identityId: string) =>
    migrador.enCadaOrganizacionDe(
      "vt_identity_id = $1",
      [identityId],
      `UPDATE membership SET last_organization_id = NULL, last_used_at = NULL
        WHERE vt_identity_id = $1 AND organization_id = vt_current_org()`,
    );

  /** Deja la …011 como la siembra el corpus: activa y sin fecha de término. */
  const reponerLaGestora = () =>
    migrador.comoOrg(
      ORG_UNACH,
      `UPDATE membership SET status = 'active', valid_until = NULL WHERE id = $1`,
      [MEMBERSHIP_MARIA_UNACH],
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);
    sesiones = app.get(SessionService);
    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);

    // El corpus es compartido: otras suites activan contextos de María y de
    // Rodrigo y dejan su fecha puesta. Se parte de cero A PROPÓSITO, y también
    // de una …011 activa, por si una corrida anterior murió a mitad.
    await reponerLaGestora();
    await olvidar(MARIA_VT_IDENTITY);
    await olvidar(RODRIGO_VT_IDENTITY);
  });

  afterAll(async () => {
    await reponerLaGestora();
    await olvidar(MARIA_VT_IDENTITY);
    await olvidar(RODRIGO_VT_IDENTITY);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("el caso existe: María tiene DOS membresías activas en la misma organización, con roles distintos", async () => {
    const { opciones } = await volver();
    const enLaUnach = opciones.filter((o) => o.organizationId === ORG_UNACH);
    expect(
      enLaUnach.map((o) => o.membershipId).sort(),
      "sin dos membresías en la misma organización esta suite no mide nada",
    ).toEqual([MEMBERSHIP_MARIA_UNACH, MEMBERSHIP_MARIA_UNACH_REPRESENTANTE].sort());
    expect(new Set(enLaUnach.map((o) => o.role)).size).toBe(2);
  });

  it("sin haber activado nada nunca: no dice ninguna última membresía y no marca ninguna opción", async () => {
    const { sesion: s, marcadas } = await volver();
    expect(s.lastMembershipId, "dice una última membresía que nadie activó").toBeNull();
    expect(s.lastMembershipAvailable).toBe(false);
    expect(s.lastOrganizationId).toBeNull();
    expect(marcadas).toEqual([]);
  });

  it("salió como gestora institucional: al volver dice ESA membresía y marca sólo ésa", async () => {
    await usar(MEMBERSHIP_MARIA_UNACH);

    const { sesion: s, marcadas } = await volver();
    expect(s.lastMembershipId, "la sesión no dice cuál fue la última membresía").toBe(MEMBERSHIP_MARIA_UNACH);
    expect(s.lastMembershipAvailable).toBe(true);
    expect(s.lastOrganizationId).toBe(ORG_UNACH);
    expect(marcadas, "GET /contexts no marca la membresía que se usó, o marca más de una").toEqual([
      MEMBERSHIP_MARIA_UNACH,
    ]);
  });

  it("salió como representante empresarial de la MISMA organización: dice ésa, no la otra", async () => {
    await usar(MEMBERSHIP_MARIA_UNACH_REPRESENTANTE);

    const { sesion: s, marcadas } = await volver();
    // La organización es la misma que en la prueba anterior: sola, no distingue.
    expect(s.lastOrganizationId).toBe(ORG_UNACH);
    expect(s.lastMembershipId, "volvió a la organización, no a la membresía").toBe(
      MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
    );
    expect(s.lastMembershipAvailable).toBe(true);
    expect(marcadas).toEqual([MEMBERSHIP_MARIA_UNACH_REPRESENTANTE]);
  });

  it("y de vuelta a gestora: la marca sigue a la membresía en los dos sentidos", async () => {
    await usar(MEMBERSHIP_MARIA_UNACH);
    const { sesion: s, marcadas } = await volver();
    expect(s.lastMembershipId).toBe(MEMBERSHIP_MARIA_UNACH);
    expect(marcadas).toEqual([MEMBERSHIP_MARIA_UNACH]);
  });

  it("lo que el servidor marca es lo que se abre: activar la marcada deja ESE rol en la sesión", async () => {
    await usar(MEMBERSHIP_MARIA_UNACH_REPRESENTANTE);
    const { sid, opciones, marcadas } = await volver();
    expect(marcadas).toHaveLength(1);

    const r = await activar(sid, marcadas[0]!);
    expect(r.status).toBe(200);
    const abierta = ((await r.json()) as Sesion).activeContext;
    expect(abierta?.membershipId).toBe(MEMBERSHIP_MARIA_UNACH_REPRESENTANTE);
    expect(abierta?.role).toBe("representante_empresarial");
    // Y no es «la primera de esa organización»: hay otra, y no se abrió.
    expect(opciones.some((o) => o.membershipId === MEMBERSHIP_MARIA_UNACH)).toBe(true);
  });

  it("el orden de las opciones es el declarado —organización, rol, id— y no depende de cuál se usó la última", async () => {
    /*
     * Activar una membresía reescribe su fila, y sin desempate dos membresías
     * de la misma organización salían en el orden del montón. Medido sobre
     * HEAD el 13-10-2026: en una corrida la recién usada pasaba al final —«la
     * primera de esa organización» era la OTRA— y en la siguiente no se movía.
     * Por eso se afirma el orden exacto y tras cada activación, no sólo que dos
     * lecturas coincidan: eso también lo cumple un orden casual que no se movió.
     */
    const DEL_CORPUS = [MEMBERSHIP_MARIA_ST_NUBLE, MEMBERSHIP_MARIA_UNACH, MEMBERSHIP_MARIA_UNACH_REPRESENTANTE];
    for (const usada of [
      MEMBERSHIP_MARIA_UNACH,
      MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
      MEMBERSHIP_MARIA_UNACH,
      MEMBERSHIP_MARIA_ST_NUBLE,
    ]) {
      await usar(usada);
      const orden = (await volver()).opciones
        .map((o) => o.membershipId)
        .filter((id) => DEL_CORPUS.includes(id));
      expect(orden, `tras usar ${usada} el selector cambió de orden`).toEqual(DEL_CORPUS);
    }
  });

  it("cambiar a otra organización mueve la marca, no la acumula", async () => {
    await usar(MEMBERSHIP_MARIA_ST_NUBLE);
    const { sesion: s, marcadas } = await volver();
    expect(s.lastMembershipId).toBe(MEMBERSHIP_MARIA_ST_NUBLE);
    expect(s.lastOrganizationId).toBe(ORG_ST_NUBLE);
    expect(marcadas).toEqual([MEMBERSHIP_MARIA_ST_NUBLE]);
  });

  it("la última membresía es de la IDENTIDAD de la sesión: otra persona no la ve ni la hereda", async () => {
    await usar(MEMBERSHIP_MARIA_UNACH);

    const rodrigo = await volver(RODRIGO_VT_IDENTITY);
    expect(rodrigo.sesion.lastMembershipId, "Rodrigo recibe la última membresía de María").toBeNull();
    expect(rodrigo.sesion.lastMembershipAvailable).toBe(false);
    expect(rodrigo.marcadas).toEqual([]);

    await usar(MEMBERSHIP_RODRIGO_AGRICOLA, RODRIGO_VT_IDENTITY);
    expect((await volver(RODRIGO_VT_IDENTITY)).marcadas).toEqual([MEMBERSHIP_RODRIGO_AGRICOLA]);
    // Y lo de Rodrigo no movió lo de María.
    expect((await volver()).marcadas).toEqual([MEMBERSHIP_MARIA_UNACH]);
  });

  describe("si la última membresía ya no está activa, no se ofrece ninguna", () => {
    /**
     * La …011 fue la última que usó María y deja de estar activa por `como`.
     * La …016 —misma organización, otro rol— sigue activa: es exactamente la
     * que el defecto abría en su lugar.
     */
    const dejaDeEstarActiva = async (como: string, sentencia: string) => {
      await usar(MEMBERSHIP_MARIA_UNACH);
      expect((await volver()).marcadas, "antes de tocarla tenía que estar marcada").toEqual([
        MEMBERSHIP_MARIA_UNACH,
      ]);

      const tocadas = await migrador.comoOrg(ORG_UNACH, sentencia, [MEMBERSHIP_MARIA_UNACH]);
      expect(tocadas.rowCount, `la membresía no quedó ${como}: el fixture no hizo nada`).toBe(1);

      try {
        const { sid, sesion: s, opciones, marcadas } = await volver();
        // El servidor la RECUERDA: por eso puede decir que ya no está, en vez
        // de callar y dejar que la pantalla busque otra.
        expect(s.lastMembershipId, `${como}: el servidor olvidó cuál fue la última`).toBe(
          MEMBERSHIP_MARIA_UNACH,
        );
        expect(s.lastMembershipAvailable, `${como}: la da por disponible`).toBe(false);

        expect(
          opciones.map((o) => o.membershipId),
          `${como}: sigue entre las opciones`,
        ).not.toContain(MEMBERSHIP_MARIA_UNACH);
        expect(
          opciones.map((o) => o.membershipId),
          "la otra membresía de la misma organización tenía que seguir ahí: si no, esto no mide el defecto",
        ).toContain(MEMBERSHIP_MARIA_UNACH_REPRESENTANTE);
        expect(
          marcadas,
          `${como}: marca otra membresía como la última usada. Es el defecto de #337 —caer a otra ` +
            "membresía de la misma organización— servido por el API",
        ).toEqual([]);

        // Y si el cliente insiste con la que recuerda, el servidor no la abre.
        const r = await activar(sid, MEMBERSHIP_MARIA_UNACH);
        expect(r.status, `${como}: el servidor activó una membresía que no está vigente`).toBe(403);
        expect(((await r.json()) as { error: { code: string } }).error.code).toBe("VT_CONTEXT_INVALID");
      } finally {
        await reponerLaGestora();
      }
    };

    it("revocada", () =>
      dejaDeEstarActiva("revocada", `UPDATE membership SET status = 'revoked' WHERE id = $1`));

    it("suspendida", () =>
      dejaDeEstarActiva("suspendida", `UPDATE membership SET status = 'suspended' WHERE id = $1`));

    it("vencida", () =>
      dejaDeEstarActiva(
        "vencida",
        `UPDATE membership SET valid_until = now() - interval '1 minute' WHERE id = $1`,
      ));

    it("y si vuelve a estar activa, vuelve a ofrecerse: no se olvidó, se dejó de ofrecer", async () => {
      await usar(MEMBERSHIP_MARIA_UNACH);
      await migrador.comoOrg(ORG_UNACH, `UPDATE membership SET status = 'revoked' WHERE id = $1`, [
        MEMBERSHIP_MARIA_UNACH,
      ]);
      try {
        expect((await volver()).marcadas).toEqual([]);
      } finally {
        // Pase lo que pase: una …011 revocada tumbaría las pruebas que siguen.
        await reponerLaGestora();
      }

      const { sesion: s, marcadas } = await volver();
      expect(s.lastMembershipId).toBe(MEMBERSHIP_MARIA_UNACH);
      expect(s.lastMembershipAvailable).toBe(true);
      expect(marcadas).toEqual([MEMBERSHIP_MARIA_UNACH]);
    });
  });

  it("dos membresías con la MISMA fecha de último uso: el servidor no adivina cuál fue", async () => {
    // La aplicación no puede producir esto —cada activación es una transacción
    // con su hora—; una carga de datos a mano, sí. Con empate no hay «última».
    // `now()` vale lo mismo para las dos filas de UNA sentencia, y es posterior
    // a la activación de la Secretaría: las empatadas son las más recientes.
    await usar(MEMBERSHIP_MARIA_ST_NUBLE);
    const empatadas = await migrador.comoOrg(
      ORG_UNACH,
      `UPDATE membership
          SET last_organization_id = organization_id, last_used_at = now()
        WHERE id = ANY($1::uuid[])`,
      [[MEMBERSHIP_MARIA_UNACH, MEMBERSHIP_MARIA_UNACH_REPRESENTANTE]],
    );
    expect(empatadas.rowCount, "el empate no quedó escrito").toBe(2);

    const { sesion: s, marcadas } = await volver();
    expect(s.lastMembershipId, "eligió una de las dos empatadas").toBeNull();
    expect(s.lastMembershipAvailable).toBe(false);
    expect(s.lastOrganizationId, "dice una organización sin poder decir la membresía").toBeNull();
    expect(marcadas).toEqual([]);

    // Y en cuanto la persona elige, vuelve a haber una sola última.
    await usar(MEMBERSHIP_MARIA_UNACH_REPRESENTANTE);
    expect((await volver()).marcadas).toEqual([MEMBERSHIP_MARIA_UNACH_REPRESENTANTE]);
  });

  it("una fecha de último uso en el FUTURO no fija la última membresía: lo que no ha pasado no es un uso", async () => {
    /*
     * La aplicación escribe `now()`; una fecha posterior sólo llega por una
     * carga de datos a mano o un reloj mal puesto. Hasta el 13-10-2026 esa fila
     * era «la última» —tenía la fecha más alta— y lo seguía siendo usara lo que
     * usara la persona, hasta que el reloj la alcanzara: cada ingreso la abría
     * sola en el mismo contexto, eligiera lo que eligiera al salir.
     */
    await olvidar(MARIA_VT_IDENTITY);
    const adelantada = await migrador.comoOrg(
      ORG_UNACH,
      `UPDATE membership
          SET last_organization_id = organization_id, last_used_at = now() + interval '1 day'
        WHERE id = $1`,
      [MEMBERSHIP_MARIA_UNACH],
    );
    expect(adelantada.rowCount, "la fecha futura no quedó escrita: el fixture no hizo nada").toBe(1);

    // Sola no cuenta: nadie la usó «mañana». Con `soft` para que, si esto
    // falla, la prueba siga y enseñe también el daño de más abajo, que es el
    // que nota la persona.
    const sinUsoReal = await volver();
    expect
      .soft(
        sinUsoReal.sesion.lastMembershipId,
        "da por última una membresía cuya fecha de uso todavía no ha llegado",
      )
      .toBeNull();
    expect.soft(sinUsoReal.sesion.lastMembershipAvailable).toBe(false);
    expect.soft(sinUsoReal.marcadas).toEqual([]);

    // Y no le gana a la que la persona usa de verdad.
    await usar(MEMBERSHIP_MARIA_UNACH_REPRESENTANTE);
    const { sesion: s, marcadas } = await volver();
    expect(s.lastMembershipId, "la fecha futura dejó fijada la …011 como la última").toBe(
      MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
    );
    expect(s.lastMembershipAvailable).toBe(true);
    expect(marcadas).toEqual([MEMBERSHIP_MARIA_UNACH_REPRESENTANTE]);

    // Usar la propia adelantada la corrige: activar escribe la hora de verdad.
    await usar(MEMBERSHIP_MARIA_UNACH);
    expect((await volver()).marcadas).toEqual([MEMBERSHIP_MARIA_UNACH]);
    const fecha = await migrador.comoOrg<{ en_el_futuro: boolean }>(
      ORG_UNACH,
      `SELECT last_used_at > now() AS en_el_futuro FROM membership WHERE id = $1`,
      [MEMBERSHIP_MARIA_UNACH],
    );
    expect(fecha.rows[0]?.en_el_futuro, "activar no reescribió la fecha adelantada").toBe(false);
  });

  it("un uso real ANTIGUO y otra membresía con fecha FUTURA: la futura se ignora y gana la antigua, que es la que se usó", async () => {
    /*
     * N7 del CONTRA de #337 — se ESCRIBE lo que el código hace hoy; no se cambia.
     *
     * Una fecha de último uso posterior a `now()` es DATO SUCIO, no un uso: la
     * aplicación sólo escribe `now()`, así que llega por una carga a mano o por
     * un reloj adelantado. La regla la IGNORA —esa fila cuenta como si no
     * tuviera fecha— y no invalida a las demás: la última membresía es la más
     * reciente de las que SÍ se usaron, por antiguo que sea ese uso.
     *
     * La alternativa sería que un dato sucio dejara a la persona sin «última»
     * hasta que alguien lo limpie. Se descarta: pierde su contexto de siempre
     * por una fila que ella no escribió, y no gana nada a cambio.
     *
     * La prueba de arriba mira el otro orden —la fecha futura estaba antes y el
     * uso real llega después, con la hora de ahora—. Ésta, que un uso de hace
     * tres meses le gana igual: no es «la más cercana a hoy», es «la última que
     * pasó».
     */
    await olvidar(MARIA_VT_IDENTITY);

    // El uso real, por el camino de verdad; y después se envejece tres meses.
    await usar(MEMBERSHIP_MARIA_ST_NUBLE);
    const envejecida = await migrador.comoOrg(
      ORG_ST_NUBLE,
      `UPDATE membership SET last_used_at = last_used_at - interval '90 days' WHERE id = $1`,
      [MEMBERSHIP_MARIA_ST_NUBLE],
    );
    expect(envejecida.rowCount, "el uso antiguo no quedó escrito: el fixture no hizo nada").toBe(1);

    // El dato sucio: OTRA membresía, con fecha de mañana.
    const adelantada = await migrador.comoOrg(
      ORG_UNACH,
      `UPDATE membership
          SET last_organization_id = organization_id, last_used_at = now() + interval '1 day'
        WHERE id = $1`,
      [MEMBERSHIP_MARIA_UNACH],
    );
    expect(adelantada.rowCount, "la fecha futura no quedó escrita: el fixture no hizo nada").toBe(1);

    // El fixture es el que se dice: una en el pasado lejano, la otra en el futuro.
    const antigua = await migrador.comoOrg<{ hace_mas_de_80_dias: boolean }>(
      ORG_ST_NUBLE,
      `SELECT last_used_at < now() - interval '80 days' AS hace_mas_de_80_dias FROM membership WHERE id = $1`,
      [MEMBERSHIP_MARIA_ST_NUBLE],
    );
    expect(antigua.rows[0]?.hace_mas_de_80_dias).toBe(true);
    const futura = await migrador.comoOrg<{ en_el_futuro: boolean }>(
      ORG_UNACH,
      `SELECT last_used_at > now() AS en_el_futuro FROM membership WHERE id = $1`,
      [MEMBERSHIP_MARIA_UNACH],
    );
    expect(futura.rows[0]?.en_el_futuro).toBe(true);

    const { sesion: s, marcadas } = await volver();
    expect(s.lastMembershipId, "la fecha futura le ganó a la única membresía que se usó de verdad").toBe(
      MEMBERSHIP_MARIA_ST_NUBLE,
    );
    expect(s.lastMembershipAvailable).toBe(true);
    expect(s.lastOrganizationId).toBe(ORG_ST_NUBLE);
    expect(marcadas, "se marcó la del dato sucio, o ninguna").toEqual([MEMBERSHIP_MARIA_ST_NUBLE]);
  });
});
