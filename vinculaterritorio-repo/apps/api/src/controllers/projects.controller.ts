/**
 * ProjectsController — M05 (VT-M05-RF-001 a RF-010).
 *
 * Delgado a propósito: recoge, delega y traduce. Toda regla de dominio vive en
 * `project.service`, que es donde tiene prueba unitaria. Aquí no se decide qué
 * es un estado válido ni quién puede ser miembro: eso se decide junto al CHECK
 * de la tabla y junto a la lista de organizaciones permitidas, no en la capa HTTP.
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
import * as projectService from "../modules/projects/project.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";

type Row = Record<string, unknown>;

/** Forma de cara al cliente. Nunca se devuelve la fila cruda de la base. */
const comoProyecto = (fila: Row) => ({
  id: fila.id,
  title: fila.title,
  summary: fila.summary ?? null,
  status: fila.status,
  challengeId: fila.challenge_id ?? null,
  startedOn: fila.started_on ?? null,
  deadline: fila.deadline ?? null,
  closedAt: fila.closed_at ?? null,
  closureNote: fila.closure_note ?? null,
  createdAt: fila.created_at,
  updatedAt: fila.updated_at,
});

@Controller("projects")
export class ProjectsController {
  /** RF-001 y RF-002: desde un desafío o por otra ruta autorizada. */
  @Post()
  @HttpCode(201)
  @RequirePolicy("project.create")
  async crear(@Body() input: projectService.ProyectoInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) =>
      projectService.crearProyecto(tx, ctx, input ?? {}),
    );
    return comoProyecto(fila);
  }

  /**
   * `status` y `q` los valida el servicio. Un estado inexistente es 400, no una
   * lista vacía: la lista vacía esconde la errata de quien llama.
   */
  @Get()
  @RequirePolicy("project.view")
  async listar(
    @Req() req: Request,
    @Query("status") status?: string,
    @Query("q") q?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      projectService.listarProyectos(tx, ctx, { status, q }),
    );
    return filas.map(comoProyecto);
  }

  @Get(":id")
  @RequirePolicy("project.view")
  async obtener(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoProyecto(await enTransaccion((tx) => projectService.obtenerProyecto(tx, ctx, id)));
  }

  /** RF-008 y RF-009: pausar y reactivar son este mismo cambio. */
  @Patch(":id/status")
  @RequirePolicy("project.update")
  async cambiarEstado(
    @Param("id") id: string,
    @Body() body: { status?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) =>
      projectService.cambiarEstado(tx, ctx, id, String(body?.status ?? "")),
    );
    return comoProyecto(fila);
  }

  /** RF-010. Va como acción y no como PATCH: cerrar no es editar un campo. */
  @Post(":id/actions/close")
  @HttpCode(200)
  @RequirePolicy("project.update")
  async cerrar(
    @Param("id") id: string,
    @Body() body: { closureNote?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) =>
      projectService.cerrarProyecto(tx, ctx, id, String(body?.closureNote ?? "")),
    );
    return comoProyecto(fila);
  }

  /** RF-004. La regla de pertenencia la impone el servicio, no la clave foránea. */
  @Post(":id/members")
  @HttpCode(201)
  @RequirePolicy("project.update")
  async agregarMiembro(
    @Param("id") id: string,
    @Body() body: { membershipId?: string; role?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) =>
      projectService.agregarMiembro(
        tx,
        ctx,
        id,
        String(body?.membershipId ?? ""),
        String(body?.role ?? ""),
      ),
    );
    return { ok: true };
  }
}
