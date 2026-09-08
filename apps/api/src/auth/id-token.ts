/**
 * Verificación del ID Token de Auth0 — OIDC Core §3.1.3.7.
 *
 * El token se verifica entero antes de mirar una sola claim. Un ID token no
 * verificado es texto que envía cualquiera: si se leyera `email` antes de validar
 * la firma, bastaría fabricar un JWT con el correo de otra persona para heredar su
 * identidad canónica por la regla de vinculación de ADR-045.
 *
 * Sin librería de JWT: `crypto.createPublicKey({ format: 'jwk' })` importa la clave
 * del JWKS y `crypto.verify` comprueba RS256.
 */
import { createPublicKey, verify as verificarFirma, type KeyObject } from "node:crypto";

export interface IdTokenClaims {
  iss: string;
  aud: string | string[];
  sub: string;
  exp: number;
  iat: number;
  nonce?: string;
  azp?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  [claim: string]: unknown;
}

export class IdTokenInvalido extends Error {
  constructor(public readonly motivo: string) {
    super(`ID token inválido: ${motivo}`);
    this.name = "IdTokenInvalido";
  }
}

export interface Jwk {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

/** Devuelve las claves públicas del emisor. Se inyecta para poder probar la
 *  verificación con un par de claves local, sin salir a la red. */
export type ProveedorDeClaves = (kid: string) => Promise<Jwk | null>;

const ALGORITMOS_ACEPTADOS = ["RS256"];
const TOLERANCIA_RELOJ_SEGUNDOS = 60;

function decodificarSegmento(segmento: string): any {
  const json = Buffer.from(segmento.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  return JSON.parse(json);
}

export interface OpcionesVerificacion {
  issuer: string;
  audience: string;
  nonceEsperado?: string;
  /** Sólo para pruebas deterministas. */
  ahora?: number;
}

export async function verificarIdToken(
  idToken: string,
  claves: ProveedorDeClaves,
  opciones: OpcionesVerificacion,
): Promise<IdTokenClaims> {
  const partes = idToken.split(".");
  const [segmentoCabecera, segmentoPayload, segmentoFirma] = partes;
  if (partes.length !== 3 || !segmentoCabecera || !segmentoPayload || segmentoFirma === undefined) {
    throw new IdTokenInvalido("no tiene tres segmentos");
  }

  let cabecera: { alg?: string; kid?: string };
  let claims: IdTokenClaims;
  try {
    cabecera = decodificarSegmento(segmentoCabecera);
    claims = decodificarSegmento(segmentoPayload);
  } catch {
    throw new IdTokenInvalido("cabecera o payload no son JSON");
  }

  // 'alg: none' y HS256 firmado con el client_secret quedan fuera por lista blanca.
  if (!cabecera.alg || !ALGORITMOS_ACEPTADOS.includes(cabecera.alg)) {
    throw new IdTokenInvalido(`algoritmo no aceptado: ${cabecera.alg ?? "ausente"}`);
  }
  if (!cabecera.kid) throw new IdTokenInvalido("sin kid");

  const jwk = await claves(cabecera.kid);
  if (!jwk) throw new IdTokenInvalido("kid desconocido en el JWKS del emisor");

  let clave: KeyObject;
  try {
    clave = createPublicKey({ key: jwk as any, format: "jwk" });
  } catch {
    throw new IdTokenInvalido("la clave del JWKS no es utilizable");
  }

  const firmado = Buffer.from(`${segmentoCabecera}.${segmentoPayload}`, "ascii");
  const firma = Buffer.from(segmentoFirma.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (!verificarFirma("RSA-SHA256", firmado, clave, firma)) {
    throw new IdTokenInvalido("firma que no corresponde");
  }

  // ---- claims, ya sobre un token con firma válida
  if (claims.iss !== opciones.issuer) throw new IdTokenInvalido("emisor distinto del esperado");

  const audiencias = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiencias.includes(opciones.audience)) {
    throw new IdTokenInvalido("audiencia distinta del client_id");
  }
  // Con varias audiencias, OIDC exige azp y que sea nuestro cliente.
  if (audiencias.length > 1 && claims.azp !== opciones.audience) {
    throw new IdTokenInvalido("azp ausente o distinto con audiencia múltiple");
  }

  const ahora = opciones.ahora ?? Math.floor(Date.now() / 1000);
  if (typeof claims.exp !== "number" || claims.exp + TOLERANCIA_RELOJ_SEGUNDOS < ahora) {
    throw new IdTokenInvalido("expirado");
  }
  if (typeof claims.iat !== "number" || claims.iat - TOLERANCIA_RELOJ_SEGUNDOS > ahora) {
    throw new IdTokenInvalido("emitido en el futuro");
  }

  // El nonce es lo que ata este token a esta ventana del navegador.
  if (opciones.nonceEsperado !== undefined && claims.nonce !== opciones.nonceEsperado) {
    throw new IdTokenInvalido("nonce que no corresponde a la transacción");
  }

  if (typeof claims.sub !== "string" || claims.sub.length === 0) {
    throw new IdTokenInvalido("sin sub");
  }

  return claims;
}

/**
 * JWKS del emisor con caché por kid. Auth0 rota claves, así que un kid desconocido
 * fuerza una relectura, con un mínimo entre relecturas para que un kid inventado no
 * sirva para golpear al emisor.
 */
export function crearProveedorJwksRemoto(issuer: string, ttlMs = 10 * 60 * 1000): ProveedorDeClaves {
  let cache: Map<string, Jwk> | null = null;
  let expiraEn = 0;
  let ultimaLectura = 0;

  async function leer(): Promise<Map<string, Jwk>> {
    const url = `${issuer.replace(/\/+$/, "")}/.well-known/jwks.json`;
    const respuesta = await fetch(url, { headers: { accept: "application/json" } });
    if (!respuesta.ok) throw new IdTokenInvalido(`el JWKS del emisor respondió ${respuesta.status}`);
    const cuerpo = (await respuesta.json()) as { keys?: Jwk[] };
    const mapa = new Map<string, Jwk>();
    for (const k of cuerpo.keys ?? []) if (k.kid) mapa.set(k.kid, k);
    cache = mapa;
    expiraEn = Date.now() + ttlMs;
    ultimaLectura = Date.now();
    return mapa;
  }

  return async (kid: string) => {
    if (!cache || Date.now() > expiraEn) await leer();
    let jwk = cache!.get(kid) ?? null;
    if (!jwk && Date.now() - ultimaLectura > 60_000) {
      await leer();
      jwk = cache!.get(kid) ?? null;
    }
    return jwk;
  };
}
