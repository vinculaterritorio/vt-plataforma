/**
 * CapabilitiesController — M02 (VT-M02-RF-001 a RF-007).
 *
 * Delgado como los demás: recoge, delega y traduce. Lo único que conviene tener
 * presente al leerlo es que ésta es la primera familia de rutas del sistema
 * cuyo GET **cruza el tenant a propósito**. El recorte de datos personales
 * (RF-006) NO está aquí: está en `capability.service`, junto a su prueba por los
 * dos lados. Ponerlo en el controlador lo dejaría fuera de las pruebas unitarias
 * y a merced de que la siguiente ruta se acuerde de repetirlo.
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Req,
  HttpCode,
} from "@nestjs/common";
import { Request } from "express";
import * as capabilityService from "../modules/capabilities/capability.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";

@Controller("capabilities")
export class CapabilitiesController {
  /** RF-001. */
  @Post()
  @HttpCode(201)
  @RequirePolicy("capability.create")
  async crear(@Body() input: capabilityService.CapacidadInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    // Se crea y se relee en la MISMA transacción: la fila cruda no trae el
    // nombre de la organización ni la etiqueta de taxonomía, y releerla fuera
    // dejaría una ventana en la que otro cambio se colara en la respuesta.
    return enTransaccion(async (tx) => {
      const fila = await capabilityService.crearCapacidad(tx, ctx, input ?? {});
      return capabilityService.obtenerCapacidad(tx, ctx, String(fila.id));
    });
  }

  /**
   * RF-003. Devuelve lo propio Y lo que el ecosistema comparte: son las dos
   * políticas de RLS, no un filtro de la aplicación.
   */
  @Get()
  @RequirePolicy("capability.view")
  async buscar(
    @Req() req: Request,
    @Query("q") q?: string,
    @Query("taxonomyId") taxonomyId?: string,
    @Query("validationStatus") validationStatus?: string,
    @Query("subjectType") subjectType?: string,
    @Query("onlyMine") onlyMine?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) =>
      capabilityService.buscarCapacidades(tx, ctx, {
        q,
        taxonomyId,
        validationStatus,
        subjectType,
        onlyMine: onlyMine === "true",
      }),
    );
  }

  @Get(":id")
  @RequirePolicy("capability.view")
  async obtener(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => capabilityService.obtenerCapacidad(tx, ctx, id));
  }

  /** RF-005. */
  @Patch(":id/validation")
  @RequirePolicy("capability.update")
  async validar(
    @Param("id") id: string,
    @Body() body: { status?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion(async (tx) => {
      await capabilityService.validarCapacidad(tx, ctx, id, String(body?.status ?? ""));
      return capabilityService.obtenerCapacidad(tx, ctx, id);
    });
  }

  /** RF-007. */
  @Patch(":id/visibility")
  @RequirePolicy("capability.update")
  async cambiarVisibilidad(
    @Param("id") id: string,
    @Body() body: { visibility?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion(async (tx) => {
      await capabilityService.cambiarVisibilidad(tx, ctx, id, String(body?.visibility ?? ""));
      return capabilityService.obtenerCapacidad(tx, ctx, id);
    });
  }
}
