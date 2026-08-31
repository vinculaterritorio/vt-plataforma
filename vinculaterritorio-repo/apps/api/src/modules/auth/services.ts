// Servicios de autenticación y sesión (inline para evitar problemas de importación)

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

  generatePKCE(): PKCEPair {
    const codeVerifier = this.base64urlEncode(randomBytes(96));
    const codeChallenge = this.base64urlEncode(
      createHash("sha256").update(codeVerifier).digest()
    );
    return { codeVerifier, codeChallenge };
  }

  async exchangeCodeForToken(
    code: string,
    codeVerifier: string
  ): Promise<TokenResponse> {
    const response = await fetch(`${this.oidcDomain}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: this.clientId,
        client_secret: this.clientSecret,
        code,
        redirect_uri: this.redirectUri,
        code_verifier: codeVerifier,
      }).toString(),
    });

    if (!response.ok) {
      throw new Error(`Token exchange failed: ${response.statusText}`);
    }

    return (await response.json()) as TokenResponse;
  }

  decodeIdToken(idToken: string, skipVerify = false): DecodedIdToken {
    return jwt.decode(idToken, { complete: false }) as DecodedIdToken;
  }

  private base64urlEncode(data: Buffer): string {
    return data.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
  }
}

export interface VTSession {
  identityId: string;
  email: string;
  displayName: string;
  organizationId?: string;
  role?: string;
  expiresAt: number;
}

export class SessionService {
  private sessions = new Map<string, VTSession>();

  createSession(
    identityId: string,
    email: string,
    displayName: string,
    expiresInSeconds = 3600
  ): string {
    const sessionId = randomBytes(16).toString("hex");
    const session: VTSession = {
      identityId,
      email,
      displayName,
      organizationId: "org-default",
      role: "member",
      expiresAt: Date.now() + expiresInSeconds * 1000,
    };
    this.sessions.set(sessionId, session);
    return sessionId;
  }

  getSession(sessionId: string): VTSession | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;
    if (session.expiresAt < Date.now()) {
      this.sessions.delete(sessionId);
      return undefined;
    }
    return session;
  }

  destroySession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }
}
