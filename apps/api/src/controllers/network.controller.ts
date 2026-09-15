/**
 * `GET /network` — la red de vínculos del contexto, para el grafo y la coropleta.
 *
 * Exige `organization.view`, la misma que ver organizaciones, y por el motivo
 * del buscador: no enseña nada que quien mira no pudiera ver entrando a sus
 * convenios y proyectos —RLS lo acota igual—, así que un permiso nuevo sería una
 * puerta sin pared. Lo que un permiso propio permitiría es apagar el mapa sin
 * apagar el producto, y eso hoy no lo pide nadie.
 */
import { Controller, Get, Req } from "@nestjs/common";
import type { Request } from "express";
import { RequirePolicy } from "../guards/policy.guard";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { redDelContexto } from "../modules/network/network.service";

@Controller("network")
export class NetworkController {
  @Get()
  @RequirePolicy("organization.view")
  async red(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => redDelContexto(tx, ctx));
  }
}
