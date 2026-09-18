/**
 * La transacción de login en la base, probada por los dos lados.
 *
 * Contra PostgreSQL de verdad: lo que se está afirmando —que consumir es atómico
 * y que una fila sólo se canjea UNA vez— es una propiedad del motor, y con un
 * doble en memoria no se estaría probando nada.
 */
import { describe, it, expect, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { getPool } from "@vt/auth";
import {
  guardarTransaccionLogin,
  consumirTransaccionLogin,
  type TransaccionDeLogin,
} from "./auth-transaction.repository";

const enDiezMinutos = () => Date.now() + 10 * 60 * 1000;
const transaccion = (extra: Partial<TransaccionDeLogin> = {}): TransaccionDeLogin => ({
  codeVerifier: "verificador-" + randomUUID(),
  nonceHash: "hash-del-nonce",
  connection: null,
  redirectTo: null,
  expiresAt: enDiezMinutos(),
  ...extra,
});

afterAll(async () => {
  // Lo sembrado aquí caduca solo, pero dejarlo ensucia la tabla para el resto.
  await getPool().query(`DELETE FROM auth_transaction WHERE nonce_hash = 'hash-del-nonce'`);
});

describe("auth_transaction · guardar y consumir", () => {
  it("lo guardado vuelve tal cual, con su destino y su conexión", async () => {
    const state = randomUUID();
    const t = transaccion({ connection: "google-oauth2", redirectTo: "/mi-trabajo" });
    await guardarTransaccionLogin(state, t);

    const leido = await consumirTransaccionLogin(state);
    expect(leido).not.toBeNull();
    expect(leido!.codeVerifier).toBe(t.codeVerifier);
    expect(leido!.connection).toBe("google-oauth2");
    expect(leido!.redirectTo).toBe("/mi-trabajo");
    // El vencimiento viaja en milisegundos, como el `Map` en vuelo, para que los
    // dos caminos se puedan comparar con el mismo `Date.now()`.
    expect(Math.abs(leido!.expiresAt - t.expiresAt)).toBeLessThan(1000);
  });

  it("UNA sola vez: el segundo intento no la encuentra", async () => {
    const state = randomUUID();
    await guardarTransaccionLogin(state, transaccion());
    expect(await consumirTransaccionLogin(state)).not.toBeNull();
    expect(await consumirTransaccionLogin(state)).toBeNull();
  });

  it("dos callbacks A LA VEZ: gana uno, el otro se queda sin nada", async () => {
    // Es el caso real —el reintento del navegador, el prefetch de un antivirus— y
    // es lo que hace que consumir tenga que ser una sola sentencia. Con un
    // «leer y luego marcar» los dos leerían la fila viva.
    const state = randomUUID();
    await guardarTransaccionLogin(state, transaccion());
    const [a, b] = await Promise.all([
      consumirTransaccionLogin(state),
      consumirTransaccionLogin(state),
    ]);
    expect([a, b].filter((x) => x !== null)).toHaveLength(1);
  });

  it("un state que nadie guardó no existe", async () => {
    expect(await consumirTransaccionLogin(randomUUID())).toBeNull();
  });

  it("lo VENCIDO se devuelve: quien decide es el callback", async () => {
    // Si el repositorio se tragara lo vencido, el callback caería a la cookie de
    // contingencia y le daría diez minutos nuevos a un state muerto.
    const state = randomUUID();
    await guardarTransaccionLogin(state, transaccion({ expiresAt: Date.now() - 5_000 }));
    const leido = await consumirTransaccionLogin(state);
    expect(leido).not.toBeNull();
    expect(leido!.expiresAt).toBeLessThan(Date.now());
  });

  it("el state NO se guarda en claro: la tabla sólo tiene su hash", async () => {
    const state = randomUUID();
    await guardarTransaccionLogin(state, transaccion());
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM auth_transaction WHERE state_hash = $1`,
      [state],
    );
    // Buscar por el state literal no encuentra nada: lo indexado es su hash.
    expect((rows[0] as { n: number }).n).toBe(0);
    expect(await consumirTransaccionLogin(state)).not.toBeNull();
  });
});
