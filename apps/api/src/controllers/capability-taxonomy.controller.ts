/**
 * Taxonomía de capacidades — VT-M02-RF-002.
 *
 * Va en su propio controlador y NO como `/capabilities/taxonomy` a propósito.
 * Nest resuelve las rutas por orden de declaración, así que un `@Get(":id")` en
 * `CapabilitiesController` se tragaría `/capabilities/taxonomy` tratando
 * «taxonomy» como identificador. Funcionaría hasta que alguien reordenara los
 * métodos, y entonces fallaría sin que nada lo explicara.
 *
 * Leer la taxonomía lo puede hacer cualquiera con contexto: hace falta para
 * filtrar capacidades. Escribirla es de plataforma: es un catálogo COMPARTIDO
 * entre organizaciones, y dejar que cada una añada sus categorías lo convertiría
 * en trece taxonomías con nombres parecidos, que es exactamente lo contrario de
 * lo que RF-002 pide.
 */
import { Controller, Get, Post, Patch, Body, Param, Req, HttpCode } from "@nestjs/common";
import { Request } from "express";
import * as taxonomia from "../modules/capabilities/taxonomy.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";
import { IdDeRuta } from "../common/uuid";

type Row = Record<string, unknown>;

const comoNodo = (f: Row) => ({
  id: f.id,
  code: f.code,
  label: f.label,
  parentId: f.parent_id ?? null,
});

@Controller("capability-taxonomy")
export class CapabilityTaxonomyController {
  @Get()
  @RequirePolicy("capability.view")
  async listar(@Req() req: Request) {
    exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => taxonomia.listarTaxonomia(tx));
    return filas.map(comoNodo);
  }

  @Post()
  @HttpCode(201)
  @RequirePolicy("platform.admin")
  async crear(@Body() body: taxonomia.NodoInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoNodo(await enTransaccion((tx) => taxonomia.crearNodo(tx, ctx, body ?? {})));
  }

  /** Reorganizar el árbol. El servicio impide los ciclos; la base no puede. */
  @Patch(":id/parent")
  @RequirePolicy("platform.admin")
  async mover(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { parentId?: string | null },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoNodo(
      await enTransaccion((tx) => taxonomia.moverNodo(tx, ctx, id, body?.parentId ?? null)),
    );
  }
}
