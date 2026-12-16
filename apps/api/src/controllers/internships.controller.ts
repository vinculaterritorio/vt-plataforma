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
  Put,
  Patch,
  Body,
  Param,
  Req,
  HttpCode,
  Res,
  Query,
  Injectable,
  UseGuards,
  type CanActivate,
} from "@nestjs/common";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { Request, Response } from "express";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import * as practicas from "../modules/internships/internship.service";
import * as oferta from "../modules/internships/oferta.service";
import * as estudiantes from "../modules/internships/estudiantes.service";
import * as informes from "../modules/internships/informes.service";
import * as informesIa from "../modules/internships/informes-ia.service";
import * as puente from "../modules/internships/puente.service";
import * as marco from "../modules/internships/marco.service";
import {
  AiNoDisponible,
  AgenteNoConfigurado,
  cacheDeAgentes,
  obtenerAgente,
  obtenerAsistentePara,
  registrarInteraccion,
} from "../modules/ai";
import {
  crearProyecto,
  sumarOrganizacion,
} from "../modules/projects/project.service";
import { withInvitationContext, withTenantContext } from "@vt/auth";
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
  hostArea: f.host_area ?? null,
  unitId: f.unit_id ?? null,
  frameworkId: f.framework_id ?? null,
  hoursRequired: f.hours_required ?? null,
  durationWeeks: f.duration_weeks ?? null,
  status: f.status,
});

const comoMarco = (f: Row) => ({
  id: f.id,
  universityOrganizationId: f.university_organization_id,
  companyOrganizationId: f.company_organization_id,
  universityName: f.university_name ?? null,
  companyName: f.company_name ?? null,
  agreementId: f.agreement_id ?? null,
  status: f.status,
  notes: f.notes ?? null,
  createdAt: f.created_at,
  updatedAt: f.updated_at,
});

const comoCarrera = (f: Row) => ({
  id: f.id,
  organizationId: f.organization_id,
  organizationName: f.organization_name ?? null,
  unitId: f.unit_id ?? null,
  name: f.name,
  level: f.level,
  campus: f.campus ?? null,
  taxonomyId: f.taxonomy_id ?? null,
  status: f.status,
});

const comoCupo = (f: Row) => ({
  id: f.id,
  programId: f.program_id,
  programName: f.program_name ?? null,
  organizationId: f.organization_id,
  period: f.period,
  kinds: f.kinds,
  studentsMin: f.students_min,
  studentsMax: f.students_max,
  durationWeeks: f.duration_weeks ?? null,
  hoursRequired: f.hours_required ?? null,
  startsFrom: comoDia(f.starts_from),
  conditions: f.conditions ?? null,
  visibility: f.visibility,
  status: f.status,
  publishedAt: f.published_at ?? null,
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
 * B2 · D14: postular institucional queda abierto SÓLO para universidades.
 * Cualquier otro tipo recibe el mismo 403 de I-30 ANTES de validar el id
 * (no debe filtrar existencia). #480: `channel=student` deja pasar; el
 * servicio decide con allow_student_apply.
 */
@Injectable()
export class PostulacionCerrada implements CanActivate {
  canActivate(context: import("@nestjs/common").ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      body?: { channel?: string };
      context?: { organizationKind?: string };
    }>();
    if (String(req.body?.channel ?? "").trim() === "student") return true;
    if (req.context?.organizationKind === "universidad") return true;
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

  /** B5 · D24-b: proyecto colaborativo reutilizando project + PO. */
  @Post("actions/propose-collaborative-project")
  @HttpCode(201)
  @RequirePolicy("internship.manage")
  async proponerProyectoColaborativo(
    @Body() body: puente.PropuestaColaborativaInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const out = await enTransaccion(async (tx) => {
      const v = await puente.validarPropuestaColaborativa(tx, ctx, body ?? {});
      const crear = () =>
        crearProyecto(tx, ctx, {
          title: v.title,
          ...(v.summary !== undefined ? { summary: v.summary } : {}),
          ...(v.challengeId ? { challengeId: v.challengeId } : {}),
        });
      // withTenantContext no limpia vt.alcance; se fija invitacion antes del
      // SELECT interno de crearProyecto cuando quien propone es la invitada.
      const project = v.usarAlcanceInvitacion
        ? await withInvitationContext(tx, ctx, async () => crear())
        : await crear();
      await sumarOrganizacion(
        tx,
        ctx,
        String(project.id),
        v.partnerOrganizationId,
        v.partnerRole,
      );
      return {
        project,
        partnerOrganizationId: v.partnerOrganizationId,
        partnerRole: v.partnerRole,
      };
    });
    return {
      id: out.project.id,
      title: out.project.title,
      summary: out.project.summary ?? null,
      challengeId: out.project.challenge_id ?? null,
      status: out.project.status,
      partnerOrganizationId: out.partnerOrganizationId,
      partnerRole: out.partnerRole,
      aviso:
        "Proyecto creado y la organización contraparte quedó sumada. Puedes anclar una práctica o tesis a este proyecto desde Oportunidades.",
    };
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
    @Query("programId") programId?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);
    const filtro = {
      ...(subjectType !== undefined ? { subjectType } : {}),
      ...(subjectId !== undefined ? { subjectId } : {}),
      ...(programId !== undefined ? { programId } : {}),
    };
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

  /** B1 · D16: carreras propias o activas del ecosistema. */
  @Get("programs")
  @RequirePolicy("internship.view")
  async listarCarreras(
    @Req() req: Request,
    @Query("organizationId") organizationId?: string,
    @Query("taxonomyId") taxonomyId?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      oferta.listarCarreras(tx, ctx, {
        ...(organizationId !== undefined ? { organizationId } : {}),
        ...(taxonomyId !== undefined ? { taxonomyId } : {}),
      }),
    );
    return filas.map(comoCarrera);
  }

  @Post("programs")
  @HttpCode(201)
  @RequirePolicy("internship.supply.manage")
  async crearCarrera(@Body() body: oferta.CarreraInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoCarrera(
      await enTransaccion((tx) => oferta.crearCarrera(tx, ctx, body ?? {})),
    );
  }

  @Patch("programs/:id")
  @HttpCode(200)
  @RequirePolicy("internship.supply.manage")
  async editarCarrera(
    @Param("id", IdDeRuta) id: string,
    @Body() body: oferta.CarreraInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoCarrera(
      await enTransaccion((tx) => oferta.editarCarrera(tx, ctx, id, body ?? {})),
    );
  }

  @Post("programs/:id/actions/archive")
  @HttpCode(200)
  @RequirePolicy("internship.supply.manage")
  async archivarCarrera(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoCarrera(
      await enTransaccion((tx) => oferta.archivarCarrera(tx, ctx, id)),
    );
  }

  /** B1 · D17: cupos en rango. */
  @Get("supply")
  @RequirePolicy("internship.view")
  async listarCupos(
    @Req() req: Request,
    @Query("period") period?: string,
    @Query("programId") programId?: string,
    @Query("kind") kind?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      oferta.listarCupos(tx, ctx, {
        ...(period !== undefined ? { period } : {}),
        ...(programId !== undefined ? { programId } : {}),
        ...(kind !== undefined ? { kind } : {}),
      }),
    );
    return filas.map(comoCupo);
  }

  @Post("supply")
  @HttpCode(201)
  @RequirePolicy("internship.supply.manage")
  async crearCupo(@Body() body: oferta.CupoInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoCupo(
      await enTransaccion((tx) => oferta.crearCupo(tx, ctx, body ?? {})),
    );
  }

  @Patch("supply/:id")
  @HttpCode(200)
  @RequirePolicy("internship.supply.manage")
  async editarCupo(
    @Param("id", IdDeRuta) id: string,
    @Body() body: oferta.CupoInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoCupo(
      await enTransaccion((tx) => oferta.editarCupo(tx, ctx, id, body ?? {})),
    );
  }

  @Post("supply/:id/actions/publish")
  @HttpCode(200)
  @RequirePolicy("internship.supply.manage")
  async publicarCupo(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoCupo(
      await enTransaccion((tx) => oferta.publicarCupo(tx, ctx, id)),
    );
  }

  @Post("supply/:id/actions/close")
  @HttpCode(200)
  @RequirePolicy("internship.supply.manage")
  async cerrarCupo(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoCupo(
      await enTransaccion((tx) => oferta.cerrarCupo(tx, ctx, id)),
    );
  }

  @Put("opportunities/:id/programs")
  @HttpCode(200)
  @RequirePolicy("internship.manage")
  async dirigirCarreras(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { programIds?: string[] },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      oferta.reemplazarCarrerasDeOportunidad(tx, ctx, id, body?.programIds ?? []),
    );
    return filas.map((f) => ({
      opportunityId: f.opportunity_id,
      programId: f.program_id,
    }));
  }

  @Put("opportunities/:id/areas")
  @HttpCode(200)
  @RequirePolicy("internship.manage")
  async dirigirAreas(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { taxonomyIds?: string[] },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      oferta.reemplazarAreasDeOportunidad(tx, ctx, id, body?.taxonomyIds ?? []),
    );
    return filas.map((f) => ({
      opportunityId: f.opportunity_id,
      taxonomyId: f.taxonomy_id,
    }));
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

  /** #478: marcos de prácticas univ↔empresa. */
  @Get("frameworks")
  @RequirePolicy("internship.view")
  async listarMarcos(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => marco.listarMarcos(tx, ctx));
    return filas.map(comoMarco);
  }

  @Post("frameworks")
  @HttpCode(201)
  @RequirePolicy("internship.manage")
  async crearMarco(@Body() body: marco.MarcoInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoMarco(
      await enTransaccion((tx) => marco.crearMarco(tx, ctx, body ?? {})),
    );
  }

  @Post("frameworks/:id/actions/terminate")
  @HttpCode(200)
  @RequirePolicy("internship.manage")
  async terminarMarco(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoMarco(await enTransaccion((tx) => marco.terminarMarco(tx, ctx, id)));
  }

  /**
   * RF-005 · B2 · D14. La universidad postula con `{ enrollmentId, motivation }`.
   * `applicantPersonId` sigue siendo 400 (#364). Empresas y demás: 403 (guarda).
   * #480: con `channel=student` y flag A, postula la persona de la sesión.
   */
  @Post("opportunities/:id/applications")
  @HttpCode(201)
  @RequirePolicy("internship.apply")
  @UseGuards(PostulacionCerrada)
  async postular(
    @Param("id", IdDeRuta) id: string,
    @Body() body: practicas.PostulacionInput & { channel?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const channel = String(body?.channel ?? "").trim();
    if (channel === "student") {
      await enTransaccion((tx) =>
        practicas.postularComoEstudiante(tx, ctx, id, body ?? {}),
      );
    } else {
      await enTransaccion((tx) => practicas.registrarPostulacion(tx, ctx, id, body ?? {}));
    }
    const filas = await enTransaccion((tx) => practicas.listarPostulaciones(tx, ctx, id));
    return filas.map(comoPostulacion);
  }

  /** #479 Modo C: empresa registra alumno ya tomado → seleccionada + assignment. */
  @Post("opportunities/:id/actions/register-taken-student")
  @HttpCode(201)
  @RequirePolicy("internship.manage")
  async registrarAlumnoTomado(
    @Param("id", IdDeRuta) id: string,
    @Body() body: practicas.RegistroEmpresaInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) =>
      practicas.registrarAlumnoPorEmpresa(tx, ctx, id, body ?? {}),
    );
    return comoAsignacion(fila);
  }

  /** B2 · D19: estudiantes de la universidad. */
  @Get("students")
  @RequirePolicy("internship.students.manage")
  async listarEstudiantes(
    @Req() req: Request,
    @Query("programId") programId?: string,
    @Query("period") period?: string,
    @Query("status") status?: string,
    @Query("cohortYear") cohortYear?: string,
    @Query("programYear") programYear?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filtro: {
      programId?: string;
      period?: string;
      status?: string;
      cohortYear?: string;
      programYear?: string;
    } = {};
    if (programId !== undefined) filtro.programId = programId;
    if (period !== undefined) filtro.period = period;
    if (status !== undefined) filtro.status = status;
    if (cohortYear !== undefined) filtro.cohortYear = cohortYear;
    if (programYear !== undefined) filtro.programYear = programYear;
    const filas = await enTransaccion((tx) =>
      estudiantes.listarEstudiantes(tx, ctx, filtro),
    );
    return filas.map((f) => ({
      id: f.id,
      personId: f.person_id,
      fullName: f.full_name ?? null,
      programId: f.program_id,
      programName: f.program_name ?? null,
      period: f.period,
      status: f.status,
      consentRecordedAt: f.consent_recorded_at ?? null,
      cohortYear: f.cohort_year ?? null,
      programYear: f.program_year ?? null,
      expectedGraduationYear: f.expected_graduation_year ?? null,
    }));
  }

  @Post("students")
  @HttpCode(201)
  @RequirePolicy("internship.students.manage")
  async altaEstudiante(
    @Body() body: estudiantes.AltaEstudianteInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const f = await enTransaccion((tx) => estudiantes.altaEstudiante(tx, ctx, body ?? {}));
    return {
      id: f.id,
      personId: f.person_id,
      fullName: f.full_name ?? null,
      programId: f.program_id,
      period: f.period,
      status: f.status,
      consentRecordedAt: f.consent_recorded_at ?? null,
      cohortYear: f.cohort_year ?? null,
      programYear: f.program_year ?? null,
      expectedGraduationYear: f.expected_graduation_year ?? null,
    };
  }

  @Post("students/:id/actions/record-consent")
  @HttpCode(200)
  @RequirePolicy("internship.students.manage")
  async consentimientoEstudiante(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const f = await enTransaccion((tx) => estudiantes.registrarConsentimiento(tx, ctx, id));
    return {
      id: f.id,
      personId: f.person_id,
      fullName: f.full_name ?? null,
      programId: f.program_id,
      period: f.period,
      status: f.status,
      consentRecordedAt: f.consent_recorded_at ?? null,
    };
  }

  @Post("students/:id/actions/withdraw")
  @HttpCode(200)
  @RequirePolicy("internship.students.manage")
  async retirarEstudiante(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const f = await enTransaccion((tx) => estudiantes.retirarEstudiante(tx, ctx, id));
    return { id: f.id, status: f.status, withdrawnAt: f.withdrawn_at ?? null };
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

  // ── B3 · plantillas e informes (D20–D22, D25) ──────────────────────────

  @Get("templates")
  @RequirePolicy("internship.view")
  async plantillas(
    @Req() req: Request,
    @Query("status") status?: string,
    @Query("audience") audience?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      informes.listarPlantillas(tx, ctx, {
        ...(status !== undefined ? { status } : {}),
        ...(audience !== undefined ? { audience } : {}),
      }),
    );
    return filas.map(comoPlantilla);
  }

  @Post("templates")
  @HttpCode(201)
  @RequirePolicy("internship.templates.manage")
  async crearPlantilla(@Body() body: informes.PlantillaInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoPlantilla(
      await enTransaccion((tx) => informes.crearPlantilla(tx, ctx, body ?? {})),
    );
  }

  @Patch("templates/:id")
  @RequirePolicy("internship.templates.manage")
  async editarPlantilla(
    @Param("id", IdDeRuta) id: string,
    @Body() body: informes.PlantillaInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoPlantilla(
      await enTransaccion((tx) => informes.editarPlantilla(tx, ctx, id, body ?? {})),
    );
  }

  @Post("templates/:id/actions/publish")
  @HttpCode(200)
  @RequirePolicy("internship.templates.manage")
  async publicarPlantilla(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoPlantilla(
      await enTransaccion((tx) => informes.publicarPlantilla(tx, ctx, id)),
    );
  }

  @Post("templates/:id/actions/new-version")
  @HttpCode(201)
  @RequirePolicy("internship.templates.manage")
  async nuevaVersionPlantilla(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoPlantilla(
      await enTransaccion((tx) => informes.nuevaVersionPlantilla(tx, ctx, id)),
    );
  }

  @Get("templates/:id/criteria")
  @RequirePolicy("internship.view")
  async criterios(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => informes.listarCriterios(tx, ctx, id));
    return filas.map(comoCriterio);
  }

  @Get("assignments/:id/reports")
  @RequirePolicy("internship.view")
  async informesDeAsignacion(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => informes.listarInformes(tx, ctx, id));
    return filas.map(comoInforme);
  }

  @Post("assignments/:id/reports")
  @HttpCode(201)
  @RequirePolicy("internship.reports.write")
  async crearInforme(
    @Param("id", IdDeRuta) id: string,
    @Body() body: informes.InformeInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoInforme(
      await enTransaccion((tx) => informes.crearInforme(tx, ctx, id, body ?? {})),
    );
  }

  /**
   * B4 · D23: propone borrador por sección con IA (nunca nota ni firma).
   * Por defecto NO guarda: la propuesta vuelve a pantalla. Con `aceptar: true`
   * persiste en el borrador (o crea uno) y exige revisión humana antes de firmar.
   */
  @Post("assignments/:id/reports/actions/draft-with-ai")
  @HttpCode(200)
  @RequirePolicy("internship.reports.write")
  async borradorConIa(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { templateId?: string; periodLabel?: string; aceptar?: boolean },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const aceptar = body?.aceptar === true;
    const out = await enTransaccion(async (tx) => {
      const ctxBorrador = await informesIa.prepararContextoBorrador(
        tx,
        ctx,
        id,
        body ?? {},
      );

      let agente;
      try {
        agente = await obtenerAgente(tx, "AI-06", cacheDeAgentes());
      } catch (e) {
        if (e instanceof AgenteNoConfigurado) {
          throw new DomainError(
            ErrorCodes.AI_PROVIDER_UNAVAILABLE,
            "El asistente de borrador de informes no está disponible. Puedes redactar el informe a mano.",
          );
        }
        throw e;
      }
      if (!agente.enabled) {
        throw new DomainError(
          ErrorCodes.AI_PROVIDER_UNAVAILABLE,
          "El asistente de borrador de informes está deshabilitado. Puedes redactar el informe a mano.",
        );
      }

      const empezo = Date.now();
      let asistente: ReturnType<typeof obtenerAsistentePara> | undefined;
      let resultado: Awaited<ReturnType<ReturnType<typeof obtenerAsistentePara>["estructurar"]>>;
      try {
        asistente = obtenerAsistentePara(agente);
        resultado = await asistente.estructurar({
          title: "Informe de práctica",
          description: ctxBorrador.description,
          territory: null,
          userId: ctx.identityId,
        });
      } catch (e) {
        if (
          e instanceof AiNoDisponible ||
          (e instanceof Error && /AI_PROVIDER|GEMINI/i.test(e.message))
        ) {
          await registrarInteraccion(tx, ctx, {
            purpose: "AI-06",
            agentCode: "AI-06",
            promptVersion: agente.promptVersion,
            subjectType: "internship_assignment",
            subjectId: id,
            provider: asistente?.provider ?? "desconocido",
            model: asistente?.model ?? "desconocido",
            outcome: "no_disponible",
            latencyMs: Date.now() - empezo,
          }).catch(() => undefined);
          throw new DomainError(
            ErrorCodes.AI_PROVIDER_UNAVAILABLE,
            "La asistencia de IA no está disponible ahora. Puedes redactar el informe a mano.",
          );
        }
        throw e;
      }

      const drafts: informesIa.BorradorPorSeccion[] = ctxBorrador.secciones.map(
        (s, i) => {
          const sug = resultado.suggestions[i];
          const draft = sug
            ? informesIa.sinIdentidades(String(sug.text ?? ""))
            : `Borrador pendiente de revisión humana para «${s.title}».`;
          return {
            code: s.code,
            title: s.title,
            draft: draft || `Borrador de «${s.title}».`,
          };
        },
      );
      const content: Record<string, string> = {};
      for (const d of drafts) content[d.code] = d.draft;

      await registrarInteraccion(tx, ctx, {
        purpose: "AI-06",
        agentCode: "AI-06",
        promptVersion: agente.promptVersion,
        subjectType: "internship_assignment",
        subjectId: id,
        provider: resultado.provider,
        model: resultado.model,
        outcome: "ok",
        usage: resultado.usage as never,
        latencyMs: Date.now() - empezo,
      });

      const interaccion = await withTenantContext(tx, ctx, async (t) => {
        const filas = (await t.query(
          `SELECT id FROM ai_interaction
            WHERE organization_id = $1 AND subject_id = $2 AND purpose = 'AI-06'
            ORDER BY created_at DESC LIMIT 1`,
          [ctx.organizationId, id],
        )) as { id: string }[];
        return Array.isArray(filas) ? filas : [];
      });
      const aiInteractionId = interaccion[0] ? String(interaccion[0].id) : null;

      if (!aceptar) {
        return {
          report: null as Record<string, unknown> | null,
          sections: drafts,
          provider: resultado.provider,
          model: resultado.model,
          content,
          aiInteractionId,
          templateId: ctxBorrador.templateId,
          periodLabel: ctxBorrador.periodLabel,
        };
      }

      const persistido = await informesIa.persistirBorradorAsistido(tx, ctx, {
        assignmentId: ctxBorrador.assignmentId,
        templateId: ctxBorrador.templateId,
        periodLabel: ctxBorrador.periodLabel,
        content,
        drafts,
        aiInteractionId,
        provider: resultado.provider,
        model: resultado.model,
      });
      return {
        ...persistido,
        content,
        aiInteractionId,
        templateId: ctxBorrador.templateId,
        periodLabel: ctxBorrador.periodLabel,
      };
    });
    return {
      report: out.report ? comoInforme(out.report) : null,
      sections: out.sections,
      provider: out.provider,
      model: out.model,
      propuesta: !aceptar,
      aviso: aceptar
        ? "Borrador con asistencia de IA guardado. Revísalo y edítalo antes de firmar. La IA no pone nota ni firma."
        : "Esto es una propuesta de IA. Acéptala o descártala; no se guarda hasta que la aceptes. La IA no pone nota ni firma.",
    };
  }

  @Patch("reports/:id")
  @RequirePolicy("internship.reports.write")
  async editarInforme(
    @Param("id", IdDeRuta) id: string,
    @Body() body: informes.InformeInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoInforme(
      await enTransaccion((tx) => informes.editarInforme(tx, ctx, id, body ?? {})),
    );
  }

  @Post("reports/:id/actions/sign")
  @HttpCode(200)
  @RequirePolicy("internship.reports.write")
  async firmarInforme(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoInforme(await enTransaccion((tx) => informes.firmarInforme(tx, ctx, id)));
  }

  @Post("reports/:id/actions/receive")
  @HttpCode(200)
  @RequirePolicy("internship.reports.write")
  async recibirInforme(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoInforme(await enTransaccion((tx) => informes.recibirInforme(tx, ctx, id)));
  }

  @Get("reports/:id/scores")
  @RequirePolicy("internship.view")
  async puntajes(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => informes.listarPuntajes(tx, ctx, id));
    return filas.map(comoPuntaje);
  }
}

const comoPlantilla = (f: Row) => ({
  id: f.id,
  organizationId: f.organization_id,
  organizationName: f.organization_name ?? null,
  programId: f.program_id ?? null,
  code: f.code,
  version: Number(f.version),
  title: f.title,
  audience: f.audience,
  reportKind: f.report_kind,
  sections: f.sections,
  includesAttendance: f.includes_attendance === true,
  status: f.status,
  publishedAt: f.published_at ?? null,
  createdAt: f.created_at,
});

const comoCriterio = (f: Row) => ({
  id: f.id,
  templateId: f.template_id,
  code: f.code,
  label: f.label,
  descriptor: f.descriptor ?? null,
  weight: Number(f.weight),
  position: Number(f.position),
});

const comoInforme = (f: Row) => ({
  id: f.id,
  assignmentId: f.assignment_id,
  templateId: f.template_id,
  authorOrganizationId: f.author_organization_id,
  periodLabel: f.period_label,
  content: f.content,
  attendedHours: f.attended_hours === null || f.attended_hours === undefined
    ? null
    : Number(f.attended_hours),
  finalGrade: f.final_grade === null || f.final_grade === undefined
    ? null
    : Number(f.final_grade),
  status: f.status,
  aiAssisted: f.ai_assisted === true,
  humanReviewed: f.human_reviewed === true,
  signedAt: f.signed_at ?? null,
  receivedAt: f.received_at ?? null,
  createdAt: f.created_at,
});

const comoPuntaje = (f: Row) => ({
  reportId: f.report_id,
  criterionId: f.criterion_id,
  criterionLabel: f.criterion_label ?? null,
  criterionWeight:
    f.criterion_weight === null || f.criterion_weight === undefined
      ? null
      : Number(f.criterion_weight),
  score: Number(f.score),
  comment: f.comment ?? null,
});
