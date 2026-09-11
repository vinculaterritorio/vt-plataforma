/**
 * KnowledgeController — M11.
 *
 * `publish` y `retire` llevan su propia política, distinta de `manage`. Hoy las
 * tres las tiene cualquier membresía con contexto activo, así que la separación
 * no cambia nada; existe para que el día que el dueño decida «publica sólo
 * dirección» se toque un set de roles y no diez rutas. Fundir lo que puede
 * separarse es la decisión que después cuesta cara.
 *
 * `publicationRationale` viaja al cliente a propósito: la razón por la que algo
 * se publicó es justo lo que hay que poder revisar después.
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
import * as conocimiento from "../modules/knowledge/knowledge.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";

type Row = Record<string, unknown>;

const comoActivo = (f: Row) => ({
  id: f.id,
  organizationId: f.organization_id,
  organizationName: f.legal_name ?? null,
  kind: f.kind,
  title: f.title,
  summary: f.summary ?? null,
  visibility: f.visibility,
  status: f.status,
  topics: (f.topics as string[]) ?? [],
  sourceType: f.source_type ?? null,
  sourceId: f.source_id ?? null,
  sourceNote: f.source_note ?? null,
  publishedAt: f.published_at ?? null,
  publishedBy: f.published_by ?? null,
  publicationRationale: f.publication_rationale ?? null,
  retiredAt: f.retired_at ?? null,
  retiredReason: f.retired_reason ?? null,
  createdAt: f.created_at,
  updatedAt: f.updated_at,
});

const comoAprendizaje = (f: Row) => ({
  id: f.id,
  assetId: f.asset_id,
  statement: f.statement,
  context: f.context ?? null,
  recordedAt: f.recorded_at,
});

@Controller("knowledge")
export class KnowledgeController {
  /** RF-001 + RF-002. */
  @Post("assets")
  @HttpCode(201)
  @RequirePolicy("knowledge.manage")
  async crear(@Body() body: conocimiento.ActivoInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoActivo(
      await enTransaccion((tx) => conocimiento.crearActivo(tx, ctx, body ?? {})),
    );
  }

  /** RF-005. Lo que la política deja ver, filtrado por tema o por texto. */
  @Get("assets")
  @RequirePolicy("knowledge.view")
  async listar(
    @Query("topic") topic: string | undefined,
    @Query("q") q: string | undefined,
    @Query("status") status: string | undefined,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      conocimiento.buscarActivos(tx, ctx, { topic, q, status }),
    );
    return filas.map(comoActivo);
  }

  @Get("assets/:id")
  @RequirePolicy("knowledge.view")
  async obtener(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoActivo(await enTransaccion((tx) => conocimiento.obtenerActivo(tx, ctx, id)));
  }

  /** No acepta procedencia: ver la cabecera del servicio (RF-008). */
  @Patch("assets/:id")
  @HttpCode(200)
  @RequirePolicy("knowledge.manage")
  async actualizar(
    @Param("id") id: string,
    @Body() body: conocimiento.ActivoInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoActivo(
      await enTransaccion((tx) => conocimiento.actualizarActivo(tx, ctx, id, body ?? {})),
    );
  }

  /** RF-003. El único camino a `publicado`, y exige decir por qué. */
  @Post("assets/:id/actions/publish")
  @HttpCode(200)
  @RequirePolicy("knowledge.publish")
  async publicar(
    @Param("id") id: string,
    @Body() body: { rationale?: string; visibility?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoActivo(
      await enTransaccion((tx) => conocimiento.publicarActivo(tx, ctx, id, body ?? {})),
    );
  }

  @Post("assets/:id/actions/retire")
  @HttpCode(200)
  @RequirePolicy("knowledge.publish")
  async retirar(
    @Param("id") id: string,
    @Body() body: { reason?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoActivo(
      await enTransaccion((tx) =>
        conocimiento.retirarActivo(tx, ctx, id, String(body?.reason ?? "")),
      ),
    );
  }

  /** RF-007. Append-only: se añade otro, no se corrige el anterior. */
  @Post("assets/:id/lessons")
  @HttpCode(201)
  @RequirePolicy("knowledge.manage")
  async aprender(
    @Param("id") id: string,
    @Body() body: { statement?: string; context?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoAprendizaje(
      await enTransaccion((tx) => conocimiento.registrarAprendizaje(tx, ctx, id, body ?? {})),
    );
  }

  @Get("assets/:id/lessons")
  @RequirePolicy("knowledge.view")
  async aprendizajes(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => conocimiento.listarAprendizajes(tx, ctx, id));
    return filas.map(comoAprendizaje);
  }
}
