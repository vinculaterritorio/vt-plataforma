/**
 * PKCE, state y nonce — RFC 7636 y OIDC Core §3.1.2.
 *
 * Sin dependencias: `node:crypto` basta y el repo no incorpora librerías nuevas
 * para esto (L-046: no se declara lo que no está en el árbol).
 *
 * Reparto de responsabilidades:
 *  - `code_verifier` viaja a Auth0 en el canje, así que se guarda en claro y dura
 *    minutos.
 *  - `state` y `nonce` se guardan hasheados: se comparan, no se reenvían.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function base64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function sha256(valor: string): Buffer {
  return createHash("sha256").update(valor, "ascii").digest();
}

/** Hash hexadecimal, para lo que se almacena y luego se compara. */
export function hashHex(valor: string): string {
  return createHash("sha256").update(valor, "utf8").digest("hex");
}

/** 43–128 caracteres del alfabeto no reservado (RFC 7636 §4.1). */
export function crearCodeVerifier(): string {
  return base64url(randomBytes(48));
}

/** S256: el challenge es el SHA-256 del verifier, no el verifier. */
export function crearCodeChallenge(codeVerifier: string): string {
  return base64url(sha256(codeVerifier));
}

export function crearState(): string {
  return base64url(randomBytes(32));
}

export function crearNonce(): string {
  return base64url(randomBytes(32));
}

/** Identificador de sesión hexadecimal: la cookie vt_sid nunca lleva otra cosa. */
export function crearSid(): string {
  return randomBytes(32).toString("hex");
}

/** Comparación en tiempo constante; devuelve false si difieren en longitud. */
export function igualSeguro(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}
