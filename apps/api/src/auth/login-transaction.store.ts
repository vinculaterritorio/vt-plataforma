/**
 * Transacción de login — state, PKCE y nonce entre /auth/login y /auth/callback.
 * Tabla `auth_transaction` del DDL 0004.
 *
 * Un solo uso: consumir la transacción la borra. Sin esto, un callback capturado
 * de la barra de direcciones o del historial podría reproducirse.
 */
import { hashHex } from "./pkce";

export interface TransaccionLogin {
  codeVerifier: string;
  nonce: string;
  connection: string | null;
  redirectTo: string | null;
  expiresAt: Date;
}

export interface LoginTransactionStore {
  guardar(state: string, transaccion: TransaccionLogin): Promise<void>;
  /** Devuelve la transacción y la invalida. null si no existe o caducó. */
  consumir(state: string): Promise<TransaccionLogin | null>;
}

export class InMemoryLoginTransactionStore implements LoginTransactionStore {
  private readonly filas = new Map<string, TransaccionLogin & { nonceHash: string }>();

  async guardar(state: string, transaccion: TransaccionLogin): Promise<void> {
    this.purgar();
    this.filas.set(hashHex(state), { ...transaccion, nonceHash: hashHex(transaccion.nonce) });
  }

  async consumir(state: string): Promise<TransaccionLogin | null> {
    const clave = hashHex(state);
    const fila = this.filas.get(clave);
    this.filas.delete(clave);
    if (!fila || fila.expiresAt <= new Date()) return null;
    return fila;
  }

  private purgar(): void {
    const ahora = new Date();
    for (const [clave, fila] of this.filas) if (fila.expiresAt <= ahora) this.filas.delete(clave);
  }

  vaciar(): void {
    this.filas.clear();
  }
}

export const loginTransactionStore = new InMemoryLoginTransactionStore();
