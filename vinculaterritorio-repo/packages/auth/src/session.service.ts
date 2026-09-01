/**
 * SessionService — gestiona sesión BFF vt_sid
 * Almacenamiento: en-memoria para VS-01 (dev).
 * En producción: usar Redis o BD.
 *
 * vt_sid es un UUID aleatorio que mapea a sesión server-side.
 * Cookie: Secure (HTTPS en prod), HttpOnly, SameSite=Lax (ADR-026).
 *
 * Responsabilidades:
 * - Crear sesión con id_token claims
 * - Validar y recuperar sesión por vt_sid
 * - Limpiar sesión (logout)
 */

import { createHash, randomUUID } from "crypto";

export interface VTSession {
  identityId: string;
  email: string;
  displayName: string;
  organizationId?: string | undefined; // Contextual, no canónico
  membershipId?: string | undefined;
  role?: string | undefined;
  createdAt: number;
  expiresAt: number;
}

export class SessionService {
  private sessions = new Map<string, VTSession>();

  /**
   * Crea sesión nueva a partir de id_token.
   * Retorna el vt_sid (cookie value).
   */
  createSession(
    identityId: string,
    email: string,
    displayName: string,
    ttlSeconds: number = 3600
  ): string {
    const vt_sid = randomUUID();
    const now = Date.now();

    const session: VTSession = {
      identityId,
      email,
      displayName,
      createdAt: now,
      expiresAt: now + ttlSeconds * 1000,
    };

    this.sessions.set(vt_sid, session);

    return vt_sid;
  }

  /**
   * Recupera sesión o undefined si no existe/expirada.
   */
  getSession(vt_sid: string): VTSession | undefined {
    const session = this.sessions.get(vt_sid);

    if (!session) {
      return undefined;
    }

    // Verifica expiración
    if (session.expiresAt < Date.now()) {
      this.sessions.delete(vt_sid);
      return undefined;
    }

    return session;
  }

  /**
   * Agrega contexto a sesión existente (cuando usuario activa un contexto).
   * ADR-026: organizationId nunca viaja del cliente como autoridad.
   */
  setContext(
    vt_sid: string,
    organizationId: string,
    membershipId: string,
    role: string
  ): boolean {
    const session = this.sessions.get(vt_sid);

    if (!session || session.expiresAt < Date.now()) {
      return false;
    }

    session.organizationId = organizationId;
    session.membershipId = membershipId;
    session.role = role;

    return true;
  }

  /**
   * Invalida sesión (logout).
   */
  destroySession(vt_sid: string): boolean {
    return this.sessions.delete(vt_sid);
  }

  /**
   * Para desarrollo: registra una sesión pre-hecha (fixtures).
   */
  registerFixture(vt_sid: string, session: Partial<VTSession>): void {
    // CB2-5/CB3-4: costura de forja de sesiones — SOLO tests/dev.
    if (process.env.NODE_ENV === "production") {
      throw new Error("registerFixture no está disponible en producción.");
    }
    const now = Date.now();

    const fullSession: VTSession = {
      identityId: session.identityId || randomUUID(),
      email: session.email || `user-${randomUUID()}@example.com`,
      displayName: session.displayName || "",
      organizationId: session.organizationId || undefined,
      membershipId: session.membershipId || undefined,
      role: session.role || undefined,
      createdAt: now,
      expiresAt: now + 3600 * 1000,
    };

    this.sessions.set(vt_sid, fullSession);
  }

  /**
   * Limpia todas las sesiones (para tests).
   */
  clearAll(): void {
    this.sessions.clear();
  }

  /**
   * Retorna estadísticas (debug).
   */
  stats(): { activeSessions: number; expiredSessions: number } {
    const now = Date.now();
    let expired = 0;
    let active = 0;

    for (const session of this.sessions.values()) {
      if (session.expiresAt < now) {
        expired++;
      } else {
        active++;
      }
    }

    return { activeSessions: active, expiredSessions: expired };
  }
}
