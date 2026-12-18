/**
 * #283 — el denominador de M-08 sale de un registro DURADERO de emisiones.
 *
 * Decisión del dueño del 06-10-2026 (P-03, opción A): «registro duradero de
 * emisiones (tabla o evento de auditoría `SuggestionEmitted` sólo con ids y
 * contadores)». Hasta entonces las emitidas se contaban en `ai_suggestion`, que
 * guarda sólo el juego VIGENTE de cada necesidad: volver a pedir asistencia
 * borraba el anterior y borrar la necesidad lo arrastraba en cascada, así que
 * el denominador perdía todo lo reemplazado.
 *
 * Lo que aquí se fija, por HTTP y contra PostgreSQL, por el camino REAL
 * (`POST …/structure-with-ai` → `POST …/apply-suggestion` → `GET
 * /indicators/snapshot`), con el adaptador de pruebas que impone `test-setup.ts`
 * (`AI_PROVIDER=mock`): aquí no se llama a ningún proveedor.
 *
 *   1. cada emisión deja un evento con ids, códigos y un contador, sin texto;
 *   2. volver a pedir asistencia NO reduce las emitidas, ni borrar la necesidad;
 *   3. una sugerencia cae en una sola disposición o en ninguna: nunca > 100 %;
 *   4. una organización no ve las emisiones de otra, por los dos lados.
 *
 * ─────────────────────────────────────────── POR QUÉ TODO SE MIDE POR DIFERENCIA
 *
 * El registro es la bitácora y la bitácora no se borra: las emisiones de una
 * corrida anterior de este archivo siguen en la base (`pnpm verify` corre sobre
 * la base de desarrollo, que no nace de cero). Por eso cada prueba lee el
 * indicador ANTES y DESPUÉS y afirma la diferencia, no la cifra absoluta. La
 * organización «que nunca emitió» es la de `indicadores-p03-http.test.ts`.
 *
 * Las dos organizaciones son de ESTE archivo: el snapshot es del contexto, y
 * otra suite que pidiera asistencia en ellas movería la cifra.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { afirmarSinResiduos, borrarOrganizacionesSembradas } from "./pruebas/sin-residuos";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { CARLA_VT_IDENTITY, RODRIGO_VT_IDENTITY } from "./mocks/mock-corpus";
import { VALOR_SEGURO } from "./bitacora/detalle";
import { EVENTO_DE_EMISION } from "./modules/ai/sugerencias.repo";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const ORG_A = "28300000-0000-4000-8000-00000000000a";
const ORG_B = "28300000-0000-4000-8000-00000000000b";
const MEMBRESIA_A = "28300000-0000-4000-8000-0000000000a1";
const MEMBRESIA_B = "28300000-0000-4000-8000-0000000000b1";
const SID_A = "28300000-0000-4000-8000-00000000e00a";
const SID_B = "28300000-0000-4000-8000-00000000e00b";

/** Marcas que no pueden aparecer en la bitácora: son texto de la necesidad. */
const MARCA_TITULO = "ZXQTITULO283";
const MARCA_DESCRIPCION = "ZXQDESCRIPCION283";

interface Indicador {
  id: string;
  numerador: number;
  denominador: number | null;
  valor?: number | null;
  desglose?: { disposicion: string; numerador: number; valor: number | null }[];
  nCelda: number;
  exclusiones: string;
  fuente: string;
  predicado: string;
}

interface Sugerencia {
  suggestionId: string;
  kind: string;
  text: string;
  field: string | null;
}

/** Lo que M-08 dice en un momento dado, en los cinco números que se comparan. */
interface Lectura {
  emitidas: number;
  dispuestas: number;
  applied: number;
  applied_edited: number;
  discarded: number;
  m08: Indicador;
}

/**
 * Un instante DENTRO del mes en curso (UTC, que es la ventana del snapshot) y
 * no posterior a ahora. Igual que en `indicadores-p03-http.test.ts`.
 */
const T0 = `GREATEST(date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '1 second',
                     now() - interval '2 minutes')`;

describe("#283: M-08 cuenta las emitidas en un registro que no se pierde", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  const necesidades: { org: string; id: string }[] = [];

  const pedir = (sid: string, path: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${path}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });

  const leerM08 = async (sid: string): Promise<Lectura> => {
    const res = await pedir(sid, "/indicators/snapshot");
    expect(res.status, await res.clone().text()).toBe(200);
    const cuerpo = (await res.json()) as { indicators: Indicador[] };
    const m08 = cuerpo.indicators.find((i) => i.id === "M-08")!;
    expect(m08, "M-08 se sirve").toBeDefined();
    const de = (d: string) => m08.desglose!.find((x) => x.disposicion === d)!.numerador;
    return {
      emitidas: m08.denominador ?? 0,
      dispuestas: m08.numerador,
      applied: de("applied"),
      applied_edited: de("applied_edited"),
      discarded: de("discarded"),
      m08,
    };
  };

  /** La diferencia entre dos lecturas, en los cinco números. */
  const diferencia = (antes: Lectura, despues: Lectura) => ({
    emitidas: despues.emitidas - antes.emitidas,
    dispuestas: despues.dispuestas - antes.dispuestas,
    applied: despues.applied - antes.applied,
    applied_edited: despues.applied_edited - antes.applied_edited,
    discarded: despues.discarded - antes.discarded,
  });

  /** Lo que el contrato promete de CUALQUIER lectura: coherente y nunca > 100 %. */
  const coherente = (l: Lectura) => {
    expect(l.dispuestas, "la suma del desglose es el numerador").toBe(
      l.applied + l.applied_edited + l.discarded,
    );
    expect(l.dispuestas, "más dispuestas que emitidas: pasaría del 100 %").toBeLessThanOrEqual(l.emitidas);
    expect(l.m08.nCelda).toBe(l.emitidas);
    if (l.emitidas === 0) expect(l.m08.valor, "sin emitidas no hay porcentaje").toBeNull();
    else {
      expect(l.m08.valor).toBeCloseTo((100 * l.dispuestas) / l.emitidas, 1);
      expect(l.m08.valor!).toBeLessThanOrEqual(100);
    }
  };

  const crearNecesidad = async (sid: string, org: string, titulo: string): Promise<string> => {
    const res = await pedir(sid, "/needs", {
      method: "POST",
      body: JSON.stringify({
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA_TITULO} ${titulo}`,
        description: `${MARCA_DESCRIPCION} Los productores pierden fruta en poscosecha.`,
        territory: "Quillón",
      }),
    });
    expect(res.status, await res.clone().text()).toBe(201);
    const id = ((await res.json()) as { id: string }).id;
    necesidades.push({ org, id });
    return id;
  };

  const pedirAsistencia = async (sid: string, needId: string): Promise<Sugerencia[]> => {
    const res = await pedir(sid, `/needs/${needId}/actions/structure-with-ai`, { method: "POST" });
    expect(res.status, await res.clone().text()).toBe(200);
    return ((await res.json()) as { suggestions: Sugerencia[] }).suggestions;
  };

  const disponer = async (
    sid: string,
    needId: string,
    suggestionId: string,
    finalText: string,
    disposition: "applied" | "discarded",
  ) => {
    const res = await pedir(sid, `/needs/${needId}/actions/apply-suggestion`, {
      method: "POST",
      body: JSON.stringify({ suggestionId, finalText, disposition }),
    });
    expect(res.status, `apply-suggestion ${suggestionId}: ${await res.clone().text()}`).toBe(200);
  };

  /** Los eventos de emisión de una necesidad, leídos como la organización `org`. */
  const emisionesDe = async (org: string, needId: string) =>
    (
      await migrador.comoOrg<{
        event_type: string;
        subject_type: string;
        performed_by_ai: boolean;
        actor_identity: string | null;
        detail: Record<string, unknown>;
      }>(
        org,
        `SELECT event_type, subject_type, performed_by_ai, actor_identity, detail
           FROM audit_event
          WHERE subject_id = $1 AND event_type = $2
          ORDER BY occurred_at, id`,
        [needId, EVENTO_DE_EMISION],
      )
    ).rows;

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_A, URL_MIGRADOR);
    for (const [org, nombre, membresia, identidad] of [
      [ORG_A, "Prueba #283 emisiones A", MEMBRESIA_A, RODRIGO_VT_IDENTITY],
      [ORG_B, "Prueba #283 emisiones B", MEMBRESIA_B, CARLA_VT_IDENTITY],
    ] as const) {
      await migrador.comoOrg(
        org,
        `INSERT INTO organization (id, legal_name, kind) VALUES ($1, $2, 'empresa')
         ON CONFLICT (id) DO NOTHING`,
        [org, nombre],
      );
      await migrador.comoOrg(
        org,
        `INSERT INTO membership (id, vt_identity_id, organization_id, role)
         VALUES ($1, $2, $3, 'representante_empresarial') ON CONFLICT (id) DO NOTHING`,
        [membresia, identidad, org],
      );
    }

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);
    const sesiones = app.get(SessionService);
    await sesiones.registerFixture(SID_A, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_A,
      membershipId: MEMBRESIA_A,
      role: "representante_empresarial",
    });
    await sesiones.registerFixture(SID_B, {
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG_B,
      membershipId: MEMBRESIA_B,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    // Sin `.catch` (#404): un borrado que falla pone el fichero en rojo.
    for (const { org, id } of necesidades) {
      await migrador.comoOrg(org, `DELETE FROM ai_interaction WHERE subject_id = $1`, [id]);
      await migrador.comoOrg(org, `DELETE FROM field_origin WHERE subject_id = $1`, [id]);
      await migrador.comoOrg(org, `DELETE FROM need WHERE id = $1`, [id]);
    }
    // Las membresías de prueba no pueden quedar vivas: otras suites cuentan los
    // contextos de Rodrigo y de Carla. Y las organizaciones tampoco (#404): se
    // quedaban, con nombre sin marca de corrida, y tumbaban VT-SEC-SDLC-001. La
    // bitácora se borra con ellas: lo que esta suite demuestra ya se afirmó.
    for (const [org, membresia] of [
      [ORG_A, MEMBRESIA_A],
      [ORG_B, MEMBRESIA_B],
    ] as const) {
      await migrador.sinTenant(`DELETE FROM vt_session WHERE organization_id = $1`, [org]);
      await migrador.comoOrg(org, `DELETE FROM membership WHERE id = $1`, [membresia]);
    }
    await borrarOrganizacionesSembradas(migrador, [ORG_A, ORG_B]);
    await afirmarSinResiduos(migrador, "indicadores-m08-emisiones-http", { organizaciones: [ORG_A, ORG_B] });
    await migrador.end();
    await app.close();
    await closePool();
  });

  // ───────────────────────────────────────────────────── criterio 1: el registro
  let needA = "";
  let primerJuego: Sugerencia[] = [];

  it("cada emisión deja UN evento con ids, códigos y un contador; ni texto ni datos personales", async () => {
    needA = await crearNecesidad(SID_A, ORG_A, "Trazabilidad de la fruta");
    expect(await emisionesDe(ORG_A, needA), "todavía no se pidió asistencia").toHaveLength(0);

    primerJuego = await pedirAsistencia(SID_A, needA);
    expect(primerJuego.length, "el adaptador de pruebas da sugerencias").toBeGreaterThan(0);

    const eventos = await emisionesDe(ORG_A, needA);
    expect(eventos, "una petición, un evento de emisión").toHaveLength(1);
    const ev = eventos[0]!;
    expect(ev.subject_type).toBe("need");
    expect(ev.performed_by_ai, "emitir lo hace el asistente").toBe(true);
    expect(ev.actor_identity, "y consta quién lo pidió").toBe(RODRIGO_VT_IDENTITY);

    // El contador es el número de sugerencias que se le ENSEÑARON a la persona.
    expect(ev.detail.rowCount).toBe(primerJuego.length);
    expect(typeof ev.detail.rowCount).toBe("number");
    expect(ev.detail.agentCode).toBe("AI-01");
    expect(ev.detail.subjectId).toBe(needA);
    // Ni una clave más: nada donde quepa el texto de la sugerencia.
    expect(Object.keys(ev.detail).sort()).toEqual(["agentCode", "rowCount", "subjectId"]);
    for (const [clave, valor] of Object.entries(ev.detail)) {
      if (typeof valor === "number") continue;
      expect(String(valor), `detail.${clave} no es un id ni un código`).toMatch(VALOR_SEGURO);
    }
    // Y nada del texto de la necesidad ni de lo que propuso el asistente.
    const crudo = JSON.stringify(ev);
    expect(crudo).not.toContain(MARCA_TITULO);
    expect(crudo).not.toContain(MARCA_DESCRIPCION);
    for (const s of primerJuego) {
      expect(crudo, `el texto de ${s.suggestionId} llegó a la bitácora`).not.toContain(s.text);
      expect(crudo, `la clase de ${s.suggestionId} llegó a la bitácora`).not.toContain(s.kind);
    }
  });

  // ─────────────────────────────────────── criterios 2 y 5: no se pierde lo emitido
  it("volver a pedir asistencia NO reduce las emitidas: el denominador conserva las dos emisiones", async () => {
    const need = await crearNecesidad(SID_A, ORG_A, "Riego de arándanos");
    const antes = await leerM08(SID_A);
    coherente(antes);

    const juego1 = await pedirAsistencia(SID_A, need);
    const n1 = juego1.length;
    const aplicable1 = juego1.find((s) => s.field !== null)!;
    const otra1 = juego1.find((s) => s.suggestionId !== aplicable1.suggestionId)!;
    await disponer(SID_A, need, aplicable1.suggestionId, aplicable1.text, "applied");
    await disponer(SID_A, need, otra1.suggestionId, "", "discarded");

    const trasUna = await leerM08(SID_A);
    coherente(trasUna);
    expect(diferencia(antes, trasUna)).toEqual({
      emitidas: n1,
      dispuestas: 2,
      applied: 1,
      applied_edited: 0,
      discarded: 1,
    });

    // Se vuelve a pedir: `ai_suggestion` se queda sólo con el juego nuevo…
    const juego2 = await pedirAsistencia(SID_A, need);
    const n2 = juego2.length;
    // …y la premisa de la prueba: los refs se REUTILIZAN.
    expect(juego2.map((s) => s.suggestionId)).toEqual(juego1.map((s) => s.suggestionId));
    const vigentes = await migrador.comoOrg<{ n: number }>(
      ORG_A,
      `SELECT count(*)::int AS n FROM ai_suggestion WHERE need_id = $1`,
      [need],
    );
    expect(vigentes.rows[0]!.n, "el juego vigente es sólo el segundo").toBe(n2);

    const trasDos = await leerM08(SID_A);
    coherente(trasDos);
    expect(
      diferencia(antes, trasDos),
      "las emitidas son las de las DOS peticiones, y lo dispuesto del primer juego sigue contando",
    ).toEqual({ emitidas: n1 + n2, dispuestas: 2, applied: 1, applied_edited: 0, discarded: 1 });

    // El juego nuevo se dispone aparte aunque el ref sea el mismo: aplicada tal
    // cual y luego con edición es UNA sugerencia, con su última disposición.
    const aplicable2 = juego2.find((s) => s.field !== null)!;
    expect(aplicable2.suggestionId, "mismo ref que la aplicada del primer juego").toBe(aplicable1.suggestionId);
    await disponer(SID_A, need, aplicable2.suggestionId, aplicable2.text, "applied");
    await disponer(SID_A, need, aplicable2.suggestionId, `${aplicable2.text} Y una frase de la persona.`, "applied");

    const final = await leerM08(SID_A);
    coherente(final);
    expect(
      diferencia(antes, final),
      "tres sugerencias dispuestas en cinco eventos: la del primer juego no cambió de disposición",
    ).toEqual({ emitidas: n1 + n2, dispuestas: 3, applied: 1, applied_edited: 1, discarded: 1 });

    expect(await emisionesDe(ORG_A, need), "dos peticiones, dos eventos").toHaveLength(2);
  });

  it("borrar la necesidad NO borra sus emisiones ni lo dispuesto", async () => {
    const need = await crearNecesidad(SID_A, ORG_A, "Envases retornables");
    const antes = await leerM08(SID_A);
    const juego = await pedirAsistencia(SID_A, need);
    const aplicable = juego.find((s) => s.field !== null)!;
    await disponer(SID_A, need, aplicable.suggestionId, aplicable.text, "applied");
    const conNecesidad = await leerM08(SID_A);
    expect(diferencia(antes, conNecesidad)).toMatchObject({ emitidas: juego.length, dispuestas: 1, applied: 1 });

    const borrada = await migrador.comoOrg(ORG_A, `DELETE FROM need WHERE id = $1`, [need]);
    expect(borrada.rowCount, "la necesidad se tiene que haber borrado").toBe(1);
    const restos = await migrador.comoOrg<{ n: number }>(
      ORG_A,
      `SELECT count(*)::int AS n FROM ai_suggestion WHERE need_id = $1`,
      [need],
    );
    expect(restos.rows[0]!.n, "ai_suggestion cae en cascada: por eso no servía de registro").toBe(0);

    const sinNecesidad = await leerM08(SID_A);
    coherente(sinNecesidad);
    expect(diferencia(conNecesidad, sinNecesidad), "borrar la necesidad movió M-08").toEqual({
      emitidas: 0,
      dispuestas: 0,
      applied: 0,
      applied_edited: 0,
      discarded: 0,
    });
    expect(await emisionesDe(ORG_A, need), "el evento de emisión sobrevive").toHaveLength(1);
  });

  // ─────────────────────────────────────────────── criterio 2: nunca más del 100 %
  it("nunca supera el 100 %: más refs dispuestos que sugerencias emitidas no inflan el numerador", async () => {
    // No puede pasar por la API —`apply-suggestion` sólo acepta refs del juego
    // vigente—, así que se siembra en la bitácora: una emisión de UNA sugerencia
    // y disposiciones posteriores sobre TRES refs distintos.
    // Una necesidad DE VERDAD de A: desde la 0105 (#335 SB-4) la bitácora no
    // admite un evento sobre una necesidad que no existe o es de otra
    // organización, ni siquiera sembrado por el propietario.
    const sujeto = await crearNecesidad(SID_A, ORG_A, "Bitácora sembrada, una emisión");
    const antes = await leerM08(SID_A);
    await migrador.comoOrg(
      ORG_A,
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type,
                                subject_id, performed_by_ai, detail, occurred_at)
       VALUES ($1, $2, $3, 'need', ($4::text)::uuid, true,
               jsonb_build_object('subjectId', $4::text, 'agentCode', 'AI-01', 'rowCount', 1), ${T0})`,
      [ORG_A, RODRIGO_VT_IDENTITY, EVENTO_DE_EMISION, sujeto],
    );
    for (const [i, ref] of ["sug-1", "sug-2", "sug-3"].entries()) {
      await migrador.comoOrg(
        ORG_A,
        `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type,
                                  subject_id, performed_by_ai, detail, occurred_at)
         VALUES ($1, $2, 'SuggestionDiscarded', 'need', $3, false,
                 jsonb_build_object('suggestionId', $4::text, 'disposition', 'discarded'),
                 ${T0} + interval '${i + 1} seconds')`,
        [ORG_A, RODRIGO_VT_IDENTITY, sujeto, ref],
      );
    }
    const despues = await leerM08(SID_A);
    coherente(despues);
    expect(diferencia(antes, despues), "una emitida admite una dispuesta, no tres").toEqual({
      emitidas: 1,
      dispuestas: 1,
      applied: 0,
      applied_edited: 0,
      discarded: 1,
    });
  });

  it("una disposición ANTERIOR a la emisión no se le atribuye, y un contador ilegible cuenta cero sin tumbar la ruta", async () => {
    // Necesidades de verdad de A (0105, #335 SB-4): ver el caso anterior.
    const sujeto = await crearNecesidad(SID_A, ORG_A, "Bitácora sembrada, disposición anterior");
    const otro = await crearNecesidad(SID_A, ORG_A, "Bitácora sembrada, contador ilegible");
    const antes = await leerM08(SID_A);
    // Descartada una hora ANTES de que se emitiera nada: es de un juego que el
    // registro no conoce.
    await migrador.comoOrg(
      ORG_A,
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type,
                                subject_id, performed_by_ai, detail, occurred_at)
       VALUES ($1, $2, 'SuggestionDiscarded', 'need', $3, false,
               jsonb_build_object('suggestionId', 'sug-1', 'disposition', 'discarded'),
               ${T0} - interval '1 hour')`,
      [ORG_A, RODRIGO_VT_IDENTITY, sujeto],
    );
    await migrador.comoOrg(
      ORG_A,
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type,
                                subject_id, performed_by_ai, detail, occurred_at)
       VALUES ($1, $2, $3, 'need', ($4::text)::uuid, true,
               jsonb_build_object('subjectId', $4::text, 'rowCount', 2), ${T0})`,
      [ORG_A, RODRIGO_VT_IDENTITY, EVENTO_DE_EMISION, sujeto],
    );
    // Un evento de emisión cuyo contador no es un número. La bitácora no se
    // corrige: si esto reventara la consulta, la pantalla de indicadores de la
    // organización quedaría en 500 para siempre.
    await migrador.comoOrg(
      ORG_A,
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type,
                                subject_id, performed_by_ai, detail, occurred_at)
       VALUES ($1, $2, $3, 'need', ($4::text)::uuid, true,
               jsonb_build_object('subjectId', $4::text, 'rowCount', 'no-es-un-numero'), ${T0})`,
      [ORG_A, RODRIGO_VT_IDENTITY, EVENTO_DE_EMISION, otro],
    );
    const despues = await leerM08(SID_A);
    coherente(despues);
    expect(diferencia(antes, despues)).toEqual({
      emitidas: 2,
      dispuestas: 0,
      applied: 0,
      applied_edited: 0,
      discarded: 0,
    });
  });

  // ─────────────────────────────────────────────────────── criterio 4: aislamiento
  it("aislamiento por los dos lados: cada organización cuenta sólo sus emisiones", async () => {
    const aAntes = await leerM08(SID_A);
    const bAntes = await leerM08(SID_B);

    // Emite B: A no se mueve.
    const needB = await crearNecesidad(SID_B, ORG_B, "Logística de la avellana");
    const juegoB = await pedirAsistencia(SID_B, needB);
    const aplicableB = juegoB.find((s) => s.field !== null)!;
    await disponer(SID_B, needB, aplicableB.suggestionId, aplicableB.text, "applied");

    const aTrasB = await leerM08(SID_A);
    const bTrasB = await leerM08(SID_B);
    expect(diferencia(aAntes, aTrasB), "A contó una emisión de B").toEqual({
      emitidas: 0,
      dispuestas: 0,
      applied: 0,
      applied_edited: 0,
      discarded: 0,
    });
    expect(diferencia(bAntes, bTrasB)).toMatchObject({ emitidas: juegoB.length, dispuestas: 1, applied: 1 });

    // Emite A: B no se mueve.
    const needA2 = await crearNecesidad(SID_A, ORG_A, "Secado de nueces");
    const juegoA = await pedirAsistencia(SID_A, needA2);
    const bTrasA = await leerM08(SID_B);
    const aTrasA = await leerM08(SID_A);
    expect(diferencia(bTrasB, bTrasA), "B contó una emisión de A").toEqual({
      emitidas: 0,
      dispuestas: 0,
      applied: 0,
      applied_edited: 0,
      discarded: 0,
    });
    expect(diferencia(aTrasB, aTrasA)).toMatchObject({ emitidas: juegoA.length, dispuestas: 0 });

    // Y en la base, con la RLS de cada inquilino: la fila ajena no se ve.
    expect(await emisionesDe(ORG_B, needB), "B ve la suya").toHaveLength(1);
    expect(await emisionesDe(ORG_A, needB), "A ve la emisión de B").toHaveLength(0);
    expect(await emisionesDe(ORG_A, needA2), "A ve la suya").toHaveLength(1);
    expect(await emisionesDe(ORG_B, needA2), "B ve la emisión de A").toHaveLength(0);
    // Ningún id de la otra organización viaja en la respuesta.
    expect(JSON.stringify(aTrasA.m08)).not.toContain(ORG_B);
    expect(JSON.stringify(bTrasA.m08)).not.toContain(ORG_A);
  });

  // ──────────────────────────────────── criterio 3: desde cuándo existe el registro
  it("declara de dónde salen las emitidas y desde cuándo hay registro en esta organización", async () => {
    const { m08 } = await leerM08(SID_A);
    expect(m08.fuente).toContain(EVENTO_DE_EMISION);
    expect(m08.fuente, "ya no se cuentan en ai_suggestion").not.toContain("ai_suggestion");
    expect(m08.exclusiones).toMatch(/no se reconstruye/);
    // `predicado` es lo que la pantalla pinta en «Qué se contó»: el límite del
    // registro tiene que leerse ahí, no sólo en un campo que nadie enseña.
    expect(m08.predicado).toContain("registro de emisiones");
    expect(m08.predicado).toContain("lo emitido antes de existir ese registro no cuenta");
    // La primera emisión REGISTRADA de la organización, tal como está en la base.
    const primera = await migrador.comoOrg<{ t: string }>(
      ORG_A,
      `SELECT to_char(min(occurred_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS t
         FROM audit_event WHERE event_type = $1 AND subject_type = 'need'`,
      [EVENTO_DE_EMISION],
    );
    expect(primera.rows[0]!.t, "esta organización ya emitió").not.toBeNull();
    expect(m08.exclusiones).toContain(primera.rows[0]!.t);
  });
});
