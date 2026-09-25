/**
 * Validación de acceso a recursos — VT-08 (IDOR prevention).
 *
 * Asegura que un recurso pertenece al tenant activo antes de devolverlo.
 * RLS (Row-Level Security) lo hace a nivel BD; esto es una validación explícita
 * adicional en el servicio (defensa en profundidad).
 *
 * Si un recurso no tiene la columna organization_id o no coincide con ctx,
 * se lanza 404 indistinguible de "no existe", como exige el spec (B3 §33).
 */

import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";

const noExiste = (): never => {
  throw new DomainError(
    ErrorCodes.NOT_FOUND,
    "El recurso no existe o no está disponible.",
  );
};

/**
 * Valida que un recurso pertenece al tenant de la sesión.
 * Si no, lanza 404.
 *
 * @param recurso - El objeto obtenido de la BD (debe tener organization_id)
 * @param ctx - RequestContext con el tenant actual
 * @param nombre - Nombre del recurso (para logs, nunca para el usuario)
 */
export function validarAccesoATenant(
  recurso: any,
  ctx: RequestContext,
  nombre: string = "resource",
): void {
  if (!recurso) {
    noExiste();
  }

  const recursoOrgId = String(recurso.organization_id);
  const ctxOrgId = String(ctx.organizationId);

  if (recursoOrgId !== ctxOrgId) {
    // Log para auditoría (sin exponer al usuario)
    console.warn(
      `[IDOR attempt] ${nombre} org_id=${recursoOrgId} vs ctx=${ctxOrgId}`,
    );
    noExiste();
  }
}

/**
 * Valida que un recurso NO haya sido modificado por otro tenant.
 * Se usa tras un UPDATE para verificar que la fila realmente cambió.
 */
export function validarActualizacionAhora(
  resActualizacion: any,
  ctx: RequestContext,
): void {
  if (!resActualizacion) {
    throw new DomainError(
      ErrorCodes.CONFLICT,
      "El cambio no se aplicó. El recurso pudo haber sido eliminado.",
    );
  }

  validarAccesoATenant(resActualizacion, ctx, "updated_resource");
}
