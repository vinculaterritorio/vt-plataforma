/**
 * Incidentes de seguridad — VT-SEC-IR-001 (P0).
 *
 * Cuelga de `/admin` y exige `platform.admin` en las tres rutas, por lo mismo
 * que la tabla no lleva RLS: un incidente de seguridad es de la plataforma, no
 * de un tenant. Una organización no registra el incidente que la alcanzó, ni ve
 * los que alcanzaron a otras.
 *
 * Que eso sea así **hoy** es una decisión, no una omisión: notificar a la
 * organización afectada es la condición de `VT-US-0017` que no existe, y está
 * escrita en `DECISIONES_PENDIENTES` como parte de CR-VT-0001. Cuando se decida,
 * la columna `affected_organizations` ya guarda a quién hay que avisar.
 */
import { Body, Controller, Get, HttpCode, Param, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { RequirePolicy } from "../guards/policy.guard";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import * as incidentes from "../modules/audit/incident.service";

type Fila = Record<string, unknown>;

const comoIncidente = (f: Fila) => ({
  id: f.id,
  detectedAt: f.detected_at,
  severity: f.severity,
  title: f.title,
  scope: f.scope,
  impact: f.impact,
  actions: f.actions,
  affectedOrganizations: f.affected_organizations ?? [],
  status: f.status,
  closedAt: f.closed_at ?? null,
  closureNote: f.closure_note ?? null,
  createdAt: f.created_at,
});

@Controller("admin/incidents")
export class IncidentsController {
  @Post()
  @HttpCode(201)
  @RequirePolicy("platform.admin")
  async registrar(@Body() body: incidentes.IncidenteInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoIncidente(
      await enTransaccion((tx) => incidentes.registrarIncidente(tx, ctx, body ?? {})),
    );
  }

  @Get()
  @RequirePolicy("platform.admin")
  async listar(@Req() req: Request) {
    exigirContexto(req);
    exigirBaseDeDatos(req);
    return (await enTransaccion((tx) => incidentes.listarIncidentes(tx))).map(comoIncidente);
  }

  /**
   * Va como acción y no como PATCH por lo mismo que cerrar un proyecto: cambiar
   * el estado de un incidente no es editar un campo.
   */
  @Post(":id/actions/set-status")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async cambiarEstado(
    @Param("id") id: string,
    @Body() body: { status?: string; closureNote?: string },
    @Req() req: Request,
  ) {
    exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoIncidente(
      await enTransaccion((tx) =>
        incidentes.cambiarEstado(tx, id, String(body?.status ?? ""), String(body?.closureNote ?? "")),
      ),
    );
  }
}
