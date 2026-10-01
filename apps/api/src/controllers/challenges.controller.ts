/**
 * ChallengesController — S-007 y el ciclo de vida de M03 (migración 0036).
 *
 * Como en necesidades, todo pasa por `challenge.service` dentro de
 * `withTenantContext`: el aislamiento lo da RLS, no un filtro en JavaScript.
 *
 * ---------------------------------------------------- POR QUÉ RUTAS SEPARADAS
 *
 * Habría cabido todo en un `PATCH /challenges/:id` con `status` en el cuerpo, y
 * habría sido peor por dos motivos:
 *
 *   1. RF-007. Un PATCH que acepte `status` y `priority` a la vez es la forma
 *      natural de confundir admisibilidad con prioridad, que es literalmente lo
 *      que el requisito prohíbe. El disparador de 0036 rechaza la sentencia que
 *      mueve las dos, así que ese PATCH fallaría en ejecución; mejor que la
 *      forma de la API ya no lo permita.
 *   2. P-05. El día que el dueño decida quién revisa la admisibilidad, esa
 *      decisión se aplica cambiando UNA anotación en UNA ruta. Con un PATCH
 *      único habría que mirar el cuerpo dentro del guard, que es donde las
 *      decisiones de permiso dejan de verse.
 *
 * -------------------------------------------------- QUÉ POLÍTICA LLEVA CADA UNA
 *
 * Hoy TODAS las de escritura llevan `challenge.create`, que en policy.guard.ts
 * son `representante_empresarial` y `gestor_institucional`. NO es una decisión
 * de producto: es que el catálogo de políticas vive en un archivo compartido y
 * añadir `challenge.review` es un cambio que este frente no aplica. El diff va
 * propuesto aparte.
 *
 * Mientras tanto, lo que impide que la revisión de admisibilidad sea un trámite
 * NO es el guard, es el motor: `challenge_revision_no_es_autorrevision` prohíbe
 * que quien creó el desafío lo declare admisible. Y va por identidad, no por
 * rol, porque en este mismo corpus María tiene dos membresías activas en UnACh
 * con roles distintos: una regla de rol la esquivaría cambiando de contexto.
 */
import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Req, Res, HttpCode } from "@nestjs/common";
import { Request, Response } from "express";
import type { ChallengeDraftInput } from "@vt/contracts";
import * as challengeService from "../modules/challenges/challenge.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import { RequirePolicy } from "../guards/policy.guard";

type Fila = Record<string, unknown>;

/** Fila de `challenge` → forma del contrato (OpenAPI §Challenge + 0036). */
function comoDesafio(fila: Fila) {
  return {
    id: fila.id,
    needId: fila.need_id ?? null,
    title: fila.title,
    objective: fila.objective ?? null,
    scope: fila.scope ?? null,
    status: fila.status,
    visibility: fila.visibility,
    // RF-007. Viaja al lado del estado y sin mezclarse con él: son dos
    // dimensiones y la pantalla las tiene que poder pintar por separado.
    priority: fila.priority ?? null,
    // RF-005. Lo último que se pidió, para que quien abre su borrador devuelto
    // vea qué falta sin ir al historial.
    infoRequest: fila.info_request ?? null,
    infoRequestedAt: fila.info_requested_at ?? null,
    // RF-004. Cuándo se revisó. QUIÉN no viaja: el nombre de la persona no hace
    // falta para decidir nada en la pantalla y el historial ya lo lleva.
    reviewedAt: fila.reviewed_at ?? null,
    // RF-009 y RF-010.
    sentToMatchingAt: fila.sent_to_matching_at ?? null,
    closedAt: fila.closed_at ?? null,
    closureReason: fila.closure_reason ?? null,
    createdAt: fila.created_at,
    updatedAt: fila.updated_at,
    /*
     * B-06. Mismo motivo que en `comoNecesidad`: `editarBorrador` compara
     * `input.expectedVersion` contra la fila, y sin devolver `version` en la
     * lectura el cliente no puede mandar la precondición. El contrato lo pide en
     * el `required` de `Challenge` desde el merge del 08-09-2026.
     */
    version: fila.version,
  };
}

/** Fila de `challenge_taxonomy` unida a la taxonomía → forma del contrato. */
const comoClasificacion = (fila: Fila) => ({
  taxonomyId: fila.taxonomy_id,
  code: fila.code,
  label: fila.label,
  addedAt: fila.added_at,
});

@Controller("challenges")
export class ChallengesController {
  /**
   * VT-M03-RF-003 «creación directa de Challenge suficientemente estructurado».
   *
   * `crearDesafio` existía desde VS-01 y tenía CERO llamadores: el requisito
   * estaba escrito, el código estaba escrito, y no había puerta. Se decide
   * EXPONERLA y no borrar la función, porque RF-003 es P1 del baseline
   * congelado y borrarla lo dejaría sin implementación posible.
   *
   * «Suficientemente estructurado» NO se mide aquí. Se mide en el motor, al
   * enviar a revisión: sin objetivo ni alcance el desafío no pasa de borrador.
   * Medirlo al crear habría impuesto una forma que los fixtures de M04 y M13 no
   * cumplen —insertan desafíos sólo con título— y habría puesto en rojo dos
   * suites de otros módulos sin mejorar nada: un desafío recién creado no lo
   * lee nadie más que quien lo escribe.
   */
  @Post()
  @HttpCode(201)
  @RequirePolicy("challenge.create")
  async createChallenge(@Body() input: ChallengeDraftInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) => challengeService.crearDesafio(tx, ctx, input ?? {}));
    return comoDesafio(fila);
  }

  /** Con tope y paginado, por lo mismo que `/needs`. Ver `listado/tope.ts`. */
  @Get()
  @RequirePolicy("challenge.view")
  async listChallenges(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);
    // La misma forma que /needs y /projects (H-71-10, #285): el total va en la
    // cabecera, contado con el mismo alcance que la página.
    const { filas, total } = await enTransaccion(async (tx) => ({
      filas: await challengeService.listarDesafios(tx, ctx, { limite, desplazamiento }),
      total: await challengeService.contarDesafios(tx, ctx),
    }));
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas.map(comoDesafio);
  }

  @Get(":id")
  @RequirePolicy("challenge.view")
  async getChallenge(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) => challengeService.obtenerDesafio(tx, ctx, id));
    return comoDesafio(fila);
  }

  @Patch(":id")
  @RequirePolicy("challenge.create")
  async updateChallengeDraft(
    @Param("id") id: string,
    @Body() input: ChallengeDraftInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) =>
      challengeService.editarBorrador(tx, ctx, id, input ?? {}),
    );
    return comoDesafio(fila);
  }

  /** draft → submitted. Lo que pone el desafío en manos de quien revisa. */
  @Post(":id/actions/submit")
  @HttpCode(200)
  @RequirePolicy("challenge.create")
  async submitChallenge(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoDesafio(await enTransaccion((tx) => challengeService.enviarARevision(tx, ctx, id)));
  }

  /**
   * RF-004 y RF-005. `outcome` decide: 'admisible', 'antecedentes' (vuelve a
   * borrador con la lista de lo que falta) o 'inadmisible' (cierra con motivo).
   *
   * Es la ruta que cambiará de política cuando P-05 se resuelva.
   */
  @Post(":id/actions/review")
  @HttpCode(200)
  @RequirePolicy("challenge.review")
  async reviewChallenge(
    @Param("id") id: string,
    @Body() input: challengeService.RevisionInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoDesafio(
      await enTransaccion((tx) => challengeService.registrarRevision(tx, ctx, id, input ?? {})),
    );
  }

  /**
   * RF-009. La ruta se llama `send-to-matching` y no `publish` porque eso es lo
   * que hace: abre el desafío al ecosistema PARA que se le busquen capacidades.
   * Es de la organización dueña, no de quien revisa: la que decide dejar de ser
   * privada es la que puso la información (RF-008, P0).
   */
  @Post(":id/actions/send-to-matching")
  @HttpCode(200)
  @RequirePolicy("challenge.create")
  async sendToMatching(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoDesafio(await enTransaccion((tx) => challengeService.enviarAMatching(tx, ctx, id)));
  }

  /** RF-010. Cerrar exige motivo; el motor no acepta uno de dos letras. */
  @Post(":id/actions/close")
  @HttpCode(200)
  @RequirePolicy("challenge.create")
  async closeChallenge(
    @Param("id") id: string,
    @Body() input: { reason?: string | null },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoDesafio(
      await enTransaccion((tx) => challengeService.cerrarDesafio(tx, ctx, id, input?.reason)),
    );
  }

  /**
   * RF-007. Ruta propia y cuerpo de UN solo campo. No acepta `status` ni por
   * descuido: lo que no está en la firma no se puede mandar.
   */
  @Patch(":id/priority")
  @RequirePolicy("challenge.create")
  async setPriority(
    @Param("id") id: string,
    @Body() input: { priority?: string | null },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoDesafio(
      await enTransaccion((tx) => challengeService.fijarPrioridad(tx, ctx, id, input?.priority)),
    );
  }

  // ------------------------------------------------------------------ RF-006
  @Get(":id/taxonomies")
  @RequirePolicy("challenge.view")
  async listTaxonomies(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => challengeService.listarClasificacion(tx, ctx, id));
    return filas.map(comoClasificacion);
  }

  @Post(":id/taxonomies")
  @HttpCode(200)
  @RequirePolicy("challenge.create")
  async addTaxonomy(
    @Param("id") id: string,
    @Body() input: { taxonomyId?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      challengeService.clasificar(tx, ctx, id, input?.taxonomyId),
    );
    return filas.map(comoClasificacion);
  }

  @Delete(":id/taxonomies/:taxonomyId")
  @RequirePolicy("challenge.create")
  async removeTaxonomy(
    @Param("id") id: string,
    @Param("taxonomyId") taxonomyId: string,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      challengeService.desclasificar(tx, ctx, id, taxonomyId),
    );
    return filas.map(comoClasificacion);
  }
}
