/**
 * #331 — el gobierno regional ve, SIN escribir, los procesos de su región
 * (migración 0116; interinas I-10 e I-34; relación de la 0112, #355, I-29).
 *
 * Dos lecturas y ninguna escritura:
 *   · `GET /regional-observation/challenges` — los procesos que cuenta;
 *   · `GET /regional-observation/challenges/:id` — uno; 404 con el mismo cuerpo
 *     que un desafío inexistente si no está entre los que cuenta (de otra
 *     región, sin invitación, en borrador, de una organización que no es
 *     empresa…): no se distingue «no existe» de «no lo ves».
 *
 * `regional.observe` deja pasar sólo a un organismo del Estado con el rol de su
 * tipo; el servicio exige además la relación vigente (403) y la base decide lo
 * que sale (`vt_procesos_que_observa`). Gobernar un candidato o una invitación
 * sigue siendo `match.manage`, de la Secretaría Técnica: el gobierno regional
 * recibe 403 allí (`Forbidden.match.manage`).
 *
 * No deja evento en la bitácora: no cambia nada, y la lectura de recuentos
 * suprimidos no es un acceso a datos de una organización.
 */
import { Controller, Get, Param, Req } from "@nestjs/common";
import type { Request } from "express";
import { RequirePolicy } from "../guards/policy.guard";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { IdDeRuta } from "../common/uuid";
import {
  listarProcesosObservados,
  obtenerProcesoObservado,
} from "../modules/observacion-regional/procesos-observados.service";

@Controller("regional-observation")
export class RegionalObservationController {
  @Get("challenges")
  @RequirePolicy("regional.observe")
  async procesos(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => listarProcesosObservados(tx, ctx));
  }

  @Get("challenges/:id")
  @RequirePolicy("regional.observe")
  async proceso(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => obtenerProcesoObservado(tx, ctx, id));
  }
}
