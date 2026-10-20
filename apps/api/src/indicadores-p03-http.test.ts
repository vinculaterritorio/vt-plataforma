/**
 * #264 — M-08 como PORCENTAJE y M-12 servido, por HTTP y contra PostgreSQL.
 *
 * Definiciones del dueño del 28-09-2026 (P-03, #244; `data/metricas.md`):
 *
 *   · M-08 = «Nº de sugerencias por disposición / total de sugerencias
 *     emitidas». Denominador cero → SIN VALOR, no 0 %. Las emitidas se contaron
 *     en `ai_suggestion` (0055) hasta #283; desde entonces salen del registro de
 *     emisiones (`SuggestionEmitted` en `audit_event`), y lo que sólo está en
 *     `ai_suggestion` —lo emitido ANTES de que existiera el registro— no cuenta.
 *     El camino real, con emisiones registradas, está en
 *     `indicadores-m08-emisiones-http.test.ts`.
 *   · M-12 = mediana de días entre `ChallengeSubmitted` y `challenge.reviewed_at`
 *     con decisión admisible. NO es `reviewed_at − created_at`. Sin desafíos
 *     admitidos → sin valor.
 *
 * Corre sobre una organización CREADA PARA ESTE ARCHIVO: el snapshot es del mes
 * en curso del contexto, y cualquier otra suite que admita un desafío o aplique
 * una sugerencia en UnACh movería la mediana y el porcentaje. Con una
 * organización propia, el número esperado se puede escribir a mano.
 *
 * EN ESTA ORGANIZACIÓN NO SE EMITE NUNCA por la ruta de asistencia, y de eso
 * depende que la primera prueba se pueda repetir sobre una base que no nace de
 * cero: el registro de emisiones es bitácora y no se borra, así que una sola
 * emisión aquí dejaría «sin emitidas» en falso para siempre.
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

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const ORG = "26400000-0000-4000-8000-000000000001";
const MEMBRESIA = "26400000-0000-4000-8000-000000000002";
const SID = "26400000-0000-4000-8000-00000000e001";

interface Indicador {
  id: string;
  numerador: number;
  denominador: number | null;
  valor?: number | null;
  desglose?: { disposicion: string; numerador: number; valor: number | null }[];
  nCelda: number;
  exclusiones: string;
}

/**
 * Un instante DENTRO del mes en curso (UTC, que es la ventana del snapshot) y
 * no posterior a ahora. En SQL para que lo decida el reloj de la base, el mismo
 * que pone `now()` en las filas.
 */
const T0 = `GREATEST(date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '1 second',
                     now() - interval '2 minutes')`;

describe("#264: M-08 porcentaje y M-12 por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let needId = "";
  const desafios: string[] = [];

  const snapshot = async (): Promise<Record<string, Indicador>> => {
    const res = await fetch(`${baseUrl}/api/v1/indicators/snapshot`, {
      headers: { cookie: `vt_sid=${SID}` },
    });
    expect(res.status, await res.clone().text()).toBe(200);
    const cuerpo = (await res.json()) as { indicators: Indicador[] };
    return Object.fromEntries(cuerpo.indicators.map((i) => [i.id, i]));
  };

  beforeAll(async () => {
    migrador = migradorConTenant(ORG, URL_MIGRADOR);
    await migrador.query(
      `INSERT INTO organization (id, legal_name, kind) VALUES ($1, 'Prueba #264 métricas', 'empresa')
       ON CONFLICT (id) DO NOTHING`,
      [ORG],
    );
    await migrador.query(
      `INSERT INTO membership (id, vt_identity_id, organization_id, role)
       VALUES ($1, $2, $3, 'representante_empresarial') ON CONFLICT (id) DO NOTHING`,
      [MEMBRESIA, CARLA_VT_IDENTITY, ORG],
    );

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);
    await app.get(SessionService).registerFixture(SID, {
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG,
      membershipId: MEMBRESIA,
      // #333 (0085): la organización de esta prueba es una empresa, y en una
      // empresa el rol es representante_empresarial. Ver indicadores no depende del rol.
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    // La aplicación no borra `audit_event`; el migrador, con el inquilino, sí.
    // Sin `.catch` (#404): un borrado que falla pone el fichero en rojo.
    await migrador.query(`DELETE FROM ai_suggestion WHERE organization_id = $1`, [ORG]);
    for (const id of desafios) {
      await migrador.query(`DELETE FROM challenge WHERE id = $1`, [id]);
    }
    if (needId) await migrador.query(`DELETE FROM need WHERE id = $1`, [needId]);
    // La membresía de Carla en la organización de prueba no puede quedar viva:
    // otras suites cuentan sus contextos. La organización tampoco (#404): se
    // quedaba, con nombre sin marca de corrida, y tumbaba VT-SEC-SDLC-001.
    await migrador.sinTenant(`DELETE FROM vt_session WHERE organization_id = $1`, [ORG]);
    await migrador.query(`DELETE FROM membership WHERE id = $1`, [MEMBRESIA]);
    await borrarOrganizacionesSembradas(migrador, [ORG]);
    await afirmarSinResiduos(migrador, "indicadores-p03-http", { organizaciones: [ORG] });
    await app.close();
    await closePool();
  });

  it("sin nada emitido ni admitido: M-08 y M-12 SIN VALOR, no 0 % ni 0 días", async () => {
    const ind = await snapshot();
    const m08 = ind["M-08"]!;
    expect(m08.denominador, "el denominador son las emitidas, y hay cero").toBe(0);
    expect(m08.valor, "sin emitidas no hay porcentaje: null, no 0").toBeNull();
    expect(m08.desglose!.map((d) => d.valor)).toEqual([null, null, null]);
    // #283: y dice POR QUÉ no hay: en esta organización no consta ninguna emisión.
    expect(m08.exclusiones).toContain("todavía no tiene ninguna emisión registrada");

    const m12 = ind["M-12"];
    expect(m12, "M-12 se sirve").toBeDefined();
    expect(m12!.nCelda).toBe(0);
    expect(m12!.valor, "sin desafíos admitidos no hay mediana: null, no 0").toBeNull();
  });

  /*
   * #283, criterio 3. Hasta #283 esta prueba afirmaba 3 de 4 (75 %) con las
   * emitidas contadas en `ai_suggestion`. Los MISMOS datos son hoy el retrato de
   * lo emitido ANTES de que existiera el registro: un juego vigente en
   * `ai_suggestion` con sus disposiciones en la bitácora, y ningún evento de
   * emisión. De ahí no se puede saber cuántas sugerencias se emitieron de
   * verdad —los juegos reemplazados ya no están—, así que no se cuentan ni se
   * rellenan: M-08 sigue sin valor, y sus disposiciones tampoco entran, porque
   * contarlas contra un denominador que no las incluye pasaría del 100 %.
   */
  it("lo emitido ANTES del registro no se reconstruye: un juego en ai_suggestion sin evento de emisión no cuenta", async () => {
    needId = (
      await migrador.query<{ id: string }>(
        `INSERT INTO need (organization_id, created_by, title) VALUES ($1, $2, 'Necesidad #264')
         RETURNING id`,
        [ORG, CARLA_VT_IDENTITY],
      )
    ).rows[0]!.id;

    // Cuatro sugerencias vigentes en el mes, sin evento de emisión.
    await migrador.query(
      `INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text, created_at)
       SELECT $1, $2, r, 'Descripción', 'texto propuesto', ${T0}
         FROM unnest(ARRAY['sug-1','sug-2','sug-3','sug-4']) AS r`,
      [ORG, needId],
    );

    const evento = (tipo: string, ref: string, disp: string, cuando: string) =>
      migrador.query(
        `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type,
                                  subject_id, performed_by_ai, detail, occurred_at)
         VALUES ($1, $2, $3, 'need', $4, true,
                 jsonb_build_object('suggestionId', $5::text, 'disposition', $6::text), ${cuando})`,
        [ORG, CARLA_VT_IDENTITY, tipo, needId, ref, disp],
      );

    await evento("SuggestionApplied", "sug-1", "applied", `${T0} + interval '10 seconds'`);
    // La MISMA sugerencia aplicada otra vez: dos eventos, una sugerencia.
    await evento("SuggestionApplied", "sug-1", "applied", `${T0} + interval '20 seconds'`);
    await evento("SuggestionAppliedWithEdits", "sug-2", "applied_edited", `${T0} + interval '10 seconds'`);
    await evento("SuggestionDiscarded", "sug-3", "discarded", `${T0} + interval '10 seconds'`);
    // Y una disposición de una hora antes, de un juego todavía más viejo.
    await evento("SuggestionDiscarded", "sug-4", "discarded", `${T0} - interval '1 hour'`);

    // La premisa: el juego y sus disposiciones ESTÁN en la base.
    const sembrado = await migrador.query<{ vigentes: number; disposiciones: number; emisiones: number }>(
      `SELECT (SELECT count(*)::int FROM ai_suggestion WHERE need_id = $1) AS vigentes,
              (SELECT count(*)::int FROM audit_event
                WHERE subject_id = $1 AND event_type LIKE 'Suggestion%' AND event_type <> 'SuggestionEmitted') AS disposiciones,
              (SELECT count(*)::int FROM audit_event WHERE event_type = 'SuggestionEmitted') AS emisiones`,
      [needId],
    );
    expect(sembrado.rows[0]).toEqual({ vigentes: 4, disposiciones: 5, emisiones: 0 });

    const m08 = (await snapshot())["M-08"]!;
    expect(m08.denominador, "sin emisión registrada no hay emitidas: no se cuentan las de ai_suggestion").toBe(0);
    expect(m08.nCelda).toBe(0);
    expect(m08.numerador, "lo dispuesto sobre un juego sin registrar tampoco entra").toBe(0);
    expect(m08.valor, "sin valor, no 0 % ni un 75 % reconstruido").toBeNull();
    expect(m08.desglose).toEqual([
      { disposicion: "applied", numerador: 0, valor: null },
      { disposicion: "applied_edited", numerador: 0, valor: null },
      { disposicion: "discarded", numerador: 0, valor: null },
    ]);
    expect(m08.exclusiones).toContain("no se reconstruye hacia atrás");
    expect(m08.exclusiones).toContain("todavía no tiene ninguna emisión registrada");
  });

  it("M-12 = mediana de ÚLTIMO envío → admisión; no cuenta la redacción ni los no admitidos", async () => {
    const desafio = async (estado: "admissible" | "draft") => {
      const id = (
        await migrador.query<{ id: string }>(
          estado === "admissible"
            ? `INSERT INTO challenge (organization_id, created_by, title, status, reviewed_by, reviewed_at, created_at)
               VALUES ($1, $2, 'Desafío #264', 'admissible', $3, ${T0}, ${T0} - interval '30 days')
               RETURNING id`
            : `INSERT INTO challenge (organization_id, created_by, title, status, reviewed_by, reviewed_at,
                                     info_request, info_requested_at, created_at)
               VALUES ($1, $2, 'Desafío #264 devuelto', 'draft', $3, ${T0},
                       'Faltan antecedentes del alcance', ${T0}, ${T0} - interval '30 days')
               RETURNING id`,
          [ORG, CARLA_VT_IDENTITY, RODRIGO_VT_IDENTITY],
        )
      ).rows[0]!.id;
      desafios.push(id);
      return id;
    };
    const evento = (tipo: string, id: string, cuando: string) =>
      migrador.query(
        `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type,
                                  subject_id, performed_by_ai, detail, occurred_at)
         VALUES ($1, $2, $3, 'challenge', $4, false, '{}'::jsonb, ${cuando})`,
        [ORG, CARLA_VT_IDENTITY, tipo, id],
      );

    // A: enviado hace 10 días, devuelto, REENVIADO hace 2 y admitido: cuenta 2.
    const a = await desafio("admissible");
    await evento("ChallengeSubmitted", a, `${T0} - interval '10 days'`);
    await evento("ChallengeInfoRequested", a, `${T0} - interval '8 days'`);
    await evento("ChallengeSubmitted", a, `${T0} - interval '2 days'`);
    await evento("ChallengeAdmitted", a, T0);
    // B: enviado hace 4 días y admitido: cuenta 4.
    const b = await desafio("admissible");
    await evento("ChallengeSubmitted", b, `${T0} - interval '4 days'`);
    await evento("ChallengeAdmitted", b, T0);
    // C: revisado (antecedentes) pero NO admitido: no entra.
    const c = await desafio("draft");
    await evento("ChallengeSubmitted", c, `${T0} - interval '20 days'`);
    await evento("ChallengeInfoRequested", c, T0);

    const m12 = (await snapshot())["M-12"]!;
    expect(m12.nCelda, "dos admitidos con envío").toBe(2);
    // mediana(2, 4) = 3. Con reviewed_at − created_at serían 30; con el PRIMER
    // envío de A, mediana(10, 4) = 7; con C dentro, mediana(2, 4, 20) = 4.
    expect(m12.valor).toBe(3);
    expect(m12.numerador).toBe(3);
  });
});
