/**
 * #275 — cuando la bitácora de ingreso no se puede escribir, el log lleva el
 * CÓDIGO del error y nada más.
 *
 * `registrarAuthEvent` y `registrarSesionIniciada` volcaban `error.message` a la
 * consola. El mensaje de un error de PostgreSQL puede traer valores de la fila o
 * de quien lo lanza (un trigger, un CHECK con su valor): es el mismo patrón que
 * filtró el correo en #253 (QA, H3) y que #267 cerró para las invitaciones con
 * `codigoDeError`. Aquí se cierra para las dos que quedaban (data/privacidad.md §2).
 *
 * El fallo se fuerza por el camino REAL: la función escribe contra PostgreSQL
 * como `vt_app_runtime` y un trigger de prueba —acotado a la fila de esta prueba
 * para no tocar a ninguna otra— rechaza el INSERT con un mensaje que lleva un
 * correo y SQLSTATE 23514. La aserción mira lo que llegó a `console.error`.
 *
 * Mutación de control: con el `(error as Error)?.message` de antes, las dos
 * pruebas caen en «el log lleva el correo».
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { Pool } from "pg";
import { closePool } from "@vt/auth";
import { registrarAuthEvent, registrarSesionIniciada, vaciarAuthEvents } from "./auth.events";
import { CARLA_VT_IDENTITY } from "../mocks/mock-corpus";

const CORREO = "persona.prueba275@correo.cl";
const MENSAJE = `prueba 275: rechazo para ${CORREO}`;
const MARCA = `prueba-275-${Date.now().toString(36)}`;
const CERROJO = 909275;

describe("#275: el log de la bitácora de ingreso no lleva el mensaje del error", () => {
  let migrador: Pool;

  const quitarTriggers = async () => {
    await migrador.query(`DROP TRIGGER IF EXISTS vt_prueba_275_rompe ON auth_event`);
    await migrador.query(`DROP TRIGGER IF EXISTS vt_prueba_275_rompe ON audit_event`);
    await migrador.query(`DROP FUNCTION IF EXISTS vt_prueba_275_rompe()`);
  };

  const romper = async (tabla: "auth_event" | "audit_event", cuando: string) => {
    await migrador.query(`
      CREATE OR REPLACE FUNCTION vt_prueba_275_rompe() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        -- El correo va en el mensaje A PROPÓSITO: sin él, «el log no lleva el
        -- correo» no podría fallar nunca.
        RAISE EXCEPTION '${MENSAJE}' USING ERRCODE = '23514';
      END $$`);
    await migrador.query(`
      CREATE TRIGGER vt_prueba_275_rompe BEFORE INSERT ON ${tabla}
      FOR EACH ROW WHEN (${cuando}) EXECUTE FUNCTION vt_prueba_275_rompe()`);
  };

  /** Todo lo que llegó a console.error, en una sola cadena. */
  const capturado = (espia: ReturnType<typeof vi.spyOn>) =>
    espia.mock.calls.map((c) => c.map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : String(a))).join(" ")).join("\n");

  beforeAll(async () => {
    migrador = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    await migrador.query("SELECT pg_advisory_lock($1)", [CERROJO]);
    await quitarTriggers();
  });

  afterAll(async () => {
    try {
      await quitarTriggers();
    } finally {
      vaciarAuthEvents();
      await migrador.query("SELECT pg_advisory_unlock($1)", [CERROJO]);
      await migrador.end();
      await closePool();
    }
  });

  it("registrarAuthEvent: el log lleva el SQLSTATE, no el correo ni el mensaje", async () => {
    await romper("auth_event", `NEW.correlation_id = '${MARCA}'`);
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await expect(
        registrarAuthEvent({ eventType: "LoginFailed", outcomeCode: "VT_PRUEBA", correlationId: MARCA }),
      ).resolves.toBeUndefined();
      const log = capturado(consola);
      expect(consola, "el INSERT no falló: la prueba no ejerció el catch").toHaveBeenCalled();
      expect(log, "el log lleva el correo").not.toContain(CORREO);
      expect(log, "el log lleva el mensaje del error").not.toContain("prueba 275");
      expect(log, "el log no lleva el código").toContain("23514");
    } finally {
      consola.mockRestore();
      await quitarTriggers();
    }
  });

  it("registrarSesionIniciada: el log lleva el SQLSTATE, no el correo ni el mensaje", async () => {
    // Carla tiene membresía activa en el corpus: sin ella la función sale en
    // silencio antes del INSERT y la prueba no mediría nada (lo guarda el
    // `toHaveBeenCalled` de abajo).
    await romper(
      "audit_event",
      `NEW.event_type = 'SessionStarted' AND NEW.actor_identity = '${CARLA_VT_IDENTITY}'::uuid`,
    );
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await expect(registrarSesionIniciada(CARLA_VT_IDENTITY)).resolves.toBeUndefined();
      const log = capturado(consola);
      expect(consola, "el INSERT no falló: la prueba no ejerció el catch").toHaveBeenCalled();
      expect(log, "el log lleva el correo").not.toContain(CORREO);
      expect(log, "el log lleva el mensaje del error").not.toContain("prueba 275");
      expect(log, "el log no lleva el código").toContain("23514");
    } finally {
      consola.mockRestore();
      await quitarTriggers();
    }
  });
});
