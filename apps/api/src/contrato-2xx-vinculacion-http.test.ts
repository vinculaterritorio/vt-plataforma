/**
 * Descartar a un candidato y descartar una postulación: los dos «no» que la
 * suite sólo probaba por el lado del error (#312).
 *
 * `matching-http.test.ts` y `practicas-http.test.ts` comprueban que descartar
 * con un motivo corto es 400 y que descartar a quien ya se invitó es 409. El
 * descarte que SÍ ocurre —200, con la fila en su estado nuevo y el motivo
 * guardado— no lo pedía nadie, y por eso su respuesta nunca se había comparado
 * con el contrato.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { MIN_MOTIVO_DESCARTE_CANDIDATO, MIN_MOTIVO_DESCARTE_POSTULACION } from "@vt/contracts";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { exigir2xxConFilas } from "./pruebas/contrato-2xx";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";

const SID_UNACH = "5f000000-0000-4000-8000-000000312c01";
const SID_AGRICOLA = "5f000000-0000-4000-8000-000000312c02";
const MARCA = `c2xx-${Date.now().toString(36)}`;

const enDias = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

describe("#312 · contrato: 2xx al descartar un candidato y una postulación", () => {
  let app: INestApplication;
  let baseUrl: string;
  // El desafío y sus candidatos son de UnACh; la capacidad y la oportunidad de
  // práctica, de Agrícola. Todas esas tablas llevan FORCE ROW LEVEL SECURITY:
  // cada fila se limpia con el inquilino de su dueña.
  let migrador: MigradorConTenant;
  /** Lo sembrado y lo creado, en el orden en que hay que borrarlo. */
  const limpiar: { tabla: string; org: string; id: string }[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });
  const enviar = (ruta: string, sid: string, cuerpo: unknown) =>
    pedir(ruta, sid, { method: "POST", body: JSON.stringify(cuerpo) });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);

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
    migrador = migradorConTenant(ORG_UNACH);
  });

  afterAll(async () => {
    try {
      let borradas = 0;
      for (const { tabla, org, id } of limpiar) {
        // `tabla` sale de los literales de este fichero, no de una entrada.
        const r = await migrador.comoOrg(org, `DELETE FROM ${tabla} WHERE id = $1`, [id]);
        borradas += r.rowCount ?? 0;
      }
      expect(borradas, "la limpieza tiene que alcanzar cada fila que se creó").toBe(limpiar.length);
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  it("matching: descartar un candidato propuesto devuelve el candidato descartado, con su motivo", async () => {
    /*
     * El desafío se siembra ya ENVIADO a matching, igual que en la suite del
     * módulo: desde la 0037 un candidato sólo cuelga de un desafío `matchable`,
     * y llegar a ese estado por el API es el ciclo entero de M03 (revisión por
     * una segunda persona incluida), que tiene su propia suite. Lo que aquí se
     * mide —proponer y descartar— sí va por el API.
     */
    const necesidad = (
      await migrador.query(
        `INSERT INTO need (organization_id, created_by, title, original_text)
         VALUES ($1, $2, $3, 'texto') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY, `Necesidad ${MARCA}`],
      )
    ).rows[0] as { id: string };
    limpiar.unshift({ tabla: "need", org: ORG_UNACH, id: necesidad.id });
    const desafio = (
      await migrador.query(
        `INSERT INTO challenge (organization_id, created_by, need_id, title,
                                status, visibility, reviewed_by, reviewed_at,
                                sent_to_matching_at)
         VALUES ($1, $2, $3, $4, 'published', 'ecosystem', $5, now(), now()) RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY, necesidad.id, `Desafío ${MARCA}`, RODRIGO_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    limpiar.unshift({ tabla: "challenge", org: ORG_UNACH, id: desafio.id });
    const capacidad = (
      await migrador.comoOrg(
        ORG_AGRICOLA_LAS_VEGAS,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', $2, 'ecosistema') RETURNING id`,
        [ORG_AGRICOLA_LAS_VEGAS, `Capacidad ${MARCA}`],
      )
    ).rows[0] as { id: string };
    limpiar.push({ tabla: "capability", org: ORG_AGRICOLA_LAS_VEGAS, id: capacidad.id });

    const propuesta = await enviar(`/challenges/${desafio.id}/candidates`, SID_UNACH, {
      capabilityId: capacidad.id,
      origin: "manual",
      rationale: "Tiene planta de frío a 40 km del predio y experiencia documentada.",
    });
    expect(propuesta.status, await propuesta.clone().text()).toBe(201);
    const candidato = (await propuesta.json()) as { id: string; status: string };
    limpiar.unshift({ tabla: "match_candidate", org: ORG_UNACH, id: candidato.id });
    expect(candidato.status).toBe("propuesto");

    const motivo = "No cubre la comuna del predio".padEnd(MIN_MOTIVO_DESCARTE_CANDIDATO, ".");
    const descartado = await exigir2xxConFilas<{
      id: string;
      status: string;
      discardedReason: string | null;
      shortlistedAt: string | null;
    }>(
      "POST",
      "/match-candidates/{id}/actions/discard",
      await enviar(`/match-candidates/${candidato.id}/actions/discard`, SID_UNACH, {
        reason: `  ${motivo}  `,
      }),
      200,
    );
    expect(descartado.id).toBe(candidato.id);
    expect(descartado.status).toBe("descartado");
    expect(descartado.discardedReason, "el motivo se guarda recortado").toBe(motivo);
    expect(descartado.shortlistedAt).toBeNull();
  });

  it("prácticas: descartar una postulación devuelve la postulación descartada, con su motivo", async () => {
    const alta = await enviar("/internships/opportunities", SID_AGRICOLA, {
      kind: "practica",
      title: `Práctica ${MARCA}`,
    });
    expect(alta.status, await alta.clone().text()).toBe(201);
    const oportunidad = ((await alta.json()) as { id: string }).id;
    // La postulación cae por CASCADE con la oportunidad.
    limpiar.unshift({
      tabla: "internship_opportunity",
      org: ORG_AGRICOLA_LAS_VEGAS,
      id: oportunidad,
    });
    const publicada = await enviar(
      `/internships/opportunities/${oportunidad}/actions/publish`,
      SID_AGRICOLA,
      { applicationsCloseOn: enDias(30) },
    );
    expect(publicada.status, await publicada.clone().text()).toBe(200);

    // `person` es el plano de identidad global y no lleva RLS. Cualquiera
    // sirve: lo que se mide es la respuesta del descarte, no a quién se postula.
    const persona = (
      await migrador.sinTenant<{ id: string }>(`SELECT id FROM person ORDER BY id LIMIT 1`)
    ).rows[0];
    expect(persona, "la base de la suite no tiene ninguna persona").toBeTruthy();
    const postula = await enviar(
      `/internships/opportunities/${oportunidad}/applications`,
      SID_UNACH,
      { applicantPersonId: persona!.id, motivation: "Quiere trabajar en cadena de frío." },
    );
    expect(postula.status, await postula.clone().text()).toBe(201);
    // Postular devuelve la LISTA de postulaciones de la oportunidad, no una fila.
    const postulaciones = (await postula.json()) as { id: string; status: string }[];
    expect(postulaciones).toHaveLength(1);
    expect(postulaciones[0]!.status).toBe("postulada");
    const postulacion = postulaciones[0]!.id;

    const motivo = "El perfil no calza con el turno".padEnd(MIN_MOTIVO_DESCARTE_POSTULACION, ".");
    // Descarta quien publicó, no quien registró a la postulante.
    const descartada = await exigir2xxConFilas<{
      id: string;
      opportunityId: string;
      status: string;
      rejectedReason: string | null;
    }>(
      "POST",
      "/internships/applications/{id}/actions/discard",
      await enviar(`/internships/applications/${postulacion}/actions/discard`, SID_AGRICOLA, {
        reason: motivo,
      }),
      200,
    );
    expect(descartada.id).toBe(postulacion);
    expect(descartada.opportunityId).toBe(oportunidad);
    expect(descartada.status).toBe("descartada");
    expect(descartada.rejectedReason).toBe(motivo);
  });
});
