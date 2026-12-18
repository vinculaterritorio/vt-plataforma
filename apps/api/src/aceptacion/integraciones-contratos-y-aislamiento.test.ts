/**
 * ACEPTACIÓN — Integraciones: modelo canónico con procedencia, clasificación
 * configurable de integraciones (no todas obligatorias en V1.0), idempotencia
 * cuando la repetición es el mismo hecho, SSO que no sustituye autorización
 * interna, ver y exportar como permisos distintos, mismas políticas en
 * cualquier superficie, aislamiento de tenant en cada conector e intercambio
 * mínimo de datos para la finalidad
 * (VT-INT-ARCH-001/003/004, VT-INT-IAM-001, VT-INT-EXP-001, VT-INT-SEC-002/003,
 * VT-INT-PRIV-001 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 y las historias de
 * aceptación del backlog (tests/aceptacion/requisitos.json,
 * definicion/03_Ejecucion/D1_Backlog/D1_Backlog_P0.csv, VT-ES-0091…0094).
 * Las aserciones se escriben contra el criterio, no contra el código:
 *
 *   VT-INT-ARCH-001 · «modelo canónico independiente de sistemas externos»:
 *   el catálogo de financiamiento ES el modelo canónico —el dominio define sus
 *   propias entidades (fuente/instrumento/convocatoria con vocabulario cerrado)
 *   y al sistema externo sólo lo REFERENCIA (dirección oficial + fecha en que
 *   se comprobó); lo que el organismo publique puede cambiar y el cambio se
 *   absorbe en la fila del catálogo, con la dirección anterior preservada en
 *   la bitácora. Persistente, consultable por cualquier actor autorizado y
 *   coherente con auditoría/procedencia.
 *
 *   VT-INT-ARCH-003 · «clasificar integraciones por prioridad y evitar que
 *   todas sean obligatorias V1.0»: el catálogo de agentes IA (migración 0024)
 *   es la clasificación por configuración —el catálogo sigue en 11; V1.0 tiene
 *   dos encendidos (AI-01 estructurar necesidad; AI-06 borrador informe de
 *   práctica, 0135 / M07 B4) y el resto apagados—; apagar la integración NO
 *   opcional es un UPDATE de configuración, no un despliegue, y la plataforma
 *   degrada EXPLICADA (503 que dice que se puede seguir trabajando) mientras
 *   todo lo demás opera.
 *
 *   VT-INT-ARCH-004 · «idempotencia cuando una operación repetida represente
 *   el mismo hecho»: POST /funding/calls/:id/applications con Idempotency-Key
 *   —misma clave y mismo cuerpo devuelven la MISMA postulación y crean una
 *   sola fila; misma clave con otro cuerpo es 409 y no crea nada; claves
 *   distintas crean dos, que es lo correcto.
 *
 *   VT-INT-IAM-001 · «la autenticación externa o SSO no sustituye autorización
 *   interna»: una identidad autenticada (la sesión existe, el IdP la avaló)
 *   sin membresía activa recibe 403 VT_CONTEXT_INVALID en el dominio; con la
 *   membresía interna, la misma clase de llamada entra. Saber quién eres no
 *   te dice dónde puedes actuar.
 *
 *   VT-INT-EXP-001 · «distinguir permiso de visualización de permiso de
 *   exportación masiva»: ver el catálogo deja a la persona dentro del sistema
 *   y exportarlo saca una copia que ya vive fuera, sin RLS ni revocación —
 *   son permisos PROPIOS. Quien sólo ve recibe 403 ante la exportación y su
 *   intento denegado no deja rastro de exportación; quien tiene el permiso
 *   exporta con la misma forma de llamada.
 *
 *   VT-INT-SEC-002 · «las APIs externas aplican el mismo modelo de autorización
 *   que la UI»: no hay un carril externo —una credencial forjada (Bearer, API
 *   key, cabecera de administración) no eleva ni abre nada: sin sesión es 401
 *   igual, y con sesión de rol que sólo ve la decisión sigue siendo 403.
 *
 *   VT-INT-SEC-003 · «aislar tenant y ámbito en cada conector»: la organización
 *   ajena no lee la necesidad, no baja el documento, no lista la
 *   pre-evaluación ni se lleva la fila en la exportación —404 indistinguible
 *   de lo inexistente en cada puerta, y el intento ajeno no gasta IA.
 *
 *   VT-INT-PRIV-001 · «intercambiar sólo los datos necesarios para la
 *   finalidad»: la exportación declara sus columnas una a una (nada de quién
 *   escribió cada fila); la bitácora recibe de una dirección oficial sólo
 *   esquema, host y ruta —la consulta, donde viajan tokens y correos, se
 *   queda fuera; y hacia el proveedor de IA no cruza identidad: la
 *   interacción registrada no admite ni siquiera el contenido enviado.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import { reiniciarAsistente } from "../modules/ai/ai.registry";
import { CARLA_VT_IDENTITY } from "../mocks/mock-corpus";

const MARCA = `int4con-${Date.now().toString(36)}`;

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

const iso = (d: Date) => d.toISOString().slice(0, 10);
const HOY = iso(new Date());
const HACE_DIAS = (n: number) => iso(new Date(Date.now() - n * 86_400_000));
const EN_DIAS = (n: number) => iso(new Date(Date.now() + n * 86_400_000));

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Convocatoria {
  id: string;
  name: string;
  sourceName: string | null;
  instrumentName: string | null;
  officialUrl: string;
  verifiedOn: string;
  opensOn: string | null;
  closesOn: string | null;
}
interface Sugerencia {
  suggestionId: string;
  kind: string;
  text: string;
}

describe("Aceptación Integraciones — contratos, prioridades y aislamiento", () => {
  let api: AplicacionDePrueba;
  /** Secretaría Técnica: mantiene el catálogo canónico común. */
  let stC: PersonaPropia;
  /** Empresa A: registra necesidades y postula. */
  let empA: PersonaPropia;
  /** Universidad B: la organización ajena de los casos de aislamiento. */
  let uniB: PersonaPropia;
  /** Identidad autenticada SIN membresía: el SSO que no autoriza. */
  const SID_SIN_MEMBRESIA = randomUUID();

  let fuente = "";
  let instrumento = "";
  let convocatoria = "";
  let necesidadA = "";
  let documentoA = "";

  const crearCatalogo = async () => {
    fuente = (
      await api.ok<{ id: string }>(
        await api.enviar("/funding/sources", stC.sid, {
          name: `${MARCA} Fondo público de innovación`,
          kind: "estado",
          officialUrl: "https://www.corfo.cl/programas/innovacion",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    instrumento = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/sources/${fuente}/instruments`, stC.sid, {
          name: `${MARCA} Instrumento de transferencia`,
          officialUrl: "https://www.corfo.cl/instrumentos/transferencia",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    convocatoria = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/instruments/${instrumento}/calls`, stC.sid, {
          name: `${MARCA} Convocatoria de prueba conjunta`,
          opensOn: HACE_DIAS(5),
          closesOn: EN_DIAS(90),
          officialUrl: "https://www.corfo.cl/convocatorias/prueba-conjunta",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
  };

  beforeAll(async () => {
    api = await arrancar(MARCA);
    stC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica de Contratos",
      kind: "operador",
      rol: "gestor_regional",
    });
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa de Contratos",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad de Contratos",
      kind: "universidad",
      rol: "gestor_institucional",
    });
    // Autenticada (el IdP externo la avaló) pero sin membresía interna alguna.
    await api.acuñarSesion(SID_SIN_MEMBRESIA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
    });
    await crearCatalogo();
    const creada = await api.ok<{ id: string }>(
      await api.enviar("/needs", empA.sid, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} merma poscosecha`,
        description: "Se pierde fruta entre la cosecha y el despacho en temporada alta.",
      }),
      201,
    );
    necesidadA = creada.id;
  });

  afterAll(async () => {
    try {
      // La configuración de la integración IA vuelve a su estado (a prueba rota
      // media: que no se quede apagada para nadie más).
      await api.migrador.sinTenant(`UPDATE ai_agent SET enabled = true WHERE code = 'AI-01'`);
      reiniciarAsistente();
      for (const sid of [stC.sid, empA.sid, uniB.sid, SID_SIN_MEMBRESIA]) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      // Fase 1 — los datos de tenant (las postulaciones y pre-evaluaciones
      // referencian convocatorias; las identidades referencian casi todo).
      for (const p of [stC, empA, uniB]) {
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_interaction WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_suggestion WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM field_origin WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_prescreen_criterion WHERE prescreen_id IN (SELECT id FROM funding_prescreen WHERE organization_id = $1)`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_prescreen WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_application_item WHERE application_id IN (SELECT id FROM funding_application WHERE organization_id = $1)`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_application WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM idempotency_record WHERE organization_id = $1 AND key LIKE $2`, [p.org, `${MARCA}%`]);
        await api.migrador.comoOrg(p.org, `DELETE FROM file_asset WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM need WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM audit_event WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM membership WHERE organization_id = $1`, [p.org]);
      }
      // Fase 2 — el catálogo es común (sin tenant) y referencia a quien lo
      // verificó: se retira una vez caídos los datos de tenant que lo usan.
      await api.migrador.sinTenant(`DELETE FROM funding_call WHERE id = $1`, [convocatoria]);
      await api.migrador.sinTenant(`DELETE FROM funding_instrument WHERE id = $1`, [instrumento]);
      await api.migrador.sinTenant(`DELETE FROM funding_source WHERE id = $1`, [fuente]);
      // Fase 3 — identidades, personas y organizaciones propias.
      for (const p of [stC, empA, uniB]) {
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [p.org]);
      }
    } finally {
      await api.cerrar();
    }
  });

  it("VT-INT-ARCH-001 · el dominio guarda su modelo canónico con procedencia; el cambio del externo se absorbe en el conector y el anterior queda en la bitácora", async () => {
    // Persistente y coherente con procedencia: la convocatoria canónica lleva
    // organismo (fuente), instrumento, referencia oficial y fecha de
    // comprobación, y quien la mantuvo quedó en la bitácora.
    const eventosFuente = await api.migrador.comoOrg<{ event_type: string }>(
      stC.org,
      `SELECT event_type FROM audit_event WHERE subject_type = 'funding_source' AND subject_id = $1`,
      [fuente],
    );
    expect(
      eventosFuente.rows.map((e) => e.event_type),
      "el alta del organismo quedó en la bitácora",
    ).toContain("FundingSourceRegistered");

    // Consultable por un actor autorizado que NO es quien lo mantuvo: el
    // catálogo es común y la convocatoria expone las entidades canónicas con
    // su procedencia.
    const listado = await api.ok<Convocatoria[]>(await api.pedir("/funding/calls", empA.sid));
    const fila = listado.find((c) => c.id === convocatoria);
    expect(fila, "la convocatoria canónica se consulta desde otra organización").toBeDefined();
    expect(fila!.sourceName, "el organismo acompaña a la convocatoria").toContain(
      "Fondo público de innovación",
    );
    expect(fila!.instrumentName).toContain("Instrumento de transferencia");
    expect(fila!.officialUrl, "la referencia al externo se conserva").toBe(
      "https://www.corfo.cl/convocatorias/prueba-conjunta",
    );
    expect(fila!.verifiedOn, "la fecha de comprobación se conserva").toBe(HOY);
    expect(fila!.opensOn).toBe(HACE_DIAS(5));
    expect(fila!.closesOn).toBe(EN_DIAS(90));

    // El sistema externo «cambió lo publicado»: el conector absorbe el cambio
    // en la fila canónica (mismo identificador, misma entidad)…
    const corregida = await api.ok<Convocatoria>(
      await api.enviar(
        `/funding/calls/${convocatoria}`,
        stC.sid,
        {
          officialUrl: "https://www.corfo.cl/convocatorias/prueba-conjunta-edicion-2",
          verifiedOn: HOY,
        },
        "PATCH",
      ),
    );
    expect(corregida.officialUrl).toBe("https://www.corfo.cl/convocatorias/prueba-conjunta-edicion-2");
    expect(corregida.id, "el cambio externo no crea otra entidad: absorbe en la misma").toBe(
      convocatoria,
    );
    const eventoCambio = await api.migrador.comoOrg<{ event_type: string }>(
      stC.org,
      `SELECT event_type FROM audit_event
        WHERE subject_type = 'funding_call' AND subject_id = $1 AND event_type = 'FundingCallUpdated'`,
      [convocatoria],
    );
    expect(eventoCambio.rows.length, "el cambio quedó en la bitácora").toBeGreaterThan(0);

    // …y cuando cambia la publicación del INSTRUMENTO, la bitácora preserva la
    // dirección anterior con la que se comprobó —la procedencia no se pierde
    // al absorber el cambio (el detalle de «de qué dirección a cuál» es parte
    // del contrato de la bitácora para el catálogo).
    await api.ok(
      await api.enviar(
        `/funding/instruments/${instrumento}`,
        stC.sid,
        {
          officialUrl: "https://www.corfo.cl/instrumentos/transferencia-edicion-2",
          verifiedOn: HOY,
        },
        "PATCH",
      ),
    );
    const eventoInstrumento = await api.migrador.comoOrg<{ detail: Record<string, string> }>(
      stC.org,
      `SELECT detail FROM audit_event
        WHERE subject_type = 'funding_instrument' AND subject_id = $1 AND event_type = 'FundingInstrumentUpdated'`,
      [instrumento],
    );
    expect(
      eventoInstrumento.rows.length,
      "el cambio del instrumento quedó registrado",
    ).toBeGreaterThan(0);
    expect(eventoInstrumento.rows[0]!.detail.previousUrl).toBe(
      "https://www.corfo.cl/instrumentos/transferencia",
    );
    expect(eventoInstrumento.rows[0]!.detail.officialUrl).toBe(
      "https://www.corfo.cl/instrumentos/transferencia-edicion-2",
    );
  });

  it("VT-INT-ARCH-003 · la clasificación de integraciones es configuración: no todas son obligatorias V1.0 y la ausencia degrada explicada sin bloquear el resto", async () => {
    // La clasificación vive en configuración (catálogo 0024 + 0135), no en código:
    // V1.0 tiene dos agentes encendidos (AI-01 estructurar necesidad; AI-06
    // borrador informe de práctica M07 B4); los demás siguen apagados. Catálogo: 11.
    const catalogo = await api.migrador.sinTenant<{ code: string; enabled: boolean }>(
      `SELECT code, enabled FROM ai_agent ORDER BY code`,
    );
    expect(catalogo.rows).toHaveLength(11);
    const encendidos = catalogo.rows.filter((a) => a.enabled).map((a) => a.code);
    expect(encendidos, "V1.0: dos agentes encendidos (AI-01, AI-06); el resto apagados").toEqual([
      "AI-01",
      "AI-06",
    ]);

    // Apagar la integración es un acto de configuración (el UPDATE que haría
    // quien opera el catálogo), no un despliegue.
    await api.migrador.sinTenant(`UPDATE ai_agent SET enabled = false WHERE code = 'AI-01'`);
    try {
      reiniciarAsistente();
      const caido = await api.enviar(
        `/needs/${necesidadA}/actions/structure-with-ai`,
        empA.sid,
      );
      expect(caido.status, "la integración apagada degrada, no revienta").toBe(503);
      const cuerpo = (await caido.json()) as Envelope;
      expect(cuerpo.error?.code).toBe("VT_AI_PROVIDER_UNAVAILABLE");
      expect(
        cuerpo.error?.message ?? "",
        "la degradación dice qué función queda limitada y que el resto sigue",
      ).toMatch(/seguir trabajando y guardar con normalidad/i);

      // La ausencia de la integración NO impide operar: el flujo principal
      // (registrar y editar la necesidad) sigue completo.
      const otra = await api.ok<{ id: string }>(
        await api.enviar("/needs", empA.sid, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} necesidad con la integración apagada`,
          description: "La plataforma sigue operando sin la integración opcional.",
        }),
        201,
      );
      const editada = await api.ok<{ title: string }>(
        await api.enviar(
          `/needs/${otra.id}`,
          empA.sid,
          { title: `${MARCA} necesidad con la integración apagada (editada)` },
          "PATCH",
        ),
      );
      expect(editada.title).toContain("(editada)");
      await api.migrador.comoOrg(empA.org, `DELETE FROM audit_event WHERE organization_id = $1 AND subject_id = $2`, [empA.org, otra.id]);
      await api.migrador.comoOrg(empA.org, `DELETE FROM need WHERE id = $1`, [otra.id]);
    } finally {
      await api.migrador.sinTenant(`UPDATE ai_agent SET enabled = true WHERE code = 'AI-01'`);
      reiniciarAsistente();
    }
    const vuelve = await api.enviar(`/needs/${necesidadA}/actions/structure-with-ai`, empA.sid);
    expect(vuelve.status, "al reencender la integración, la función vuelve").toBe(200);
  });

  it("VT-INT-ARCH-004 · repetir la misma operación con la misma clave es el mismo hecho: una sola postulación; otra clave, dos; otra clave con otro cuerpo, 409", async () => {
    const clave = `${MARCA}-postulacion`;
    const cuerpo = { title: `${MARCA} postulación a la convocatoria` };
    const postular = () =>
      api.pedir(`/funding/calls/${convocatoria}/applications`, empA.sid, {
        method: "POST",
        headers: { "idempotency-key": clave },
        body: JSON.stringify(cuerpo),
      });

    const primera = await postular();
    expect(primera.status).toBe(201);
    const id1 = ((await primera.json()) as { id: string }).id;

    // La repetición ES el mismo hecho: misma respuesta, misma fila.
    const segunda = await postular();
    expect(segunda.status).toBe(201);
    const id2 = ((await segunda.json()) as { id: string }).id;
    expect(id2, "la repetición devuelve la postulación ya creada").toBe(id1);

    const cuantas = async () =>
      Number(
        (
          await api.migrador.comoOrg<{ n: string }>(
            empA.org,
            `SELECT count(*)::text AS n FROM funding_application WHERE organization_id = $1 AND title = $2`,
            [empA.org, cuerpo.title],
          )
        ).rows[0]!.n,
      );
    expect(await cuantas(), "una sola fila pase lo que pase").toBe(1);

    // EL LADO QUE DEBE PASAR: otra clave crea otra postulación.
    const distinta = await api.pedir(`/funding/calls/${convocatoria}/applications`, empA.sid, {
      method: "POST",
      headers: { "idempotency-key": `${MARCA}-otra-clave` },
      body: JSON.stringify({ title: `${MARCA} segunda postulación propia` }),
    });
    expect(distinta.status).toBe(201);
    expect(((await distinta.json()) as { id: string }).id).not.toBe(id1);

    // La misma clave con OTRO cuerpo es un conflicto y no crea nada.
    const conflicto = await api.pedir(`/funding/calls/${convocatoria}/applications`, empA.sid, {
      method: "POST",
      headers: { "idempotency-key": clave },
      body: JSON.stringify({ title: `${MARCA} título distinto con la misma clave` }),
    });
    expect(conflicto.status).toBe(409);
    expect(((await conflicto.json()) as Envelope).error?.code).toBe("VT_CONFLICT");
    const colados = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n FROM funding_application
        WHERE organization_id = $1 AND title LIKE $2`,
      [empA.org, `${MARCA} título distinto%`],
    );
    expect(Number(colados.rows[0]!.n), "el 409 no dejó fila colada").toBe(0);
  });

  it("VT-INT-IAM-001 · autenticada por el externo no es autorizada por dentro: sin membresía interna el dominio responde 403, con ella entra", async () => {
    // Negativo: la sesión existe y la identidad es válida (eso es lo que
    // garantiza el SSO externo); lo que el dominio exige —una membresía
    // interna activa— no está, y sin ella no hay operación posible.
    const sinMembresia = await api.pedir("/needs", SID_SIN_MEMBRESIA);
    expect(sinMembresia.status, "autenticada sin membresía: el dominio no abre").toBe(403);
    const cuerpo = (await sinMembresia.json()) as Envelope;
    expect(cuerpo.error?.code).toBe("VT_CONTEXT_INVALID");

    const intentoDeCrear = await api.enviar("/needs", SID_SIN_MEMBRESIA, {
      // Calidad en origen: comuna del catálogo (San Carlos) y sector.
      communeCut: "16301", sectorCode: "salud",
      title: `${MARCA} necesidad colada vía SSO`,
      description: "La autenticación externa no sustituye la autorización interna.",
    });
    expect(intentoDeCrear.status, "escritura tampoco: el SSO no concede el alta").toBe(403);
    const coladas = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n FROM need WHERE title LIKE $1`,
      [`${MARCA} necesidad colada%`],
    );
    expect(Number(coladas.rows[0]!.n), "no se creó nada por esa vía").toBe(0);

    // Positivo, el MISMO tipo de llamada con la autorización interna puesta.
    const lista = await api.ok<{ id: string }[]>(await api.pedir("/needs", empA.sid));
    expect(lista.some((n) => n.id === necesidadA), "con membresía interna, la lectura entra").toBe(
      true,
    );
  });

  it("VT-INT-SEC-002 · no hay carril externo que omita la autorización: credenciales forjadas ni abren sin sesión ni elevan con ella", async () => {
    // Sin sesión: una credencial externa forjada no abre lo que la cookie no
    // abre. 401 idéntico al de cualquier petición sin identidad.
    const sinSesionConBearer = await api.pedir("/needs", randomUUID(), {
      headers: {
        authorization: "Bearer token-externo-forjado",
        "x-api-key": "clave-forjada",
      },
    });
    expect(sinSesionConBearer.status, "la credencial forjada no sustituye a la sesión").toBe(401);
    expect(((await sinSesionConBearer.json()) as Envelope).error?.code).toBe("VT_AUTH_REQUIRED");

    // Con sesión de un rol que SÓLO ve: las credenciales forjadas añadidas no
    // elevan la decisión — la exportación sigue siendo 403 y la lectura 200.
    const cabecerasForjadas = {
      authorization: "Bearer administrador-forjado",
      "x-api-key": "clave-de-servicio-forjada",
      "x-admin": "true",
    };
    const lectura = await api.pedir("/needs", empA.sid, { headers: cabecerasForjadas });
    expect(lectura.status, "ver sigue pudiendo ver").toBe(200);

    const exportacion = await api.pedir("/exports/needs.csv", empA.sid, {
      headers: cabecerasForjadas,
    });
    expect(
      exportacion.status,
      "las cabeceras externas no convierten el permiso de ver en permiso de exportar",
    ).toBe(403);
    expect(((await exportacion.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");

    // La misma ruta, misma política, sin truco: quien tiene el permiso interno
    // exporta con la cookie sola — la API externa es la misma superficie.
    const csv = await (await api.pedir("/exports/needs.csv", uniB.sid)).text();
    expect(csv.split(/\r?\n/)[0]).toContain("titulo");
  });

  it("VT-INT-EXP-001 · ver el catálogo y llevárselo son permisos distintos: quien sólo ve recibe 403 ante la exportación —y el intento denegado no es una exportación—", async () => {
    // Mismo actor, mismos datos a la vista: la lectura de su catálogo entra…
    const puedeVer = await api.pedir("/needs", empA.sid);
    expect(puedeVer.status, "el permiso de visualización está").toBe(200);

    // …y la exportación masiva, con la misma sesión y sobre los mismos datos,
    // se deniega: el permiso de exportar es PROPIO, no heredado del de ver.
    const exportacion = await api.pedir("/exports/needs.csv", empA.sid);
    expect(exportacion.status, "ver no habilita exportar").toBe(403);
    const cuerpo = (await exportacion.json()) as Envelope;
    expect(cuerpo.error?.code).toBe("VT_AUTH_FORBIDDEN");

    // El lado que SÍ tiene el permiso exporta con la misma forma de llamada.
    const csv = await (await api.pedir("/exports/needs.csv", uniB.sid)).text();
    expect(csv.split(/\r?\n/)[0]).toContain("titulo");

    // Sin fuga ni efecto colateral: un 403 no deja fila de exportación en la
    // bitácora —no hubo exportación—, así el registro cuenta actos reales.
    const eventosDenegada = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n FROM audit_event
        WHERE organization_id = $1 AND subject_type = 'export'`,
      [empA.org],
    );
    expect(
      Number(eventosDenegada.rows[0]!.n),
      "el intento denegado no quedó registrado como exportación",
    ).toBe(0);
  });

  it("VT-INT-SEC-003 · cada conector aísla el tenant ajeno: necesidad, documento, pre-evaluación, exportación e IA — todo 404 indistinguible o vacío", async () => {
    // Fixture de la dueña: necesidad con documento y pre-evaluación propia.
    const doc = await api.ok<{ id: string }>(
      await api.enviar(`/needs/${necesidadA}/documents`, empA.sid, {
        fileName: `${MARCA} ficha.pdf`,
        mimeType: "application/pdf",
        contentBase64: Buffer.from("%PDF-1.4 contrato de prueba").toString("base64"),
      }),
      201,
    );
    documentoA = doc.id;
    const pre = await api.ok<{ id: string }>(
      await api.enviar(`/funding/calls/${convocatoria}/prescreens`, empA.sid, {
        subjectType: "organization",
        subjectId: empA.org,
        origin: "manual",
        outcome: "probable",
        rationale:
          "La organización encaja con el objeto de la convocatoria: transferencia de tecnología.",
      }),
      201,
    );

    const aleatoria = randomUUID();
    const indistinguible = async (ruta: string) => {
      const ajena = await api.pedir(ruta, uniB.sid);
      const inexistente = await api.pedir(ruta.replace(necesidadA, aleatoria), uniB.sid);
      expect(ajena.status, `${ruta}: la ajena no se distingue de la inexistente`).toBe(
        inexistente.status,
      );
      expect(ajena.status).toBe(404);
    };

    // Conector de necesidades.
    await indistinguible(`/needs/${necesidadA}`);
    // Conector de archivos: el contenido ajeno no se baja.
    await indistinguible(`/needs/${necesidadA}/documents/${documentoA}/content`);
    // Conector de financiamiento: la pre-evaluación ajena no se lista.
    const prescreensAjena = await api.ok<{ id: string }[]>(
      await api.pedir(
        `/funding/prescreens?subjectType=organization&subjectId=${empA.org}`,
        uniB.sid,
      ),
    );
    expect(
      prescreensAjena.some((p) => p.id === pre.id),
      "la pre-evaluación de otra organización no aparece en su listado",
    ).toBe(false);

    // Conector de exportación: el CSV del tenant ajeno no trae ni una fila.
    const csvAjeno = await (await api.pedir("/exports/needs.csv", uniB.sid)).text();
    expect(csvAjeno, "la exportación de B no contiene la necesidad de A").not.toContain(necesidadA);
    expect(csvAjeno).not.toContain("merma poscosecha");

    // Conector de IA: el intento sobre lo ajeno muere en la puerta, sin consumo.
    const iaAjena = await api.enviar(
      `/needs/${necesidadA}/actions/structure-with-ai`,
      uniB.sid,
    );
    const iaInventada = await api.enviar(`/needs/${aleatoria}/actions/structure-with-ai`, uniB.sid);
    expect(iaAjena.status, "la IA ajena tampoco se distingue de la inexistente").toBe(
      iaInventada.status,
    );
    expect(iaAjena.status).toBe(404);
    const consumoAjeno = await api.migrador.comoOrg<{ n: string }>(
      uniB.org,
      `SELECT count(*)::text AS n FROM ai_interaction WHERE organization_id = $1`,
      [uniB.org],
    );
    expect(Number(consumoAjeno.rows[0]!.n), "el intento ajeno no gastó IA").toBe(0);
  });

  it("VT-INT-PRIV-001 · cada intercambio lleva sólo lo necesario: columnas declaradas una a una, consulta de la URL fuera de la bitácora y nada de identidad hacia el proveedor", async () => {
    // (a) La exportación no arrastra «lo que haya en la tabla»: las columnas
    // están declaradas una a una y `created_by` —quién escribió cada fila—
    // queda fuera a propósito.
    const csv = await (await api.pedir("/exports/needs.csv", uniB.sid)).text();
    // res.text() decodifica UTF-8 y conserva el BOM: se quita antes de fijar
    // la cabecera exacta (el archivo lo lleva a propósito, para Excel).
    expect(csv.replace(/^\uFEFF/, "").split(/\r?\n/)[0]).toBe(
      "id,titulo,descripcion,territorio,comuna_cut,region_codigo,region,estado,visibilidad,creada_en,actualizada_en",
    );
    expect(csv, "ninguna columna de persona en la exportación").not.toContain("creada_por");

    // (b) La dirección oficial puede traer una consulta con un token; hacia la
    // bitácora sólo viajan esquema, host y ruta —la consulta se queda fuera.
    const secreto = `${MARCA}-token-suelto`;
    const fuenteConToken = (
      await api.ok<{ id: string }>(
        await api.enviar("/funding/sources", stC.sid, {
          name: `${MARCA} Fuente con consulta en la URL`,
          kind: "privado",
          officialUrl: "https://www.ejemplo-privado.cl/fomento",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    const instrumentoConToken = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/sources/${fuenteConToken}/instruments`, stC.sid, {
          name: `${MARCA} Instrumento con token en la referencia`,
          officialUrl: `https://www.ejemplo-privado.cl/instrumento?token=${secreto}`,
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    try {
      await api.ok(
        await api.enviar(
          `/funding/instruments/${instrumentoConToken}`,
          stC.sid,
          { officialUrl: "https://www.ejemplo-privado.cl/instrumento-2027", verifiedOn: HOY },
          "PATCH",
        ),
      );
      const evento = await api.migrador.comoOrg<{ detail: Record<string, string> }>(
        stC.org,
        `SELECT detail FROM audit_event
          WHERE subject_type = 'funding_instrument' AND subject_id = $1 AND event_type = 'FundingInstrumentUpdated'`,
        [instrumentoConToken],
      );
      expect(evento.rows.length, "el cambio quedó registrado").toBeGreaterThan(0);
      expect(
        JSON.stringify(evento.rows[0]!.detail),
        "el token de la consulta no entró en la bitácora: sólo esquema, host y ruta",
      ).not.toContain(secreto);
      expect(evento.rows[0]!.detail.previousUrl).toBe(
        "https://www.ejemplo-privado.cl/instrumento",
      );
    } finally {
      await api.migrador.sinTenant(`DELETE FROM funding_instrument WHERE id = $1`, [instrumentoConToken]);
      await api.migrador.sinTenant(`DELETE FROM funding_source WHERE id = $1`, [fuenteConToken]);
      await api.migrador.comoOrg(
        stC.org,
        `DELETE FROM audit_event WHERE organization_id = $1 AND subject_id IN ($2, $3)`,
        [stC.org, instrumentoConToken, fuenteConToken],
      );
    }

    // (c) Hacia el proveedor de IA cruza el documento, no la identidad: las
    // sugerencias no nombran persona ni organización, y el registro de la
    // interacción no admite ni siquiera el contenido enviado.
    const asistencia = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidadA}/actions/structure-with-ai`, empA.sid),
    );
    expect(asistencia.suggestions.length, "la asistencia respondió por el conector autorizado").toBeGreaterThan(0);
    const serializado = JSON.stringify(asistencia);
    expect(serializado, "ni el nombre de la persona").not.toContain("Empresa de Contratos");
    expect(serializado, "ni el identificador de la organización").not.toContain(empA.org);
    expect(serializado, "ni el identificador de la identidad").not.toContain(empA.identidad);

    const columnas = await api.migrador.comoOrg<{ column_name: string }>(
      empA.org,
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'ai_interaction' AND column_name IN ('payload', 'prompt', 'input', 'content')`,
    );
    expect(columnas.rows.length, "ai_interaction no tiene dónde guardar el contenido enviado").toBe(0);
  });
});
