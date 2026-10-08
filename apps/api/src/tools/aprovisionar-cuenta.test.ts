/**
 * Aprovisionar una cuenta real, con rastro — #295. PostgreSQL real.
 *
 * Lo que se mide no es que se escriba una fila: un `INSERT INTO membership` a
 * mano también la escribe, y eso es justo el defecto (01-10-2026: tres
 * membresías sin un solo evento). Se mide que la fila llegue con su evento, con
 * actor, por el rol de la aplicación y sin el correo en ninguna parte.
 *
 * Todo lo que crea vive en dos organizaciones y cinco identidades PROPIAS, con
 * ids y correos de esta suite, y se borra al final: no toca el corpus ni deja
 * filas que tumben otra prueba. Los correos son `.invalid`: ninguno es de nadie.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import { closePool } from "@vt/auth";
import { concederPlataformaPendiente } from "../db/platform-admin.repository";
import { concederMembresiasPendientes } from "../db/membresia-pendiente.repository";
import { registrarMembresiasPorInvitacion } from "../auth/auth.events";
import {
  aprovisionar,
  leerArgumentos,
  redactar,
  enmascararCorreo,
  ORIGEN,
  AVISO_SIN_ACTOR,
  SIN_REGISTRO_DE_OTORGAMIENTO,
  type Informe,
} from "./aprovisionar-cuenta";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const ORG_A = "00000000-0000-4000-8000-0000002950a1";
// #333 (0085): B es una organización de tipo operador, y por eso sus membresías
// y sus invitaciones llevan gestor_regional. Hasta el 07-10-2026 era una empresa
// con ese mismo rol, que en una empresa ya no se da.
const ORG_B = "00000000-0000-4000-8000-0000002950a2";
const ORG_QUE_NO_EXISTE = "00000000-0000-4000-8000-0000002950ff";
const ORGS = [ORG_A, ORG_B];

const MARCA = "@aprovisionar-295.invalid";
const ACTOR = { persona: "00000000-0000-4000-8000-0000002950b1", identidad: "00000000-0000-4000-8000-0000002950c1", correo: "p295-uno" + MARCA };
const DESTINO = { persona: "00000000-0000-4000-8000-0000002950b2", identidad: "00000000-0000-4000-8000-0000002950c2", correo: "p295-dos" + MARCA };
const A_MANO = { persona: "00000000-0000-4000-8000-0000002950b3", identidad: "00000000-0000-4000-8000-0000002950c3", correo: "p295-tres" + MARCA };
/** Entró, con correo verificado, y NO administra la plataforma. */
const CUALQUIERA = { persona: "00000000-0000-4000-8000-0000002950b4", identidad: "00000000-0000-4000-8000-0000002950c4", correo: "p295-cuatro" + MARCA };
const GENTE = [ACTOR, DESTINO, A_MANO, CUALQUIERA];
const SIN_IDENTIDAD = "p295-cinco" + MARCA;
/** La identidad que el INGRESO crearía para ese correo; la pone la prueba del ingreso. */
const NUEVA = { persona: "00000000-0000-4000-8000-0000002950b5", identidad: "00000000-0000-4000-8000-0000002950c5", correo: SIN_IDENTIDAD };
const TODAS = [...GENTE, NUEVA];
/** Nunca entró y se le deja la plataforma SIN actor: el caso del primer administrador. */
const SIN_NADIE_ANTES = "p295-seis" + MARCA;
const CORREOS = [...GENTE.map((g) => g.correo), SIN_IDENTIDAD, SIN_NADIE_ANTES];

const base = { aplicar: false, verificar: false, regularizar: false };

describe("aprovisionar una cuenta real, con rastro (#295)", () => {
  let migrador: Pool;
  const informes: Informe[] = [];
  const correr = async (p: Parameters<typeof aprovisionar>[0]) => {
    const informe = await aprovisionar(p);
    informes.push(informe);
    return informe;
  };

  /**
   * Una consulta como dueño de las tablas, DENTRO del inquilino: `membership` y
   * `audit_event` llevan FORCE y al migrador también le aplica (0073, 0003).
   */
  const enOrg = async <T>(org: string, sql: string, params: unknown[] = []): Promise<T[]> => {
    const c = await migrador.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('vt.organization_id', $1, true)", [org]);
      const r = await c.query(sql, params);
      await c.query("COMMIT");
      return r.rows as T[];
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  };

  /** Todo lo que esta suite podría haber escrito, contado. */
  const foto = async () => {
    let membresias = 0;
    let eventos = 0;
    for (const org of ORGS) {
      membresias += Number((await enOrg<{ n: number }>(org, "SELECT count(*)::int AS n FROM membership WHERE organization_id = $1", [org]))[0]!.n);
      eventos += Number((await enOrg<{ n: number }>(org, "SELECT count(*)::int AS n FROM audit_event WHERE organization_id = $1", [org]))[0]!.n);
    }
    const invitaciones = Number((await migrador.query("SELECT count(*)::int AS n FROM membership_pendiente WHERE organization_id = ANY($1::uuid[])", [ORGS])).rows[0].n);
    const plataforma = Number((await migrador.query("SELECT count(*)::int AS n FROM platform_admin_pendiente WHERE email = ANY($1::text[])", [CORREOS])).rows[0].n);
    return { membresias, eventos, invitaciones, plataforma };
  };

  const eventosDe = (org: string) =>
    enOrg<{ event_type: string; actor_identity: string; subject_id: string; detail: Record<string, unknown>; correlation_id: string }>(
      org,
      "SELECT event_type, actor_identity, subject_id, detail, correlation_id FROM audit_event WHERE organization_id = $1 ORDER BY id",
      [org],
    );

  const limpiar = async () => {
    for (const org of ORGS) {
      await enOrg(org, "DELETE FROM audit_event WHERE organization_id = $1", [org]);
      await enOrg(org, "DELETE FROM membership WHERE organization_id = $1", [org]);
    }
    await migrador.query("DELETE FROM membership_pendiente WHERE organization_id = ANY($1::uuid[])", [ORGS]);
    await migrador.query("DELETE FROM platform_admin_pendiente WHERE email = ANY($1::text[])", [CORREOS]);
    const identidades = TODAS.map((g) => g.identidad);
    await migrador.query("DELETE FROM platform_admin WHERE vt_identity_id = ANY($1::uuid[])", [identidades]);
    // 0076: el otorgamiento deja `PlatformAdminGranted`, que referencia identidades.
    await migrador.query("DELETE FROM auth_event WHERE vt_identity_id = ANY($1::uuid[]) OR actor_identity = ANY($1::uuid[])", [identidades]);
    await migrador.query("DELETE FROM authentication_identity WHERE vt_identity_id = ANY($1::uuid[])", [identidades]);
    await migrador.query("DELETE FROM vt_identity WHERE id = ANY($1::uuid[])", [identidades]);
    await migrador.query("DELETE FROM person WHERE id = ANY($1::uuid[])", [TODAS.map((g) => g.persona)]);
    await migrador.query("DELETE FROM organization WHERE id = ANY($1::uuid[])", [ORGS]);
  };

  beforeAll(async () => {
    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 2 });
    await limpiar();
    await migrador.query(
      `INSERT INTO organization (id, legal_name, kind) VALUES
         ($1, 'Prueba 295 A', 'universidad'), ($2, 'Prueba 295 B', 'operador')`,
      ORGS,
    );
    for (const g of GENTE) {
      await migrador.query("INSERT INTO person (id, full_name) VALUES ($1, 'Prueba 295')", [g.persona]);
      await migrador.query("INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)", [g.identidad, g.persona]);
      await migrador.query(
        `INSERT INTO authentication_identity (vt_identity_id, provider, subject, email, email_verified)
         VALUES ($1, 'prueba-295', $2, $3, true)`,
        [g.identidad, g.identidad, g.correo],
      );
    }
    // El actor administra la plataforma: es la autoridad que la ruta exige.
    await migrador.query("INSERT INTO platform_admin (vt_identity_id) VALUES ($1)", [ACTOR.identidad]);
  });

  afterAll(async () => {
    try {
      await limpiar();
    } finally {
      await migrador.end();
      await closePool();
    }
  });

  const pedido = (extra: Partial<Parameters<typeof aprovisionar>[0]> = {}) => ({
    ...base,
    actor: ACTOR.correo,
    cuentas: [{ correo: DESTINO.correo, plataforma: false, membresias: [{ organizationId: ORG_A, role: "gestor_institucional" }] }],
    ...extra,
  });

  it("sin --aplicar es un ensayo: dice qué haría y no escribe nada", async () => {
    const antes = await foto();
    const informe = await correr(
      pedido({
        cuentas: [
          { correo: DESTINO.correo, plataforma: true, membresias: [{ organizationId: ORG_A, role: "gestor_institucional" }] },
          { correo: SIN_IDENTIDAD, plataforma: true, membresias: [{ organizationId: ORG_B, role: "gestor_regional" }] },
        ],
      }),
    );
    expect(informe.modo).toBe("ensayo");
    expect(informe.escritas).toBe(0);
    expect(informe.cuentas[0]!.acciones.map((a) => a.resultado)).toEqual(["pendiente_creada", "creada"]);
    expect(informe.cuentas[1]!.acciones.map((a) => a.resultado)).toEqual(["pendiente_creada", "invitada"]);
    expect(informe.cuentas.flatMap((c) => c.acciones).every((a) => !a.escrito)).toBe(true);
    expect(await foto(), "el ensayo escribió").toEqual(antes);
  });

  it("rol fuera del catálogo y organización inexistente se rechazan sin escribir, tampoco lo válido", async () => {
    const antes = await foto();
    const valida = { organizationId: ORG_A, role: "gestor_institucional" };
    await expect(
      aprovisionar(pedido({ aplicar: true, cuentas: [{ correo: DESTINO.correo, plataforma: true, membresias: [valida, { organizationId: ORG_B, role: "administrador" }] }] })),
    ).rejects.toThrow(/no está en el catálogo/);
    await expect(
      aprovisionar(pedido({ aplicar: true, cuentas: [{ correo: DESTINO.correo, plataforma: true, membresias: [valida, { organizationId: ORG_QUE_NO_EXISTE, role: "gestor_regional" }] }] })),
    ).rejects.toThrow(/no existe en esta base/);
    // #333 (I-4): un rol del catálogo que no es el del tipo de la organización
    // (A es una universidad) tampoco entra, y tampoco deja pasar lo válido.
    await expect(
      aprovisionar(pedido({ aplicar: true, cuentas: [{ correo: DESTINO.correo, plataforma: true, membresias: [valida, { organizationId: ORG_A, role: "representante_empresarial" }] }] })),
    ).rejects.toThrow(/no corresponde a la organización/);
    expect(await foto(), "una petición rechazada escribió algo").toEqual(antes);
  });

  it("sin actor que administre la plataforma, las membresías se posponen y no se escribe ninguna", async () => {
    const antes = await foto();
    for (const actor of [undefined, CUALQUIERA.correo, SIN_IDENTIDAD]) {
      const informe = await correr(pedido({ aplicar: true, actor }));
      expect(informe.cuentas[0]!.acciones.map((a) => a.resultado)).toEqual(["pospuesta"]);
      expect(informe.pospuestas).toBe(1);
      expect(informe.escritas).toBe(0);
    }
    expect(await foto()).toEqual(antes);
  });

  it("aplicar crea la membresía y deja MembershipCreated con actor; la segunda corrida no cambia nada", async () => {
    const primera = await correr(pedido({ aplicar: true }));
    expect(primera.cuentas[0]!.acciones).toMatchObject([{ resultado: "creada", escrito: true }]);

    const filas = await enOrg<{ id: string; status: string }>(
      ORG_A,
      "SELECT id, status FROM membership WHERE vt_identity_id = $1 AND organization_id = $2 AND role = 'gestor_institucional'",
      [DESTINO.identidad, ORG_A],
    );
    expect(filas).toHaveLength(1);
    expect(filas[0]!.status).toBe("active");

    const eventos = await eventosDe(ORG_A);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({
      event_type: "MembershipCreated",
      actor_identity: ACTOR.identidad,
      subject_id: filas[0]!.id,
      correlation_id: primera.corrida,
      detail: { membershipId: filas[0]!.id, organizationId: ORG_A, role: "gestor_institucional", targetIdentityId: DESTINO.identidad, origin: ORIGEN },
    });
    // Y la persona la ve por el camino del producto: releída con SU autoridad.
    expect(primera.cuentas[0]!.estado.membresias).toMatchObject([{ status: "active", sinRastroDeAlta: false }]);

    const despues = await foto();
    const segunda = await correr(pedido({ aplicar: true }));
    expect(segunda.cuentas[0]!.acciones).toMatchObject([{ resultado: "ya_existia", escrito: false }]);
    expect(segunda.escritas).toBe(0);
    expect(redactar(segunda)).toMatch(/ya existía, con rastro: sin cambios/);
    expect(await foto(), "la segunda corrida escribió").toEqual(despues);
  });

  it("correo sin identidad: queda pendiente la plataforma y la invitación, y ninguna membresía ni identidad", async () => {
    const antes = await foto();
    const cuentas = [{ correo: SIN_IDENTIDAD, plataforma: true, membresias: [{ organizationId: ORG_B, role: "gestor_regional" }] }];
    const primera = await correr(pedido({ aplicar: true, cuentas }));
    expect(primera.cuentas[0]!.acciones).toMatchObject([
      { sobre: "plataforma", resultado: "pendiente_creada", escrito: true },
      { sobre: "membresia", resultado: "invitada", escrito: true },
    ]);
    expect(primera.cuentas[0]!.estado).toMatchObject({ identidad: "no_existe", plataforma: "pendiente", membresias: [], invitacionesVivas: [{ organizationId: ORG_B, role: "gestor_regional" }] });

    const despues = await foto();
    expect(despues).toEqual({ ...antes, invitaciones: antes.invitaciones + 1, plataforma: antes.plataforma + 1, eventos: antes.eventos + 1 });
    const invitacion = (await migrador.query("SELECT id, invitada_por, concedida_a FROM membership_pendiente WHERE organization_id = $1", [ORG_B])).rows[0];
    expect(invitacion).toMatchObject({ invitada_por: ACTOR.identidad, concedida_a: null });
    expect(await eventosDe(ORG_B)).toMatchObject([
      { event_type: "MembershipInvited", actor_identity: ACTOR.identidad, subject_id: invitacion.id, detail: { organizationId: ORG_B, role: "gestor_regional", origin: ORIGEN } },
    ]);
    // 0076 (H-295-01): el pendiente de plataforma guarda QUIÉN lo otorgó, y la salida lo dice.
    const pendiente = (await migrador.query("SELECT registrada_por, concedida_a FROM platform_admin_pendiente WHERE email = $1", [SIN_IDENTIDAD])).rows[0];
    expect(pendiente).toEqual({ registrada_por: ACTOR.identidad, concedida_a: null });
    expect(primera.cuentas[0]!.estado.plataformaOtorgadaPor).toEqual({ quien: ACTOR.identidad, via: "pendiente" });
    expect(redactar(primera)).toContain(`plataforma: pendiente — otorgada por la identidad ${ACTOR.identidad} (pendiente)`);
    // No se fabricó una identidad para ese correo (ADR-045): la crea su ingreso.
    expect((await migrador.query("SELECT 1 FROM authentication_identity WHERE lower(email) = $1", [SIN_IDENTIDAD])).rowCount).toBe(0);

    const segunda = await correr(pedido({ aplicar: true, cuentas }));
    expect(segunda.cuentas[0]!.acciones.map((a) => a.resultado)).toEqual(["ya_pendiente", "ya_invitada"]);
    expect(await foto()).toEqual(despues);
  });

  it("lo que quedó pendiente lo consume el ingreso del producto, y queda con rastro", async () => {
    // La identidad la crea el ingreso; aquí se pone la fila que él pondría y se
    // llama a las TRES funciones que llama auth.controller al entrar.
    await migrador.query("INSERT INTO person (id, full_name) VALUES ($1, 'Prueba 295')", [NUEVA.persona]);
    await migrador.query("INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)", [NUEVA.identidad, NUEVA.persona]);
    await migrador.query(
      `INSERT INTO authentication_identity (vt_identity_id, provider, subject, email, email_verified)
       VALUES ($1, 'prueba-295', $2, $3, true)`,
      [NUEVA.identidad, NUEVA.identidad, NUEVA.correo],
    );
    expect(await concederPlataformaPendiente(NUEVA.identidad, NUEVA.correo, true)).toBe(true);
    const concedidas = await concederMembresiasPendientes(NUEVA.identidad, NUEVA.correo, true);
    expect(concedidas).toMatchObject([{ organizationId: ORG_B, role: "gestor_regional" }]);
    await registrarMembresiasPorInvitacion(NUEVA.identidad, concedidas);

    const visto = await correr({ ...base, verificar: true, cuentas: [{ correo: NUEVA.correo, plataforma: false, membresias: [] }] });
    expect(visto.cuentas[0]!.estado).toMatchObject({
      identidad: "verificada",
      plataforma: "vigente",
      invitacionesVivas: [],
      membresias: [{ organizationId: ORG_B, role: "gestor_regional", status: "active", sinRastroDeAlta: false, eventos: ["MembershipGrantedByInvitation"] }],
    });
    // 0076 (H-295-01): la capacidad dice quién la otorgó, hay evento, y --verificar lo muestra.
    expect((await migrador.query("SELECT granted_by, origen FROM platform_admin WHERE vt_identity_id = $1", [NUEVA.identidad])).rows).toEqual([
      { granted_by: ACTOR.identidad, origen: "pendiente" },
    ]);
    expect(
      (await migrador.query("SELECT event_type, actor_identity, outcome_code FROM auth_event WHERE vt_identity_id = $1", [NUEVA.identidad])).rows,
    ).toEqual([{ event_type: "PlatformAdminGranted", actor_identity: ACTOR.identidad, outcome_code: "VT_PLATFORM_GRANT_PENDIENTE" }]);
    expect(visto.cuentas[0]!.estado.plataformaOtorgadaPor).toEqual({ quien: ACTOR.identidad, via: "pendiente" });
    expect(redactar(visto)).toContain(`plataforma: vigente — otorgada por la identidad ${ACTOR.identidad} (pendiente)`);
    // Y volver a pedir lo mismo ya no escribe nada.
    const antes = await foto();
    const otra = await correr(pedido({ aplicar: true, cuentas: [{ correo: NUEVA.correo, plataforma: true, membresias: [{ organizationId: ORG_B, role: "gestor_regional" }] }] }));
    expect(otra.cuentas[0]!.acciones.map((a) => a.resultado)).toEqual(["ya_vigente", "ya_existia"]);
    expect(await foto()).toEqual(antes);
  });

  it("--verificar dice «sin registro» de una capacidad anterior a la 0076, y no inventa quién", async () => {
    // La del actor de esta suite se insertó como las de antes: sin quién ni vía.
    const visto = await correr({ ...base, verificar: true, cuentas: [{ correo: ACTOR.correo, plataforma: false, membresias: [] }, { correo: CUALQUIERA.correo, plataforma: false, membresias: [] }] });
    expect(visto.cuentas[0]!.estado).toMatchObject({ plataforma: "vigente", plataformaOtorgadaPor: { quien: null, via: null } });
    expect(redactar(visto)).toContain(`plataforma: vigente — otorgada por: ${SIN_REGISTRO_DE_OTORGAMIENTO}`);
    expect(SIN_REGISTRO_DE_OTORGAMIENTO).toBe("sin registro (anterior a 0076)");
    // Quien no tiene capacidad ni otorgamiento no recibe ninguna frase sobre quién.
    expect(visto.cuentas[1]!.estado).toMatchObject({ plataforma: "no", plataformaOtorgadaPor: null });
    expect(redactar(visto)).toMatch(/plataforma: no\n/);
  });

  it("plataforma sin actor válido: el pendiente queda, con registrada_por NULL, y la salida lo avisa", async () => {
    // El primer administrador de una base nueva no tiene a nadie antes. Se
    // prueba con los tres «no actores»: ausente, sin capacidad y sin identidad.
    const cuentas = [{ correo: SIN_NADIE_ANTES, plataforma: true, membresias: [] }];
    const ensayo = await correr(pedido({ actor: undefined, cuentas }));
    expect(ensayo.cuentas[0]!.acciones).toMatchObject([{ resultado: "pendiente_creada", escrito: false }]);
    expect(redactar(ensayo)).toContain(AVISO_SIN_ACTOR);

    const informe = await correr(pedido({ aplicar: true, actor: CUALQUIERA.correo, cuentas }));
    expect(informe.cuentas[0]!.acciones).toMatchObject([{ sobre: "plataforma", resultado: "pendiente_creada", escrito: true }]);
    expect(informe.cuentas[0]!.acciones[0]!.nota).toContain(AVISO_SIN_ACTOR);
    // Quien NO administra la plataforma no queda como otorgante: NULL, no su identidad.
    expect((await migrador.query("SELECT registrada_por FROM platform_admin_pendiente WHERE email = $1", [SIN_NADIE_ANTES])).rows).toEqual([{ registrada_por: null }]);
    expect(informe.cuentas[0]!.estado.plataformaOtorgadaPor).toEqual({ quien: null, via: "pendiente" });
    expect(redactar(informe)).toContain("plataforma: pendiente — otorgada por: sin registro de quién");
    // Repetirla CON actor no reescribe quién la registró: la fila ya existe.
    const otra = await correr(pedido({ aplicar: true, cuentas }));
    expect(otra.cuentas[0]!.acciones).toMatchObject([{ resultado: "ya_pendiente", escrito: false }]);
    expect((await migrador.query("SELECT registrada_por FROM platform_admin_pendiente WHERE email = $1", [SIN_NADIE_ANTES])).rows).toEqual([{ registrada_por: null }]);
  });

  it("--verificar detecta la membresía insertada por SQL sin evento, y --regularizar le pone rastro", async () => {
    // EL ANTES: lo que se hizo el 01-10. La fila entra y la bitácora no se entera.
    const [fila] = await enOrg<{ id: string }>(
      ORG_B,
      "INSERT INTO membership (vt_identity_id, organization_id, role, status) VALUES ($1, $2, 'gestor_regional', 'active') RETURNING id",
      [A_MANO.identidad, ORG_B],
    );
    const aMano = [{ correo: A_MANO.correo, plataforma: false, membresias: [{ organizationId: ORG_B, role: "gestor_regional" }] }];

    const verificado = await correr({ ...base, verificar: true, cuentas: [{ correo: A_MANO.correo, plataforma: false, membresias: [] }, { correo: DESTINO.correo, plataforma: false, membresias: [] }] });
    expect(verificado.cuentas[0]!.estado.membresias).toMatchObject([{ membershipId: fila!.id, status: "active", eventos: [], sinRastroDeAlta: true }]);
    // La otorgada por la herramienta NO sale señalada: el detector distingue.
    expect(verificado.cuentas[1]!.estado.membresias).toMatchObject([{ sinRastroDeAlta: false, eventos: ["MembershipCreated"] }]);
    expect(redactar(verificado)).toMatch(/resumen: 1 membresía\(s\) SIN RASTRO/);

    // Pedirla sin --regularizar no la toca ni le inventa un evento: lo dice.
    const antes = await foto();
    const sinTocar = await correr(pedido({ aplicar: true, cuentas: aMano }));
    expect(sinTocar.cuentas[0]!.acciones).toMatchObject([{ resultado: "ya_existia_sin_rastro", escrito: false }]);
    expect(await foto()).toEqual(antes);

    const regularizada = await correr(pedido({ aplicar: true, regularizar: true, cuentas: aMano }));
    expect(regularizada.cuentas[0]!.acciones).toMatchObject([{ resultado: "regularizada", escrito: true }]);
    const suyos = (await eventosDe(ORG_B)).filter((e) => e.subject_id === fila!.id);
    expect(suyos.map((e) => e.event_type)).toEqual(["MembershipRevoked", "MembershipReactivated"]);
    expect(suyos.every((e) => e.actor_identity === ACTOR.identidad && e.detail.origin === ORIGEN)).toBe(true);
    // Misma fila, activa: no se duplicó ni quedó revocada.
    expect(await enOrg(ORG_B, "SELECT id, status FROM membership WHERE vt_identity_id = $1", [A_MANO.identidad])).toEqual([{ id: fila!.id, status: "active" }]);
    // Y el detector deja de señalarla: regularizar que no apaga el aviso no sirve.
    const despues = await correr({ ...base, verificar: true, cuentas: [{ correo: A_MANO.correo, plataforma: false, membresias: [] }] });
    expect(despues.cuentas[0]!.estado.membresias).toMatchObject([{ membershipId: fila!.id, sinRastroDeAlta: false }]);
    // Segunda regularización: ya tiene rastro, no se vuelve a revocar.
    const otraVez = await correr(pedido({ aplicar: true, regularizar: true, cuentas: aMano }));
    expect(otraVez.cuentas[0]!.acciones.every((x) => x.escrito === false)).toBe(true);
  });

  it("el correo no sale entero por la salida ni entra en audit_event.detail", async () => {
    expect(informes.length).toBeGreaterThan(5);
    const salida = informes.map(redactar).join("\n");
    for (const correo of CORREOS) {
      expect(salida, `la salida lleva ${enmascararCorreo(correo)} entero`).not.toContain(correo);
      expect(salida).not.toContain(correo.split("@")[0]);
    }
    expect(salida).toContain(enmascararCorreo(DESTINO.correo));
    expect(salida).not.toContain("Prueba 295"); // ni el nombre de la persona

    const detalles = (await Promise.all(ORGS.map(eventosDe))).flat().map((e) => JSON.stringify(e.detail));
    expect(detalles.length).toBeGreaterThanOrEqual(4);
    for (const d of detalles) {
      expect(d).not.toContain("@");
      expect(d).not.toContain("invalid");
    }
    // Y el evento del otorgamiento de plataforma (auth_event, 0076): la fila ENTERA.
    const otorgamientos = (
      await migrador.query(
        "SELECT to_jsonb(e) AS fila FROM auth_event e WHERE e.event_type = 'PlatformAdminGranted' AND e.vt_identity_id = ANY($1::uuid[])",
        [TODAS.map((g) => g.identidad)],
      )
    ).rows.map((r) => JSON.stringify(r.fila));
    expect(otorgamientos).toHaveLength(1);
    for (const o of otorgamientos) {
      expect(o).not.toContain("@");
      expect(o).not.toContain("invalid");
    }
  });

  it("los argumentos: nada por defecto, y lo que no se entiende se rechaza", () => {
    expect(leerArgumentos(["--correo", "x@y.invalid", "--membresia", `${ORG_A}:gestor_regional`, "--actor", "z@y.invalid"]).peticion).toEqual({
      cuentas: [{ correo: "x@y.invalid", plataforma: false, membresias: [{ organizationId: ORG_A, role: "gestor_regional" }] }],
      actor: "z@y.invalid",
      aplicar: false,
      verificar: false,
      regularizar: false,
    });
    expect(() => leerArgumentos(["--correo", "x@y.invalid", "--membresia", ORG_A])).toThrow(/<organizationId>:<rol>/);
    expect(() => leerArgumentos(["--correo", "x@y.invalid", "--verificar", "--aplicar"])).toThrow(/sólo lee/);
    expect(() => leerArgumentos(["--correo"])).toThrow(/necesita un valor/);
    expect(() => leerArgumentos(["--forzar"])).toThrow(/No conozco/);
  });
});
