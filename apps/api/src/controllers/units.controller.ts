/**
 * Unidades organizacionales — VT-M01-RF-002 (P0).
 *
 * Desactivar va como `POST :id/actions/deactivate` y no como `PATCH :id` con
 * `{status}` a propósito, igual que revocar una membresía: es un ACTO, tiene
 * una consecuencia sobre lo que cuelga debajo y deja su evento de auditoría.
 * Un `PATCH` de campo suelto invita a mandar `status` junto a un cambio de
 * nombre y a que el acto pase inadvertido dentro de una edición.
 *
 * No hay ruta para mover una unidad de sitio. Tampoco la hay en el motor: la
 * migración 0038 lo prohíbe con un trigger, y el porqué está escrito allí.
 */
import { Controller, Get, Post, Body, Param, Req, HttpCode } from "@nestjs/common";
import { Request } from "express";
import * as unidades from "../modules/organizations/unit.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";
import { IdDeRuta } from "../common/uuid";

type Row = Record<string, unknown>;

const comoUnidad = (f: Row) => ({
  id: f.id,
  parentId: f.parent_id ?? null,
  name: f.name,
  depth: f.depth,
  status: f.status,
  createdAt: f.created_at,
});

@Controller("units")
export class UnitsController {
  /** Regla 5 de VT-US-0013: la estructura la ve quien tiene ámbito organizacional. */
  @Get()
  @RequirePolicy("unit.view")
  async listar(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => unidades.listarUnidades(tx, ctx));
    return filas.map(comoUnidad);
  }

  @Post()
  @HttpCode(201)
  @RequirePolicy("unit.manage")
  async crear(@Body() body: unidades.UnidadInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoUnidad(await enTransaccion((tx) => unidades.crearUnidad(tx, ctx, body ?? {})));
  }

  /*
   * 200 y no el 201 que Nest pone a todo POST: desactivar no crea nada, y el
   * resto de las acciones (`/actions/*`) responden 200 (hallazgo H-71-04, #285).
   */
  @Post(":id/actions/deactivate")
  @HttpCode(200)
  @RequirePolicy("unit.manage")
  async desactivar(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoUnidad(await enTransaccion((tx) => unidades.desactivarUnidad(tx, ctx, id)));
  }
}
