/**
 * AdminMembershipsController — R-2 (gobernanza/OBJETIVO_SAAS.md): mantenedor
 * de membresías de LA ORGANIZACIÓN DEL CONTEXTO ACTIVO. Contrato: openapi.yaml
 * /admin/*.
 *
 * QUIÉN PUEDE — #342, decisión del dueño del 07-10-2026 (L-196): «nadie puede
 * administrar o auto administrar su organización; ese rol y acción sólo queda
 * disponible para la administración».
 *
 *   · Todo lo que ESCRIBE (dar, cambiar el rol, revocar, reactivar, sustituir,
 *     invitar, retirar una invitación), más las invitaciones pendientes, el
 *     historial de sustituciones y el buscador de personas: `membership.manage`,
 *     que el PolicyGuard concede sólo a quien administra la plataforma
 *     (`ctx.platformAdmin`) y tiene esta organización como contexto. Ningún rol
 *     de organización, tampoco los gestores que lo hacían hasta #342.
 *   · La lista de quienes integran la organización: `membership.view`
 *     (interina). La siguen leyendo gestor institucional y gestor regional, y
 *     la plataforma.
 *
 * Las rutas son las mismas de antes; cambió quién las puede usar.
 *
 * Invariantes:
 * - La organización administrada SIEMPRE es ctx.organizationId (ADR-026);
 *   ningún organizationId del cliente tiene autoridad.
 * - Cada query del repositorio lleva WHERE organization_id = ctx.organizationId
 *   y, desde #254 (0073, ADR-076), la RLS de escritura de membership lo exige
 *   también en la base: por eso toda transacción abre con el inquilino del
 *   contexto (`enSuOrganizacion`).
 * - Revocar/reactivar = UPDATE de status; DELETE no existe (0005).
 * - Toda mutación audita (MembershipCreated/Revoked/Reactivated) en la MISMA
 *   transacción — si la evidencia no entra, el cambio no se comitea (CB3-1).
 * - Membresía de otra organización → 404 indistinguible (B3 §33).
 * - Rol y tipo de organización van atados (#333, I-4): dar, invitar, cambiar o
 *   reactivar con un rol que no es el del tipo de ESTA organización se rechaza
 *   con una frase que dice cuál corresponde (`common/rol-y-tipo.ts`). La base
 *   lo impone por su cuenta (disparador de la 0085).
 *
 * Semántica de alta (POST): el UNIQUE (vt_identity, org, role) del DDL
 * 0001:56 hace que "crear" una membresía revocada del mismo rol sea una
 * REACTIVACIÓN (UPDATE status → active, 200 + MembershipReactivated), no una
 * fila nueva: la historia de la membresía es una sola. Activa/suspendida del
 * mismo rol → 409 VT_CONFLICT.
 *
 * PII: la lista expone person.full_name SOLO a quien tiene `membership.view`
 * —gestores de la propia organización y la plataforma— (PROPUESTA de producto
 * R-2, pendiente de ratificación; desde #342 leerla ya no implica administrar).
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  Res,
  HttpCode,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Request, Response } from "express";
import type { RequestContext } from "@vt/contracts";
import { withTenantContext, withTx, type Tx } from "@vt/auth";
import { RequirePolicy } from "../guards/policy.guard";
import { IdDeRuta } from "../common/uuid";
import { domainCtx } from "./support";
import { resolveIdentity } from "../db/identity.repository";
import {
  invitar,
  listarPendientes,
  retirar,
  retirarInvitacionesDelPuesto,
  correosDeIdentidad,
} from "../db/membresia-pendiente.repository";
import { registrarEvento } from "../modules/audit/audit.service";
import {
  sustituirOperador,
  listarSustituciones,
  type SustitucionInput,
} from "../modules/organizations/substitution.service";
import {
  listMembershipsOfOrg,
  findMembershipInOrg,
  findByIdentityOrgRole,
  identityExists,
  insertActiveMembership,
  setMembershipStatus,
  searchPersons,
  contarPersons,
} from "../db/admin-membership.repository";
import { updateMembershipRole } from "../db/platform-admin.repository";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import {
  conLaReglaDeLaBase,
  exigirMembresiaEnRegla,
  exigirRolDelTipo,
} from "../common/rol-y-tipo";

/** Catálogo canónico (data/roles.md §1 = CHECK físico 0004). */
const ROLE_CATALOG = [
  "gestor_institucional",
  "gestor_regional",
  "representante_empresarial",
] as const;

const cid = (req: Request): string =>
  ((req as unknown as { correlationId?: string }).correlationId as string) || "";

/**
 * `withTx` con el inquilino del contexto fijado ANTES de la primera sentencia.
 *
 * #254 (0073): `membership` se escribe sólo en la organización de
 * `vt.organization_id`. Antes esta clase abría `withTx` sin inquilino, hacía el
 * UPDATE y DESPUÉS `registrarEvento` fijaba el tenant para auditar: con la RLS
 * nueva ese UPDATE afectaría a CERO filas sin error y se auditaría un cambio
 * que no ocurrió. La organización es la del contexto (ADR-026), nunca del
 * cliente.
 */
const enSuOrganizacion = <T>(ctx: RequestContext, fn: (tx: Tx) => Promise<T>): Promise<T> =>
  // #333: si alguna escritura llegara a la base con un rol que no corresponde
  // al tipo de la organización, el rechazo del disparador sale como 409 con su
  // frase y no como 500. Cada ruta pregunta antes; esto es la red de debajo.
  conLaReglaDeLaBase(() => withTx((tx) => withTenantContext(tx, ctx, fn)));

@Controller("admin")
export class AdminMembershipsController {
  /**
   * Todas las membresías (activas Y revocadas) de la org del contexto.
   *
   * Es la ÚNICA ruta de este controlador que no pide `membership.manage` (#342,
   * interina): leer con quién se comparte la organización no es administrarla.
   * Quién la lee, en `MEMBERSHIP_VIEW_ROLES` del guard.
   */
  @Get("memberships")
  @RequirePolicy("membership.view")
  async listMemberships(@Req() req: Request) {
    const ctx = await domainCtx(req);
    return enSuOrganizacion(ctx, (tx) => listMembershipsOfOrg(tx, ctx.organizationId));
  }

  /**
   * Alta de membresía ACTIVA en la org del contexto.
   * 201 fila nueva · 200 reactivación de una revocada del mismo rol ·
   * 409 ya existe activa/suspendida · 404 identidad inexistente · 400 rol inválido.
   */
  @Post("memberships")
  @RequirePolicy("membership.manage")
  async createMembership(
    @Body() body: { vtIdentityId?: string; role?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ctx = await domainCtx(req);
    const vtIdentityId = String(body?.vtIdentityId ?? "");
    const role = String(body?.role ?? "");

    // Validación de aplicación ADEMÁS del CHECK físico (0004): el error debe
    // decir qué pasó y qué hacer, no un constraint de PG.
    if (!(ROLE_CATALOG as readonly string[]).includes(role)) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message:
            "role debe ser gestor_institucional, gestor_regional o representante_empresarial.",
          correlationId: cid(req),
        },
      });
    }

    // CBR2-1: sin auto-elevación — un administrador no se otorga membresías a
    // sí mismo (cuando P-05 asigne poderes por rol, esto sería escalada).
    const actor = await resolveIdentity(ctx.identityId);
    if (actor && actor.vtIdentityId === vtIdentityId) {
      throw new ConflictException({
        error: {
          code: "VT_CONFLICT",
          message:
            "No puedes otorgarte membresías a ti mismo. Pídeselo a otra persona administradora.",
          correlationId: cid(req),
        },
      });
    }

    return enSuOrganizacion(ctx, async (tx) => {
      // #333: el rol tiene que ser el del tipo de esta organización. Va antes
      // de mirar a la persona: es un defecto de lo que se pide, y cubre también
      // la reactivación de una revocada del mismo rol que hay más abajo.
      await exigirRolDelTipo(tx, ctx.organizationId, role);

      if (!(await identityExists(tx, vtIdentityId))) {
        throw new NotFoundException({
          error: {
            code: "VT_NOT_FOUND",
            message: "La identidad indicada no existe.",
            correlationId: cid(req),
          },
        });
      }

      // UNIQUE (vt_identity, org, role): una sola fila por combinación.
      const existing = await findByIdentityOrgRole(tx, ctx.organizationId, vtIdentityId, role);
      if (existing && existing.status !== "revoked") {
        throw new ConflictException({
          error: {
            code: "VT_CONFLICT",
            message: "Esa persona ya tiene una membresía con ese rol en esta organización.",
            correlationId: cid(req),
          },
        });
      }

      if (existing) {
        // Revocada del mismo rol → REACTIVAR en su lugar (semántica documentada
        // arriba): misma fila, status → active, valid_until limpio.
        await setMembershipStatus(tx, ctx.organizationId, existing.id, "active");
        await this.audit(tx, ctx, "MembershipReactivated", existing.id, vtIdentityId);
        res.status(200);
        return this.membershipDto(tx, ctx, existing.id);
      }

      const membershipId = await insertActiveMembership(tx, ctx.organizationId, vtIdentityId, role);
      await this.audit(tx, ctx, "MembershipCreated", membershipId, vtIdentityId, role);
      res.status(201);
      return this.membershipDto(tx, ctx, membershipId);
    });
  }

  /**
   * Revocar (status → revoked; jamás DELETE). 409 si es TU propia membresía
   * del contexto activo (te dejarías fuera de la administración) o si ya está
   * revocada; 404 si no existe o es de otra organización (indistinguible).
   */
  @Post("memberships/:id/actions/revoke")
  @HttpCode(200)
  @RequirePolicy("membership.manage")
  async revokeMembership(@Param("id") id: string, @Req() req: Request) {
    const ctx = await domainCtx(req);
    return enSuOrganizacion(ctx, async (tx) => {
      const m = await this.mustFindInOrg(tx, ctx, id, req);
      if (m.id === ctx.membershipId) {
        throw new ConflictException({
          error: {
            code: "VT_CONFLICT",
            message:
              "No puedes revocar la membresía de tu propio contexto activo: te quedarías sin acceso. Pide a otra persona administradora que lo haga.",
            correlationId: cid(req),
          },
        });
      }
      if (m.status === "revoked") {
        throw new ConflictException({
          error: {
            code: "VT_CONFLICT",
            message: "La membresía ya está revocada.",
            correlationId: cid(req),
          },
        });
      }
      await setMembershipStatus(tx, ctx.organizationId, m.id, "revoked");
      await this.audit(tx, ctx, "MembershipRevoked", m.id, m.vtIdentityId);
      // Una invitación viva al MISMO puesto lo devolvería en el siguiente ingreso:
      // revocar retira esas promesas, y cada una deja su constancia.
      for (const invitacionId of await retirarInvitacionesDelPuesto(tx, m.id)) {
        await this.auditInvitacion(tx, ctx, "MembershipInvitationWithdrawn", invitacionId);
      }
      return this.membershipDto(tx, ctx, m.id);
    });
  }

  /**
   * Sustituir a quien ocupa un puesto — VT-M01-RF-009 (P0), VT-US-0014.
   *
   * Va aparte de `revoke` a propósito, y no es una comodidad: **revocar deja el
   * puesto vacío y sustituir no lo deja nunca**. El requisito pide exactamente
   * eso —«designar sucesor ANTES de revocar»— y la única forma de garantizarlo
   * es que las dos cosas ocurran en la misma transacción, que es lo que hace el
   * servicio. Con dos llamadas separadas, entre una y otra hay un hueco.
   *
   * Se PERMITE sustituirse a una misma, al revés que `revoke`, que lo prohíbe.
   * No es incoherencia: revocarse a sí misma deja a la organización sin nadie en
   * el puesto, y sustituirse es precisamente la operación que no lo deja. Quien
   * se va suele ser quien organiza su relevo.
   */
  @Post("memberships/:id/actions/replace")
  @HttpCode(200)
  @RequirePolicy("membership.manage")
  async replaceMembership(
    @Param("id", IdDeRuta) id: string,
    @Body() body: SustitucionInput,
    @Req() req: Request,
  ) {
    const ctx = await domainCtx(req);
    return enSuOrganizacion(ctx, async (tx) => {
      const r = await sustituirOperador(tx, ctx, id, body ?? {});
      return {
        substitutionId: r.substitution.id,
        role: r.substitution.role,
        reason: r.substitution.reason,
        performedAt: r.substitution.performed_at,
        outgoingMembershipId: r.outgoing.id,
        successorMembershipId: r.successor.id,
        grantsTransferred: r.grantsTransferred,
      };
    });
  }

  /**
   * Invitar por CORREO a alguien que todavía no ha entrado — VT-M01-RF-007.
   *
   * Hasta aquí sólo se podía dar una membresía a una identidad que YA existiera, y
   * una identidad sólo existe cuando esa persona entró por el proveedor. El orden
   * que eso impone es el contrario al que hace falta para abrir un país.
   *
   * La invitación se materializa en el ingreso y SÓLO con correo verificado por el
   * proveedor, igual que la capacidad de plataforma desde la 0052.
   */
  @Post("memberships/invitations")
  @HttpCode(201)
  @RequirePolicy("membership.manage")
  async invitar(
    @Body() body: { email?: string; role?: string },
    @Req() req: Request,
  ) {
    const ctx = await domainCtx(req);
    const email = String(body?.email ?? "").trim().toLowerCase();
    const role = String(body?.role ?? "");

    if (!(ROLE_CATALOG as readonly string[]).includes(role)) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message:
            "role debe ser gestor_institucional, gestor_regional o representante_empresarial.",
          correlationId: cid(req),
        },
      });
    }

    /*
     * La forma del correo se comprueba aquí ADEMÁS del CHECK físico, por el mismo
     * motivo que el rol: un constraint de PostgreSQL no le dice a quien rellena el
     * formulario qué escribir.
     */
    if (!/^[^@\s]+@[^@\s]+$/.test(email) || email.length > 254) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "Escribe el correo de la persona a la que invitas.",
          correlationId: cid(req),
        },
      });
    }

    /*
     * NADIE SE INVITA A SÍ MISMO, y esto la base no lo puede impedir: necesita
     * saber quién está pidiéndolo.
     *
     * Sin este corte, la regla de «no puedes otorgarte membresías a ti mismo» --que
     * el alta directa sí impone-- se esquivaría por la puerta de al lado: bastaría
     * invitarse al propio correo y volver a entrar. Una regla que se cumple en una
     * ruta y no en la otra no es una regla.
     */
    const actor = await resolveIdentity(ctx.identityId);
    /*
     * Sin identidad no se invita. No es defensa contra nada exotico: es que
     * `invitada_por` es NOT NULL --toda invitacion tiene que poder responder a
     * «quien le dio acceso?»-- y sobre todo que el corte de abajo compara CONTRA
     * SUS CORREOS. Con un actor nulo la lista sale vacia, la comparacion nunca
     * coincide, y la regla de no auto-invitarse se apagaria en silencio.
     */
    if (!actor?.vtIdentityId) {
      // VT_AUTH_FORBIDDEN y no VT_FORBIDDEN, que no existe en el enum de Error
      // del contrato (hallazgo H-71-03, #285): un cliente que decide por código
      // no lo reconocía.
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: "No se pudo identificar a quien invita.",
          correlationId: cid(req),
        },
      });
    }
    const suyos = await correosDeIdentidad(actor.vtIdentityId);
    if (suyos.includes(email)) {
      throw new ConflictException({
        error: {
          code: "VT_CONFLICT",
          message:
            "No puedes invitarte a ti mismo. Pídeselo a otra persona que administre membresías.",
          correlationId: cid(req),
        },
      });
    }

    return enSuOrganizacion(ctx, async (tx) => {
      // #333: una invitación es una membresía prometida. Si su rol no es el del
      // tipo de esta organización, el ingreso no podría concederla; se dice
      // ahora, a quien invita, y no después a quien entra.
      await exigirRolDelTipo(tx, ctx.organizationId, role);
      try {
        const creada = await invitar(tx, {
          organizationId: ctx.organizationId,
          email,
          role,
          invitadaPor: actor.vtIdentityId,
        });
        /*
         * Evidencia en la MISMA transacción, como el resto del controlador: si no
         * entra la constancia, no entra la invitación. El correo NO va en el
         * detalle --es un dato personal y la bitácora sólo lleva ids y códigos
         * (privacidad.md §2.2)--; vive en su columna, que es donde se puede
         * borrar cuando toque.
         */
        await this.auditInvitacion(tx, ctx, "MembershipInvited", creada.id, role);
        return creada;
      } catch (e) {
        // El índice único parcial: ya hay una invitación viva igual.
        if ((e as { code?: string })?.code === "23505") {
          throw new ConflictException({
            error: {
              code: "VT_CONFLICT",
              message:
                "Ya hay una invitación pendiente para ese correo con ese rol en esta organización.",
              correlationId: cid(req),
            },
          });
        }
        throw e;
      }
    });
  }

  /** Las invitaciones que siguen sin usarse en esta organización. */
  @Get("memberships/invitations")
  @RequirePolicy("membership.manage")
  async invitaciones(@Req() req: Request) {
    const ctx = await domainCtx(req);
    return enSuOrganizacion(ctx, (tx) => listarPendientes(tx, ctx.organizationId));
  }

  /**
   * Retirar una invitación sin usar.
   *
   * 404 cuando no hay nada que retirar, y es el MISMO 404 que cuando la invitación
   * es de otra organización: distinguirlos le diría a quien pregunta que ahí hay
   * algo suyo que no puede tocar.
   */
  @Delete("memberships/invitations/:id")
  @HttpCode(200)
  @RequirePolicy("membership.manage")
  async retirarInvitacion(@Param("id") id: string, @Req() req: Request) {
    const ctx = await domainCtx(req);
    /*
     * El retiro se audita DENTRO de la misma transacción que borra: retirar una
     * invitación quita un acceso que alguien ya prometió, y es el único de los
     * tres actos cuya huella desaparece de `membership_pendiente` --la fila se
     * borra--. Sin esta línea, sería el movimiento sin rastro de la pantalla.
     */
    const retirada = await enSuOrganizacion(ctx, async (tx) => {
      const ok = await retirar(tx, ctx.organizationId, id);
      if (ok) await this.auditInvitacion(tx, ctx, "MembershipInvitationWithdrawn", id);
      return ok;
    });
    if (!retirada) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "Esa invitación no existe o ya se usó.",
          correlationId: cid(req),
        },
      });
    }
    return { retirada: true };
  }

  /** El historial de traspasos de la organización del contexto. */
  @Get("memberships/substitutions")
  @RequirePolicy("membership.manage")
  async substitutions(@Req() req: Request) {
    const ctx = await domainCtx(req);
    return enSuOrganizacion(ctx, async (tx) => {
      const filas = await listarSustituciones(tx, ctx);
      return filas.map((f) => ({
        id: f.id,
        role: f.role,
        reason: f.reason,
        performedAt: f.performed_at,
        outgoingMembershipId: f.outgoing_membership_id,
        successorMembershipId: f.successor_membership_id,
        performedBy: f.performed_by,
      }));
    });
  }

  /**
   * Cambiar el rol de una membresía (catálogo de 3). UNIQUE (identidad, org, rol)
   * → 409 si ya existe esa combinación. No se inventan roles (P-26).
   */
  @Patch("memberships/:id/role")
  @RequirePolicy("membership.manage")
  async changeRole(
    @Param("id") id: string,
    @Body() body: { role?: string },
    @Req() req: Request,
  ) {
    const ctx = await domainCtx(req);
    const role = String(body?.role ?? "");
    if (!(ROLE_CATALOG as readonly string[]).includes(role)) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message:
            "role debe ser gestor_institucional, gestor_regional o representante_empresarial.",
          correlationId: cid(req),
        },
      });
    }
    return enSuOrganizacion(ctx, async (tx) => {
      const m = await this.mustFindInOrg(tx, ctx, id, req);
      if (m.id === ctx.membershipId) {
        throw new ConflictException({
          error: {
            code: "VT_CONFLICT",
            message:
              "No puedes cambiar el rol de tu propio contexto activo. Pide a otra persona administradora que lo haga.",
            correlationId: cid(req),
          },
        });
      }
      if (m.role === role) {
        throw new ConflictException({
          error: {
            code: "VT_CONFLICT",
            message: "La membresía ya tiene ese rol.",
            correlationId: cid(req),
          },
        });
      }
      // #333: el rol NUEVO tiene que ser el del tipo de esta organización.
      // Cambiar una membresía anterior a la regla al rol que corresponde sí se
      // puede: es una de las dos formas de ponerla en regla (la otra, revocarla).
      await exigirRolDelTipo(tx, ctx.organizationId, role);
      try {
        const ok = await updateMembershipRole(tx, ctx.organizationId, m.id, role);
        if (!ok) {
          throw new NotFoundException({
            error: {
              code: "VT_NOT_FOUND",
              message: "La membresía no existe o no está disponible.",
              correlationId: cid(req),
            },
          });
        }
      } catch (err) {
        const code = err && typeof err === "object" && "code" in err ? String((err as { code: string }).code) : "";
        if (code === "23505") {
          // Es lo que pasa al querer «poner en regla» una membresía anterior a
          // #333 cuando la persona YA tiene, en esta organización, otra con el
          // rol que corresponde: sobra una, y lo que hay que hacer es revocarla.
          throw new ConflictException({
            error: {
              code: "VT_CONFLICT",
              message:
                "Esa persona ya tiene una membresía con ese rol en esta organización. " +
                "No hace falta cambiarle el rol a ésta: revoca la que sobra.",
              correlationId: cid(req),
            },
          });
        }
        throw err;
      }
      await this.audit(tx, ctx, "MembershipRoleChanged", m.id, m.vtIdentityId, role);
      return this.membershipDto(tx, ctx, m.id);
    });
  }

  /** Reactivar una revocada/suspendida (misma pertenencia; 409 si ya está activa). */
  @Post("memberships/:id/actions/reactivate")
  @HttpCode(200)
  @RequirePolicy("membership.manage")
  async reactivateMembership(@Param("id") id: string, @Req() req: Request) {
    const ctx = await domainCtx(req);
    return enSuOrganizacion(ctx, async (tx) => {
      const m = await this.mustFindInOrg(tx, ctx, id, req);
      if (m.status === "active") {
        throw new ConflictException({
          error: {
            code: "VT_CONFLICT",
            message: "La membresía ya está activa.",
            correlationId: cid(req),
          },
        });
      }
      // #333: una membresía cuyo rol no corresponde al tipo de la organización
      // no vuelve a la vida. Se queda como está —revocada— y se dice qué hacer.
      await exigirMembresiaEnRegla(tx, ctx.organizationId, m.role, "reactivar");
      await setMembershipStatus(tx, ctx.organizationId, m.id, "active");
      await this.audit(tx, ctx, "MembershipReactivated", m.id, m.vtIdentityId);
      return this.membershipDto(tx, ctx, m.id);
    });
  }

  /**
   * Selector de personas para el alta. PROPUESTA pendiente de ratificación del
   * dueño (CB3-2/R-2): directorio GLOBAL de full_name, visible solo bajo
   * membership.manage — ver admin-membership.repository.searchPersons.
   */
  /*
   * El tope era 10 y era MUDO: diez de diez y diez de veintiuna se leen igual.
   * Quien busca a alguien y no lo ve concluye que no está dado de alta, y da de
   * alta a un duplicado. Mismo defecto y misma cura que `GET /needs` el
   * 06-09-2026: `X-Total-Count`, y no un `{items, total}` que cambiaría la forma
   * del cuerpo e inventaría una TERCERA manera de paginar mientras esa decisión
   * sigue parqueada (`scripts/check-paginacion.mjs`).
   *
   * `passthrough: true`: sin él, tocar `res` hace que Nest deje de serializar lo
   * que devuelve el método y la respuesta sale vacía.
   */
  @Get("persons")
  @RequirePolicy("membership.manage")
  async listPersons(
    @Query("q") q: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    await domainCtx(req); // identidad canónica exigida igual que el resto
    const query = String(q ?? "").trim();
    if (query.length < 2) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "Escribe al menos 2 caracteres para buscar personas.",
          correlationId: cid(req),
        },
      });
    }
    // Por defecto 10, que es lo que devolvía antes: quien no pide límite recibe
    // lo mismo, pero ahora además sabe cuántas hay.
    const limite = acotarLimite(limit, 10);
    const desplazamiento = acotarDesplazamiento(offset);
    const { filas, total } = await withTx(async (tx) => ({
      filas: await searchPersons(tx, query, limite, desplazamiento),
      total: await contarPersons(tx, query),
    }));
    // El total es EXACTO sin escritura concurrente y APROXIMADO con ella: en READ
    // COMMITTED el conteo y la pagina son dos instantaneas distintas. Aceptado por
    // escrito en ADR-074 (#117, B-04) en vez de subir a REPEATABLE READ, que
    // cambiaria un desajuste de una fila por un error de serializacion visible.
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas;
  }

  // ------------------------------------------------------------- privados

  /** 404 indistinguible: inexistente, malformada y de otra org responden igual. */
  private async mustFindInOrg(
    tx: Parameters<typeof findMembershipInOrg>[0],
    ctx: RequestContext,
    id: string,
    req: Request,
  ) {
    const m = await findMembershipInOrg(tx, ctx.organizationId, id);
    if (!m) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "La membresía no existe o no está disponible.",
          correlationId: cid(req),
        },
      });
    }
    return m;
  }

  /** Evidencia en la MISMA transacción; detail SOLO IDs (privacidad.md §2.2). */
  private audit(
    tx: Parameters<typeof registrarEvento>[0],
    ctx: RequestContext,
    eventType:
      | "MembershipCreated"
      | "MembershipRevoked"
      | "MembershipReactivated"
      | "MembershipRoleChanged",
    membershipId: string,
    targetIdentityId: string,
    role?: string,
  ) {
    // CBR2-4: el rol otorgado es código de catálogo (admisible per privacidad.md
    // §2.2) — la evidencia del «qué rol se dio» ya no depende solo de la fila.
    return registrarEvento(tx, ctx, {
      eventType,
      subjectType: "membership",
      subjectId: membershipId,
      detail: {
        membershipId,
        organizationId: ctx.organizationId,
        targetIdentityId,
        ...(role ? { role } : {}),
      },
    });
  }

  /** La invitación como sujeto: su id, nunca el correo. */
  private auditInvitacion(
    tx: Parameters<typeof registrarEvento>[0],
    ctx: RequestContext,
    eventType: "MembershipInvited" | "MembershipInvitationWithdrawn",
    invitacionId: string,
    role?: string,
  ) {
    return registrarEvento(tx, ctx, {
      eventType,
      subjectType: "membership_pendiente",
      subjectId: invitacionId,
      detail: {
        organizationId: ctx.organizationId,
        ...(role ? { role } : {}),
      },
    });
  }

  /** Relee la fila mutada con el mismo shape de la lista (una sola forma wire). */
  private async membershipDto(
    tx: Parameters<typeof listMembershipsOfOrg>[0],
    ctx: RequestContext,
    membershipId: string,
  ) {
    const all = await listMembershipsOfOrg(tx, ctx.organizationId);
    return all.find((m) => m.membershipId === membershipId);
  }
}
