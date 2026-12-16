/**
 * InternshipsController — M07.
 *
 * El nombre de la postulante lo limita primero la RLS a las dos organizaciones
 * que tienen que ver la fila —la que publica y la que acompaña—, y desde #314
 * grupo 2 (interina I-30) la que publica lo recibe sólo cuando la postulación
 * está `seleccionada` (`listarPostulaciones`). La que acompaña lo ve siempre.
 */
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Req,
  HttpCode,  Res,  Query,
  Injectable,
  UseGuards,
  type CanActivate,
} from "@nestjs/common";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { Request, Response } from "express";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import * as practicas from "../modules/internships/internship.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";
import { IdDeRuta } from "../common/uuid";
import { comoDia } from "../bandeja/pendiente";

type Row = Record<string, unknown>;

const comoOportunidad = (f: Row) => ({
  id: f.id,
  organizationId: f.organization_id,
  organizationName: f.organization_name ?? null,
  kind: f.kind,
  title: f.title,
  description: f.description ?? null,
  vacancies: f.vacancies,
  startsOn: comoDia(f.starts_on),
  endsOn: comoDia(f.ends_on),
  applicationsCloseOn: comoDia(f.applications_close_on),
  subjectType: f.subject_type ?? null,
  subjectId: f.subject_id ?? null,
  status: f.status,
});

const comoPostulacion = (f: Row) => ({
  id: f.id,
  opportunityId: f.opportunity_id,
  applicantName: f.full_name ?? null,
  applicantOrganizationName: f.applicant_organization_name ?? null,
  motivation: f.motivation ?? null,
  status: f.status,
  selectedAt: f.selected_at ?? null,
  rejectedReason: f.rejected_reason ?? null,
  createdAt: f.created_at,
});

const comoAsignacion = (f: Row) => ({
  id: f.id,
  applicationId: f.application_id,
  opportunityId: f.opportunity_id ?? null,
  applicantName: f.full_name ?? null,
  opportunityTitle: f.opportunity_title ?? null,
  subjectType: f.subject_type ?? null,
  subjectId: f.subject_id ?? null,
  publisherOrganizationId: f.publisher_organization_id ?? null,
  startsOn: comoDia(f.starts_on),
  endsOn: comoDia(f.ends_on),
  status: f.status,
  closingNote: f.closing_note ?? null,
});

/**
 * #314 grupo 2 · interina I-30. Postular queda CERRADO hasta que el dueño
 * decida quién postula: 403 con un mensaje que dice qué pasó y qué hacer.
 *
 * Es una guarda, y no la primera línea del handler, para que corra antes que
 * todo lo demás salvo la sesión: los guardias globales (sesión y política,
 * `PolicyGuard`) van primero, y después ésta, ANTES del interceptor de
 * idempotencia (que guardaría la clave) y de los pipes (el id de ruta, el
 * cuerpo). Así la respuesta no depende de la oportunidad que se nombre ni del
 * cuerpo —tampoco del `applicantPersonId` de #364, cuyo 400 sigue en el
 * servicio para el día que se abra— y nada se escribe.
 */
@Injectable()
export class PostulacionCerrada implements CanActivate {
  canActivate(): boolean {
    throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, practicas.MENSAJE_POSTULACION_CERRADA);
  }
}

@Controller("internships")
export class InternshipsController {
  /** RF-001. */
  @Post("opportunities")
  @HttpCode(201)
  @RequirePolicy("internship.manage")
  async crear(@Body() body: practicas.OportunidadInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoOportunidad(
      await enTransaccion((tx) => practicas.crearOportunidad(tx, ctx, body ?? {})),
    );
  }

  /** Las propias y las publicadas de las demás: lo que la política deja ver. */
  /*
   * Acotado con la MISMA forma que el resto: `X-Total-Count` mas `limit`/`offset`.
   * El frontend YA mandaba `limit` via `conTope` y esto lo IGNORABA: la pantalla
   * creia estar acotando y no lo estaba.
   *
   * `passthrough: true`: sin el, tocar `res` hace que Nest deje de serializar.
   */
  @Get("opportunities")
  @RequirePolicy("internship.view")
  async listar(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
    @Query("subjectType") subjectType?: string,
    @Query("subjectId") subjectId?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);
    const filtro = { subjectType, subjectId };
    const { filas, total } = await enTransaccion(async (tx) => ({
      filas: await practicas.listarOportunidades(tx, ctx, {
        limite,
        desplazamiento,
        ...filtro,
      }),
      // Mismo WHERE que la página (Oleada A / D13).
      total: await practicas.contarOportunidades(tx, ctx, filtro),
    }));
    // El total es EXACTO sin escritura concurrente y APROXIMADO con ella: en READ
    // COMMITTED el conteo y la pagina son dos instantaneas distintas. Aceptado por
    // escrito en ADR-074 (#117, B-04) en vez de subir a REPEATABLE READ, que
    // cambiaria un desajuste de una fila por un error de serializacion visible.
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas.map(comoOportunidad);
  }

  @Post("opportunities/:id/actions/publish")
  @HttpCode(200)
  @RequirePolicy("internship.manage")
  async publicar(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { applicationsCloseOn?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoOportunidad(
      await enTransaccion((tx) => practicas.publicarOportunidad(tx, ctx, id, body ?? {})),
    );
  }

  /**
   * RF-005 · #364. Postula la persona de la SESIÓN, en la organización del
   * contexto: el cuerpo no dice quién (ADR-026). Un `applicantPersonId` en el
   * cuerpo es 400; el servicio explica por qué.
   *
   * CERRADA desde #314 g2 (I-30): `PostulacionCerrada` responde 403 antes de
   * llegar aquí. El cuerpo de abajo se conserva para el día que se abra.
   */
  @Post("opportunities/:id/applications")
  @HttpCode(201)
  @RequirePolicy("internship.apply")
  @UseGuards(PostulacionCerrada)
  async postular(
    @Param("id", IdDeRuta) id: string,
    @Body() body: practicas.PostulacionInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) => practicas.registrarPostulacion(tx, ctx, id, body ?? {}));
    const filas = await enTransaccion((tx) => practicas.listarPostulaciones(tx, ctx, id));
    return filas.map(comoPostulacion);
  }

  /** RF-009: RLS ya decidió quién ve esto. */
  @Get("opportunities/:id/applications")
  @RequirePolicy("internship.view")
  async postulaciones(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => practicas.listarPostulaciones(tx, ctx, id));
    return filas.map(comoPostulacion);
  }

  /** RF-006. Sólo quien publicó; el servicio lo comprueba. */
  @Post("applications/:id/actions/select")
  @HttpCode(200)
  @RequirePolicy("internship.manage")
  async seleccionar(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoPostulacion(
      await enTransaccion((tx) => practicas.seleccionarPostulacion(tx, ctx, id)),
    );
  }

  @Post("applications/:id/actions/discard")
  @HttpCode(200)
  @RequirePolicy("internship.manage")
  async descartar(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { reason?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoPostulacion(
      await enTransaccion((tx) =>
        practicas.descartarPostulacion(tx, ctx, id, String(body?.reason ?? "")),
      ),
    );
  }

  /** RF-007. */
  @Post("applications/:id/assignment")
  @HttpCode(201)
  @RequirePolicy("internship.manage")
  async asignar(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { startsOn?: string; endsOn?: string; tutorMembershipId?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoAsignacion(
      await enTransaccion((tx) => practicas.crearAsignacion(tx, ctx, id, body ?? {})),
    );
  }

  @Get("assignments")
  @RequirePolicy("internship.view")
  async asignaciones(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => practicas.listarAsignaciones(tx, ctx));
    return filas.map(comoAsignacion);
  }

  /** RF-008. Append-only: se emite, no se corrige encima. */
  @Post("assignments/:id/checkpoints")
  @HttpCode(201)
  @RequirePolicy("internship.view")
  async seguimiento(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { occurredOn?: string; kind?: string; summary?: string; score?: number },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const f = await enTransaccion((tx) =>
      practicas.registrarSeguimiento(tx, ctx, id, body ?? {}),
    );
    return { id: f.id, occurredOn: comoDia(f.occurred_on), kind: f.kind, summary: f.summary, score: f.score };
  }

  @Get("assignments/:id/checkpoints")
  @RequirePolicy("internship.view")
  async listarSeguimiento(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => practicas.listarSeguimiento(tx, ctx, id));
    return filas.map((f) => ({
      id: f.id,
      occurredOn: comoDia(f.occurred_on),
      kind: f.kind,
      summary: f.summary,
      score: f.score ?? null,
    }));
  }

  @Post("assignments/:id/actions/close")
  @HttpCode(200)
  @RequirePolicy("internship.manage")
  async cerrar(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { status?: string; note?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoAsignacion(
      await enTransaccion((tx) =>
        practicas.cerrarAsignacion(
          tx,
          ctx,
          id,
          String(body?.status ?? ""),
          String(body?.note ?? ""),
        ),
      ),
    );
  }
}
