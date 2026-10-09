/**
 * 0076 — quién otorgó la capacidad de plataforma, y el evento que lo dice
 * (#295, H-295-01). PostgreSQL real.
 *
 * Hasta la 0076 quedaba cuándo y a quién, no quién: `platform_admin_pendiente`
 * no tenía actor, `platform_admin` sólo `granted_at`, y ni el consumo en el
 * ingreso ni el reclamo emitían nada. Aquí se mide, por la MISMA función que
 * llama `auth.controller` al entrar —`concederPlataformaPendiente`, que desde
 * la 0087 (#342) ya no inserta: llama a `vt_conceder_plataforma_pendiente()`,
 * la función de la base que hace el acto entero. Lo que se afirma abajo es lo
 * que esa función escribe, con sus valores (`ORIGEN_PENDIENTE` y el código del
 * evento): si la base y el código dejaran de decir lo mismo, cae aquí—:
 *
 *   · pendiente con actor      → `granted_by` = ese actor, y evento con él;
 *   · pendiente sin actor      → `granted_by` NULL, y el evento IGUAL (la fila
 *     histórica no deja de ser un otorgamiento por no saberse de quién);
 *   · el primer administrador  → con la tabla vacía nace igual que los demás,
 *     por un pendiente (sin actor: no tiene a nadie antes), y sin pendiente
 *     no nace. Hasta #346 nacía por un RECLAMO propio (`claimPlatformAdmin`,
 *     origen `reclamo`), que se retiró por orden del dueño;
 *   · el runtime no crea pendientes, ni reescribe quién los registró, ni
 *     reescribe quién otorgó;
 *   · el evento lleva identificadores y un código: ningún correo.
 *
 * Limpia sólo lo que inserta y devuelve `platform_admin` a como estaba.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import { closePool, getPool } from "@vt/auth";
import {
  concederPlataformaPendiente,
  isPlatformAdmin,
  ORIGEN_PENDIENTE,
} from "./db/platform-admin.repository";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { disparadorSinReclamoEncendido, plantarReclamoAnterior } from "./pruebas/reclamo-anterior";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const OTORGA = { persona: "00000000-0000-4000-8000-0000000761a1", identidad: "00000000-0000-4000-8000-0000000761b1" };
const RECIBE = { persona: "00000000-0000-4000-8000-0000000761a2", identidad: "00000000-0000-4000-8000-0000000761b2" };
const HISTORICA = { persona: "00000000-0000-4000-8000-0000000761a3", identidad: "00000000-0000-4000-8000-0000000761b3" };
const PRIMERA = { persona: "00000000-0000-4000-8000-0000000761a4", identidad: "00000000-0000-4000-8000-0000000761b4" };
/** A quien se le rompe el evento a propósito: mide que evento y capacidad van juntos. */
const SIN_CONSTANCIA = { persona: "00000000-0000-4000-8000-0000000761a5", identidad: "00000000-0000-4000-8000-0000000761b5" };
/** Nunca recibe la capacidad: es a quien se intenta MUDAR una fila reclamada (0087). */
const LIBRE = { persona: "00000000-0000-4000-8000-0000000761a6", identidad: "00000000-0000-4000-8000-0000000761b6" };
const GENTE = [OTORGA, RECIBE, HISTORICA, PRIMERA, SIN_CONSTANCIA, LIBRE];
const IDENTIDADES = GENTE.map((g) => g.identidad);

const CORREO_CON_ACTOR = "prueba-0076-con-actor@vt.invalid";
const CORREO_HISTORICO = "prueba-0076-historico@vt.invalid";
const CORREO_DEL_RUNTIME = "prueba-0076-runtime@vt.invalid";
const CORREO_SIN_CONSTANCIA = "prueba-0076-sin-constancia@vt.invalid";
/** El del primer administrador: registrado sin actor, porque no hay nadie antes. */
const CORREO_PRIMERA = "prueba-0076-primera@vt.invalid";
const CORREOS = [CORREO_CON_ACTOR, CORREO_HISTORICO, CORREO_DEL_RUNTIME, CORREO_SIN_CONSTANCIA, CORREO_PRIMERA];

interface Evento {
  event_type: string;
  vt_identity_id: string | null;
  actor_identity: string | null;
  connection: string | null;
  outcome_code: string | null;
  correlation_id: string | null;
}

describe("0076: quién otorgó la capacidad de plataforma", () => {
  let migrador: Pool;
  let restaurar: (() => Promise<void>) | undefined;

  const quitarTrigger = async () => {
    await migrador.query(`DROP TRIGGER IF EXISTS vt_prueba_0076_rompe ON auth_event`);
    await migrador.query(`DROP FUNCTION IF EXISTS vt_prueba_0076_rompe()`);
  };

  const limpiar = async () => {
    await quitarTrigger();
    await migrador.query(`DELETE FROM platform_admin_pendiente WHERE email = ANY($1::text[])`, [CORREOS]);
    await migrador.query(
      `DELETE FROM platform_admin WHERE vt_identity_id = ANY($1::uuid[]) OR granted_by = ANY($1::uuid[])`,
      [IDENTIDADES],
    );
    await migrador.query(
      `DELETE FROM auth_event WHERE vt_identity_id = ANY($1::uuid[]) OR actor_identity = ANY($1::uuid[])`,
      [IDENTIDADES],
    );
    await migrador.query(`DELETE FROM vt_identity WHERE id = ANY($1::uuid[])`, [IDENTIDADES]);
    await migrador.query(`DELETE FROM person WHERE id = ANY($1::uuid[])`, [GENTE.map((g) => g.persona)]);
  };

  const eventosDe = async (identidad: string): Promise<Evento[]> =>
    (
      await migrador.query(
        `SELECT event_type, vt_identity_id, actor_identity, connection, outcome_code, correlation_id
           FROM auth_event WHERE vt_identity_id = $1 ORDER BY id`,
        [identidad],
      )
    ).rows as Evento[];

  const capacidadDe = async (identidad: string) =>
    (
      await migrador.query(
        `SELECT granted_by, origen FROM platform_admin WHERE vt_identity_id = $1`,
        [identidad],
      )
    ).rows[0] as { granted_by: string | null; origen: string | null } | undefined;

  beforeAll(async () => {
    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    // Tabla vacía y candado tomado: el primer caso mide cómo nace el PRIMER
    // administrador, y eso sólo se ve sin nadie antes.
    restaurar = await aislarPlatformAdmin(migrador, []);
    await limpiar();
    for (const g of GENTE) {
      await migrador.query(`INSERT INTO person (id, full_name) VALUES ($1, 'Prueba 0076')`, [g.persona]);
      await migrador.query(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [g.identidad, g.persona]);
    }
  });

  afterAll(async () => {
    try {
      await limpiar();
    } finally {
      try {
        await restaurar?.();
      } finally {
        await migrador.end();
        await closePool();
      }
    }
  });

  /*
   * Este caso medía el RECLAMO del primer administrador (`claimPlatformAdmin`):
   * origen `reclamo`, de actor ella misma, y su evento. El reclamo se retiró en
   * #346 (orden del dueño del 07-10-2026). Sigue midiendo lo mismo —que el
   * primer administrador, con la tabla vacía, nace con su vía, con lo que se
   * sabe de quién lo otorgó y con su evento— por la única vía que queda: un
   * pendiente que registra operación. Va sin actor porque no tiene a nadie
   * antes (`tools/aprovisionar-cuenta`: «SIN ACTOR válido»).
   */
  it("el primer administrador nace por un pendiente, con la tabla vacía: deja origen y evento", async () => {
    const habia = await migrador.query(`SELECT count(*)::int AS n FROM platform_admin`);
    expect(habia.rows[0].n, "la tabla no estaba vacía: esto no mediría al primero").toBe(0);

    await migrador.query(`INSERT INTO platform_admin_pendiente (email) VALUES ($1)`, [CORREO_PRIMERA]);
    expect(await concederPlataformaPendiente(PRIMERA.identidad, CORREO_PRIMERA, true)).toBe(true);
    expect(await isPlatformAdmin(PRIMERA.identidad)).toBe(true);

    expect(await capacidadDe(PRIMERA.identidad)).toEqual({ granted_by: null, origen: ORIGEN_PENDIENTE });
    expect(await eventosDe(PRIMERA.identidad)).toEqual([
      {
        event_type: "PlatformAdminGranted",
        vt_identity_id: PRIMERA.identidad,
        actor_identity: null,
        connection: null,
        outcome_code: "VT_PLATFORM_GRANT_PENDIENTE",
        correlation_id: null,
      },
    ]);
  });

  /*
   * Medía que un reclamo DENEGADO —ya había alguien— no dejaba ni fila ni
   * evento. Sin reclamo, el intento que no prospera es entrar sin otorgamiento
   * pendiente: tampoco deja nada.
   */
  it("quien entra sin otorgamiento pendiente no recibe nada: ni fila ni evento", async () => {
    expect(
      await concederPlataformaPendiente(OTORGA.identidad, "prueba-0076-nadie@vt.invalid", true),
    ).toBe(false);
    expect(await capacidadDe(OTORGA.identidad)).toBeUndefined();
    expect(await eventosDe(OTORGA.identidad)).toEqual([]);
  });

  it("pendiente con actor: granted_by es quien lo registró y el evento lo nombra", async () => {
    await migrador.query(
      `INSERT INTO platform_admin_pendiente (email, registrada_por) VALUES ($1, $2)`,
      [CORREO_CON_ACTOR, OTORGA.identidad],
    );
    expect(await concederPlataformaPendiente(RECIBE.identidad, CORREO_CON_ACTOR, true)).toBe(true);

    expect(await capacidadDe(RECIBE.identidad)).toEqual({
      granted_by: OTORGA.identidad,
      origen: ORIGEN_PENDIENTE,
    });
    expect(await eventosDe(RECIBE.identidad)).toEqual([
      {
        event_type: "PlatformAdminGranted",
        vt_identity_id: RECIBE.identidad,
        actor_identity: OTORGA.identidad,
        connection: null,
        outcome_code: "VT_PLATFORM_GRANT_PENDIENTE",
        correlation_id: null,
      },
    ]);
    // El pendiente conserva quién lo registró: consumir no lo pisa.
    const fila = (
      await migrador.query(
        `SELECT registrada_por, concedida_a FROM platform_admin_pendiente WHERE email = $1`,
        [CORREO_CON_ACTOR],
      )
    ).rows[0];
    expect(fila).toEqual({ registrada_por: OTORGA.identidad, concedida_a: RECIBE.identidad });
  });

  it("volver a entrar no repite el evento: el otorgamiento ya se consumió", async () => {
    expect(await concederPlataformaPendiente(RECIBE.identidad, CORREO_CON_ACTOR, true)).toBe(false);
    expect(await eventosDe(RECIBE.identidad)).toHaveLength(1);
  });

  it("pendiente histórico, sin actor: granted_by NULL y el evento igualmente", async () => {
    // Como las filas anteriores a la 0076: sólo el correo.
    await migrador.query(`INSERT INTO platform_admin_pendiente (email) VALUES ($1)`, [CORREO_HISTORICO]);
    expect(await concederPlataformaPendiente(HISTORICA.identidad, CORREO_HISTORICO, true)).toBe(true);

    expect(await capacidadDe(HISTORICA.identidad)).toEqual({ granted_by: null, origen: ORIGEN_PENDIENTE });
    expect(await eventosDe(HISTORICA.identidad)).toEqual([
      {
        event_type: "PlatformAdminGranted",
        vt_identity_id: HISTORICA.identidad,
        actor_identity: null,
        connection: null,
        outcome_code: "VT_PLATFORM_GRANT_PENDIENTE",
        correlation_id: null,
      },
    ]);
  });

  it("si el evento no entra, la capacidad tampoco: van en la misma transacción", async () => {
    await migrador.query(
      `INSERT INTO platform_admin_pendiente (email, registrada_por) VALUES ($1, $2)`,
      [CORREO_SIN_CONSTANCIA, OTORGA.identidad],
    );
    // Sólo para ESTA identidad: las suites que corren a la vez no lo notan.
    await migrador.query(`
      CREATE OR REPLACE FUNCTION vt_prueba_0076_rompe() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'prueba 0076: el evento no entra' USING ERRCODE = '23514';
      END $$`);
    await migrador.query(`
      CREATE TRIGGER vt_prueba_0076_rompe BEFORE INSERT ON auth_event
      FOR EACH ROW WHEN (NEW.vt_identity_id = '${SIN_CONSTANCIA.identidad}'::uuid
                         AND NEW.event_type = 'PlatformAdminGranted')
      EXECUTE FUNCTION vt_prueba_0076_rompe()`);
    try {
      await expect(
        concederPlataformaPendiente(SIN_CONSTANCIA.identidad, CORREO_SIN_CONSTANCIA, true),
      ).rejects.toMatchObject({ code: "23514" });
    } finally {
      await quitarTrigger();
    }
    // Ni capacidad a medias, ni otorgamiento consumido: se reintenta al entrar.
    expect(await capacidadDe(SIN_CONSTANCIA.identidad)).toBeUndefined();
    expect(await isPlatformAdmin(SIN_CONSTANCIA.identidad)).toBe(false);
    const fila = (
      await migrador.query(`SELECT concedida_a FROM platform_admin_pendiente WHERE email = $1`, [
        CORREO_SIN_CONSTANCIA,
      ])
    ).rows[0];
    expect(fila).toEqual({ concedida_a: null });

    // Y sin el fallo, el mismo otorgamiento se concede entero.
    expect(await concederPlataformaPendiente(SIN_CONSTANCIA.identidad, CORREO_SIN_CONSTANCIA, true)).toBe(true);
    expect(await capacidadDe(SIN_CONSTANCIA.identidad)).toEqual({
      granted_by: OTORGA.identidad,
      origen: ORIGEN_PENDIENTE,
    });
    expect(await eventosDe(SIN_CONSTANCIA.identidad)).toHaveLength(1);
  });

  it("sin correo verificado no hay concesión y tampoco evento", async () => {
    await migrador.query(
      `INSERT INTO platform_admin_pendiente (email, registrada_por) VALUES ($1, $2)`,
      [CORREO_DEL_RUNTIME, OTORGA.identidad],
    );
    expect(await concederPlataformaPendiente(OTORGA.identidad, CORREO_DEL_RUNTIME, false)).toBe(false);
    expect(await capacidadDe(OTORGA.identidad)).toBeUndefined();
    expect(await eventosDe(OTORGA.identidad)).toEqual([]);
  });

  it("el evento lleva identificadores y un código: ningún correo", async () => {
    const filas = (
      await migrador.query(
        `SELECT to_jsonb(e) AS fila FROM auth_event e
          WHERE e.event_type = 'PlatformAdminGranted' AND e.vt_identity_id = ANY($1::uuid[])`,
        [IDENTIDADES],
      )
    ).rows.map((r) => JSON.stringify(r.fila));
    expect(filas).toHaveLength(4);
    for (const fila of filas) {
      expect(fila).not.toContain("@");
      expect(fila).not.toContain("invalid");
      expect(fila).not.toContain("Prueba 0076");
    }
  });

  it("el runtime sigue sin poder crear otorgamientos, con actor o sin él", async () => {
    await expect(
      getPool().query(`INSERT INTO platform_admin_pendiente (email) VALUES ('x-0076@vt.invalid')`),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      getPool().query(
        `INSERT INTO platform_admin_pendiente (email, registrada_por) VALUES ('x-0076@vt.invalid', $1)`,
        [OTORGA.identidad],
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("el runtime no puede reescribir quién registró el pendiente ni quién otorgó", async () => {
    await expect(
      getPool().query(`UPDATE platform_admin_pendiente SET registrada_por = $2 WHERE email = $1`, [
        CORREO_DEL_RUNTIME,
        RECIBE.identidad,
      ]),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      getPool().query(`UPDATE platform_admin SET granted_by = $2 WHERE vt_identity_id = $1`, [
        RECIBE.identidad,
        RECIBE.identidad,
      ]),
    ).rejects.toMatchObject({ code: "42501" });
    // Y la bitácora sigue siendo sólo de añadir.
    await expect(
      getPool().query(`UPDATE auth_event SET actor_identity = NULL WHERE vt_identity_id = $1`, [RECIBE.identidad]),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      getPool().query(`DELETE FROM auth_event WHERE vt_identity_id = $1`, [RECIBE.identidad]),
    ).rejects.toMatchObject({ code: "42501" });
  });

  /*
   * `reclamo` sigue en el catálogo de la BASE (CHECK de la 0076): es historia,
   * por las filas reclamadas antes de #346. Desde la 0087 (#342) ninguna fila
   * NUEVA nace con él, ni siquiera a nombre propio y ni siquiera con el rol
   * dueño de la tabla. Cada rechazo se afirma con SU restricción: los tres
   * salen con el mismo SQLSTATE, y sin el nombre un reclamo rechazado por el
   * motivo de antes pasaría por rechazado por el de ahora.
   */
  it("la base no admite un origen fuera del catálogo, ni un actor sin vía, ni un reclamo NUEVO", async () => {
    await expect(
      migrador.query(`INSERT INTO platform_admin (vt_identity_id, origen) VALUES ($1, 'a-mano')`, [OTORGA.identidad]),
    ).rejects.toMatchObject({ code: "23514", constraint: "platform_admin_origen_check" });
    await expect(
      migrador.query(`INSERT INTO platform_admin (vt_identity_id, granted_by) VALUES ($1, $2)`, [
        OTORGA.identidad,
        RECIBE.identidad,
      ]),
    ).rejects.toMatchObject({ code: "23514", constraint: "platform_admin_granted_by_con_origen" });

    // El reclamo, a nombre de otro y —lo que hasta la 0087 entraba— a nombre propio.
    for (const otorga of [RECIBE.identidad, OTORGA.identidad]) {
      await expect(
        migrador.query(
          `INSERT INTO platform_admin (vt_identity_id, granted_by, origen) VALUES ($1, $2, 'reclamo')`,
          [OTORGA.identidad, otorga],
        ),
      ).rejects.toMatchObject({ code: "23514", constraint: "platform_admin_sin_reclamo_nuevo" });
    }
    // Tampoco pasa a serlo una fila que ya existe.
    await expect(
      migrador.query(`UPDATE platform_admin SET origen = 'reclamo', granted_by = vt_identity_id WHERE vt_identity_id = $1`, [
        RECIBE.identidad,
      ]),
    ).rejects.toMatchObject({ code: "23514", constraint: "platform_admin_sin_reclamo_nuevo" });
    expect(await capacidadDe(OTORGA.identidad)).toBeUndefined();
    expect(await capacidadDe(RECIBE.identidad)).toEqual({ granted_by: OTORGA.identidad, origen: ORIGEN_PENDIENTE });

    // El actor del evento es sólo para el otorgamiento: no es un cajón.
    await expect(
      migrador.query(
        `INSERT INTO auth_event (event_type, vt_identity_id, actor_identity) VALUES ('LoginSucceeded', $1, $1)`,
        [OTORGA.identidad],
      ),
    ).rejects.toMatchObject({ code: "23514" });
  });

  /*
   * Lo que la 0087 NO toca: una fila reclamada ANTES de #346. Sigue siendo un
   * administrador de plataforma de pleno derecho, se puede corregir y se puede
   * retirar. Y el CHECK de la 0076 —un reclamo es propio— la sigue protegiendo:
   * ya no se alcanza con un INSERT, pero sí al reescribir quién la otorgó.
   */
  it("una fila reclamada antes de #346 sigue valiendo: se lee, se corrige y se retira; y sigue siendo propia", async () => {
    await plantarReclamoAnterior(migrador, OTORGA.identidad, new Date("2026-09-01T12:00:00.000Z"));
    expect(await disparadorSinReclamoEncendido(migrador), "plantarla dejó la barrera apagada").toBe(true);
    expect(await capacidadDe(OTORGA.identidad)).toEqual({ granted_by: OTORGA.identidad, origen: "reclamo" });
    // La lee el runtime, por el camino de cada petición: administra.
    expect(await isPlatformAdmin(OTORGA.identidad)).toBe(true);

    // Se le puede actualizar otra columna sin tocar el origen…
    await migrador.query(`UPDATE platform_admin SET granted_at = now() WHERE vt_identity_id = $1`, [
      OTORGA.identidad,
    ]);
    // …pero no pasarla a nombre de otro (0076), ni mudarla a otra identidad (0087).
    await expect(
      migrador.query(`UPDATE platform_admin SET granted_by = $2 WHERE vt_identity_id = $1`, [
        OTORGA.identidad,
        RECIBE.identidad,
      ]),
    ).rejects.toMatchObject({ code: "23514", constraint: "platform_admin_reclamo_es_propio" });
    await expect(
      migrador.query(
        `UPDATE platform_admin SET vt_identity_id = $2, granted_by = $2 WHERE vt_identity_id = $1`,
        [OTORGA.identidad, LIBRE.identidad],
      ),
    ).rejects.toMatchObject({ code: "23514", constraint: "platform_admin_sin_reclamo_nuevo" });
    expect(await capacidadDe(OTORGA.identidad)).toEqual({ granted_by: OTORGA.identidad, origen: "reclamo" });

    // Y se retira: revocar sigue siendo borrar su fila, con el rol migrador.
    const retirada = await migrador.query(`DELETE FROM platform_admin WHERE vt_identity_id = $1`, [OTORGA.identidad]);
    expect(retirada.rowCount).toBe(1);
    expect(await isPlatformAdmin(OTORGA.identidad)).toBe(false);
  });
});
