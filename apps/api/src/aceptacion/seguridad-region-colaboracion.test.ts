/**
 * ACEPTACIÓN — Seguridad: aislamiento regional y alcance de la colaboración
 * (VT-SEC-TEN-002, VT-SEC-TEN-003 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-SEC-TEN-002 · «impedir acceso regional cruzado no autorizado»: una
 *   universidad de OTRA región no abre la necesidad convertida que una empresa
 *   de la región R comparte con las universidades de R (misma región declarada
 *   = 200; otra región = 404 indistinguible de una inexistente, y sin fuga en
 *   el listado). Control positivo: la universidad de R sí la lee.
 *
 *   VT-SEC-TEN-003 · «la colaboración amplía acceso al objeto compartido, no
 *   al tenant completo»: la universidad INVITADA a colaborar en un desafío lee
 *   ESE desafío (positivo) pero sigue sin abrir las demás necesidades ni los
 *   demás desafíos de la empresa que invita (negativo, 404 indistinguible).
 *
 * La partida de región (`pruebas/partida-de-region.ts`) siembra una
 * organización de cada tipo con la región declarada; el texto de región es
 * único de esta corrida, así nada se confunde con el corpus ni con otra corrida.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba } from "./arnes";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_ST_NUBLE,
  ORG_ST_NUBLE,
} from "../mocks/mock-corpus";
import {
  sembrarPartidaDeRegion,
  type PartidaDeRegion,
} from "../pruebas/partida-de-region";

const MARCA = `seg1-${Date.now().toString(36)}`;

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}

describe("Aceptación Seguridad — VT-SEC-TEN-002 · VT-SEC-TEN-003", () => {
  let api: AplicacionDePrueba;
  let p: PartidaDeRegion;
  /** La Secretaría Técnica del seed: revisa la admisibilidad (0081, sin región). */
  const SID_ST = randomUUID();

  /** La necesidad convertida de la empresa (región R): el objeto regional. */
  let convertida: string;
  /** El desafío de la convertida: el objeto compartido con la invitada. */
  let desafio: string;
  /** Otra necesidad privada de la misma empresa: NO se comparte. */
  let necesidadPrivada: string;
  /** Otro desafío (borrador) de la misma empresa: NO se comparte. */
  let desafioBorrador: string;
  /** El candidato propuesto y la invitación enviada a la universidad de R. */
  let candidato: string;
  let invitacion: string;

  /** El cuerpo del 404 de lectura, con los ids normalizados para comparar. */
  const cuerpoComparable = async (res: Response) => {
    const texto = JSON.stringify((await res.json()) as Envelope);
    return texto.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");
  };

  beforeAll(async () => {
    api = await arrancar(MARCA);
    p = await sembrarPartidaDeRegion(api.migrador, api.sesiones, MARCA);
    await api.acuñarSesion(SID_ST, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
      role: "gestor_regional",
    });
  });

  afterAll(async () => {
    // Las invitaciones y los candidatos cuelgan de los desafíos y la partida no
    // los conoce: se retiran primero, con el inquilino de cada organización
    // implicada, y después la partida entera (needs, challenges, capabilities,
    // audit_event…). Los audit_event de las organizaciones del seed QUEDAN:
    // append-only (VT-SEC-AUD-001).
    const desafios = [desafio, desafioBorrador].filter((d): d is string => typeof d === "string");
    if (desafios.length > 0) {
      for (const org of [p.org.empresa, p.org.operador, p.org.universidad]) {
        await api.migrador.comoOrg(
          org,
          `DELETE FROM collaboration_invitation WHERE challenge_id = ANY($1::uuid[])`,
          [desafios],
        );
        await api.migrador.comoOrg(
          org,
          `DELETE FROM match_candidate WHERE challenge_id = ANY($1::uuid[])`,
          [desafios],
        );
      }
    }
    // La capacidad de la corrida es propia de la prueba: la partida no siembra
    // capacidades y su limpiar no las toca (m04 hace lo mismo).
    await api.migrador.comoOrg(
      p.org.universidad,
      `DELETE FROM capability WHERE title LIKE $1`,
      [`${MARCA}%`],
    );
    await p.limpiar();
    await api.cerrar();
  });

  it("VT-SEC-TEN-002 · la universidad de la MISMA región abre la convertida de la empresa (positivo)", async () => {
    const creada = await api.ok<{ id: string }>(
      await api.enviar("/needs", p.sid.empresa, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} frío para la fruta`,
        description: "Se pierde fruta por falta de frío en el packing.",
      }),
      201,
    );
    convertida = creada.id;
    desafio = (
      await api.ok<{ id: string }>(
        await api.enviar(`/needs/${convertida}/actions/convert`, p.sid.empresa, {
          title: `${MARCA} desafío de frío`,
          objective: "reducir la pérdida de fruta antes del despacho",
          scope: "packing, temporada 2027",
        }),
        201,
      )
    ).id;

    const ficha = await api.ok<{ id: string; status: string }>(
      await api.pedir(`/needs/${convertida}`, p.sid.universidad),
    );
    expect(ficha.id, "la universidad de la región R abre la convertida").toBe(convertida);
  });

  it("VT-SEC-TEN-002 · la universidad de OTRA región recibe 404 indistinguible (negativo)", async () => {
    const ajena = await api.pedir(`/needs/${convertida}`, p.sid.universidadDeOtraRegion);
    const inexistente = await api.pedir(`/needs/${randomUUID()}`, p.sid.universidadDeOtraRegion);
    expect(ajena.status, "la de otra región no abre la convertida").toBe(404);
    expect(inexistente.status).toBe(404);
    expect(
      await cuerpoComparable(ajena),
      "el 404 de la ajena es el mismo cuerpo que el de una inexistente: no delata que existe",
    ).toBe(await cuerpoComparable(inexistente));

    // Y el listado tampoco la filtra hacia afuera: no aparece por ningún lado.
    const listado = await api.ok<Array<{ id: string }>>(
      await api.pedir(`/needs?status=converted&limit=200`, p.sid.universidadDeOtraRegion),
    );
    expect(
      listado.filter((n) => n.id === convertida),
      "la convertida de otra región no aparece en el listado de la ajena",
    ).toEqual([]);

    // Una empresa de la misma región R tampoco la lee: la lectura regional es
    // de las universidades (0083), no del tipo.
    const deEmpresa = await api.pedir(`/needs/${convertida}`, p.sid.otraEmpresa);
    expect(deEmpresa.status, "una empresa de la misma región no abre la convertida").toBe(404);
  });

  it("VT-SEC-TEN-003 · la invitada lee el desafío compartido tras la invitación (positivo)", async () => {
    // El desafío se publica por las rutas de verdad: envío, admisibilidad de la
    // Secretaría Técnica y salida a matching.
    await api.ok(await api.enviar(`/challenges/${desafio}/actions/submit`, p.sid.empresa));
    await api.ok(
      await api.enviar(`/challenges/${desafio}/actions/review`, SID_ST, { outcome: "admisible" }),
    );
    await api.ok(await api.enviar(`/challenges/${desafio}/actions/send-to-matching`, p.sid.empresa));

    // La capacidad de la universidad de R (la invitada de esta corrida).
    const capacidad = (
      await api.migrador.comoOrg<{ id: string }>(
        p.org.universidad,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', $2, 'ecosistema') RETURNING id`,
        [p.org.universidad, `${MARCA} Laboratorio de frío`],
      )
    ).rows[0]!.id;

    // El operador de la región gestiona el matching en nombre de la empresa
    // (#353): propone, pone en lista corta e invita.
    const c = await api.ok<{ id: string }>(
      await api.enviar(`/challenges/${desafio}/candidates`, p.sid.operador, {
        capabilityId: capacidad,
        origin: "manual",
        rationale: "Tienen cámara de frío experimental y equipo con berries.",
      }),
      201,
    );
    candidato = c.id;
    await api.ok(await api.enviar(`/match-candidates/${candidato}/actions/shortlist`, p.sid.operador));
    const inv = await api.ok<{ id: string; status: string }>(
      await api.enviar(`/match-candidates/${candidato}/actions/invite`, p.sid.operador, {
        message: "Nos interesa su cámara de frío para la temporada 2027.",
      }),
      201,
    );
    invitacion = inv.id;
    expect(invitacion, "la invitación quedó enviada").toBeTruthy();

    // La invitada abre EL desafío compartido…
    const ficha = await api.ok<{ id: string; access?: string }>(
      await api.pedir(`/challenges/${desafio}`, p.sid.universidad),
    );
    expect(ficha.id).toBe(desafio);
    // …y lo ve también en su listado de invitada.
    const invitados = await api.ok<Array<{ id: string }>>(
      await api.pedir(`/challenges?scope=invited&limit=200`, p.sid.universidad),
    );
    expect(
      invitados.some((d) => d.id === desafio),
      "el desafío compartido aparece en la lista de invitada",
    ).toBe(true);
  });

  it("VT-SEC-TEN-003 · la invitada NO abre el resto del tenant de quien invita (negativo)", async () => {
    // Otra necesidad privada de la misma empresa: sin convertir, sin invitar.
    necesidadPrivada = (
      await api.ok<{ id: string }>(
        await api.enviar("/needs", p.sid.empresa, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} logística de despacho`,
          description: "Ordenar la logística de la bodega.",
        }),
        201,
      )
    ).id;
    desafioBorrador = (
      await api.ok<{ id: string }>(
        await api.enviar("/challenges", p.sid.empresa, {
          title: `${MARCA} desafío no publicado`,
          objective: "ordenar la logística",
          scope: "bodega de San Carlos",
        }),
        201,
      )
    ).id;

    const laNecesidad = await api.pedir(`/needs/${necesidadPrivada}`, p.sid.universidad);
    const unaNecesidadInventada = await api.pedir(`/needs/${randomUUID()}`, p.sid.universidad);
    expect(laNecesidad.status, "la invitada no abre la necesidad privada ajena").toBe(404);
    expect(
      await cuerpoComparable(laNecesidad),
      "el 404 de la privada ajena es indistinguible del de una inexistente",
    ).toBe(await cuerpoComparable(unaNecesidadInventada));

    const elDesafio = await api.pedir(`/challenges/${desafioBorrador}`, p.sid.universidad);
    const unDesafioInventado = await api.pedir(`/challenges/${randomUUID()}`, p.sid.universidad);
    expect(elDesafio.status, "la invitada no abre otro desafío de quien invita").toBe(404);
    expect(
      await cuerpoComparable(elDesafio),
      "el 404 del borrador ajeno es indistinguible del de un desafío inexistente",
    ).toBe(await cuerpoComparable(unDesafioInventado));

    // Y su lista de invitada contiene SÓLO el objeto compartido: el borrador
    // ajeno no se cueló por ninguna puerta.
    const invitados = await api.ok<Array<{ id: string }>>(
      await api.pedir(`/challenges?scope=invited&limit=200`, p.sid.universidad),
    );
    expect(
      invitados.filter((d) => d.id === desafioBorrador),
      "el borrador ajeno no aparece en la lista de invitada: la colaboración no ensanchó el tenant",
    ).toEqual([]);
  });
});
