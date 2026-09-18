/**
 * La transacción de login, en la BASE DE DATOS — tabla `auth_transaction` (0004).
 *
 * ─────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * El ingreso guardaba el `state` y el `codeVerifier` en un `Map` del proceso, con
 * una cookie de contingencia por si el proceso se reiniciaba. Eso basta en una
 * máquina. Con DOS instancias detrás de un balanceador, el callback puede caer en
 * la que no atendió el login, y entonces sólo queda la cookie: si el navegador la
 * bloquea o la pierde, el ingreso falla sin motivo visible. Es el bloqueo P-25.
 *
 * La tabla estaba DISEÑADA desde el DDL 0004 —con `state_hash`, `nonce_hash` y
 * `consumed_at`— y no la escribía nadie: construida y desconectada, el mismo
 * patrón que tuvo el tema oscuro. Esto la conecta.
 *
 * ────────────────────────────────────────────────────────── LAS DECISIONES
 *
 * **El `state` no se guarda: se guarda su hash.** Quien lea la tabla no puede
 * reconstruir un enlace de callback válido. Igual que la cookie de sesión.
 *
 * **Consumir es atómico.** `UPDATE ... WHERE consumed_at IS NULL RETURNING` deja
 * que el motor decida quién gana: dos callbacks a la vez —el reintento del
 * navegador, el prefetch de un antivirus— no pueden canjear el mismo código dos
 * veces, y no hay ventana entre leer y marcar.
 *
 * **Lo caducado SE DEVUELVE.** Quien decide qué hacer con una transacción vencida
 * es el callback, que distingue «no existe» (cae a la cookie) de «venció»
 * (rechaza y limpia). Si este repositorio se tragara lo vencido, el callback
 * caería a la cookie y le daría vida nueva a un `state` muerto.
 *
 * `auth_transaction` NO lleva RLS —medido: `relrowsecurity = false`— y es
 * correcto: esto ocurre ANTES de que haya sesión o contexto, así que no hay
 * inquilino al que atribuirlo. Por eso se consulta con el pool directo.
 */
import { getPool } from "@vt/auth";
import { createHash } from "node:crypto";

/** El hash con el que se indexa el state. Nunca se guarda el state en claro. */
const hash = (valor: string): string => createHash("sha256").update(valor).digest("hex");

export interface TransaccionDeLogin {
  codeVerifier: string;
  nonceHash: string;
  connection: string | null;
  redirectTo: string | null;
  /** Epoch en milisegundos, como el `Map` en vuelo: los dos caminos se comparan. */
  expiresAt: number;
}

/**
 * Cuánto se conserva una transacción ya vencida antes de borrarla.
 *
 * No se borra al vencer: mientras la fila existe, el callback puede decir «este
 * enlace caducó»; en cuanto desaparece, sólo puede decir «no lo conozco». Son
 * dos mensajes distintos para la persona y conviene poder dar el primero.
 */
const GRACIA_MS = 60 * 60 * 1000;

/** Guarda la transacción y aprovecha para barrer lo que ya no sirve a nadie. */
export async function guardarTransaccionLogin(
  state: string,
  t: TransaccionDeLogin,
): Promise<void> {
  const pool = getPool();
  await pool.query(
    `INSERT INTO auth_transaction
       (state_hash, code_verifier, nonce_hash, connection, redirect_to, expires_at)
     VALUES ($1, $2, $3, $4, $5, to_timestamp($6 / 1000.0))
     ON CONFLICT (state_hash) DO NOTHING`,
    [hash(state), t.codeVerifier, t.nonceHash, t.connection, t.redirectTo, t.expiresAt],
  );
  // Barrido oportunista: sin esto la tabla crece con cada ingreso abandonado, que
  // es el mismo defecto que tenía el `Map` en memoria, sólo que en disco.
  await pool.query(
    `DELETE FROM auth_transaction WHERE expires_at < now() - ($1 || ' milliseconds')::interval`,
    [String(GRACIA_MS)],
  );
}

/**
 * Devuelve la transacción y la marca consumida, en una sola sentencia. `null` si
 * no existe o si ya la consumieron. Lo VENCIDO sí se devuelve: ver la cabecera.
 */
export async function consumirTransaccionLogin(
  state: string,
): Promise<TransaccionDeLogin | null> {
  const { rows } = await getPool().query(
    `UPDATE auth_transaction
        SET consumed_at = now()
      WHERE state_hash = $1 AND consumed_at IS NULL
      RETURNING code_verifier, nonce_hash, connection, redirect_to,
                (extract(epoch from expires_at) * 1000)::bigint AS expires_ms`,
    [hash(state)],
  );
  const fila = rows[0] as
    | {
        code_verifier: string;
        nonce_hash: string;
        connection: string | null;
        redirect_to: string | null;
        expires_ms: string | number;
      }
    | undefined;
  if (!fila) return null;
  return {
    codeVerifier: fila.code_verifier,
    nonceHash: fila.nonce_hash,
    connection: fila.connection,
    redirectTo: fila.redirect_to,
    expiresAt: Number(fila.expires_ms),
  };
}
