/**
 * #315 — M-07 (uso de la asistencia de IA) servido, por HTTP y contra PostgreSQL.
 *
 * `snapshot.service.ts` decía «Sin M-07 (no hay evento de emisión IA)» y el
 * evento existía: `AiAssistanceRequested` se escribe en `audit_event` cada vez
 * que la asistencia responde. La definición del diccionario (`data/metricas.md`)
 * es PROPUESTA y está sin firmar (P-03); lo que aquí se fija es la lectura
 * conservadora que se sirve mientras tanto:
 *
 *   · cuenta NECESIDADES asistidas, no eventos;
 *   · sólo `AiAssistanceRequested`: `AiAssistanceUnavailable` no es uso;
 *   · cohorte: necesidades CREADAS en el mes;
 *   · sin necesidades creadas → SIN VALOR, no 0 %.
 *
 * Corre sobre una organización CREADA PARA ESTE ARCHIVO, como
 * `indicadores-p03-http.test.ts` y por el mismo motivo: el snapshot es del mes
 * en curso del contexto, y con una organización propia el número esperado se
 * puede escribir a mano.
 *
 * La caída NO se inserta a mano: se provoca por la ruta real
 * (`structure-with-ai` con la cabecera de caída, que fuera de producción se
 * acepta), para que la prueba mida el evento que escribe el producto y no uno
 * que la prueba supone.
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
import { CARLA_VT_IDENTITY } from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const ORG = "31500000-0000-4000-8000-000000000001";
const MEMBRESIA = "31500000-0000-4000-8000-000000000002";
const SID = "31500000-0000-4000-8000-00000000e001";

interface Indicador {
  id: string;
  numerador: number;
  denominador: number | null;
  valor?: number | null;
  nCelda: number;
  propuesta: boolean;
  predicado: string;
  exclusiones: string;
  fuente: string;
  bajoUmbral?: boolean;
  suprimidoSmallN?: boolean;
}

/** Un instante dentro del mes en curso (UTC) y no posterior a ahora. */
const T0 = `GREATEST(date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '1 second',
                     now() - interval '2 minutes')`;

describe("#315: M-07 por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  const necesidades: string[] = [];

  const snapshot = async (): Promise<Record<string, Indicador>> => {
    const res = await fetch(`${baseUrl}/api/v1/indicators/snapshot`, {
      headers: { cookie: `vt_sid=${SID}` },
    });
    expect(res.status, await res.clone().text()).toBe(200);
    const cuerpo = (await res.json()) as { indicators: Indicador[] };
    return Object.fromEntries(cuerpo.indicators.map((i) => [i.id, i]));
  };

  const necesidad = async (titulo: string, creada: string): Promise<string> => {
    const id = (
      await migrador.query<{ id: string }>(
        `INSERT INTO need (organization_id, created_by, title, created_at)
         VALUES ($1, $2, $3, ${creada}) RETURNING id`,
        [ORG, CARLA_VT_IDENTITY, titulo],
      )
    ).rows[0]!.id;
    necesidades.push(id);
    return id;
  };

  /** El evento que escribe `structure-with-ai` cuando la asistencia responde. */
  const asistida = (needId: string, cuando: string) =>
    migrador.query(
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type,
                                subject_id, performed_by_ai, detail, occurred_at)
       VALUES ($1, $2, 'AiAssistanceRequested', 'need', $3, true,
               jsonb_build_object('agentCode', 'AI-01'), ${cuando})`,
      [ORG, CARLA_VT_IDENTITY, needId],
    );

  beforeAll(async () => {
    migrador = migradorConTenant(ORG, URL_MIGRADOR);
    await migrador.query(
      `INSERT INTO organization (id, legal_name, kind) VALUES ($1, 'Prueba #315 uso de IA', 'empresa')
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
    // La aplicación no borra `audit_event` ni `ai_interaction`; el migrador, con
    // el inquilino, sí. Sin `.catch` (#404): un borrado que falla pone el
    // fichero en rojo. La organización se retira al final, con su bitácora.
    await migrador.query(`DELETE FROM ai_suggestion WHERE organization_id = $1`, [ORG]);
    for (const id of necesidades) {
      await migrador.query(`DELETE FROM need WHERE id = $1`, [id]);
    }
    await migrador.sinTenant(`DELETE FROM vt_session WHERE organization_id = $1`, [ORG]);
    await migrador.query(`DELETE FROM membership WHERE id = $1`, [MEMBRESIA]);
    // La interacción de IA de la corrida referencia a la organización
    // (ai_interaction_organization_id_fkey): va antes que ella.
    await migrador.query(`DELETE FROM ai_interaction WHERE organization_id = $1`, [ORG]);
    await borrarOrganizacionesSembradas(migrador, [ORG]);
    await afirmarSinResiduos(migrador, "indicadores-m07-http", { organizaciones: [ORG] });
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("se sirve, como PROPUESTA; sin necesidades creadas en el mes no hay tasa: valor null, no 0 %", async () => {
    const m07 = (await snapshot())["M-07"];
    expect(m07, "M-07 está en el snapshot").toBeDefined();
    expect(m07!.propuesta).toBe(true);
    expect(m07!.denominador, "necesidades creadas en el mes: cero").toBe(0);
    expect(m07!.numerador).toBe(0);
    expect(m07!.valor, "sin denominador no hay porcentaje: null, no 0").toBeNull();
    expect(m07!.nCelda).toBe(0);
  });

  /**
   * Los eventos del mes que el snapshot declara en `predicado` (la lectura
   * literal del diccionario). Se compara por DIFERENCIA: `audit_event` no
   * admite DELETE, así que los eventos de una corrida anterior de este archivo
   * siguen en la base aunque sus necesidades ya no existan.
   */
  const eventosDeclarados = (m07: Indicador): number => {
    const hallado = /eventos AiAssistanceRequested del mes=(\d+)/.exec(m07.predicado);
    expect(hallado, m07.predicado).not.toBeNull();
    return Number(hallado![1]);
  };

  it("M-07 = necesidades creadas en el mes con asistencia / creadas en el mes; la caída no es uso", async () => {
    const eventosAntes = eventosDeclarados((await snapshot())["M-07"]!);

    // A: asistida DOS veces. Dos eventos, una necesidad.
    const a = await necesidad("Necesidad #315 A", T0);
    await asistida(a, `${T0} + interval '10 seconds'`);
    await asistida(a, `${T0} + interval '20 seconds'`);
    // B: asistida una vez.
    const b = await necesidad("Necesidad #315 B", T0);
    await asistida(b, `${T0} + interval '10 seconds'`);
    // C: se PIDIÓ asistencia y no estuvo disponible. Por la ruta real.
    const c = await necesidad("Necesidad #315 C", T0);
    const caida = await fetch(`${baseUrl}/api/v1/needs/${c}/actions/structure-with-ai`, {
      method: "POST",
      headers: { cookie: `vt_sid=${SID}`, "x-demo-ia-caida": "1" },
    });
    await caida.text();
    const eventosDeC = (
      await migrador.query<{ event_type: string }>(
        `SELECT event_type FROM audit_event WHERE subject_type = 'need' AND subject_id = $1`,
        [c],
      )
    ).rows.map((r) => r.event_type);
    expect(eventosDeC, "la ruta real escribió la caída, y sólo la caída").toEqual([
      "AiAssistanceUnavailable",
    ]);
    // D: nadie pidió nada.
    await necesidad("Necesidad #315 D", T0);
    // V: creada hace 70 días y asistida ESTE mes. No es de la cohorte.
    const v = await necesidad("Necesidad #315 vieja", `now() - interval '70 days'`);
    await asistida(v, `${T0} + interval '10 seconds'`);

    const m07 = (await snapshot())["M-07"]!;
    expect(m07.denominador, "A, B, C y D; la vieja no").toBe(4);
    expect(m07.nCelda).toBe(4);
    // Con eventos serían 4 (y 100 %); contando la caída, 3; con la vieja, 3.
    expect(m07.numerador, "A y B").toBe(2);
    expect(m07.valor).toBe(50);
    // La lectura literal del diccionario —eventos del mes— queda dicha aparte:
    // los cuatro de esta prueba (dos de A, uno de B, uno de la vieja).
    expect(eventosDeclarados(m07) - eventosAntes).toBe(4);
    expect(m07.exclusiones).toMatch(/AiAssistanceUnavailable no es uso/);
    expect(m07.fuente).toContain("AiAssistanceRequested");
  });

  it("el aviso de umbral se llama bajoUmbral, y la cifra bajo k se publica igual", async () => {
    const m07 = (await snapshot())["M-07"]!;
    // 4 necesidades con k = 5: está bajo el umbral y aun así trae su valor.
    expect(m07.bajoUmbral).toBe(true);
    expect(m07.valor).toBe(50);
    expect(m07.suprimidoSmallN, "el nombre viejo ya no viaja").toBeUndefined();
  });
});
