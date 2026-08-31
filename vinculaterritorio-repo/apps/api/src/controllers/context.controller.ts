/**
 * ContextController — S-003.
 * GET /contexts: membresías activas y vigentes de la persona autenticada.
 * POST /contexts/actions/activate: revalida la membresía y fija el contexto.
 *
 * CODE-05 cambió la regla de entrada: activar un contexto exige una sesión abierta.
 * Antes bastaba con enviar un membershipId y el endpoint emitía una cookie nueva
 * (hallazgo R-02/C-03), lo que convertía a la lista de membresías en una lista de
 * llaves. Ahora el contexto se elige *dentro* de una sesión: cambiar de contexto
 * recalcula permisos ya autorizados, no otorga nuevos (ADR-026).
 */
import { Controller, Get, Post, Body, Req, Res, BadRequestException, ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { Request, Response } from "express";
import { sessionStore } from "../auth/session.store";
import { consultar, hayBaseDeDatos } from "../db/pool";
import { cookieDeSesion } from "../auth/cookies";
import { registrarAuthEvent } from "../auth/auth.events";

/**
 * Mock de datos — membresías activas por identidad.
 * En producción: SELECT sobre la vista active_membership del DDL 0001.
 */
const MOCK_MEMBERSHIPS = new Map<string, any[]>([
  [
    "user-1",
    [
      {
        membershipId: "membership-1",
        organizationId: "org-1",
        organizationName: "Organización Ejemplo",
        role: "member",
        ecosystemId: null,
        ecosystemName: null,
        lastUsed: true,
        status: "active",
      },
    ],
  ],
  [
    "user-2",
    [
      {
        membershipId: "membership-2",
        organizationId: "org-2",
        organizationName: "Otra Organización",
        role: "admin",
        ecosystemId: null,
        ecosystemName: null,
        lastUsed: false,
        status: "active",
      },
      {
        membershipId: "membership-revoked",
        organizationId: "org-3",
        organizationName: "Organización Revocada",
        role: "member",
        ecosystemId: null,
        ecosystemName: null,
        lastUsed: false,
        status: "revoked",
      },
    ],
  ],
]);

/** Sesión de desarrollo sin login: apagada salvo que se pida explícitamente. */
function loginDeDesarrolloHabilitado(): boolean {
  return process.env.AUTH_DEV_LOGIN === "true" && process.env.NODE_ENV !== "production";
}

function exigirSesion(req: Request): { identityId: string; sid: string } {
  const ctx = (req as any).context;
  const sid = (req as any).sid;
  if (!ctx || !sid) {
    throw new UnauthorizedException({
      error: {
        code: "VT_AUTH_REQUIRED",
        message: "Tu sesión no está activa. Vuelve a la pantalla de acceso.",
        correlationId: (req as any).correlationId || "",
      },
    });
  }
  return { identityId: ctx.identityId, sid };
}

/**
 * Membresías utilizables. Con base de datos sale de la vista `active_membership`
 * (S-003), que por definición no devuelve revocadas ni fuera de vigencia: la regla
 * vive en el esquema y no se reimplementa aquí. Sin base, el mock.
 */
async function membresiasVigentes(identityId: string) {
  if (!hayBaseDeDatos()) {
    return (MOCK_MEMBERSHIPS.get(identityId) ?? []).filter((m) => m.status === "active");
  }

  const filas = await consultar<{
    membership_id: string;
    organization_id: string;
    organization_name: string;
    role: string;
  }>(
    `SELECT m.id AS membership_id, m.organization_id, o.legal_name AS organization_name, m.role
       FROM active_membership m
       JOIN organization o ON o.id = m.organization_id
      WHERE m.vt_identity_id = $1
      ORDER BY o.legal_name`,
    [identityId],
  );

  return filas.map((fila) => ({
    membershipId: fila.membership_id,
    organizationId: fila.organization_id,
    organizationName: fila.organization_name,
    role: fila.role,
    ecosystemId: null,
    ecosystemName: null,
    lastUsed: false,
    status: "active",
  }));
}

@Controller("contexts")
export class ContextController {
  @Get()
  async listContexts(@Req() req: Request) {
    const { identityId } = exigirSesion(req);
    const membresias = await membresiasVigentes(identityId);
    return membresias.map(({ status, ...contexto }) => contexto);
  }

  @Post("actions/activate")
  async activateContext(
    @Body() body: { membershipId: string },
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { membershipId } = body ?? {};
    if (!membershipId) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "Elige un contexto para continuar.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    const ctx = (req as any).context;
    const sidActual = (req as any).sid as string | null;
    const hayCredencial = Boolean(ctx && sidActual);

    if (!hayCredencial && !loginDeDesarrolloHabilitado()) {
      throw new UnauthorizedException({
        error: {
          code: "VT_AUTH_REQUIRED",
          message: "Tu sesión no está activa. Vuelve a la pantalla de acceso.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // La membresía se busca SIEMPRE dentro de la identidad de la sesión: pedir la de
    // otra persona es indistinguible de pedir una que no existe.
    const identityId = hayCredencial
      ? ctx.identityId
      : await buscarIdentidadDeDesarrollo(membershipId);
    const membresias = identityId ? await membresiasVigentes(identityId) : [];
    const membership = membresias.find((m) => m.membershipId === membershipId);

    // No aparecer en la lista de vigentes y estar revocada son lo mismo de cara afuera:
    // pedir un contexto ajeno no debe distinguirse de pedir uno que ya no vale.
    if (!membership || membership.status === "revoked") {
      throw new ForbiddenException({
        error: {
          code: "VT_CONTEXT_INVALID",
          message: "Ese contexto ya no está disponible para ti. Elige otro.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    const contexto = {
      membershipId,
      organizationId: membership.organizationId,
      organizationName: membership.organizationName,
      role: membership.role,
    };

    // Rotar el identificador al cambiar de contexto cierra la fijación de sesión:
    // un sid capturado antes del cambio no sirve después.
    const sesion = hayCredencial
      ? await rotarYFijar(sidActual!, contexto)
      : await sessionStore.crear(
          // El nombre real sale de `person` al leer la sesión; aquí sólo es un
          // marcador para el almacén en memoria.
          { identityId: identityId!, displayName: "Usuario", ...contexto },
          { idleSeconds: 60 * 60, absoluteSeconds: 12 * 60 * 60 },
        );

    if (!sesion) {
      throw new UnauthorizedException({
        error: {
          code: "VT_AUTH_REQUIRED",
          message: "Tu sesión expiró. Vuelve a la pantalla de acceso.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    registrarAuthEvent({
      eventType: "ContextSwitched",
      vtIdentityId: sesion.identityId,
      correlationId: (req as any).correlationId || null,
    });

    res.setHeader(
      "set-cookie",
      cookieDeSesion(sesion.sid, {
        secure: process.env.NODE_ENV === "production",
        maxAgeSeconds: 12 * 60 * 60,
      }),
    );
    return res.status(200).json({
      identityId: sesion.identityId,
      displayName: sesion.displayName,
      activeContext: {
        membershipId: sesion.membershipId,
        organizationId: sesion.organizationId,
        organizationName: membership.organizationName,
        role: sesion.role,
      },
    });
  }
}

async function rotarYFijar(sid: string, contexto: { membershipId: string; organizationId: string; role: string }) {
  const rotada = await sessionStore.rotar(sid, { idleSeconds: 60 * 60, absoluteSeconds: 12 * 60 * 60 });
  if (!rotada) return null;
  return sessionStore.fijarContexto(rotada.sid, contexto);
}

/**
 * Sólo con AUTH_DEV_LOGIN=true: reproduce el comportamiento previo a CODE-05, para
 * poder recorrer el portal mientras no hay tenant (bloqueo A6). Averigua de quién es
 * la membresía y abre sesión como esa persona.
 */
async function buscarIdentidadDeDesarrollo(membershipId: string): Promise<string | null> {
  if (!hayBaseDeDatos()) {
    for (const [identityId, membresias] of MOCK_MEMBERSHIPS.entries()) {
      if (membresias.some((m) => m.membershipId === membershipId)) return identityId;
    }
    return null;
  }

  // UUID mal formado: no es un error de servidor, es una membresía que no existe.
  if (!/^[0-9a-f-]{36}$/i.test(membershipId)) return null;

  const filas = await consultar<{ vt_identity_id: string }>(
    `SELECT vt_identity_id FROM active_membership WHERE id = $1`,
    [membershipId],
  );
  return filas[0]?.vt_identity_id ?? null;
}
