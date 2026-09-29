/**
 * TrainingController — M08.
 *
 * `clusterable` viaja al cliente porque la pantalla lo necesita para no ofrecer
 * agrupar lo que el API va a rechazar. No revela nada que la fila no revele ya:
 * si se puede leer la brecha es porque su dueña la compartió, y `clusterable` es
 * justo esa decisión.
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
  HttpCode,  Res,
} from "@nestjs/common";
import { Request, Response } from "express";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import * as formacion from "../modules/training/training.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";
import { comoDia } from "../bandeja/pendiente";
import { IdDeRuta } from "../common/uuid";

type Row = Record<string, unknown>;

const comoBrecha = (f: Row) => ({
  id: f.id,
  organizationId: f.organization_id,
  organizationName: f.legal_name ?? null,
  title: f.title,
  description: f.description ?? null,
  scopeType: f.scope_type,
  scopeOrganizationId: f.scope_organization_id ?? null,
  scopeLabel: f.scope_label ?? null,
  headcount: f.headcount,
  priority: f.priority,
  visibility: f.visibility,
  status: f.status,
  clusterable: f.clusterable === true,
  createdAt: f.created_at,
});

const comoGrupo = (f: Row) => ({
  id: f.id,
  organizationId: f.organization_id,
  title: f.title,
  rationale: f.rationale ?? null,
  members: f.miembros ?? 0,
  createdAt: f.created_at,
});

const comoOferta = (f: Row) => ({
  id: f.id,
  organizationId: f.organization_id,
  organizationName: f.legal_name ?? null,
  title: f.title,
  description: f.description ?? null,
  modality: f.modality,
  hours: f.hours ?? null,
  level: f.level ?? null,
  startsOn: comoDia(f.starts_on),
  endsOn: comoDia(f.ends_on),
  visibility: f.visibility,
  status: f.status,
});

const comoParticipacion = (f: Row) => ({
  id: f.id,
  offerId: f.offer_id,
  personLabel: f.person_label,
  status: f.status,
  completedOn: comoDia(f.completed_on),
  result: f.result ?? null,
  resultNote: f.result_note ?? null,
  createdAt: f.created_at,
});

@Controller("training")
export class TrainingController {
  /** RF-001 + RF-002. */
  @Post("gaps")
  @HttpCode(201)
  @RequirePolicy("training.manage")
  async crearBrecha(@Body() body: formacion.BrechaInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoBrecha(
      await enTransaccion((tx) => formacion.crearBrecha(tx, ctx, body ?? {})),
    );
  }

  /*
   * Acotado con la MISMA forma que el resto: `X-Total-Count` mas `limit`/`offset`.
   * El frontend YA mandaba `limit` via `conTope` y esto lo IGNORABA: la pantalla
   * creia estar acotando y no lo estaba.
   *
   * `passthrough: true`: sin el, tocar `res` hace que Nest deje de serializar.
   */
  @Get("gaps")
  @RequirePolicy("training.view")
  async listarBrechas(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);
    const { filas, total } = await enTransaccion(async (tx) => ({
      filas: await formacion.listarBrechas(tx, ctx, { limite, desplazamiento }),
      total: await formacion.contarBrechas(tx, ctx),
    }));
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas.map(comoBrecha);
  }

  /**
   * RF-002. La pantalla ordenaba «márcala como del ecosistema» y esto no
   * existía: la única forma era acertar con la visibilidad al registrarla.
   */
  @Post("gaps/:id/actions/share")
  @HttpCode(200)
  @RequirePolicy("training.manage")
  async compartirBrecha(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoBrecha(await enTransaccion((tx) => formacion.compartirBrecha(tx, ctx, id)));
  }

  /**
   * RF-002 y RF-003, la otra mitad. Compartir existía y retirar no, y una
   * decisión que sólo se puede tomar en un sentido no es una decisión.
   *
   * `groupingsUndone` es cuántas agrupaciones de otras organizaciones se
   * deshicieron al retirarla. Un número y nada más: de quién eran no sale de
   * aquí, y la dueña sigue sin poder mirar esos grupos.
   */
  @Post("gaps/:id/actions/withdraw")
  @HttpCode(200)
  @RequirePolicy("training.manage")
  async retirarBrecha(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const { fila, agrupacionesDeshechas } = await enTransaccion((tx) =>
      formacion.retirarBrecha(tx, ctx, id),
    );
    return { ...comoBrecha(fila), groupingsUndone: agrupacionesDeshechas };
  }

  /** RF-003. */
  @Post("clusters")
  @HttpCode(201)
  @RequirePolicy("training.manage")
  async crearGrupo(
    @Body() body: { title?: string; rationale?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoGrupo(await enTransaccion((tx) => formacion.crearGrupo(tx, ctx, body ?? {})));
  }

  @Get("clusters")
  @RequirePolicy("training.view")
  async listarGrupos(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => formacion.listarGrupos(tx, ctx));
    return filas.map(comoGrupo);
  }

  @Post("clusters/:id/members")
  @HttpCode(201)
  @RequirePolicy("training.manage")
  async agrupar(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { gapId?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const f = await enTransaccion((tx) =>
      formacion.agruparBrecha(tx, ctx, id, String(body?.gapId ?? "")),
    );
    return { clusterId: f.cluster_id, gapId: f.gap_id };
  }

  /**
   * Un grupo de sólo escritura no se puede revisar ni corregir: devolvía el
   * número de miembros y ninguna forma de saber cuáles ni de sacar uno.
   */
  @Get("clusters/:id/members")
  @RequirePolicy("training.view")
  async miembros(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => formacion.listarMiembros(tx, ctx, id));
    return filas.map(comoBrecha);
  }

  @Delete("clusters/:id/members/:gapId")
  @HttpCode(200)
  @RequirePolicy("training.manage")
  async desagrupar(
    @Param("id", IdDeRuta) id: string,
    @Param("gapId", IdDeRuta) gapId: string,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) => formacion.desagruparBrecha(tx, ctx, id, gapId));
    return { clusterId: id, gapId, removed: true };
  }

  /** RF-006. */
  @Post("offers")
  @HttpCode(201)
  @RequirePolicy("training.manage")
  async crearOferta(@Body() body: formacion.OfertaInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoOferta(
      await enTransaccion((tx) => formacion.crearOferta(tx, ctx, body ?? {})),
    );
  }

  /**
   * RF-004.
   *
   * Emite `X-Total-Count` como los otros cinco listados: era el ultimo de la
   * familia que cortaba en 200 sin decirlo, y sin la cabecera la pantalla no
   * tiene con que avisar de que la lista esta recortada.
   */
  @Get("offers")
  @RequirePolicy("training.view")
  async buscarOfertas(
    @Query("q") q: string | undefined,
    @Query("limit") limit: string | undefined,
    @Query("offset") offset: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);
    const { filas, total } = await enTransaccion(async (tx) => ({
      filas: await formacion.buscarOfertas(tx, ctx, { q }, { limite, desplazamiento }),
      // El MISMO filtro que la pagina: `dondeDeOferta` lo escribe una sola vez.
      total: await formacion.contarOfertas(tx, ctx, { q }),
    }));
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas.map(comoOferta);
  }

  @Post("offers/:id/actions/publish")
  @HttpCode(200)
  @RequirePolicy("training.manage")
  async publicarOferta(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoOferta(await enTransaccion((tx) => formacion.publicarOferta(tx, ctx, id)));
  }

  /** RF-005. */
  @Post("offers/:id/gaps")
  @HttpCode(201)
  @RequirePolicy("training.manage")
  async vincular(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { gapId?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const f = await enTransaccion((tx) =>
      formacion.vincularOfertaConBrecha(tx, ctx, id, String(body?.gapId ?? "")),
    );
    return { offerId: f.offer_id, gapId: f.gap_id };
  }

  /** RF-007. */
  @Post("offers/:id/enrollments")
  @HttpCode(201)
  @RequirePolicy("training.manage")
  async inscribir(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { personLabel?: string; personId?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoParticipacion(
      await enTransaccion((tx) => formacion.inscribir(tx, ctx, id, body ?? {})),
    );
  }

  @Get("offers/:id/enrollments")
  @RequirePolicy("training.view")
  async participaciones(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => formacion.listarParticipaciones(tx, ctx, id));
    return filas.map(comoParticipacion);
  }

  /** RF-008. */
  @Post("enrollments/:id/actions/complete")
  @HttpCode(200)
  @RequirePolicy("training.manage")
  async finalizar(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { result?: string; note?: string; completedOn?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoParticipacion(
      await enTransaccion((tx) => formacion.finalizarParticipacion(tx, ctx, id, body ?? {})),
    );
  }
}
