/**
 * `GET /network` — la red de vínculos del contexto, para el grafo.
 *
 * Exige `organization.view`, la misma que ver organizaciones, y por el motivo
 * del buscador: no enseña nada que quien mira no pudiera ver entrando a sus
 * convenios y proyectos —RLS lo acota igual—, así que un permiso nuevo sería una
 * puerta sin pared. Lo que un permiso propio permitiría es apagar el mapa sin
 * apagar el producto, y eso hoy no lo pide nadie.
 *
 * El conteo territorial —organizaciones por región de toda la plataforma, la
 * coropleta— vivía aquí: cualquier membresía lo leía porque `organization` no
 * lleva RLS. Desde #332 (I-11, 07-10-2026) es la analítica agregada del
 * territorio y se sirve aparte, sólo al gobierno regional con relación vigente
 * (#355, 0112) y a quien administra la plataforma:
 * `GET /network/by-region` · `regional.analytics.view`.
 */
import { Controller, Get, Req } from "@nestjs/common";
import type { Request } from "express";
import { RequirePolicy } from "../guards/policy.guard";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { redDelContexto, territorioDeLaRed } from "../modules/network/network.service";

@Controller("network")
export class NetworkController {
  @Get()
  @RequirePolicy("organization.view")
  async red(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => redDelContexto(tx, ctx));
  }

  /**
   * #332 (I-11): el agregado del territorio —cuántas organizaciones hay en
   * cada región, con small-N— para la coropleta de `/red`. La ve el gobierno
   * regional (organismo del Estado con el rol de su tipo y relación de
   * observación vigente) y la administración de la plataforma; cualquier otra
   * membresía recibe 403 con la misma frase que `regional.observe` (#331).
   */
  @Get("by-region")
  @RequirePolicy("regional.analytics.view")
  async porRegion(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => territorioDeLaRed(tx, ctx));
  }
}
