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
  Res,
} from "@nestjs/common";
import { Request, Response } from "express";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import * as projectService from "../modules/projects/project.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";
import { IdDeRuta, exigirIdDelCuerpo } from "../common/uuid";

type Row = Record<string, unknown>;

/**
 * Una columna `date` sale al cliente como `YYYY-MM-DD`, no como instante.
 *
 * `planned_on` y `met_on` son fechas de calendario: no tienen hora ni huso.
 * node-postgres las convierte a un `Date` a MEDIANOCHE LOCAL DEL SERVIDOR, y
 * `JSON.stringify` lo publica en UTC. El resultado, medido el 05-09-2026: la
 * base guarda `2026-12-01`, el API respondía `"2026-12-01T03:00:00.000Z"` y la
 * ficha abierta con el navegador en America/Lima leía «Comprometido para el
 * 30-11-2026». El día se movía según DÓNDE estuviera mirando la persona — y,
 * con el API desplegado en UTC y quien lee en Chile, se movería SIEMPRE.
 *
 * No se usa `toISOString()` porque eso vuelve a pasar por UTC, que es
 * exactamente el error: se toman los componentes locales, que son los que
 * node-postgres puso a partir de la fecha de calendario.
 */
const soloFecha = (valor: unknown): string | null => {
  if (valor == null) return null;
  if (valor instanceof Date) {
    const dos = (n: number) => String(n).padStart(2, "0");
    return `${valor.getFullYear()}-${dos(valor.getMonth() + 1)}-${dos(valor.getDate())}`;
  }
  return String(valor).slice(0, 10);
};

/** Forma de cara al cliente. Nunca se devuelve la fila cruda de la base. */
const comoProyecto = (fila: Row) => ({
  id: fila.id,
  title: fila.title,
  summary: fila.summary ?? null,
  status: fila.status,
  challengeId: fila.challenge_id ?? null,
  // `date`, no instante: mismo motivo que en `comoHito`.
  startedOn: soloFecha(fila.started_on),
  deadline: soloFecha(fila.deadline),
  closedAt: fila.closed_at ?? null,
  closureNote: fila.closure_note ?? null,
  createdAt: fila.created_at,
  updatedAt: fila.updated_at,
});

const comoHito = (fila: Row) => ({
  id: fila.id,
  projectId: fila.project_id,
  title: fila.title,
  plannedOn: soloFecha(fila.planned_on),
  metOn: soloFecha(fila.met_on),
  createdAt: fila.created_at,
});

const comoEntregable = (fila: Row) => ({
  id: fila.id,
  projectId: fila.project_id,
  title: fila.title,
  description: fila.description ?? null,
  status: fila.status,
  deliveredAt: fila.delivered_at ?? null,
  evidenceFileId: fila.evidence_file_id ?? null,
  createdAt: fila.created_at,
});

const comoRiesgo = (fila: Row) => ({
  id: fila.id,
  projectId: fila.project_id,
  description: fila.description,
  likelihood: fila.likelihood,
  impact: fila.impact,
  mitigation: fila.mitigation ?? null,
  status: fila.status,
  createdAt: fila.created_at,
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
  /*
   * Acotado con la MISMA forma que el resto: `X-Total-Count` mas `limit`/`offset`.
   * El total va CON el filtro puesto —lo garantiza `dondeDeProyecto`, compartido
   * entre contar y listar—, porque un total que cuenta otra cosa es peor que no
   * contar: afirma un numero falso en vez de callar.
   *
   * `passthrough: true`: sin el, tocar `res` hace que Nest deje de serializar.
   */
  @Get()
  @RequirePolicy("project.view")
  async listar(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query("status") status?: string,
    @Query("q") q?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);
    const { filas, total } = await enTransaccion(async (tx) => ({
      filas: await projectService.listarProyectos(tx, ctx, { status, q }, { limite, desplazamiento }),
      total: await projectService.contarProyectos(tx, ctx, { status, q }),
    }));
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas.map(comoProyecto);
  }

  @Get(":id")
  @RequirePolicy("project.view")
  async obtener(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoProyecto(await enTransaccion((tx) => projectService.obtenerProyecto(tx, ctx, id)));
  }

  /** RF-008 y RF-009: pausar y reactivar son este mismo cambio. */
  @Patch(":id/status")
  @RequirePolicy("project.update")
  async cambiarEstado(
    @Param("id", IdDeRuta) id: string,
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
    @Param("id", IdDeRuta) id: string,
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
    @Param("id", IdDeRuta) id: string,
    @Body() body: { membershipId?: string; role?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    // Vacía o malformada reventaba el SELECT del servicio con 22P02 (QA de #223; #284).
    const membershipId = exigirIdDelCuerpo(body?.membershipId, {
      falta: "Falta la persona (membershipId): elígela entre las candidatas del proyecto.",
      noExiste: "Esa membresía no existe.",
    });
    await enTransaccion((tx) =>
      projectService.agregarMiembro(tx, ctx, id, membershipId, String(body?.role ?? "")),
    );
    return { ok: true };
  }

  /**
   * RF-003. Las organizaciones que no son la duena: co-ejecutoras, beneficiarias,
   * financiadoras, colaboradoras. Esto es lo que hace alcanzable la regla de
   * `agregarMiembro`: hasta ahora nadie podia escribir en project_organization,
   * asi que el conjunto de organizaciones permitidas nunca crecia.
   */
  @Post(":id/organizations")
  @HttpCode(201)
  @RequirePolicy("project.update")
  async sumarOrganizacion(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { organizationId?: string; role?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    // Vacía o malformada reventaba el SELECT del servicio con 22P02 (QA de #223; #284).
    const organizationId = exigirIdDelCuerpo(body?.organizationId, {
      falta: "Falta la organización (organizationId): elige la que se suma al proyecto.",
      noExiste: "Esa organización no existe.",
    });
    await enTransaccion((tx) =>
      projectService.sumarOrganizacion(tx, ctx, id, organizationId, String(body?.role ?? "")),
    );
    return { ok: true };
  }

  @Get(":id/organizations")
  @RequirePolicy("project.view")
  async listarOrganizaciones(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      projectService.listarOrganizaciones(tx, ctx, id),
    );
    return filas.map((f) => ({
      organizationId: f.organization_id,
      organizationName: f.legal_name,
      role: f.role,
      addedAt: f.added_at,
    }));
  }

  /** RF-004, lado lectura. */
  @Get(":id/members")
  @RequirePolicy("project.view")
  async listarMiembros(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => projectService.listarMiembros(tx, ctx, id));
    return filas.map((f) => ({
      membershipId: f.membership_id,
      fullName: f.full_name,
      organizationName: f.legal_name,
      membershipRole: f.membership_role,
      role: f.role,
      addedAt: f.added_at,
    }));
  }

  /** Quien PUEDE entrar: duena mas las organizaciones ya sumadas (RF-004). */
  @Get(":id/candidate-members")
  @RequirePolicy("project.update")
  async listarCandidatos(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => projectService.listarCandidatos(tx, ctx, id));
    return filas.map((f) => ({
      membershipId: f.id,
      fullName: f.full_name,
      organizationName: f.legal_name,
      membershipRole: f.membership_role,
    }));
  }

  // ── hitos, entregables y riesgos ──────────────────────────────────────────
  // Sólo las colecciones cuelgan del proyecto. Las acciones sobre un hijo viven
  // en `ProjectItemsController`, junto al recurso que modifican.

  /** RF-005. */
  @Post(":id/milestones")
  @HttpCode(201)
  @RequirePolicy("project.update")
  async crearHito(
    @Param("id", IdDeRuta) id: string,
    @Body() body: projectService.HitoInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoHito(
      await enTransaccion((tx) => projectService.crearHito(tx, ctx, id, body ?? {})),
    );
  }

  @Get(":id/milestones")
  @RequirePolicy("project.view")
  async listarHitos(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return (await enTransaccion((tx) => projectService.listarHitos(tx, ctx, id))).map(comoHito);
  }

  /** RF-006. */
  @Post(":id/deliverables")
  @HttpCode(201)
  @RequirePolicy("project.update")
  async crearEntregable(
    @Param("id", IdDeRuta) id: string,
    @Body() body: projectService.EntregableInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoEntregable(
      await enTransaccion((tx) => projectService.crearEntregable(tx, ctx, id, body ?? {})),
    );
  }

  @Get(":id/deliverables")
  @RequirePolicy("project.view")
  async listarEntregables(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return (await enTransaccion((tx) => projectService.listarEntregables(tx, ctx, id))).map(
      comoEntregable,
    );
  }

  /** RF-007. */
  @Post(":id/risks")
  @HttpCode(201)
  @RequirePolicy("project.update")
  async registrarRiesgo(
    @Param("id", IdDeRuta) id: string,
    @Body() body: projectService.RiesgoInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoRiesgo(
      await enTransaccion((tx) => projectService.registrarRiesgo(tx, ctx, id, body ?? {})),
    );
  }

  @Get(":id/risks")
  @RequirePolicy("project.view")
  async listarRiesgos(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return (await enTransaccion((tx) => projectService.listarRiesgos(tx, ctx, id))).map(comoRiesgo);
  }
}

/**
 * Acciones sobre un hito, un entregable o un riesgo concretos.
 *
 * Van fuera de `/projects/:id/` a propósito: el servicio los localiza por su
 * propio identificador y RLS ya los acota al tenant, así que un prefijo con el
 * proyecto sería decorativo — y una URL decorativa es una URL que puede mentir.
 * Nadie compararía que el hito del cuerpo pertenece al proyecto de la ruta.
 */
@Controller()
export class ProjectItemsController {
  /** RF-005. Cumplir sella `met_on`; `planned_on` no se toca. */
  @Post("milestones/:id/actions/meet")
  @HttpCode(200)
  @RequirePolicy("project.update")
  async cumplirHito(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { metOn?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoHito(
      await enTransaccion((tx) => projectService.cumplirHito(tx, ctx, id, body?.metOn)),
    );
  }

  /** RF-006. La evidencia se comprueba visible: la clave foránea no la filtra. */
  @Post("deliverables/:id/actions/deliver")
  @HttpCode(200)
  @RequirePolicy("project.update")
  async entregar(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { evidenceFileId?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoEntregable(
      await enTransaccion((tx) =>
        projectService.entregarEntregable(tx, ctx, id, body?.evidenceFileId),
      ),
    );
  }

  /** RF-007. Mitigar, materializar y cerrar son este mismo cambio. */
  @Patch("risks/:id/status")
  @RequirePolicy("project.update")
  async cambiarEstadoRiesgo(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { status?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoRiesgo(
      await enTransaccion((tx) =>
        projectService.cambiarEstadoRiesgo(tx, ctx, id, String(body?.status ?? "")),
      ),
    );
  }
}

