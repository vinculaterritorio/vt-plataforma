/**
 * ACEPTACIÓN — Procesos/BPM (ola 8, P1): degradación controlada de funciones no
 * críticas, procesos configurables sin fragmentarse por cliente, pausa/
 * cancelación/cierre/archivo según el ciclo, responsable identificable en cada
 * objeto operacional crítico, medición del tiempo de ciclo y del tiempo en
 * estado, y autorización de ámbito para la colaboración/observación
 * interregional (VT-BPM-003/005/006/007/008/010 · P1).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra el
 * código.
 *
 *   VT-BPM-003 · «degradarse de manera controlada»: con el interruptor de la IA
 *   puesto, /health/ready responde 200 «degradado» (no caído: la IA es función
 *   no crítica), el núcleo sigue guardando y la asistencia falla con 503 que lo
 *   explica y deja trabajar —sin tocar el estado del objeto—.
 *
 *   VT-BPM-005 · «configurables sin fragmentarse por cliente»: la validez de una
 *   invitación de colaboración es un parámetro del proceso (expiresInDays) con
 *   valor por defecto: el MISMO proceso sirve ventanas de 7, 21 o 14 días sin
 *   código distinto por cliente; y lo que gobierna el proceso son catálogos y
 *   reglas centrales, no ramas por inquilino.
 *
 *   VT-BPM-006 · «pausa, cancelación, cierre o archivo según su ciclo»: el
 *   proyecto se pausa (suspendido) y reactiva (ejecución), y su cierre es la
 *   acción formal con nota (el PATCH a «cierre» se rechaza); el desafío se
 *   cierra con motivo; el convenio se termina con motivo —cada objeto por la
 *   puerta de su ciclo—.
 *
 *   VT-BPM-007 · «responsable identificable»: cada objeto crítico lleva quién lo
 *   creó/revisó/validó: la bitácora firma los actos con la identidad del actor,
 *   la revisión del desafío deja reviewed_by y la validación de una capacidad
 *   exige validated_by (el CHECK lo impone: «validada» sin responsable es una
 *   palabra).
 *
 *   VT-BPM-008 · «medir el tiempo de ciclo y el tiempo en estado»: el desafío
 *   estampa submitted_at, reviewed_at, sent_to_matching_at y closed_at: el
 *   tiempo de ciclo (closedAt − createdAt) y el tiempo en cada estado (eventos
 *   con occurredAt monótono) se miden del propio dato.
 *
 *   VT-BPM-010 · «colaboración interregional con autorización de ámbito»: la
 *   observación regional la OTORGA la administración de plataforma a un
 *   organismo del Estado con su región; sin relación vigente la vía es 404
 *   indistinguible, con ella el GORE cuenta los procesos de SU región (y sólo
 *   los de su región), un segundo observador de la misma región es 409 y
 *   revocar cierra la ventana al instante.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import { aislarPlatformAdmin } from "../pruebas/platform-admin-aislado";
import { olvidarSalud } from "../controllers/health.controller";

const MARCA = `o8bpm-${Date.now().toString(36)}`;

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

const iso = (d: Date) => d.toISOString().slice(0, 10);
const HOY = iso(new Date());
const HACE = (n: number) => iso(new Date(Date.now() - n * 86_400_000));
const EN_DIAS = (n: number) => iso(new Date(Date.now() + n * 86_400_000));

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Desafio {
  id: string;
  status: string;
  createdAt: string;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  sentToMatchingAt?: string | null;
  closedAt?: string | null;
  closureReason?: string | null;
}
interface Proyecto {
  id: string;
  status: string;
  closedAt: string | null;
  closureNote: string | null;
}
interface Convenio {
  id: string;
  status: string;
  effectiveStatus: string;
  terminatedOn: string | null;
  terminationNote: string | null;
}
interface Candidato {
  id: string;
  status: string;
  invitationId: string | null;
}
interface Invitacion {
  id: string;
  status: string;
  sentAt: string;
  expiresAt: string;
}
interface Capacidad {
  id: string;
  validationStatus: string;
}
interface Salud {
  estado: string;
  comprobaciones: Array<{ nombre: string; estado: string; nota?: string }>;
}
interface ProcesoObservado {
  challengeId: string;
}

describe("Aceptación Procesos — degradación, configuración, ciclo de vida, responsables, tiempos y ámbito interregional", () => {
  let api: AplicacionDePrueba;
  let empA: PersonaPropia;
  let empB: PersonaPropia;
  let uniB: PersonaPropia;
  let stC: PersonaPropia;
  /** Secretaría Técnica del Biobío: revisa y gestiona lo de su región. */
  let stB: PersonaPropia;
  /** Gobierno regional Ñuble: organismo del Estado observador. */
  let goreN: PersonaPropia;
  /** Gobierno regional Biobío: segundo observador. */
  let goreB: PersonaPropia;
  /** Otro organismo del Estado de Ñuble: para el 409 de doble observador. */
  let estOtro: PersonaPropia;
  let admin: PersonaPropia;
  const membAdminEmpA = randomUUID();
  let restaurarPlataforma: () => Promise<void>;

  let desafioCiclo = "";
  let desafioNuble = "";
  let desafioBiobio = "";
  let capacidadEco = "";
  let capacidadEco2 = "";
  let capacidadEco3 = "";
  let capacidadValidacion = "";
  /** Segunda gestora de la universidad: valida lo que creó la primera. */
  let uniB2: PersonaPropia;
  let proyectoCiclo = "";
  let convenioCiclo = "";

  /** Ciclo mínimo publicado: crear → enviar → revisar (la ST de SU región) → matching. */
  const publicarDesafio = async (
    sid: string,
    etiqueta: string,
    revisor: PersonaPropia,
  ): Promise<string> => {
    const creado = await api.ok<Desafio>(
      await api.enviar("/challenges", sid, {
        title: `${MARCA} desafío ${etiqueta}`,
        objective: "Objetivo del desafío, descrito con el detalle suficiente para evaluarlo.",
        scope: "El ámbito territorial del desafío.",
      }),
      201,
    );
    await api.ok(await api.enviar(`/challenges/${creado.id}/actions/submit`, sid));
    await api.ok(
      await api.enviar(`/challenges/${creado.id}/actions/review`, revisor.sid, { outcome: "admisible" }),
    );
    await api.ok(await api.enviar(`/challenges/${creado.id}/actions/send-to-matching`, sid));
    return creado.id;
  };

  beforeAll(async () => {
    api = await arrancar(MARCA);
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa de los procesos",
      kind: "empresa",
      rol: "representante_empresarial",
      region: "Ñuble",
    });
    empB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa del Biobío",
      kind: "empresa",
      rol: "representante_empresarial",
      region: "Biobío",
    });
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad de los procesos",
      kind: "universidad",
      rol: "gestor_institucional",
      region: "Ñuble",
    });
    stC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica de los procesos",
      kind: "operador",
      rol: "gestor_regional",
      region: "Ñuble",
    });
    stB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica del Biobío",
      kind: "operador",
      rol: "gestor_regional",
      region: "Biobío",
    });
    goreN = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Gobierno Regional de Ñuble",
      kind: "estado",
      rol: "gestor_regional",
      region: "Ñuble",
    });
    goreB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Gobierno Regional del Biobío",
      kind: "estado",
      rol: "gestor_regional",
      region: "Biobío",
    });
    estOtro = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Servicio Estatal de Ñuble",
      kind: "estado",
      rol: "gestor_regional",
      region: "Ñuble",
    });
    admin = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Administración de plataforma",
      kind: "universidad",
      rol: "gestor_institucional",
    });
    await api.migrador.comoOrg(
      empA.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'representante_empresarial', 'active')`,
      [membAdminEmpA, admin.identidad, empA.org],
    );
    await api.acuñarSesion(admin.sid, {
      identityId: admin.identidad,
      displayName: `${MARCA} Administración de plataforma`,
      organizationId: empA.org,
      membershipId: membAdminEmpA,
      role: "representante_empresarial",
    });
    restaurarPlataforma = await aislarPlatformAdmin(api.migrador, [admin.identidad]);
    // Corridas caídas antes de su limpieza pueden dejar una relación de
    // observación VIGENTE en las regiones que ESTE fichero usa (la tabla es
    // append-only y la regla es una sola observadora por región): se revocan,
    // con el alcance de plataforma que la base exige.
    await api.migrador.sinTenant(
      `DO $$
       BEGIN
         PERFORM set_config('vt.alcance', 'plataforma', false);
         PERFORM set_config('vt.identity_id', '${admin.identidad}', false);
         UPDATE regional_observation
            SET revoked_at = now(), revoked_by = vt_current_identity()
          WHERE lower(btrim(region)) IN ('ñuble', 'biobío') AND revoked_at IS NULL;
         PERFORM set_config('vt.alcance', '', false);
         PERFORM set_config('vt.identity_id', '', false);
       END $$`,
    );

    // Segunda persona gestora de la universidad (la creadora no valida lo suyo).
    {
      const persona = randomUUID();
      const identidad = randomUUID();
      const membresia = randomUUID();
      const sid = randomUUID();
      await api.migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [
        persona,
        `${MARCA} Segunda gestora`,
      ]);
      await api.migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [
        identidad,
        persona,
      ]);
      await api.migrador.comoOrg(
        uniB.org,
        `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
         VALUES ($1, $2, $3, 'gestor_institucional', 'active')`,
        [membresia, identidad, uniB.org],
      );
      await api.acuñarSesion(sid, {
        identityId: identidad,
        displayName: `${MARCA} Segunda gestora`,
        organizationId: uniB.org,
        membershipId: membresia,
        role: "gestor_institucional",
      });
      uniB2 = { org: uniB.org, persona, identidad, membresia, sid, nombre: "Segunda gestora", kind: "universidad", rol: "gestor_institucional" };
    }

    // Los desafíos publicados de cada región (material del ámbito interregional
    // y del ciclo de vida).
    desafioNuble = await publicarDesafio(empA.sid, "de Ñuble", stC);
    desafioBiobio = await publicarDesafio(empB.sid, "del Biobío", stB);
    desafioCiclo = desafioNuble;

    // Capacidades del ecosistema: material del matching configurable (BPM-005)
    // y de la validación con responsable (BPM-007).
    capacidadEco = (
      await api.ok<{ id: string }>(
        await api.enviar("/capabilities", uniB.sid, {
          title: `${MARCA} capacidad del ecosistema`,
          subjectType: "organizacion",
          description: "Capacidad instalada de la universidad para colaborar.",
        }),
        201,
      )
    ).id;
    await api.ok(
      await api.enviar(`/capabilities/${capacidadEco}/visibility`, uniB.sid, {
        visibility: "ecosistema",
      }, "PATCH"),
    );
    capacidadEco2 = (
      await api.ok<{ id: string }>(
        await api.enviar("/capabilities", uniB.sid, {
          title: `${MARCA} segunda capacidad del ecosistema`,
          subjectType: "organizacion",
          description: "Otra capacidad de la misma universidad.",
        }),
        201,
      )
    ).id;
    await api.ok(
      await api.enviar(`/capabilities/${capacidadEco2}/visibility`, uniB.sid, {
        visibility: "ecosistema",
      }, "PATCH"),
    );
    capacidadEco3 = (
      await api.ok<{ id: string }>(
        await api.enviar("/capabilities", uniB.sid, {
          title: `${MARCA} tercera capacidad del ecosistema`,
          subjectType: "organizacion",
          description: "Capacidad para medir la validez por defecto del proceso.",
        }),
        201,
      )
    ).id;
    await api.ok(
      await api.enviar(`/capabilities/${capacidadEco3}/visibility`, uniB.sid, {
        visibility: "ecosistema",
      }, "PATCH"),
    );
    capacidadValidacion = capacidadEco2;
  });

  afterAll(async () => {
    try {
      // Las relaciones de observación son append-only: lo que quedó vigente se
      // REVOCA por la vía del producto (queda la historia con su sello).
      for (const org of [goreB.org, estOtro.org, goreN.org]) {
        await api
          .enviar(`/admin/organizations/${org}/regional-observation/actions/revoke`, admin.sid)
          .catch(() => undefined);
      }
      await restaurarPlataforma();
      for (const sid of [empA.sid, empB.sid, uniB.sid, uniB2.sid, stC.sid, stB.sid, goreN.sid, goreB.sid, estOtro.sid, admin.sid]) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      await api.migrador.sinTenant(
        `DELETE FROM vt_session WHERE active_membership_id = ANY($1::uuid[])`,
        [
          [
            empA.membresia, empB.membresia, uniB.membresia, uniB2.membresia, stC.membresia, stB.membresia,
            goreN.membresia, goreB.membresia, estOtro.membresia, admin.membresia, membAdminEmpA,
          ],
        ],
      );
      // regional_observation es append-only con RLS FORZADA y sin política de
      // DELETE: las filas del recorrido quedan granted_by → vt_identity(admin) y
      // observer_organization_id → organization(GORE), y tumbarían los DELETE de
      // abajo. Sólo el dueño puede quitarlas: candado, NO FORCE, DELETE y
      // re-FORZADO en la misma sentencia — el mismo truco de
      // gobierno-regional-cuenta-sus-procesos-http.test.ts.
      await api.migrador.sinTenant(
        `LOCK TABLE regional_observation IN ACCESS EXCLUSIVE MODE;
         ALTER TABLE regional_observation NO FORCE ROW LEVEL SECURITY;
         DELETE FROM regional_observation WHERE observer_organization_id = ANY ('{${goreN.org},${goreB.org}}'::uuid[]);
         ALTER TABLE regional_observation FORCE ROW LEVEL SECURITY;`,
      );
      for (const org of [empA.org, empB.org, uniB.org, stC.org, stB.org, goreN.org, goreB.org, estOtro.org, admin.org]) {
        // La asistencia con IA caída (VT-BPM-003) también deja ai_interaction
        // (la invocación se registra aunque el proveedor falle): sin este
        // borrado, la identidad que la pidió no se puede borrar (FK
        // ai_interaction_requested_by_fkey). Mismo patrón que el resto de la
        // suite (ia-*, qa-gobierno, p1-datos…).
        await api.migrador.comoOrg(org, `DELETE FROM ai_interaction WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM collaboration_invitation WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM match_candidate WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM project_member WHERE project_id IN (SELECT id FROM project WHERE organization_id = $1)`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM project_organization WHERE project_id IN (SELECT id FROM project WHERE organization_id = $1)`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM deliverable WHERE project_id IN (SELECT id FROM project WHERE organization_id = $1)`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM project WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM file_asset WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM agreement_organization WHERE agreement_id IN (SELECT id FROM agreement WHERE organization_id = $1)`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM agreement_project WHERE agreement_id IN (SELECT id FROM agreement WHERE organization_id = $1)`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM agreement WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM capability WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM challenge WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM need WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM field_origin WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM audit_event WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM membership WHERE organization_id = $1`, [org]);
      }
      for (const identidad of [empA.identidad, empB.identidad, uniB.identidad, uniB2.identidad, stC.identidad, stB.identidad, goreN.identidad, goreB.identidad, estOtro.identidad, admin.identidad]) {
        await api.migrador.sinTenant(`DELETE FROM auth_event WHERE vt_identity_id = $1`, [identidad]);
        // Las asistencias de IA del recorrido quedan en ai_interaction
        // (requested_by → vt_identity): sin quitarlas antes, el DELETE de
        // vt_identity falla por la FK ai_interaction_requested_by_fkey.
        await api.migrador.sinTenant(`DELETE FROM ai_interaction WHERE requested_by = $1`, [identidad]);
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [identidad]);
      }
      for (const persona of [empA.persona, empB.persona, uniB.persona, uniB2.persona, stC.persona, stB.persona, goreN.persona, goreB.persona, estOtro.persona, admin.persona]) {
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [persona]);
      }
      for (const org of [empA.org, empB.org, uniB.org, stC.org, stB.org, goreN.org, goreB.org, estOtro.org, admin.org]) {
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [org]);
      }
    } finally {
      await api.cerrar();
    }
  });

  it("VT-BPM-003 · degradación controlada: con la IA caída el servicio se declara «degradado» (no caído), el núcleo sigue guardando y la asistencia falla explicando que se puede seguir trabajando", async () => {
    process.env.AI_KILL_SWITCH = "true";
    olvidarSalud();
    try {
      // El proceso no cae: responde 200 y se declara degradado, nombrando lo que
      // falla. Un 503 aquí sacaría del tráfico un servicio que funciona.
      const listo = await api.ok<Salud>(await api.pedir("/health/ready", randomUUID()));
      expect(listo.estado, "la IA caída degrada, no tumba").toBe("degradado");
      const ia = listo.comprobaciones.find((c) => c.nombre === "asistencia-ia")!;
      expect(ia.estado, "la comprobación de la IA dice degradado").toBe("degradado");

      // La función crítica (guardar la necesidad) sigue entera.
      const nucleo = await api.ok<{ id: string }>(
        await api.enviar("/needs", empA.sid, {
          title: `${MARCA} necesidad guardada con la IA caída`,
          description: "El núcleo del proceso sobrevive a la caída de una función no crítica.",
        }),
        201,
      );

      // La función no crítica falla de forma controlada: 503 que explica qué
      // pasó y qué hacer, sin mover el estado del objeto.
      const caida = await api.enviar(
        `/needs/${nucleo.id}/actions/structure-with-ai`,
        empA.sid,
      );
      expect(caida.status, "la asistencia indisponible es 503, no un 500").toBe(503);
      const cuerpo = (await caida.json()) as Envelope;
      expect(cuerpo.error?.code).toBe("VT_AI_PROVIDER_UNAVAILABLE");
      expect(cuerpo.error?.message ?? "").toMatch(/puedes seguir trabajando/i);
      const intacta = await api.ok<Necesidad>(await api.pedir(`/needs/${nucleo.id}`, empA.sid));
      expect(intacta.status, "el intento fallido no movió el estado de la necesidad").toBe("draft");

      // La bitácora no miente por omisión: quedó escrito el intento y su motivo.
      const evento = await api.migrador.comoOrg<{ event_type: string }>(
        empA.org,
        `SELECT event_type FROM audit_event
          WHERE subject_type = 'need' AND subject_id = $1 AND event_type = 'AiAssistanceUnavailable'`,
        [nucleo.id],
      );
      expect(evento.rows.length, "la caída quedó en la bitácora del objeto").toBe(1);
      await api.migrador.comoOrg(empA.org, `DELETE FROM need WHERE id = $1`, [nucleo.id]);
    } finally {
      delete process.env.AI_KILL_SWITCH;
      olvidarSalud();
    }
  });

  it("VT-BPM-005 · procesos configurables sin fragmentarse por cliente: la validez de la invitación es un parámetro con valor por defecto — el mismo proceso sirve ventanas distintas", async () => {
    // Dos candidatos del mismo desafío, misma Secretaría Técnica, mismo proceso.
    const c1 = await api.ok<Candidato>(
      await api.enviar(`/challenges/${desafioNuble}/candidates`, stC.sid, {
        capabilityId: capacidadEco,
        origin: "manual",
        rationale: "La capacidad cubre el objeto del desafío publicado.",
      }),
      201,
    );
    const c2 = await api.ok<Candidato>(
      await api.enviar(`/challenges/${desafioNuble}/candidates`, stC.sid, {
        capabilityId: capacidadEco2,
        origin: "manual",
        rationale: "La segunda capacidad también encaja con el desafío.",
      }),
      201,
    );
    await api.ok(await api.enviar(`/match-candidates/${c1.id}/actions/shortlist`, stC.sid));
    await api.ok(await api.enviar(`/match-candidates/${c2.id}/actions/shortlist`, stC.sid));

    // Configuración por parámetro: 7 días para una, 21 para la otra, y el
    // proceso es el MISMO — ninguna rama por cliente.
    const en7 = await api.ok<Invitacion>(
      await api.enviar(`/match-candidates/${c1.id}/actions/invite`, stC.sid, {
        message: "Los invitamos a colaborar en la ventana corta.",
        expiresInDays: 7,
      }),
      201,
    );
    const en21 = await api.ok<Invitacion>(
      await api.enviar(`/match-candidates/${c2.id}/actions/invite`, stC.sid, {
        message: "Los invitamos a colaborar en la ventana larga.",
        expiresInDays: 21,
      }),
      201,
    );
    const dias = (invitacion: Invitacion): number =>
      (Date.parse(invitacion.expiresAt) - Date.parse(invitacion.sentAt)) / 86_400_000;
    expect(dias(en7), "la ventana de 7 días se calculó").toBeGreaterThanOrEqual(6.9);
    expect(dias(en7), "y no pasó de 7").toBeLessThanOrEqual(7.1);
    expect(dias(en21), "la ventana de 21 días se calculó").toBeGreaterThanOrEqual(20.9);
    expect(dias(en21), "y no pasó de 21").toBeLessThanOrEqual(21.1);

    // Y el valor por defecto existe: sin expiresInDays, el proceso aplica el
    // suyo (14 días) — configurable también en su ausencia.
    const c3 = await api.ok<Candidato>(
      await api.enviar(`/challenges/${desafioNuble}/candidates`, stC.sid, {
        capabilityId: capacidadEco3,
        origin: "manual",
        rationale: "Otra propuesta para medir el valor por defecto del proceso.",
      }),
      201,
    );
    await api.ok(await api.enviar(`/match-candidates/${c3.id}/actions/shortlist`, stC.sid));
    const porDefecto = await api.ok<Invitacion>(
      await api.enviar(`/match-candidates/${c3.id}/actions/invite`, stC.sid, {
        message: "Invitación con la validez por defecto del proceso.",
      }),
      201,
    );
    expect(dias(porDefecto), "sin parámetro, el proceso aplica su validez por defecto").toBeGreaterThanOrEqual(
      13.9,
    );
    expect(dias(porDefecto), "de 14 días").toBeLessThanOrEqual(14.1);
  });

  it("VT-BPM-006 · pausa, cancelación y cierre según el ciclo: el proyecto pausa y reactiva, su cierre es la acción formal con nota, y desafío y convenio cierran/terminan con motivo", async () => {
    // PROYECTO: nace en revisión, se formula, ejecuta, PAUSA y REACTIVA.
    const proyecto = await api.ok<Proyecto>(
      await api.enviar("/projects", empA.sid, {
        title: `${MARCA} proyecto del ciclo de vida`,
        summary: "Proyecto que se pausa, reactiva y cierra por las puertas de su ciclo.",
        challengeId: desafioCiclo,
      }),
      201,
    );
    proyectoCiclo = proyecto.id;
    expect(proyecto.status, "el proyecto nace en revisión").toBe("revision");
    const aEjecucion = await api.ok<Proyecto>(
      await api.enviar(`/projects/${proyecto.id}/status`, empA.sid, { status: "ejecucion" }, "PATCH"),
    );
    expect(aEjecucion.status, "pasa a ejecución por el cambio de estado").toBe("ejecucion");
    const pausado = await api.ok<Proyecto>(
      await api.enviar(`/projects/${proyecto.id}/status`, empA.sid, { status: "suspendido" }, "PATCH"),
    );
    expect(pausado.status, "el proyecto se PAUSA (suspendido)").toBe("suspendido");
    const reactivado = await api.ok<Proyecto>(
      await api.enviar(`/projects/${proyecto.id}/status`, empA.sid, { status: "ejecucion" }, "PATCH"),
    );
    expect(reactivado.status, "y se REACTIVA al ejecución").toBe("ejecucion");

    // El cierre no es un cambio de estado: es la acción formal con su nota.
    const cierrePorPatch = await api.enviar(
      `/projects/${proyecto.id}/status`,
      empA.sid,
      { status: "cierre" },
      "PATCH",
    );
    expect(cierrePorPatch.status, "el cierre por PATCH se rechaza: la nota es obligatoria").toBe(400);
    const cierreSinNota = await api.enviar(`/projects/${proyecto.id}/actions/close`, empA.sid, {
      closureNote: "corto",
    });
    expect(cierreSinNota.status, "y sin nota suficiente tampoco hay cierre").toBe(400);
    const cerrado = await api.ok<Proyecto>(
      await api.enviar(`/projects/${proyecto.id}/actions/close`, empA.sid, {
        closureNote: "La temporada terminó y el equipo ejecutó todo lo comprometido.",
      }),
    );
    expect(cerrado.status, "el cierre formal deja el proyecto cerrado").toBe("cierre");
    expect(cerrado.closedAt, "con su fecha").not.toBeNull();
    expect(cerrado.closureNote, "y su nota conservada").toContain("temporada terminó");

    // DESAFÍO: se cierra con motivo (el historial lo guarda — M03 lo detalla).
    const desafio = await api.ok<Desafio>(
      await api.enviar("/challenges", empA.sid, {
        title: `${MARCA} desafío que se cierra`,
        objective: "Objetivo con el detalle suficiente para evaluarlo.",
        scope: "El ámbito territorial del desafío.",
      }),
      201,
    );
    await api.ok(await api.enviar(`/challenges/${desafio.id}/actions/submit`, empA.sid));
    const cerradoDesafio = await api.ok<Desafio>(
      await api.enviar(`/challenges/${desafio.id}/actions/close`, empA.sid, {
        reason: "La empresa retira el desafío: cambió su prioridad de temporada.",
      }),
    );
    expect(cerradoDesafio.status, "el desafío se cierra con motivo").toBe("closed");
    expect(cerradoDesafio.closureReason, "y el motivo queda en el recurso").toContain("prioridad");

    // CONVENIO: se termina con motivo y la terminación es distinta del vencimiento.
    const convenio = await api.ok<Convenio>(
      await api.enviar("/agreements", stC.sid, {
        title: `${MARCA} convenio que se termina`,
        kind: "especifico",
        summary: "Convenio terminado por acuerdo de las partes antes de su vencimiento.",
      }),
      201,
    );
    convenioCiclo = convenio.id;
    const activado = await api.ok<Convenio>(
      await api.enviar(`/agreements/${convenio.id}/actions/activate`, stC.sid, {
        validFrom: HACE(1),
        validUntil: EN_DIAS(365),
      }),
    );
    expect(activado.effectiveStatus, "vigente dentro de su ventana").toBe("vigente");
    const terminado = await api.ok<Convenio>(
      await api.enviar(`/agreements/${convenio.id}/actions/terminate`, stC.sid, {
        reason: "Las partes acordaron concluir el convenio por cumplimiento de su objeto.",
      }),
    );
    expect(terminado.status, "la terminación es un acto, no el paso del tiempo").toBe("terminado");
    expect(terminado.effectiveStatus, "y se lee terminado, distinto de vencido").toBe("terminado");
    expect(terminado.terminationNote, "con el motivo escrito").toContain("acordaron concluir");
  });

  it("VT-BPM-007 · cada objeto operacional crítico tiene responsable identificable: creador, revisor y validador quedan firmados", async () => {
    // Creador del desafío: la bitácora firma el alta con la identidad del actor.
    const eventoAlta = await api.migrador.comoOrg<{ actor_identity: string }>(
      empA.org,
      `SELECT actor_identity FROM audit_event
        WHERE subject_type = 'challenge' AND subject_id = $1 AND event_type = 'ChallengeCreated'`,
      [desafioCiclo],
    );
    expect(eventoAlta.rows.length, "el alta del desafío quedó firmada").toBe(1);
    expect(eventoAlta.rows[0]!.actor_identity, "por la identidad de quien lo creó").toBe(empA.identidad);

    // Revisor de la admisibilidad: reviewed_by queda en la fila —es otra
    // organización quien revisa (0081), y el nombre de la persona no viaja al
    // recurso pero la identificación vive en la base.
    const fila = await api.migrador.comoOrg<{ reviewed_by: string | null }>(
      empA.org,
      `SELECT reviewed_by FROM challenge WHERE id = $1`,
      [desafioCiclo],
    );
    expect(fila.rows[0]!.reviewed_by, "la revisión deja revisor identificable").not.toBeNull();
    const eventoRevision = await api.migrador.comoOrg<{ actor_identity: string }>(
      empA.org,
      `SELECT actor_identity FROM audit_event
        WHERE subject_type = 'challenge' AND subject_id = $1 AND event_type = 'ChallengeAdmitted'`,
      [desafioCiclo],
    );
    expect(eventoRevision.rows.length, "la admisión quedó también en la bitácora de la dueña").toBe(1);

    // Validador de la capacidad: 'validada' sin validated_by es imposible (CHECK
    // 0013) — la validación exige responsable y queda firmada.
    // La creadora no valida lo suyo (misma regla que la admisibilidad): lo
    // hace la SEGUNDA gestora de la universidad.
    const propia = await api.enviar(
      `/capabilities/${capacidadValidacion}/validation`,
      uniB.sid,
      { status: "validada" },
      "PATCH",
    );
    expect(propia.status, "quien creó la capacidad no la valida").toBe(403);
    const validada = await api.ok<Capacidad>(
      await api.enviar(`/capabilities/${capacidadValidacion}/validation`, uniB2.sid, {
        status: "en_revision",
      }, "PATCH"),
    );
    expect(validada.validationStatus, "el estado de validación avanza").toBe("en_revision");
    const validadaOk = await api.ok<Capacidad>(
      await api.enviar(`/capabilities/${capacidadValidacion}/validation`, uniB2.sid, {
        status: "validada",
      }, "PATCH"),
    );
    expect(validadaOk.validationStatus, "y llega a validada").toBe("validada");
    const validador = await api.migrador.comoOrg<{ validated_by: string | null }>(
      uniB.org,
      `SELECT validated_by FROM capability WHERE id = $1`,
      [capacidadValidacion],
    );
    expect(validador.rows[0]!.validated_by, "la validación exige y guarda quién validó").toBe(
      uniB2.identidad,
    );
  });

  it("VT-BPM-008 · tiempo de ciclo y tiempo en estado medibles del propio dato: el desafío estampa cada transición y la bitácora ordena su historia", async () => {
    const ficha = await api.ok<Desafio>(await api.pedir(`/challenges/${desafioCiclo}`, empA.sid));
    // Cada estado estampa su momento en la fila: el tiempo EN estado se mide
    // entre ellos (los cuatro sellos viven en la base; el wire lleva los tres
    // últimos).
    const fila = await api.migrador.comoOrg<{
      created_at: string;
      submitted_at: string | null;
      reviewed_at: string | null;
      sent_to_matching_at: string | null;
    }>(
      empA.org,
      `SELECT created_at, submitted_at, reviewed_at, sent_to_matching_at FROM challenge WHERE id = $1`,
      [desafioCiclo],
    );
    const sellos = fila.rows[0]!;
    expect(sellos.submitted_at, "el envío a revisión estampa").toBeTruthy();
    expect(ficha.reviewedAt, "la revisión estampa").toBeTruthy();
    expect(ficha.sentToMatchingAt, "y el envío a matching estampa").toBeTruthy();
    expect(
      Date.parse(sellos.reviewed_at!) >= Date.parse(sellos.submitted_at!),
      "revisar no ocurre antes de enviar",
    ).toBe(true);
    expect(
      Date.parse(sellos.sent_to_matching_at!) >= Date.parse(sellos.reviewed_at!),
      "ni el matching antes de la revisión",
    ).toBe(true);

    // El ciclo se cierra y se MIDE: cerrar estampa closedAt > createdAt.
    const cerrado = await api.ok<Desafio>(
      await api.enviar(`/challenges/${desafioCiclo}/actions/close`, empA.sid, {
        reason: "El desafío cumplió su ciclo: se mide y se cierra con su tiempo.",
      }),
    );
    expect(cerrado.closedAt, "el cierre estampa su instante").toBeTruthy();
    const cicloMs = Date.parse(cerrado.closedAt!) - Date.parse(sellos.created_at);
    expect(cicloMs, "el tiempo de ciclo (cerrado − creado) es medible y positivo").toBeGreaterThan(0);

    // El tiempo EN cada estado se reconstruye desde la bitácora: eventos con
    // occurredAt monótono y la secuencia de transiciones completa.
    const historial = await api.ok<Array<{ eventType: string; occurredAt: string }>>(
      await api.pedir(`/audit/challenge/${desafioCiclo}`, empA.sid),
    );
    const transiciones = historial.filter((e) =>
      ["ChallengeSubmitted", "ChallengeAdmitted", "ChallengeSentToMatching", "ChallengeClosed"].includes(
        e.eventType,
      ),
    );
    expect(transiciones.length, "las cuatro transiciones del ciclo quedaron").toBe(4);
    for (let i = 1; i < historial.length; i++) {
      expect(
        Date.parse(historial[i]!.occurredAt) >= Date.parse(historial[i - 1]!.occurredAt),
        "los tiempos de la historia son monótonos",
      ).toBe(true);
    }
  });

  it("VT-BPM-010 · la colaboración interregional exige autorización de ámbito: la observación la otorga la plataforma, cuenta sólo la región propia y se revoca al instante", async () => {
    // Sin relación OTORGADA, la vía interregional está cerrada: 403 con la
    // frase común —la MISMA que recibe un organismo del Estado sin relación, una
    // revocada o CORFO: no revela si la relación existe, dice «no observas».
    const sinRelacion = await api.pedir("/regional-observation/challenges", goreN.sid);
    expect(sinRelacion.status, "sin autorización de ámbito, observar es imposible").toBe(403);
    const fraseSinRelacion = ((await sinRelacion.json()) as Envelope).error?.message ?? "";
    const noEsDelEstado = await api.pedir("/regional-observation/challenges", uniB.sid);
    expect(noEsDelEstado.status, "una universidad no observa procesos regionales").toBe(403);
    expect(
      ((await noEsDelEstado.json()) as Envelope).error?.message,
      "y la frase es la misma: indistinguible sin filtrar nada",
    ).toBe(fraseSinRelacion);

    // El otorgamiento es de plataforma y exige organismo del Estado.
    const otorgarAUniversidad = await api.enviar(
      `/admin/organizations/${uniB.org}/regional-observation`,
      admin.sid,
    );
    expect(otorgarAUniversidad.status, "otorgar la observación a una universidad se rechaza").toBe(409);

    // Otorgada la relación, el GORE cuenta los procesos de SU región…
    const otorgada = await api.ok<{ regionalObservationId: string; region: string }>(
      await api.enviar(`/admin/organizations/${goreN.org}/regional-observation`, admin.sid),
      201,
    );
    expect(otorgada.region, "la relación fija la región de la organización").toBe("Ñuble");
    const observados = await api.ok<ProcesoObservado[]>(
      await api.pedir("/regional-observation/challenges", goreN.sid),
    );
    expect(
      observados.some((p) => p.challengeId === desafioNuble),
      "el desafío Ñuble publicado entra en el conteo regional",
    ).toBe(true);
    expect(
      observados.some((p) => p.challengeId === desafioBiobio),
      "el del Biobío NO: el ámbito está autorizado, y es el propio",
    ).toBe(false);

    // …y el del Biobío sí ve lo suyo con su propia autorización.
    await api.ok(
      await api.enviar(`/admin/organizations/${goreB.org}/regional-observation`, admin.sid),
      201,
    );

    // El conteo exige que el desafío haya LLEGADO a invitación (I-10: la vista
    // `vt_procesos_que_observa` une con collaboration_invitation; un publicado
    // sin invitación no aparece): la ST del Biobío propone una candidatura de
    // la universidad y la invita. El de Ñuble entraba al conteo porque
    // VT-BPM-005 ya lo llevó a invitación.
    const candB = await api.ok<Candidato>(
      await api.enviar(`/challenges/${desafioBiobio}/candidates`, stB.sid, {
        capabilityId: capacidadEco,
        origin: "manual",
        rationale: "La capacidad de la universidad cubre el objeto del desafío del Biobío.",
      }),
      201,
    );
    await api.ok(await api.enviar(`/match-candidates/${candB.id}/actions/shortlist`, stB.sid));
    await api.ok(
      await api.enviar(`/match-candidates/${candB.id}/actions/invite`, stB.sid, {
        message: "Los invitamos a colaborar con la empresa del Biobío.",
      }),
      201,
    );

    const observadosB = await api.ok<ProcesoObservado[]>(
      await api.pedir("/regional-observation/challenges", goreB.sid),
    );
    expect(
      observadosB.some((p) => p.challengeId === desafioBiobio),
      "el GORE del Biobío cuenta los suyos",
    ).toBe(true);
    expect(
      observadosB.some((p) => p.challengeId === desafioNuble),
      "y no los de Ñuble",
    ).toBe(false);

    // Un solo observador por región: el segundo organismo de Ñuble recibe 409.
    const segundo = await api.enviar(
      `/admin/organizations/${estOtro.org}/regional-observation`,
      admin.sid,
    );
    expect(segundo.status, "la región ya tiene observador: un segundo es 409").toBe(409);

    // Revocar cierra la ventana en el instante: vuelve el 404.
    await api.ok(
      await api.enviar(`/admin/organizations/${goreN.org}/regional-observation/actions/revoke`, admin.sid),
    );
    const trasRevocar = await api.pedir("/regional-observation/challenges", goreN.sid);
    expect(trasRevocar.status, "revocada la relación, la lectura vuelve a ser 403 con la misma frase").toBe(403);
    expect(((await trasRevocar.json()) as Envelope).error?.message).toBe(fraseSinRelacion);
    const relaciones = await api.migrador.sinTenant<{ n: string }>(
      `SELECT count(*)::text AS n FROM regional_observation WHERE observer_organization_id = $1 AND revoked_at IS NULL`,
      [goreN.org],
    );
    expect(Number(relaciones.rows[0]!.n), "no queda relación vigente del GORE revocado").toBe(0);
  });
});
