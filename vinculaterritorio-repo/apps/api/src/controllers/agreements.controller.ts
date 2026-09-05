/**
 * AgreementsController — M06.
 *
 * Cada respuesta trae `status` —lo que la base guarda— **y** `effectiveStatus`
 * —lo que es hoy—. Los dos, no uno: si sólo saliera el efectivo, nadie podría
 * distinguir «vencido» de «terminado por alguien»; si sólo saliera el guardado,
 * la pantalla diría «vigente» de un convenio caducado.
 */
import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  Req,
  HttpCode,
} from "@nestjs/common";
import { Request } from "express";
import * as convenios from "../modules/agreements/agreement.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";

type Row = Record<string, unknown>;

const comoConvenio = (f: Row) => ({
  id: f.id,
  title: f.title,
  kind: f.kind,
  summary: f.summary ?? null,
  signedOn: f.signed_on ?? null,
  validFrom: f.valid_from ?? null,
  validUntil: f.valid_until ?? null,
  status: f.status,
  // Se calcula al responder. Ver la cabecera del servicio.
  effectiveStatus: convenios.estadoEfectivo(
    { status: String(f.status), valid_from: f.valid_from, valid_until: f.valid_until },
    new Date(),
  ),
  terminatedOn: f.terminated_on ?? null,
  terminationNote: f.termination_note ?? null,
  createdAt: f.created_at,
});

@Controller("agreements")
export class AgreementsController {
  /** RF-001. */
  @Post()
  @HttpCode(201)
  @RequirePolicy("agreement.manage")
  async crear(@Body() body: convenios.ConvenioInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoConvenio(
      await enTransaccion((tx) => convenios.crearConvenio(tx, ctx, body ?? {})),
    );
  }

  /** RF-006: la medida sale de `effectiveStatus`, no de un contador guardado. */
  @Get()
  @RequirePolicy("agreement.view")
  async listar(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => convenios.listarConvenios(tx, ctx));
    return filas.map(comoConvenio);
  }

  /**
   * RF-007. La ventana es un parámetro con valor por defecto: equivocarse aquí
   * no expone a nadie, sólo cambia cuántas filas se listan.
   */
  @Get("expiring")
  @RequirePolicy("agreement.view")
  async porVencer(@Req() req: Request, @Query("days") days?: string) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const dias = days === undefined ? convenios.DIAS_DE_AVISO_POR_DEFECTO : Number(days);
    const filas = await enTransaccion((tx) => convenios.porVencer(tx, ctx, dias));
    return filas.map(comoConvenio);
  }

  /** RF-003. */
  @Post(":id/actions/activate")
  @HttpCode(200)
  @RequirePolicy("agreement.manage")
  async activar(
    @Param("id") id: string,
    @Body() body: { validFrom?: string; validUntil?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoConvenio(
      await enTransaccion((tx) => convenios.activarConvenio(tx, ctx, id, body ?? {})),
    );
  }

  @Post(":id/actions/terminate")
  @HttpCode(200)
  @RequirePolicy("agreement.manage")
  async terminar(
    @Param("id") id: string,
    @Body() body: { reason?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoConvenio(
      await enTransaccion((tx) =>
        convenios.terminarConvenio(tx, ctx, id, String(body?.reason ?? "")),
      ),
    );
  }

  /** RF-002. */
  @Post(":id/organizations")
  @HttpCode(201)
  @RequirePolicy("agreement.manage")
  async sumarParte(
    @Param("id") id: string,
    @Body() body: { organizationId?: string; role?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) =>
      convenios.sumarParte(
        tx,
        ctx,
        id,
        String(body?.organizationId ?? ""),
        String(body?.role ?? "firmante"),
      ),
    );
    const filas = await enTransaccion((tx) => convenios.listarPartes(tx, ctx, id));
    return filas.map((f) => ({
      organizationId: f.organization_id,
      organizationName: f.legal_name,
      role: f.role,
    }));
  }

  @Get(":id/organizations")
  @RequirePolicy("agreement.view")
  async partes(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => convenios.listarPartes(tx, ctx, id));
    return filas.map((f) => ({
      organizationId: f.organization_id,
      organizationName: f.legal_name,
      role: f.role,
    }));
  }

  /** RF-005. El proyecto se comprueba visible: la clave foránea no lo hace. */
  @Post(":id/projects")
  @HttpCode(201)
  @RequirePolicy("agreement.manage")
  async relacionarProyecto(
    @Param("id") id: string,
    @Body() body: { projectId?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) =>
      convenios.relacionarProyecto(tx, ctx, id, String(body?.projectId ?? "")),
    );
    return { ok: true };
  }

  /**
   * Desligar sí existe —y borrar el convenio no—: relacionar un proyecto por
   * error y no poder deshacerlo dejaría una relación falsa para siempre, y ahí
   * no hay nada firmado que proteger.
   */
  @Delete(":id/projects/:projectId")
  @HttpCode(200)
  @RequirePolicy("agreement.manage")
  async desligarProyecto(
    @Param("id") id: string,
    @Param("projectId") projectId: string,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) => convenios.desligarProyecto(tx, ctx, id, projectId));
    return { ok: true };
  }
}
