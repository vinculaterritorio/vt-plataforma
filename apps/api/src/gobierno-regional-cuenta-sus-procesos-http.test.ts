/**
 * #331 — el gobierno regional ve, SIN escribir, los procesos de su región, por
 * HTTP (migración 0116, interinas I-10 e I-34; relación de la 0112, #355).
 *
 * La base, caso a caso (otra región, revocada, otros alcances, small-N con sus
 * bordes, mutaciones de la función), está en
 * `db/tests/m04-el-gobierno-regional-cuenta-sus-procesos.sql`. Aquí se mide lo
 * que llega por el camino REAL del API: la partida se construye por las rutas
 * (la empresa crea, envía y abre; la Secretaría Técnica de la región admite,
 * propone, pone en lista corta e invita; la universidad responde), y el
 * gobierno regional lee con su sesión.
 *
 *   P  LOS PROCESOS: el publicado con invitaciones y el cerrado están; el
 *      publicado sin invitación y el borrador no; cada uno con título, estado,
 *      región y fechas, y sólo las claves del contrato.
 *   N  SMALL-N: 5 enviadas se publican; la rechazada (1) y los ceros salen
 *      null; el total también (se despejaría restando); con
 *      VT_SMALL_N_THRESHOLD = 6 se endurece; el suelo de la base es K_SMALL_N.
 *   S  SIN NOMBRES NI TEXTOS: ni la universidad invitada, ni las capacidades,
 *      ni el objetivo, ni el mensaje, ni la nota, ni las personas.
 *   F  404 INDISTINGUIBLE: el publicado sin invitación, el borrador y el de una
 *      empresa de otra región dan el mismo cuerpo que un id inexistente o
 *      malformado.
 *   Q  QUIÉN NO: CORFO (otro organismo de la región sin relación), la empresa,
 *      la universidad, la Secretaría Técnica y, tras revocar, el propio
 *      gobierno regional: 403 con la misma frase.
 *   W  NO GOBIERNA: proponer, lista corta, descartar, invitar, vencer y
 *      responder → 403, y la base no cambió.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { K_SMALL_N } from "./common/small-n";
import { MENSAJE_NO_OBSERVA } from "./common/quien-observa";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { sembrarPartidaDeRegion, restosDeLaPartida, type PartidaDeRegion } from "./pruebas/partida-de-region";

const MARCA = `a331p-${Date.now().toString(36)}`;
const INEXISTENTE = "00000000-0000-4000-8000-0000000000fe";
const OBJETIVO = "reducir la merma de arándanos en cámara";
const MENSAJE = "Nos interesa su laboratorio de atmósfera controlada.";
const NOTA = "Este semestre no tenemos equipo disponible.";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Proceso {
  challengeId: string;
  title: string;
  status: string;
  region: string | null;
  publishedAt: string | null;
  closedAt: string | null;
  invitations: Record<"enviada" | "aceptada" | "rechazada" | "expirada" | "total", number | null>;
}
interface ErrorDelApi {
  error: { code: string; message: string };
}

describe("#331 · el gobierno regional cuenta los procesos de su región (0116, I-10 e I-34)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let candado: Pool;
  let restaurarPlataforma: (() => Promise<void>) | undefined;
  let p: PartidaDeRegion;
  let admin: { persona: string; identidad: string };
  const SID_ADMIN = randomUUID();

  /** Una empresa de OTRA región, con su propio proceso (para el 404). */
  let empresaLejana: { org: string; identidad: string; persona: string; sid: string };

  const capacidades: string[] = [];
  const desafios: string[] = [];
  let conInvitaciones: string;
  let sinInvitacion: string;
  let cerrado: string;
  let borrador: string;
  let deOtraRegion: string;
  const candidatos: string[] = [];
  const invitaciones: string[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const enviar = (ruta: string, sid: string, cuerpo: unknown = {}) =>
    pedir(ruta, sid, { method: "POST", body: JSON.stringify(cuerpo) });
  const ok = async <T>(res: Response, esperado = 200): Promise<T> => {
    expect(res.status, await res.clone().text()).toBe(esperado);
    return (await res.json()) as T;
  };
  const sinCorrelacion = async (r: Response) =>
    JSON.stringify(await r.json()).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");
  const procesos = (sid: string) => pedir("/regional-observation/challenges", sid);
  const proceso = (id: string, sid: string) => pedir(`/regional-observation/challenges/${id}`, sid);
  const deLaPartida = (lista: Proceso[]) => lista.filter((x) => desafios.includes(x.challengeId));

  /** Un desafío de una empresa por las rutas: lo crea y envía, la Secretaría Técnica lo admite, la empresa lo abre. */
  const desafioAbierto = async (sidEmpresa: string, sidST: string, titulo: string) => {
    const d = (
      await ok<{ id: string }>(
        await enviar("/challenges", sidEmpresa, { title: `${MARCA} ${titulo}`, objective: OBJETIVO, scope: "packing de Chillán" }),
        201,
      )
    ).id;
    desafios.push(d);
    await ok(await enviar(`/challenges/${d}/actions/submit`, sidEmpresa));
    await ok(await enviar(`/challenges/${d}/actions/review`, sidST, { outcome: "admisible" }));
    await ok(await enviar(`/challenges/${d}/actions/send-to-matching`, sidEmpresa));
    return d;
  };
  /** La Secretaría Técnica propone una capacidad, la pone en lista corta e invita. */
  const invitar = async (d: string, capacidad: string) => {
    const c = (
      await ok<{ id: string }>(
        await enviar(`/challenges/${d}/candidates`, p.sid.operador, {
          capabilityId: capacidad,
          origin: "manual",
          rationale: "Tienen cámara de atmósfera controlada y experiencia con berries.",
        }),
        201,
      )
    ).id;
    candidatos.push(c);
    await ok(await enviar(`/match-candidates/${c}/actions/shortlist`, p.sid.operador));
    const inv = (await ok<{ id: string }>(await enviar(`/match-candidates/${c}/actions/invite`, p.sid.operador, { message: MENSAJE }), 201)).id;
    invitaciones.push(inv);
    return { candidato: c, invitacion: inv };
  };
  /** Las invitaciones de la partida, como las guarda la base (con el inquilino de la empresa). */
  const fotoDeLaBase = async () =>
    JSON.stringify(
      (
        await migrador.comoOrg(
          p.org.empresa,
          `SELECT i.id, i.status, i.responded_at, c.status AS candidato, ch.status AS desafio
             FROM collaboration_invitation i JOIN match_candidate c ON c.id = i.candidate_id
             JOIN challenge ch ON ch.id = i.challenge_id
            WHERE i.challenge_id = ANY ($1::uuid[]) ORDER BY i.id`,
          [desafios],
        )
      ).rows,
    );

  beforeAll(async () => {
    migrador = migradorConTenant("00000000-0000-4000-8000-000000000000", process.env.DATABASE_MIGRATION_URL!);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const sesiones = app.get(SessionService);
    p = await sembrarPartidaDeRegion(migrador, sesiones, MARCA);

    const persona = async (nombre: string) => {
      const id = (await migrador.sinTenant<{ id: string }>(`INSERT INTO person (full_name) VALUES ($1) RETURNING id`, [nombre])).rows[0]!.id;
      const identidad = (await migrador.sinTenant<{ id: string }>(`INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`, [id])).rows[0]!.id;
      return { persona: id, identidad };
    };
    admin = await persona(`${MARCA} Administración Apellido`);
    candado = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    restaurarPlataforma = await aislarPlatformAdmin(candado, [admin.identidad]);
    await sesiones.registerFixture(SID_ADMIN, { identityId: admin.identidad, displayName: `${MARCA} Administración` });

    // La empresa de otra región: su desafío lo admite y lo gestiona un operador de SU región.
    const lejana = await persona(`${MARCA} Persona lejana Apellido`);
    const orgLejana = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO organization (legal_name, kind, region) VALUES ($1, 'empresa', $2) RETURNING id`,
        [`${MARCA} Empresa lejana`, `${MARCA} Región lejana`],
      )
    ).rows[0]!.id;
    const memLejana = (
      await migrador.comoOrg<{ id: string }>(
        orgLejana,
        `INSERT INTO membership (vt_identity_id, organization_id, role) VALUES ($1, $2, 'representante_empresarial') RETURNING id`,
        [lejana.identidad, orgLejana],
      )
    ).rows[0]!.id;
    empresaLejana = { org: orgLejana, ...lejana, sid: randomUUID() };
    await sesiones.registerFixture(empresaLejana.sid, {
      identityId: lejana.identidad,
      organizationId: orgLejana,
      membershipId: memLejana,
      role: "representante_empresarial",
    });

    // Seis capacidades de la universidad de la región, compartidas.
    for (let i = 1; i <= 6; i += 1) {
      capacidades.push(
        (
          await migrador.comoOrg<{ id: string }>(
            p.org.universidad,
            `INSERT INTO capability (organization_id, subject_type, title, visibility)
             VALUES ($1, 'organizacion', $2, 'ecosistema') RETURNING id`,
            [p.org.universidad, `${MARCA} Laboratorio número ${i}`],
          )
        ).rows[0]!.id,
      );
    }

    // El gobierno regional: la administración le otorga la relación por la ruta.
    expect((await enviar(`/admin/organizations/${p.org.organismoDelEstado}/regional-observation`, SID_ADMIN)).status).toBe(201);

    // CON INVITACIONES: seis invitadas; la universidad rechaza una → 5 enviadas, 1 rechazada.
    conInvitaciones = await desafioAbierto(p.sid.empresa, p.sid.operador, "Frío en poscosecha");
    for (const k of capacidades) await invitar(conInvitaciones, k);
    await ok(
      await enviar(`/collaboration-invitations/${invitaciones[0]}/actions/respond`, p.sid.universidad, { response: "rechazada", note: NOTA }),
    );
    // SIN INVITACIÓN: abierto, con un candidato propuesto que nunca se invitó.
    sinInvitacion = await desafioAbierto(p.sid.empresa, p.sid.operador, "Publicado sin invitar");
    await ok(
      await enviar(`/challenges/${sinInvitacion}/candidates`, p.sid.operador, {
        capabilityId: capacidades[0],
        origin: "manual",
        rationale: "Candidato evaluado que nunca llegó a invitación.",
      }),
      201,
    );
    // CERRADO: una invitación y la empresa lo cierra.
    cerrado = await desafioAbierto(p.sid.empresa, p.sid.operador, "Riego tecnificado");
    await invitar(cerrado, capacidades[1]!);
    await ok(await enviar(`/challenges/${cerrado}/actions/close`, p.sid.empresa, { reason: "Resuelto con un proveedor local." }));
    // BORRADOR.
    borrador = (await ok<{ id: string }>(await enviar("/challenges", p.sid.empresa, { title: `${MARCA} Borrador`, objective: OBJETIVO, scope: "x" }), 201)).id;
    desafios.push(borrador);
    // DE OTRA REGIÓN: creado por su empresa (sin pasar por matching basta para el 404).
    deOtraRegion = (await ok<{ id: string }>(await enviar("/challenges", empresaLejana.sid, { title: `${MARCA} Lejano`, objective: OBJETIVO, scope: "x" }), 201)).id;
  });

  afterAll(async () => {
    try {
      if (desafios.length > 0 && p) {
        await migrador.comoOrg(p.org.empresa, `DELETE FROM collaboration_invitation WHERE challenge_id = ANY ($1::uuid[])`, [desafios]);
        await migrador.comoOrg(p.org.empresa, `DELETE FROM match_candidate WHERE challenge_id = ANY ($1::uuid[])`, [desafios]);
      }
      if (p) await migrador.comoOrg(p.org.universidad, `DELETE FROM capability WHERE title LIKE $1`, [`${MARCA}%`]);
      if (empresaLejana) {
        // La sesión cuelga de la membresía: va antes.
        await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [empresaLejana.identidad]);
        for (const s of [`DELETE FROM challenge WHERE organization_id = $1`, `DELETE FROM audit_event WHERE organization_id = $1`,
                         `DELETE FROM idempotency_record WHERE organization_id = $1`, `DELETE FROM membership WHERE organization_id = $1`]) {
          await migrador.comoOrg(empresaLejana.org, s, [empresaLejana.org]);
        }
      }
      if (p) {
        await migrador.sinTenant(
          `LOCK TABLE regional_observation IN ACCESS EXCLUSIVE MODE;
           ALTER TABLE regional_observation NO FORCE ROW LEVEL SECURITY;
           DELETE FROM regional_observation WHERE observer_organization_id = ANY ('{${Object.values(p.org).join(",")}}'::uuid[]);
           ALTER TABLE regional_observation FORCE ROW LEVEL SECURITY;`,
        );
      }
      await p?.limpiar();
      if (empresaLejana) {
        await migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [empresaLejana.org]);
        await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [empresaLejana.identidad]);
        await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [empresaLejana.persona]);
      }
      if (admin) await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [admin.identidad]);
    } finally {
      try {
        await restaurarPlataforma?.();
      } finally {
        if (admin) {
          await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [admin.identidad]);
          await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [admin.persona]);
        }
        expect(await restosDeLaPartida(migrador, MARCA), "la limpieza dejó organizaciones o personas").toBe(0);
        const forzada = await migrador.sinTenant<{ f: boolean }>(
          `SELECT relforcerowsecurity AS f FROM pg_class WHERE oid = 'public.regional_observation'::regclass`,
        );
        expect(forzada.rows[0]?.f, "regional_observation tiene que quedar FORZADA").toBe(true);
        await candado?.end();
        await migrador.end();
        await app.close();
        await closePool();
      }
    }
  });

  it("la migración 0116 está aplicada y su suelo de k es K_SMALL_N", async () => {
    const r = await migrador.sinTenant<{ def: string | null }>(
      `SELECT pg_get_functiondef(to_regprocedure('public.vt_procesos_que_observa(integer)')) AS def`,
    );
    const def = r.rows[0]?.def ?? "";
    expect(def, "la 0116 NO está aplicada: este fichero mide esa función").not.toBe("");
    // El suelo de la base es la misma cifra que la única fuente de k del API (P-16).
    expect(def).toContain(`greatest(COALESCE(p_k, 0), ${K_SMALL_N})`);
  });

  describe("P · los procesos de su región", () => {
    it("P1 · lista el publicado con invitaciones y el cerrado; no el sin invitación ni el borrador", async () => {
      const lista = deLaPartida(await ok<Proceso[]>(await procesos(p.sid.organismoDelEstado)));
      expect(lista.map((x) => x.challengeId).sort()).toEqual([conInvitaciones, cerrado].sort());
    });

    it("P2 · cada uno con título, estado, región y fechas, y sólo las claves del contrato", async () => {
      const lista = deLaPartida(await ok<Proceso[]>(await procesos(p.sid.organismoDelEstado)));
      for (const x of lista) {
        expect(Object.keys(x).sort()).toEqual(["challengeId", "closedAt", "invitations", "publishedAt", "region", "status", "title"]);
        expect(Object.keys(x.invitations).sort()).toEqual(["aceptada", "enviada", "expirada", "rechazada", "total"]);
        expect(x.region).toBe(p.region);
        expect(x.publishedAt).not.toBeNull();
      }
      const abierto = lista.find((x) => x.challengeId === conInvitaciones)!;
      expect(abierto).toMatchObject({ title: `${MARCA} Frío en poscosecha`, status: "published", closedAt: null });
      const cer = lista.find((x) => x.challengeId === cerrado)!;
      expect(cer.status).toBe("closed");
      expect(cer.closedAt).not.toBeNull();
    });

    it("P3 · la ficha de uno es la misma que su fila del listado", async () => {
      const lista = deLaPartida(await ok<Proceso[]>(await procesos(p.sid.organismoDelEstado)));
      const uno = await ok<Proceso>(await proceso(conInvitaciones, p.sid.organismoDelEstado));
      expect(uno).toEqual(lista.find((x) => x.challengeId === conInvitaciones));
    });
  });

  describe("N · small-N", () => {
    it("N1 · 5 enviadas se publican; la rechazada (1) y los ceros, null; el total, null (se despejaría restando)", async () => {
      const uno = await ok<Proceso>(await proceso(conInvitaciones, p.sid.organismoDelEstado));
      expect(uno.invitations).toEqual({ enviada: 5, aceptada: null, rechazada: null, expirada: null, total: null });
    });

    it("N2 · el cerrado, con una sola invitación: todo null, ningún 0", async () => {
      const uno = await ok<Proceso>(await proceso(cerrado, p.sid.organismoDelEstado));
      expect(uno.invitations).toEqual({ enviada: null, aceptada: null, rechazada: null, expirada: null, total: null });
    });

    it("N3 · con VT_SMALL_N_THRESHOLD = 6 se endurece: las 5 enviadas también se suprimen", async () => {
      const antes = process.env.VT_SMALL_N_THRESHOLD;
      process.env.VT_SMALL_N_THRESHOLD = "6";
      try {
        const uno = await ok<Proceso>(await proceso(conInvitaciones, p.sid.organismoDelEstado));
        expect(uno.invitations.enviada).toBeNull();
      } finally {
        if (antes === undefined) delete process.env.VT_SMALL_N_THRESHOLD;
        else process.env.VT_SMALL_N_THRESHOLD = antes;
      }
    });

    it("N4 · con VT_SMALL_N_THRESHOLD = 1 rige el suelo: la rechazada (1) sigue null", async () => {
      const antes = process.env.VT_SMALL_N_THRESHOLD;
      process.env.VT_SMALL_N_THRESHOLD = "1";
      try {
        const uno = await ok<Proceso>(await proceso(conInvitaciones, p.sid.organismoDelEstado));
        expect(uno.invitations).toEqual({ enviada: 5, aceptada: null, rechazada: null, expirada: null, total: null });
      } finally {
        if (antes === undefined) delete process.env.VT_SMALL_N_THRESHOLD;
        else process.env.VT_SMALL_N_THRESHOLD = antes;
      }
    });
  });

  describe("S · sin nombres ni textos", () => {
    it("S1 · ni la universidad invitada, ni las capacidades, ni el objetivo, el mensaje, la nota o las personas", async () => {
      const crudo = await (await procesos(p.sid.organismoDelEstado)).text();
      const uno = await (await proceso(conInvitaciones, p.sid.organismoDelEstado)).text();
      for (const texto of [crudo, uno]) {
        for (const prohibido of [
          p.nombre.universidad,
          p.nombre.empresa,
          p.nombre.operador,
          `${MARCA} Laboratorio`,
          OBJETIVO,
          MENSAJE,
          NOTA,
          "Candidato evaluado",
          p.creadora.nombre,
          p.lectora.nombre,
          p.org.universidad,
          p.org.empresa,
          ...capacidades,
          ...candidatos,
          ...invitaciones,
        ]) {
          expect(texto, `la respuesta trae «${prohibido}»`).not.toContain(prohibido);
        }
      }
    });
  });

  describe("F · 404 indistinguible", () => {
    it("F1 · sin invitación, borrador, de otra región: el mismo cuerpo que uno inexistente o malformado", async () => {
      const sid = p.sid.organismoDelEstado;
      const referencia = await sinCorrelacion(await proceso(INEXISTENTE, sid));
      expect(referencia).toMatch(/VT_NOT_FOUND/);
      expect(await sinCorrelacion(await proceso("no-es-un-uuid", sid))).toBe(referencia);
      for (const id of [sinInvitacion, borrador, deOtraRegion]) {
        const res = await proceso(id, sid);
        expect(res.status, id).toBe(404);
        expect(await sinCorrelacion(res), id).toBe(referencia);
      }
    });
  });

  describe("Q · quién no", () => {
    it("Q1 · CORFO, la empresa, la universidad, la Secretaría Técnica y una empresa ajena: 403 con la misma frase", async () => {
      for (const [quien, sid] of [
        ["CORFO (estado de la región, sin relación)", p.sid.otroOrganismoDelEstado],
        ["la empresa dueña", p.sid.empresa],
        ["otra empresa", p.sid.otraEmpresa],
        ["la universidad", p.sid.universidad],
        ["la Secretaría Técnica", p.sid.operador],
      ] as const) {
        for (const res of [await procesos(sid), await proceso(conInvitaciones, sid)]) {
          expect(res.status, quien).toBe(403);
          const cuerpo = (await res.json()) as ErrorDelApi;
          expect(cuerpo.error.code, quien).toBe("VT_AUTH_FORBIDDEN");
          expect(cuerpo.error.message, quien).toBe(MENSAJE_NO_OBSERVA);
        }
      }
    });
  });

  describe("W · el gobierno regional no gobierna el proceso", () => {
    it("W1 · proponer, lista corta, descartar, invitar, vencer y responder: 403, y la base no cambió", async () => {
      const sid = p.sid.organismoDelEstado;
      const antes = await fotoDeLaBase();
      const intentos: Array<[string, Response]> = [
        ["proponer", await enviar(`/challenges/${conInvitaciones}/candidates`, sid, { capabilityId: capacidades[2], origin: "manual", rationale: "Lo propone quien observa la región." })],
        ["compatibles", await pedir(`/challenges/${conInvitaciones}/compatible-capabilities`, sid)],
        ["lista corta", await enviar(`/match-candidates/${candidatos[1]}/actions/shortlist`, sid)],
        ["descartar", await enviar(`/match-candidates/${candidatos[1]}/actions/discard`, sid, { reason: "No calza con lo pedido." })],
        ["invitar", await enviar(`/match-candidates/${candidatos[1]}/actions/invite`, sid, {})],
        ["vencer las del desafío", await enviar(`/challenges/${conInvitaciones}/collaboration-invitations/actions/expire-overdue`, sid)],
        ["vencer todas", await enviar("/collaboration-invitations/actions/expire-overdue", sid)],
        ["responder", await enviar(`/collaboration-invitations/${invitaciones[1]}/actions/respond`, sid, { response: "aceptada" })],
      ];
      // Responder lo decide el servicio por DE QUIÉN es la invitación (I-19): a
      // quien no es la invitada ni la dueña, la invitación no existe (404).
      for (const [que, res] of intentos) expect(que === "responder" ? [403, 404] : [403], que).toContain(res.status);
      expect(await fotoDeLaBase(), "un intento del gobierno regional cambió la base").toBe(antes);
    });

    it("W2 · tampoco lee los candidatos por la ruta de matching: no ve ninguno", async () => {
      const res = await pedir(`/challenges/${conInvitaciones}/candidates`, p.sid.organismoDelEstado);
      expect([200, 403, 404]).toContain(res.status);
      if (res.status === 200) expect(await res.json()).toEqual([]);
    });
  });

  describe("R · revocada la relación", () => {
    it("R1 · el gobierno regional recibe 403, como CORFO", async () => {
      expect(
        (await enviar(`/admin/organizations/${p.org.organismoDelEstado}/regional-observation/actions/revoke`, SID_ADMIN)).status,
      ).toBe(200);
      for (const res of [await procesos(p.sid.organismoDelEstado), await proceso(conInvitaciones, p.sid.organismoDelEstado)]) {
        expect(res.status).toBe(403);
        expect(((await res.json()) as ErrorDelApi).error.message).toBe(MENSAJE_NO_OBSERVA);
      }
      expect(ES_UUID.test(conInvitaciones)).toBe(true);
    });
  });
});
