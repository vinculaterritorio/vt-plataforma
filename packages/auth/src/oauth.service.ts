/**
 * OAuthService — OAuth2 + PKCE + OIDC discovery (R-4/CB-4).
 * RFC 7636 PKCE. El id_token SIEMPRE se verifica — también contra el mock
 * local, que firma RS256 y publica su JWKS: el flujo dev ejercita EXACTAMENTE
 * el camino de producción (discovery → jwks → verify iss/aud/exp/firma).
 * El camino decode-sin-verificar (skipValidation) MURIÓ: no existe en runtime.
 */
import { createHash, createPublicKey, randomBytes, type JsonWebKey } from "crypto";
import * as jwt from "jsonwebtoken";
import fetch from "node-fetch";
import {
  conReintentosIdempotente,
  conReintentosSoloSinRespuesta,
} from "./reintentos";

export interface PKCEPair {
  codeVerifier: string;
  codeChallenge: string;
}

export interface TokenResponse {
  access_token: string;
  id_token: string;
  token_type: string;
  expires_in: number;
}

export interface DecodedIdToken {
  sub: string;
  email: string;
  name?: string;
  emailVerified?: boolean;
  aud: string;
  iss: string;
  iat: number;
  exp: number;
}

export interface OidcDiscovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
}

interface Jwk {
  kty: string;
  kid?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

export function isLocalMockIssuer(domain: string): boolean {
  try {
    const host = new URL(domain.includes("://") ? domain : `http://${domain}`).hostname;
    return host === "localhost" || host === "127.0.0.1";
  } catch {
    return domain.includes("localhost") || domain.includes("127.0.0.1");
  }
}

export class OAuthService {
  private discovery: OidcDiscovery | null = null;
  /** Cache JWKS: kid → PEM. Se refresca UNA vez ante kid desconocido (rotación de claves). */
  private jwksPemByKid: Map<string, string> | null = null;

  constructor(
    private oidcDomain: string,
    private clientId: string,
    private clientSecret: string,
    private redirectUri: string,
  ) {}

  /**
   * redirect_uri EN VIVO:
   * 1) OIDC_REDIRECT_URI explícito
   * 2) APP_BASE_URL + callback canónico
   * 3) valor horneado en la factory
   *
   * Esto evita depender de defaults del puerto API cuando el callback real
   * cuelga del host web (cookie HttpOnly same-origin).
   */
  private currentRedirectUri(): string {
    const explicit = process.env.OIDC_REDIRECT_URI?.trim();
    if (explicit) return explicit;

    const appBase = process.env.APP_BASE_URL?.trim();
    if (appBase) {
      const base = appBase.replace(/\/+$/, "");
      return `${base}/api/v1/auth/callback`;
    }

    return this.redirectUri;
  }

  generatePKCE(): PKCEPair {
    const codeVerifier = this.base64urlEncode(randomBytes(96));
    const hash = createHash("sha256").update(codeVerifier).digest();
    return { codeVerifier, codeChallenge: this.base64urlEncode(hash) };
  }

  validatePKCE(codeVerifier: string, codeChallenge: string): boolean {
    const hash = createHash("sha256").update(codeVerifier).digest();
    return this.base64urlEncode(hash) === codeChallenge;
  }

  async getDiscovery(): Promise<OidcDiscovery> {
    if (this.discovery) return this.discovery;
    const base = this.oidcDomain.replace(/\/$/, "");
    // GET idempotente: se reintenta si no hubo respuesta y también si el
    // proveedor contestó 5xx o 429. Ver `reintentos.ts`.
    const response = await conReintentosIdempotente("descubrimiento OIDC", () =>
      fetch(`${base}/.well-known/openid-configuration`),
    );
    if (!response.ok) {
      throw new Error(`OIDC discovery failed: ${response.status}`);
    }
    const doc = (await response.json()) as OidcDiscovery;
    if (!doc.authorization_endpoint || !doc.token_endpoint || !doc.jwks_uri || !doc.issuer) {
      throw new Error("OIDC discovery incompleto");
    }
    this.discovery = doc;
    return doc;
  }

  async buildAuthorizeUrl(params: {
    state: string;
    codeChallenge: string;
    loginHint?: string;
    /**
     * Ata el id_token a ESTA petición. El proveedor lo devuelve dentro del token
     * y el callback comprueba que es el mismo: sin él, un id_token conseguido en
     * otra parte se puede presentar aquí y no hay nada que lo distinga del
     * nuestro. OIDC lo exige en implícito y lo recomienda en código.
     */
    nonce?: string;
  }): Promise<string> {
    const d = await this.getDiscovery();
    const authUrl = new URL(d.authorization_endpoint);
    authUrl.searchParams.set("client_id", this.clientId);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("scope", "openid email profile");
    authUrl.searchParams.set("redirect_uri", this.currentRedirectUri());
    authUrl.searchParams.set("code_challenge", params.codeChallenge);
    authUrl.searchParams.set("code_challenge_method", "S256");
    authUrl.searchParams.set("state", params.state);
    if (params.nonce) {
      authUrl.searchParams.set("nonce", params.nonce);
    }
    if (params.loginHint) {
      authUrl.searchParams.set("login_hint", params.loginHint);
    }
    if (!isLocalMockIssuer(this.oidcDomain)) {
      authUrl.searchParams.set("prompt", "select_account");
    }
    return authUrl.toString();
  }

  async exchangeCodeForToken(code: string, codeVerifier: string): Promise<TokenResponse> {
    const d = await this.getDiscovery();
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: this.clientId,
      client_secret: this.clientSecret,
      code,
      code_verifier: codeVerifier,
      redirect_uri: this.currentRedirectUri(),
    });
    /*
     * El canje CONSUME el código de autorización, que vale una sola vez, así
     * que sólo se repite cuando NO HUBO RESPUESTA --red caída, DNS, conexión
     * cortada--. Si el proveedor contestó algo, su respuesta se devuelve tal
     * cual: repetir quemaría el código y taparía el error real con un
     * `invalid_grant` que no dice nada.
     */
    const response = await conReintentosSoloSinRespuesta("canje del código OIDC", () =>
      fetch(d.token_endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      }),
    );
    if (!response.ok) {
      throw new Error(`Token endpoint error: ${response.status}`);
    }
    return (await response.json()) as TokenResponse;
  }

  /**
   * Verificación REAL del id_token — mismo camino en dev (mock RS256) y prod:
   * 1. Discovery del provider (issuer, jwks_uri).
   * 2. JWKS → clave pública del `kid` del header (jwk → PEM con crypto nativo,
   *    Node 17+; sin dependencia extra).
   * 3. jwt.verify RS256: firma + exp; iss = issuer del discovery; aud = client_id.
   * Cualquier fallo lanza — el caller responde 401 sin filtrar el detalle.
   */
  async verifyIdToken(
    idToken: string,
    opciones?: {
      /**
       * El HASH del nonce que se mandó en /authorize. Si se pasa, el token tiene
       * que traer un nonce que hashee a lo mismo: no basta con que el token sea
       * válido y del emisor correcto, tiene que ser el de ESTA petición.
       *
       * Se compara por hash y no en claro porque el nonce se guarda hasheado —en
       * `auth_transaction.nonce_hash` y en la cookie de contingencia—, igual que
       * el `state` y que el identificador de sesión. Lo que está en reposo no
       * sirve para fabricar una petición.
       */
      nonceHashEsperado?: string;
    },
  ): Promise<DecodedIdToken> {
    const d = await this.getDiscovery();

    const complete = jwt.decode(idToken, { complete: true });
    if (!complete || typeof complete === "string") {
      throw new Error("id_token malformado");
    }
    const { alg, kid } = complete.header;
    if (alg !== "RS256") {
      throw new Error(`id_token alg no admitido: ${alg}`);
    }

    const pem = await this.getJwksPem(d.jwks_uri, kid);
    const payload = jwt.verify(idToken, pem, {
      algorithms: ["RS256"],
      issuer: d.issuer,
      audience: this.clientId,
    }) as jwt.JwtPayload;

    const sub = String(payload.sub ?? "");
    if (!sub) throw new Error("id_token sin sub");
    if (opciones?.nonceHashEsperado !== undefined) {
      const traido = typeof payload.nonce === "string" ? payload.nonce : "";
      const hashTraido = createHash("sha256").update(traido).digest("hex");
      if (!traido || hashTraido !== opciones.nonceHashEsperado) {
        throw new Error("id_token con un nonce que no corresponde a la petición");
      }
    }
    const decoded: DecodedIdToken = {
      sub,
      email: String(payload.email ?? ""),
      aud: Array.isArray(payload.aud) ? String(payload.aud[0]) : String(payload.aud ?? ""),
      iss: String(payload.iss ?? d.issuer),
      iat: Number(payload.iat ?? 0),
      exp: Number(payload.exp ?? 0),
      emailVerified: payload.email_verified === true,
    };
    if (payload.name) decoded.name = String(payload.name);
    return decoded;
  }

  /** PEM de la clave `kid` del JWKS; ante kid desconocido refresca una vez. */
  private async getJwksPem(jwksUri: string, kid: string | undefined): Promise<string> {
    if (!this.jwksPemByKid || (kid && !this.jwksPemByKid.has(kid))) {
      this.jwksPemByKid = await this.fetchJwks(jwksUri);
    }
    const pem = kid ? this.jwksPemByKid.get(kid) : [...this.jwksPemByKid.values()][0];
    if (!pem) {
      throw new Error("JWKS sin clave para el kid del id_token");
    }
    return pem;
  }

  private async fetchJwks(jwksUri: string): Promise<Map<string, string>> {
    // GET idempotente, y el más caro de perder: sin las claves públicas no se
    // puede verificar ningún id_token, así que un fallo aquí no degrada a una
    // persona, las deja fuera a todas hasta que el proveedor vuelva.
    const response = await conReintentosIdempotente("JWKS del proveedor", () => fetch(jwksUri));
    if (!response.ok) {
      throw new Error(`JWKS fetch failed: ${response.status}`);
    }
    const { keys } = (await response.json()) as { keys?: Jwk[] };
    const byKid = new Map<string, string>();
    for (const jwk of keys ?? []) {
      if (jwk.kty !== "RSA") continue;
      const pem = createPublicKey({ key: jwk as unknown as JsonWebKey, format: "jwk" })
        .export({ type: "spki", format: "pem" })
        .toString();
      byKid.set(jwk.kid ?? "", pem);
    }
    if (byKid.size === 0) {
      throw new Error("JWKS sin claves RSA utilizables");
    }
    return byKid;
  }

  private base64urlEncode(buffer: Buffer): string {
    return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
  }
}
