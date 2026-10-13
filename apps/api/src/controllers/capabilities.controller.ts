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
  HttpCode,  Res,
} from "@nestjs/common";
import { Request, Response } from "express";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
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
  /*
   * Acotado con la MISMA forma que el resto: `X-Total-Count` mas `limit`/`offset`.
   * El frontend YA mandaba `limit` via `conTope` y esto lo IGNORABA. El total va
   * CON el filtro puesto: `dondeDeCapacidad` es el mismo para contar y buscar.
   *
   * `passthrough: true`: sin el, tocar `res` hace que Nest deje de serializar.
   */
  @Get()
  @RequirePolicy("capability.view")
  async buscar(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query("q") q?: string,
    @Query("taxonomyId") taxonomyId?: string,
    @Query("validationStatus") validationStatus?: string,
    @Query("subjectType") subjectType?: string,
    @Query("onlyMine") onlyMine?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filtros = {
      q,
      taxonomyId,
      validationStatus,
      subjectType,
      onlyMine: onlyMine === "true",
    };
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);
    const { filas, total } = await enTransaccion(async (tx) => ({
      filas: await capabilityService.buscarCapacidades(tx, ctx, filtros, {
        limite,
        desplazamiento,
      }),
      /*
       * El total entre instituciones no se calcula (#99, data/privacidad.md).
       * Este comentario decía «P-16 no fijó umbral»: ya lo fijó, k = 5, el
       * 28-09-2026 (`common/small-n.ts`). El comportamiento NO se cambió con
       * eso: aquí el total se sigue callando SIEMPRE, también cuando alcanza
       * k, porque un «1» diría que una sola capacidad —y, si es de persona,
       * una sola persona— es todo el ecosistema. Otros listados entre
       * organizaciones publican su total sin umbral; unificar el criterio
       * (callar siempre, callar bajo k o publicar) es decisión del dueño
       * (#315), no de este controlador.
       * `onlyMine` es la casa propia: ahí el total no cruza instituciones.
       */
      total: filtros.onlyMine
        ? await capabilityService.contarCapacidades(tx, ctx, filtros)
        : null,
    }));
    // El total es EXACTO sin escritura concurrente y APROXIMADO con ella: en READ
    // COMMITTED el conteo y la pagina son dos instantaneas distintas. Aceptado por
    // escrito en ADR-074 (#117, B-04) en vez de subir a REPEATABLE READ, que
    // cambiaria un desajuste de una fila por un error de serializacion visible.
    if (total !== null) res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas;
  }

  @Get(":id")
  @RequirePolicy("capability.view")
  async obtener(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => capabilityService.obtenerCapacidad(tx, ctx, id));
  }

  /**
   * #344 (Punto 2): Edición de una capacidad propia desde su fila.
   *
   * La respuesta es la capacidad como quedó MÁS `validacionAnulada`: qué anuló
   * esta edición (`sello_anulado`, `revision_anulada`) o `null`. Es el único
   * sitio donde viaja: es un dato de una edición, no de la capacidad, y por eso
   * no lo traen ni la ficha ni el listado.
   */
  @Patch(":id")
  @RequirePolicy("capability.update")
  async actualizar(
    @Param("id") id: string,
    @Body() input: capabilityService.CapacidadEdicionInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion(async (tx) => {
      const { validacionAnulada } = await capabilityService.actualizarCapacidad(
        tx,
        ctx,
        id,
        input ?? {},
      );
      return { ...(await capabilityService.obtenerCapacidad(tx, ctx, id)), validacionAnulada };
    });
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
