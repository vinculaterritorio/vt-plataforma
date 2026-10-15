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
 * Las de escritura llevan `challenge.create` (`representante_empresarial` y
 * `gestor_institucional`), salvo la revisión, que lleva `challenge.review`
 * (`gestor_regional` y `gestor_institucional`).
 *
 * ------------------------------------ QUIÉN REVISA, Y QUÉ PUEDE (0081, 02-10-2026)
 *
 * DECISIÓN DEL DUEÑO, ratificada el 07-10-2026 (interina desde el 02-10-2026): enviar a
 * revisión comparte el desafío con la organización `kind = 'operador'` (la
 * Secretaría Técnica). Ruta por ruta, para una persona de la organización
 * revisora sobre un desafío AJENO que le enviaron:
 *
 *   GET    /challenges                      lo lista, con quién lo presenta
 *   GET    /challenges/:id                  lo lee (un borrador ajeno: 404)
 *   POST   /challenges/:id/actions/review   decide, si está `submitted` (si no: 409)
 *   PATCH  /challenges/:id                  403 por rol; con rol que edita, 404
 *   POST   …/actions/submit                 403 por rol; con rol que edita, 404
 *   POST   …/actions/send-to-matching       403 / 404
 *   POST   …/actions/close                  403 / 404
 *   PATCH  /challenges/:id/priority         403 / 404
 *   GET    /challenges/:id/taxonomies       404 (la clasificación no se comparte)
 *   POST   /challenges/:id/taxonomies       403 / 404
 *   DELETE /challenges/:id/taxonomies/:t    403 / 404
 *
 * El 403 es el del guard: `gestor_regional` no tiene `challenge.create`. El 404
 * es el de RLS: esas rutas no declaran el alcance de revisión, así que el
 * desafío ajeno no existe para ellas. Quien revisa decide la admisibilidad; lo
 * demás es de la dueña.
 *
 * Mientras tanto, lo que impide que la revisión de admisibilidad sea un trámite
 * NO es el guard, es el motor: `challenge_revision_no_es_autorrevision` prohíbe
 * que quien creó el desafío lo declare admisible. Y va por identidad, no por
 * rol, porque en este mismo corpus María tiene dos membresías activas en UnACh
 * con roles distintos: una regla de rol la esquivaría cambiando de contexto.
 *
 * Desde #350 (concilio del 13-10-2026) el servicio lo comprueba ANTES que el
 * motor, para los tres resultados, y responde 403; y la ficha lleva
 * `puedeDecidirAdmisibilidad` con su motivo, para que la pantalla no ofrezca
 * la decisión a quien el servidor se la va a negar. La regla y sus textos:
 * `common/quien-decide-admisibilidad`.
 */
import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Req, Res, HttpCode } from "@nestjs/common";
import { Request, Response } from "express";
import type { ChallengeDraftInput, RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import type { Tx } from "@vt/auth";
import * as challengeService from "../modules/challenges/challenge.service";
import * as matching from "../modules/matching/match.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import { RequirePolicy } from "../guards/policy.guard";
import { ladoDeLaRespuesta } from "../common/lado-de-la-respuesta";
import { loQuePuedeDecidirQuienMira } from "../common/quien-decide-admisibilidad";
import { gestionaElMatching } from "../common/quien-gestiona-el-matching";

type Fila = Record<string, unknown>;

/**
 * Lo que una fila de `challenge` no trae y la respuesta necesita (0089, #343).
 * Lo pone quien compone la lectura, que es este controlador.
 */
interface Lectores {
  /**
   * A cuántas organizaciones les abre el desafío una invitación vigente. Sólo
   * tiene sentido para un desafío PROPIO: quien lo lee desde fuera no sabe a
   * quién más se invitó, y no se le dice.
   */
  invitadas?: number;
  /**
   * Las invitaciones que la organización del contexto recibió a este desafío.
   * Presente —aunque sea vacía— sólo cuando el desafío se leyó POR INVITACIÓN:
   * es lo que marca ese camino.
   */
  invitaciones?: Fila[];
  /**
   * #352. La organización del contexto gestiona el matching de este desafío
   * AJENO: lo dijo la base con el alcance de matching
   * (`matching.desafiosCuyoMatchingGestiona`, 0095). Ausente es «no».
   */
  gestionaMatching?: boolean;
}

/**
 * #352 (decisión del dueño del 13-10-2026, L-214). Qué hace con el MATCHING de
 * este desafío la organización del contexto. La pantalla decide con esto qué
 * ofrece, y no con el tipo de organización ni con el rol (L-205):
 *
 *   manage     lo gestiona: busca compatibles, propone, pone en lista corta,
 *              descarta e invita. La Secretaría Técnica sobre un desafío
 *              PUBLICADO de su región declarada (lo dice la base, 0095), y el
 *              operador sobre el suyo propio.
 *   shortlist  lo sigue: la organización dueña lee la lista corta y el estado
 *              de cada invitación. El matching lo gestiona la Secretaría
 *              Técnica.
 *   null       no lee el matching: quien sólo revisa la admisibilidad desde
 *              otra organización (sin alcance de matching sobre ese desafío) y
 *              la invitada.
 *
 * DESDE #353 (el corte, 0100) las rutas dicen lo mismo: `manage` exige la
 * regla de `match.manage` —rol `gestor_regional` en una organización
 * `operador`, `common/quien-gestiona-el-matching`—, y con `shortlist` las rutas
 * de gestión responden 403 y el listado de candidatos trae sólo la lista corta
 * (lo recorta la base). Un contexto de operador con otro rol (una membresía
 * anterior a la 0085) no recibe `manage`: el guard le negaría cada botón.
 */
type AccesoAlMatching = "manage" | "shortlist" | null;

const accesoAlMatching = (
  propio: boolean,
  porInvitacion: boolean,
  ctx: RequestContext,
  lectores: Lectores,
): AccesoAlMatching => {
  if (porInvitacion) return null;
  if (propio) return gestionaElMatching(ctx) ? "manage" : "shortlist";
  return lectores.gestionaMatching === true && gestionaElMatching(ctx) ? "manage" : null;
};

/** Lo que la invitada ve de SU invitación. Ni el candidato ni quién la envió. */
const comoInvitacionRecibida = (f: Fila) => ({
  id: f.id,
  status: f.status,
  message: f.message ?? null,
  sentAt: f.sent_at,
  expiresAt: f.expires_at,
  respondedAt: f.responded_at ?? null,
  responseNote: f.response_note ?? null,
  /*
   * QUIÉN la respondió, como LADO (P8, concilio del 13-10-2026): `invited` si
   * fue su propia organización, `inviter` si la organización que invita dejó
   * anotada una respuesta. La invitada tiene que poder verlo: una invitación
   * puede figurarle «aceptada» sin que nadie de su organización la haya
   * aceptado. `null` mientras está pendiente. La persona no viaja.
   */
  respondedBy: ladoDeLaRespuesta(f.responded_side),
  // Por cuál de sus capacidades la invitan: es dato de la propia invitada.
  capabilityId: f.capability_id,
  capabilityTitle: f.capability_title ?? null,
});

/** Fila de `challenge` → forma del contrato (OpenAPI §Challenge + 0036 + 0081 + 0089). */
function comoDesafio(fila: Fila, ctx: RequestContext, lectores: Lectores = {}) {
  const propio = String(fila.organization_id) === String(ctx.organizationId);
  /*
   * 0089. POR QUÉ lee este desafío la organización del contexto. Tres caminos,
   * y la pantalla necesita saber cuál para no ofrecer lo que no toca:
   *   owner                 es suyo;
   *   admissibility_review  se lo enviaron a revisar (0081): lee y decide;
   *   invitation            la invitaron a colaborar (0089): lee y responde.
   */
  const porInvitacion = !propio && lectores.invitaciones !== undefined;
  const access = propio ? "owner" : porInvitacion ? "invitation" : "admissibility_review";
  /*
   * RLS decide qué FILAS lee la invitada; aquí se decide qué CAMPOS. Del desafío
   * recibe lo que hace falta para responder —título, objetivo, alcance, estado y
   * quién lo presenta—. La prioridad, lo que pidió la revisión de admisibilidad,
   * cuándo se revisó y el cierre son gestión interna de la dueña: van en `null`.
   *
   * Y la NECESIDAD DE ORIGEN tampoco (C-5 de #343, 13-10-2026): la decisión
   * interina C dice que la invitación no la abre, pero su identificador viajaba
   * igual en `needId`. A la dueña le sirve para volver a su necesidad y a quien
   * revisa la 0081 se la abre; a la invitada sólo le decía de qué fila ajena
   * salió el desafío. Una universidad sigue leyendo la necesidad convertida por
   * la 0083, por su propio camino: eso no lo da ni lo quita la invitación.
   */
  const soloParaLaDuenaYQuienRevisa = <T>(valor: T): T | null => (porInvitacion ? null : valor);
  return {
    id: fila.id,
    /*
     * 0081. Quién lo presenta y si es de la organización del contexto. Con la
     * revisión de admisibilidad entre organizaciones, un desafío de la lista
     * puede ser de otra: la pantalla tiene que poder decir de quién es y no
     * ofrecer controles que sólo son de la dueña. Es un nombre de organización
     * (persona jurídica) y un booleano: el `organizationId` no viaja.
     */
    organizationName: fila.organization_name ?? null,
    ownedByActiveOrganization: propio,
    access,
    matchingAccess: accesoAlMatching(propio, porInvitacion, ctx, lectores),
    needId: soloParaLaDuenaYQuienRevisa(fila.need_id ?? null),
    title: fila.title,
    objective: fila.objective ?? null,
    scope: fila.scope ?? null,
    status: fila.status,
    /*
     * El valor guardado, y NO dice quién lo lee: `enviarAMatching` lo pone en
     * `ecosystem` y ninguna política de la base consulta esta columna (0013 lo
     * dejó escrito: «hoy son decoración»). Quién lo lee de verdad va en
     * `visibleTo`, que es lo que la pantalla tiene que pintar (#343).
     */
    visibility: fila.visibility,
    /*
     * #350. Si quien mira puede decidir la admisibilidad, y por qué no: la
     * misma decisión que tomaría `actions/review`, calculada aquí con la fila
     * y la sesión. De `created_by` sale un booleano y un texto; él no viaja.
     */
    ...loQuePuedeDecidirQuienMira(fila, ctx, access),
    /*
     * 0089, #343. QUIÉN PUEDE LEERLO AHORA, calculado de lo que la base deja
     * pasar y no de una etiqueta:
     *   · su organización, siempre;
     *   · quien revisa la admisibilidad, si tiene un envío vigente —la regla de
     *     la 0082: no es borrador y lleva el sello `submitted_at`—;
     *   · las organizaciones con una invitación vigente, mientras está
     *     publicado (0089). CUÁNTAS sólo se le dice a la dueña: para quien lo
     *     lee desde fuera va `null`, que es «no se informa», no «ninguna».
     * Las dos condiciones repiten reglas que viven en las políticas de la base:
     * si el dueño cambia una, se cambia también aquí.
     */
    visibleTo: {
      owner: true,
      admissibilityReviewer:
        fila.status !== "draft" && fila.submitted_at !== null && fila.submitted_at !== undefined,
      invitedOrganizations: propio ? (lectores.invitadas ?? 0) : null,
    },
    /*
     * SÓLO cuando se lee por invitación: ahí lleva las propias y vigentes. Para
     * la dueña y para quien revisa el campo NO VIAJA (ni `[]`): no recibieron
     * ninguna invitación a este desafío, y una lista que siempre llega vacía
     * hacía pasar por «listado sin filas» cada respuesta de escritura de la
     * dueña, que así dejaba de contar como comparada con el contrato
     * (`esListadoVacio`, pruebas/contrato.ts). Quien lo consuma se guía por
     * `access`, no por la longitud de la lista.
     */
    ...(porInvitacion
      ? { receivedInvitations: lectores.invitaciones!.map(comoInvitacionRecibida) }
      : {}),
    // RF-007. Viaja al lado del estado y sin mezclarse con él: son dos
    // dimensiones y la pantalla las tiene que poder pintar por separado.
    priority: soloParaLaDuenaYQuienRevisa(fila.priority ?? null),
    // RF-005. Lo último que se pidió, para que quien abre su borrador devuelto
    // vea qué falta sin ir al historial.
    infoRequest: soloParaLaDuenaYQuienRevisa(fila.info_request ?? null),
    infoRequestedAt: soloParaLaDuenaYQuienRevisa(fila.info_requested_at ?? null),
    // RF-004. Cuándo se revisó. QUIÉN no viaja: el nombre de la persona no hace
    // falta para decidir nada en la pantalla y el historial ya lo lleva.
    reviewedAt: soloParaLaDuenaYQuienRevisa(fila.reviewed_at ?? null),
    // RF-009 y RF-010.
    sentToMatchingAt: fila.sent_to_matching_at ?? null,
    closedAt: soloParaLaDuenaYQuienRevisa(fila.closed_at ?? null),
    closureReason: soloParaLaDuenaYQuienRevisa(fila.closure_reason ?? null),
    /*
     * #350, E1. CÓMO se cerró, para que la pantalla no llame «inadmisible» a lo
     * que su organización retiró estando en revisión: `withdrawn_from_review`,
     * `inadmissible` o `closed`. Sale del evento de cierre de la bitácora
     * (`challenge.service`, `comoSeCerro`). `null` si no está cerrado, y `null`
     * también —«no se informa»— para quien no lee el historial de la dueña:
     * quien revisa desde otra organización y la invitada.
     */
    closedAs: fila.status === "closed" ? soloParaLaDuenaYQuienRevisa(fila.closed_as ?? null) : null,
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

/**
 * Ejecuta una operación del módulo de desafíos y arma su respuesta, con el dato
 * que ese módulo no tiene: a cuántas organizaciones invitadas les abre hoy el
 * desafío (lo sabe el de matching). Las dos lecturas van en la misma
 * transacción, así que la respuesta describe un solo instante. Todo handler que
 * devuelve UN desafío pasa por aquí: la forma es la misma venga de una lectura
 * o de una acción.
 */
const responder = (ctx: RequestContext, operacion: (tx: Tx) => Promise<Fila>) =>
  enTransaccion(async (tx) => {
    const fila = await operacion(tx);
    return comoDesafioLeido(tx, ctx, fila);
  });

/**
 * Un desafío leído como dueña o por el alcance de revisión, con lo que su fila
 * no trae: a cuántas organizaciones abre una invitación vigente y si la
 * organización del contexto gestiona su matching (#352). Las tres lecturas en
 * la misma transacción.
 */
const comoDesafioLeido = async (tx: Tx, ctx: RequestContext, fila: Fila) => {
  const id = String(fila.id);
  const invitadas = await matching.contarOrganizacionesInvitadas(tx, ctx, [id]);
  const gestionados = await matching.desafiosCuyoMatchingGestiona(tx, ctx, [id]);
  return comoDesafio(fila, ctx, { invitadas: invitadas.get(id) ?? 0, gestionaMatching: gestionados.has(id) });
};

/** Los valores que admite `?scope=` en el listado. Sin él, lo de siempre. */
const ALCANCES_DEL_LISTADO = ["invited"] as const;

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
    return responder(ctx, (tx) => challengeService.crearDesafio(tx, ctx, input ?? {}));
  }

  /**
   * Con tope y paginado, por lo mismo que `/needs`. Ver `listado/tope.ts`.
   *
   * Sin `scope`: los desafíos de la organización y los que otra envió a su
   * revisión de admisibilidad (0081). Con `scope=invited` (0089, #343): los de
   * OTRA organización a los que ésta tiene una invitación vigente, cada uno con
   * sus `receivedInvitations`. Son dos listas y no una: cada alcance se declara
   * por separado, y mezclarlas obligaría a paginar sobre lecturas distintas.
   */
  @Get()
  @RequirePolicy("challenge.view")
  async listChallenges(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
    @Query("scope") scope?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    // Un valor que no se conoce no se ignora: se dice. Ignorarlo devolvería la
    // lista de siempre a quien pidió otra, y eso no se distingue de «no hay».
    if (scope !== undefined && !(ALCANCES_DEL_LISTADO as readonly string[]).includes(scope)) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        `El filtro «scope» sólo admite ${ALCANCES_DEL_LISTADO.join(", ")}. Quítalo para ver los desafíos de tu organización.`,
      );
    }
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);

    if (scope === "invited") {
      const { desafios, total } = await enTransaccion(async (tx) => ({
        desafios: await matching.listarDesafiosComoInvitada(tx, ctx, { limite, desplazamiento }),
        total: await matching.contarDesafiosComoInvitada(tx, ctx),
      }));
      res.setHeader("X-Total-Count", String(total));
      res.setHeader("X-Limit", String(limite));
      res.setHeader("X-Offset", String(desplazamiento));
      return desafios.map(({ desafio, invitaciones }) => comoDesafio(desafio, ctx, { invitaciones }));
    }

    // La misma forma que /needs y /projects (H-71-10, #285): el total va en la
    // cabecera, contado con el mismo alcance que la página.
    // `conRevision` (0081): quien revisa la admisibilidad ve también los
    // desafíos que otra organización le envió. Página y total, mismo alcance.
    const { filas, total, invitadas, gestionados } = await enTransaccion(async (tx) => {
      const pagina = await challengeService.listarDesafios(tx, ctx, { limite, desplazamiento, conRevision: true });
      const ids = pagina.map((fila) => String(fila.id));
      return {
        filas: pagina,
        total: await challengeService.contarDesafios(tx, ctx, { conRevision: true }),
        // Una sola consulta para toda la página, no una por fila.
        invitadas: await matching.contarOrganizacionesInvitadas(tx, ctx, ids),
        // #352: cuáles de los ajenos gestiona en su matching. Una consulta.
        gestionados: await matching.desafiosCuyoMatchingGestiona(tx, ctx, ids),
      };
    });
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas.map((fila) =>
      comoDesafio(fila, ctx, {
        invitadas: invitadas.get(String(fila.id)) ?? 0,
        gestionaMatching: gestionados.has(String(fila.id)),
      }),
    );
  }

  /**
   * La ficha tiene TRES lectores, y se prueban en este orden:
   *   1. la organización dueña, y quien revisa su admisibilidad (0081): los dos
   *      con el alcance de revisión, en una lectura;
   *   2. la organización INVITADA (0089, #343): con el alcance de invitación.
   * Sólo si ninguna de las dos lecturas trae fila sale el 404, el mismo de
   * siempre: quien no es dueña, ni revisa, ni fue invitada con una invitación
   * vigente a un desafío publicado no distingue «no existe» de «no es para ti».
   */
  @Get(":id")
  @RequirePolicy("challenge.view")
  async getChallenge(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion(async (tx) => {
      const fila = await challengeService.buscarDesafio(tx, ctx, id);
      if (fila) return comoDesafioLeido(tx, ctx, fila);
      const porInvitacion = await matching.leerDesafioComoInvitada(tx, ctx, id);
      if (!porInvitacion) return challengeService.desafioNoEncontrado();
      return comoDesafio(porInvitacion.desafio, ctx, { invitaciones: porInvitacion.invitaciones });
    });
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
    return responder(ctx, (tx) => challengeService.editarBorrador(tx, ctx, id, input ?? {}));
  }

  /** draft → submitted. Lo que pone el desafío en manos de quien revisa. */
  @Post(":id/actions/submit")
  @HttpCode(200)
  @RequirePolicy("challenge.create")
  async submitChallenge(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return responder(ctx, (tx) => challengeService.enviarARevision(tx, ctx, id));
  }

  /**
   * RF-004 y RF-005. `outcome` decide: 'admisible', 'antecedentes' (vuelve a
   * borrador con la lista de lo que falta) o 'inadmisible' (cierra con motivo).
   *
   * Quien decide puede ser de OTRA organización: la que revisa la
   * admisibilidad de lo que le enviaron (0081, decisión del dueño ratificada el
   * 07-10-2026). El servicio declara ese alcance; la base comprueba que le
   * corresponde y que sólo toca lo que una decisión toca.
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
    return responder(ctx, (tx) => challengeService.registrarRevision(tx, ctx, id, input ?? {}));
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
    return responder(ctx, (tx) => challengeService.enviarAMatching(tx, ctx, id));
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
    return responder(ctx, (tx) => challengeService.cerrarDesafio(tx, ctx, id, input?.reason));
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
    return responder(ctx, (tx) => challengeService.fijarPrioridad(tx, ctx, id, input?.priority));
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
