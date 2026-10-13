/**
 * SessionController — S-001, S-002. Contrato: openapi.yaml schema Session.
 * GET /session: sesión actual e identidad canónica.
 *
 * Sin policy guard: responder «no hay sesión» no revela nada. Lo que sí exige
 * sesión es todo lo demás.
 *
 * El cuerpo se arma sobre `sessionWire` (controllers/support.ts), que es lo que
 * llegó del lado remoto y ya usa el resto de los controladores, y ENCIMA se
 * reponen los cuatro campos que sólo conoce el almacén de sesión de HEAD. No es
 * cosmético: `sessionWire` no sabe nada de caducidades, y perder `expiresAt` /
 * `absoluteExpiresAt` no rompe ningún test —el tipo del front los declara
 * opcionales (apps/web/src/services/session.ts:41,43)— pero apaga el aviso de
 * sesión por caducar de S-001 y deja el 401 seco como único síntoma.
 */
import { Controller, Get, Req, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import type { RequestContext } from "@vt/contracts";
import type { VtSession } from "../auth/session.store";
import { sessionWire } from "./support";

@Controller("session")
export class SessionController {
  @Get()
  async getCurrentSession(@Req() req: Request) {
    const ctx: RequestContext | undefined = (req as any).context;
    const sesion: VtSession | undefined = (req as any).session;

    // Se conserva la guarda de HEAD y no `requireCtx`: aquí hace falta también
    // la fila del almacén (`sesion`), que es de donde salen las caducidades, y
    // `requireCtx` sólo mira el contexto. El middleware pone las dos o ninguna.
    if (!ctx || !sesion) {
      // R-07: la ausencia de sesión es 401, no 400.
      throw new UnauthorizedException({
        error: {
          code: "VT_AUTH_REQUIRED",
          message: "Tu sesión no está activa. Vuelve a la pantalla de acceso.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // De aquí salen, además de lo de siempre, `availableContexts`,
    // `contextState` y `actingOrganization`, que trajo el remoto.
    // DICHO CLARO: entran SIN CONSUMIDOR y SIN PRUEBA — hoy sólo los declara el
    // tipo del front, ninguna pantalla los lee y ninguna suite los afirma. Y
    // cuestan hasta cuatro consultas por GET /session, que antes no tocaba la
    // base en absoluto. Se aceptan para no tener dos formas del wire de sesión
    // conviviendo con la que ya usan los demás controladores.
    //
    // #337: de aquí sale también `lastMembershipAvailable`, calculado contra
    // esa misma lista de membresías activas.
    const wire = await sessionWire(ctx, sesion.lastMembershipId);

    return {
      ...wire,
      // `wire.displayName` sale de `resolveIdentity`; éste sale del JOIN con
      // `person` que ya hizo el middleware al leer la sesión. Es el mismo dato
      // sin una consulta más, y no depende de que la identidad resuelva.
      displayName: sesion.displayName,
      // C-16 lo emite `sessionWire` como Boolean(ctx.platformAdmin), que es
      // exactamente lo que hacía este handler: un undefined desaparece al
      // serializar y el frontend no puede distinguirlo de «el backend todavía no
      // lo emite». Ocho pantallas leen session.platformAdmin.
      //
      // El cliente avisa antes de que caduque en vez de romper con un 401 seco
      // (S-001: «expiración dirige a WF-01 con mensaje de sesión expirada»).
      expiresAt: sesion.idleExpiresAt.toISOString(),
      absoluteExpiresAt: sesion.absoluteExpiresAt.toISOString(),
      // El contexto activo se responde desde la sesión ya leída, no desde la
      // reconsulta de `sessionWire`: es la misma fila que el middleware acaba de
      // proyectar, y esa proyección YA descarta la membresía que dejó de estar
      // viva (session.store.ts:245-259). Sesión recién abierta: autenticada y
      // todavía sin contexto elegido (WF-02) → null.
      activeContext: sesion.membershipId
        ? {
            membershipId: sesion.membershipId,
            organizationId: sesion.organizationId,
            organizationName: sesion.organizationName ?? "Organización",
            // #333: el tipo de la organización, de la misma fila de sesión. La
            // web no ofrece «Registrar necesidad» si no dice `empresa`.
            ...(sesion.organizationKind ? { organizationKind: sesion.organizationKind } : {}),
            role: sesion.role,
          }
        : null,
      /*
       * B-04. El contrato ya lo declaraba —`Session.lastOrganizationId`, llegó
       * con el merge de `origin/main`— y la API no lo devolvía: quedaba una
       * propiedad descrita y nunca emitida, y la pantalla que la consume no
       * podía reabrir en el último contexto.
       *
       * No está en el `required` del esquema, así que su ausencia no ponía roja
       * ninguna puerta. Por eso llevaba días sin verse.
       *
       * Es un identificador de organización, no un contexto: dice DÓNDE estaba
       * trabajando la persona, no que tenga permiso ahora. Quien lo consuma
       * tiene que comprobarlo contra `/contexts`, porque la membresía pudo
       * revocarse entre medias.
       */
      lastOrganizationId: sesion.lastOrganizationId,
      /*
       * #337. La organización no basta: con dos membresías en la misma, la
       * pantalla tomaba «la primera de esa organización» y la persona volvía
       * con un rol que no eligió. Un contexto es una membresía, y el servidor
       * dice CUÁL fue la última.
       *
       * Igual que `lastOrganizationId`, es memoria y no permiso: puede ser una
       * membresía revocada, suspendida o vencida. Por eso va con
       * `lastMembershipAvailable` (en `wire`), que dice si sigue entre las
       * activas de la identidad. La pantalla lo necesita en ESTA respuesta para
       * no anunciar «Abriendo tu último contexto…» cuando no se va a abrir
       * ninguno; la que marca cuál abrir es `GET /contexts` (`lastUsed`), y la
       * que lo abre —revalidándolo— es `POST /contexts/actions/activate`.
       */
      lastMembershipId: sesion.lastMembershipId,
    };
  }
}
