/**
 * La bitácora de autenticación sobrevive al proceso.
 *
 * `auth_event` existe desde la migración 0004, con su CHECK de siete tipos, su
 * índice por identidad y `INSERT, SELECT` concedidos a `vt_app_runtime`. Y tenía
 * **cero filas**. `registrarAuthEvent` empujaba a un array del módulo y nada
 * más, así que cada reinicio se llevaba por delante quién entró, quién falló al
 * entrar y quién cambió de contexto. Estaba en el documento de estado como punto
 * 4 —deuda T-06/B-09— desde el 31-08.
 *
 * Lo que se prueba es lo único que importa de una bitácora: que el hecho quede
 * cuando el proceso ya no esté. Por eso el aserto va contra una SELECT, no
 * contra `leerAuthEvents()`, que es justamente lo que ya funcionaba.
 *
 * Y se prueba el lado que debe fallar, que aquí es el caro: un fallo al escribir
 * la bitácora **no puede tumbar el login**. Un registro de auditoría que rompe
 * la operación que audita se acaba quitando, y entonces no hay ni operación ni
 * auditoría.
 *
 * Privacidad (data/privacidad.md §2, L-049): la tabla no tiene columnas para
 * correo, sub, token, IP ni user-agent. No es una promesa del código: es que no
 * hay dónde ponerlos. El tercer test lo comprueba contra el catálogo.
 */
import { describe, it, expect, afterAll } from "vitest";
import { registrarAuthEvent, leerAuthEvents, vaciarAuthEvents } from "./auth.events";
import { obtenerPool } from "../db/pool";
import { CARLA_VT_IDENTITY } from "../mocks/mock-corpus";

/** Marca única por corrida: la tabla es append-only y acumula. */
const MARCA = `prueba-${Date.now().toString(36)}`;

afterAll(() => {
  vaciarAuthEvents();
});

async function filasCon(correlationId: string) {
  const pool = obtenerPool();
  if (!pool) throw new Error("sin DATABASE_URL no hay nada que medir");
  const { rows } = await pool.query(
    `SELECT event_type, vt_identity_id, connection, outcome_code
       FROM auth_event WHERE correlation_id = $1`,
    [correlationId],
  );
  return rows as Array<Record<string, unknown>>;
}

describe("bitácora de autenticación · el hecho queda cuando el proceso ya no está", () => {
  it("un evento registrado aparece en auth_event", async () => {
    const correlationId = `${MARCA}-ok`;

    await registrarAuthEvent({
      eventType: "LoginSucceeded",
      vtIdentityId: CARLA_VT_IDENTITY,
      connection: "google-oauth2",
      correlationId,
    });

    const filas = await filasCon(correlationId);
    expect(filas.length, "el evento no llegó a la tabla").toBe(1);
    expect(filas[0]!.event_type).toBe("LoginSucceeded");
    expect(filas[0]!.vt_identity_id).toBe(CARLA_VT_IDENTITY);
    expect(filas[0]!.connection).toBe("google-oauth2");
  });

  it("si la escritura falla, el login sigue y el evento no se pierde de la memoria", async () => {
    const correlationId = `${MARCA}-fk`;
    vaciarAuthEvents();

    // Una identidad que no existe: la clave foránea lo rechaza. Es el caso real
    // de un LoginFailed con un identificador que no llegó a provisionarse.
    await expect(
      registrarAuthEvent({
        eventType: "LoginFailed",
        vtIdentityId: "00000000-0000-4000-8000-00000000dead",
        outcomeCode: "VT_PRUEBA",
        correlationId,
      }),
      "un fallo de la bitácora tumbó la operación que audita",
    ).resolves.toBeUndefined();

    expect(await filasCon(correlationId), "la fila entró y no debía").toEqual([]);
    expect(
      leerAuthEvents().some((e) => e.correlationId === correlationId),
      "se perdió también de la memoria: no queda rastro en ningún sitio",
    ).toBe(true);
  });

  it("la tabla no tiene dónde guardar un dato personal", async () => {
    const pool = obtenerPool();
    const { rows } = await pool!.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'auth_event' ORDER BY column_name`,
    );
    const columnas = rows.map((r) => r.column_name);

    // `actor_identity` entró con la 0076 (#295): quién otorgó la capacidad de
    // plataforma. Es una llave a `vt_identity`, no un dato libre: sigue sin
    // haber dónde escribir un correo, un nombre o un mensaje.
    expect(columnas.sort()).toEqual(
      [
        "actor_identity",
        "connection",
        "correlation_id",
        "event_type",
        "id",
        "occurred_at",
        "outcome_code",
        "vt_identity_id",
      ].sort(),
    );
  });
});
