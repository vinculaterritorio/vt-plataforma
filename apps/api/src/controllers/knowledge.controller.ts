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
  HttpCode,  Res,
} from "@nestjs/common";
import { Request, Response } from "express";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import * as conocimiento from "../modules/knowledge/knowledge.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";
import { IdDeRuta } from "../common/uuid";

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
  /*
   * Acotado con la MISMA forma que el resto: `X-Total-Count` mas `limit`/`offset`.
   * El frontend YA mandaba `limit` via `conTope` y esto lo IGNORABA. El total va
   * CON el filtro puesto, con el mismo WHERE que la lista.
   *
   * `passthrough: true`: sin el, tocar `res` hace que Nest deje de serializar.
   */
  @Get("assets")
  @RequirePolicy("knowledge.view")
  async listar(
    @Query("topic") topic: string | undefined,
    @Query("q") q: string | undefined,
    @Query("status") status: string | undefined,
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
      filas: await conocimiento.buscarActivos(tx, ctx, { topic, q, status }, { limite, desplazamiento }),
      total: await conocimiento.contarActivos(tx, ctx, { topic, q, status }),
    }));
    // El total es EXACTO sin escritura concurrente y APROXIMADO con ella: en READ
    // COMMITTED el conteo y la pagina son dos instantaneas distintas. Aceptado por
    // escrito en ADR-074 (#117, B-04) en vez de subir a REPEATABLE READ, que
    // cambiaria un desajuste de una fila por un error de serializacion visible.
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas.map(comoActivo);
  }

  @Get("assets/:id")
  @RequirePolicy("knowledge.view")
  async obtener(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoActivo(await enTransaccion((tx) => conocimiento.obtenerActivo(tx, ctx, id)));
  }

  /** No acepta procedencia: ver la cabecera del servicio (RF-008). */
  @Patch("assets/:id")
  @HttpCode(200)
  @RequirePolicy("knowledge.manage")
  async actualizar(
    @Param("id", IdDeRuta) id: string,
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
    @Param("id", IdDeRuta) id: string,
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
    @Param("id", IdDeRuta) id: string,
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
    @Param("id", IdDeRuta) id: string,
    @Body() body: { statement?: unknown; context?: unknown },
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
  async aprendizajes(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => conocimiento.listarAprendizajes(tx, ctx, id));
    return filas.map(comoAprendizaje);
  }
}
