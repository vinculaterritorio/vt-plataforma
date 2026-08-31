/**
 * OAuthService — gestiona flujo OAuth2 + PKCE
 * RFC 6234: PKCE (Proof Key for Code Exchange)
 * Responsabilidades:
 * - Generar code_challenge / code_verifier
 * - Validar PKCE
 * - Intercambiar authorization_code por token
 * - Decodificar id_token JWT
 */

import { createHash, randomBytes } from "crypto";
import * as jwt from "jsonwebtoken";
import fetch from "node-fetch";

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
  aud: string;
  iss: string;
  iat: number;
  exp: number;
}

export class OAuthService {
  constructor(
    private oidcDomain: string,
    private clientId: string,
    private clientSecret: string,
    private redirectUri: string
  ) {}

  /**
   * Genera par PKCE: code_verifier (128 chars) y code_challenge (SHA256 base64url).
   * RFC 7636 §4.1
   */
  generatePKCE(): PKCEPair {
    const codeVerifier = this.base64urlEncode(randomBytes(96)); // 128 chars

    const hash = createHash("sha256").update(codeVerifier).digest();
    const codeChallenge = this.base64urlEncode(hash);

    return { codeVerifier, codeChallenge };
  }

  /**
   * Valida que code_verifier corresponde a code_challenge.
   * RFC 7636 §4.6
   */
  validatePKCE(codeVerifier: string, codeChallenge: string): boolean {
    const hash = createHash("sha256").update(codeVerifier).digest();
    const derivedChallenge = this.base64urlEncode(hash);

    return derivedChallenge === codeChallenge;
  }

  /**
   * Intercambia authorization_code por token.
   * POST a OIDC_DOMAIN/token con client_id, client_secret, code, code_verifier.
   */
  async exchangeCodeForToken(
    code: string,
    codeVerifier: string
  ): Promise<TokenResponse> {
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: this.clientId,
      client_secret: this.clientSecret,
      code,
      code_verifier: codeVerifier,
      redirect_uri: this.redirectUri,
    });

    const response = await fetch(`${this.oidcDomain}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    if (!response.ok) {
      throw new Error(`Token endpoint error: ${response.status} ${response.statusText}`);
    }

    return (await response.json()) as TokenResponse;
  }

  /**
   * Decodifica y valida id_token JWT.
   * En desarrollo (mock), no valida firma.
   * En producción: usar publicKeys del OIDC provider.
   */
  decodeIdToken(idToken: string, skipValidation: boolean = false): DecodedIdToken {
    if (skipValidation) {
      // Desarrollo: decodificación sin validación de firma
      const decoded = jwt.decode(idToken) as DecodedIdToken | null;
      if (!decoded) {
        throw new Error("Invalid id_token structure");
      }
      return decoded;
    }

    // Producción: validaría contra JWKS del provider
    throw new Error("Signature validation not implemented; use skipValidation=true for mock OIDC");
  }

  private base64urlEncode(buffer: Buffer): string {
    return buffer
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=/g, "");
  }
}
