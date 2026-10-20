/**
 * MatchingController — M04.
 *
 * Las rutas cuelgan del desafío cuando necesitan el desafío para existir
 * (buscar compatibles, proponer, listar), y del candidato o de la invitación
 * cuando el servicio los localiza por su propio identificador. Misma regla que
 * en M05: una URL que lleva un identificador que nadie contrasta puede mentir.
 */
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  HttpCode,
} from "@nestjs/common";
import { Request } from "express";
import * as matching from "../modules/matching/match.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";
import { IdDeRuta, ES_UUID } from "../common/uuid";
import { ladoDeLaRespuesta } from "../common/lado-de-la-respuesta";
import { DomainError, ErrorCodes } from "@vt/contracts";

type Row = Record<string, unknown>;

const comoCandidato = (f: Row) => ({
  id: f.id,
  challengeId: f.challenge_id,
  capabilityId: f.capability_id,
  capabilityTitle: f.capability_title ?? null,
  /*
   * CONTRA de #351. ¿Lee la organización activa la capacidad de este
   * candidato? `false` cuando la Secretaría Técnica gestiona el matching de un
   * desafío ajeno y la capacidad es institucional de la empresa: el candidato
   * sale igual, con título, tipo y organización en null, para que no
   * desaparezca de su lista. Sólo lo calcula el listado; en la respuesta de
   * una acción va `null`, como `capabilityTitle`.
   */
  capabilityVisible: typeof f.capability_visible === "boolean" ? f.capability_visible : null,
  // El nombre de la persona NO viaja aunque la capacidad sea de persona: el
  // recorte de RF-006 no depende de por qué endpoint se pregunte.
  subjectType: f.subject_type ?? null,
  organizationName: f.legal_name ?? null,
  origin: f.origin,
  rationale: f.rationale,
  score: f.score ?? null,
  status: f.status,
  shortlistedAt: f.shortlisted_at ?? null,
  discardedReason: f.discarded_reason ?? null,
  // El id de la invitación viaja porque sin él la pantalla ve el estado pero no
  // puede actuar sobre él: la ruta de respuesta se dirige por identificador.
  invitationId: f.invitation_id ?? null,
  invitationStatus: f.invitation_status ?? null,
  invitationExpiresAt: f.invitation_expires_at ?? null,
  /*
   * De qué LADO vino la respuesta de esa invitación (P8, concilio del
   * 13-10-2026): `invited` si la respondió la organización invitada, `inviter`
   * si la anotó la propia. `null` mientras no hay respuesta. Sin esto, una
   * invitación «aceptada» no decía si la aceptó la otra parte o si alguien de
   * casa lo dejó anotado. Es un código: la persona no viaja.
   */
  invitationRespondedBy: ladoDeLaRespuesta(f.invitation_responded_side),
  /*
   * I-19 (#357). La última invitación es una que la organización se hizo a sí
   * misma: es la invitada, y la pantalla le ofrece responderla. Por las demás
   * responde la otra organización (el API da 403 a quien invita). Sólo lo trae
   * el listado; en las respuestas de una acción va `false`.
   */
  invitationToOwnOrganization: f.invitation_to_own_organization === true,
  /*
   * #384 (I-33, opción B). La capacidad de este candidato es de la MISMA
   * organización que gestiona el matching del desafío: «la Secretaría Técnica
   * es también la oferente». Lo calcula el servidor en el listado, con la
   * regla territorial de la 0095; la pantalla no lo deduce (ADR-026). Visible
   * y sin bloqueo: la empresa decide con este dato en pantalla. Sólo lo trae
   * el listado; en la respuesta de una acción va `null`, como
   * `capabilityVisible`.
   */
  offeredByManager: typeof f.offered_by_manager === "boolean" ? f.offered_by_manager : null,
  createdAt: f.created_at,
});

const comoInvitacion = (f: Row) => ({
  id: f.id,
  candidateId: f.candidate_id,
  status: f.status,
  message: f.message ?? null,
  sentAt: f.sent_at,
  expiresAt: f.expires_at,
  respondedAt: f.responded_at ?? null,
  responseNote: f.response_note ?? null,
  // De qué lado vino la respuesta; la persona (`responded_by`) NO sale.
  respondedBy: ladoDeLaRespuesta(f.responded_side),
});

/**
 * La misma invitación, vista por la organización INVITADA cuando la responde
 * (0089, #343): sin `candidateId`. El candidato —con su fundamento y su
 * puntaje— es de la organización que busca, y la invitada no lo lee por ninguna
 * ruta; tampoco recibe su identificador. RLS le entrega la fila entera; qué
 * campos salen lo decide esto, igual que `comoDesafio` en la ficha.
 */
const comoInvitacionRespondidaPorLaInvitada = (f: Row) => ({
  id: f.id,
  status: f.status,
  message: f.message ?? null,
  sentAt: f.sent_at,
  expiresAt: f.expires_at,
  respondedAt: f.responded_at ?? null,
  responseNote: f.response_note ?? null,
  // El mismo código que recibe quien invita: aquí será siempre `invited`.
  respondedBy: ladoDeLaRespuesta(f.responded_side),
});

@Controller("challenges")
export class MatchingController {
  /**
   * RF-001. Búsqueda estructurada; el criterio de compatibilidad no se inventa.
   *
   * `match.manage` desde #353, y no `match.view`: buscar compatibles es el
   * primer paso de gestionar el matching —es lo que se propone después—, y lo
   * gestiona la Secretaría Técnica (L-214). La empresa dueña lee su lista corta
   * (`GET :id/candidates`); un ranking de capacidades para su desafío es otra
   * lista de «propuestos» que el dueño decidió que no ve.
   */
  @Get(":id/compatible-capabilities")
  @RequirePolicy("match.manage")
  async compatibles(@Param("id", IdDeRuta) id: string, @Req() req: Request, @Query("q") q?: string) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => matching.buscarCompatibles(tx, ctx, id, q));
    return filas.map((f) => ({
      capabilityId: f.id,
      title: f.title,
      description: f.description ?? null,
      organizationName: f.legal_name,
      taxonomyLabel: f.taxonomy_label ?? null,
      validationStatus: f.validation_status,
      // Sin puntaje calculado, null: un 0 se leería como «compatibilidad 0»
      // (#332, inventario §5.4, S-26).
      score: f.score != null ? Number(f.score) : null,
    }));
  }

  /** RF-002 y RF-003. Nace propuesto: la shortlist es otro acto, de una persona. */
  @Post(":id/candidates")
  @HttpCode(201)
  @RequirePolicy("match.manage")
  async proponer(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { capabilityId?: string; origin?: string; rationale?: string; score?: number },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    // Sin esto, un cuerpo sin capacidad llegaba a `WHERE id = ''` y salía 500 (#284).
    const capabilityId = String(body?.capabilityId ?? "");
    if (!ES_UUID.test(capabilityId)) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Falta la capacidad que se propone: elígela entre las compatibles con el desafío.",
      );
    }
    const fila = await enTransaccion((tx) =>
      matching.proponerCandidato(tx, ctx, id, capabilityId, {
        origin: body?.origin,
        rationale: body?.rationale,
        score: body?.score,
      }),
    );
    return comoCandidato(fila);
  }

  /**
   * #368. RF-007 sobre UN desafío: da por vencidas sus invitaciones enviadas
   * cuyo plazo pasó. La llama la pantalla de quien GESTIONA al abrir el
   * matching (`ChallengeMatching.tsx`, sólo en modo gestión). Es la que alcanza
   * lo que envió la Secretaría Técnica en nombre de la empresa (0101); la ruta
   * global de abajo corre con el inquilino y no lo alcanza. Idempotente. Un
   * desafío que no se gestiona —otra región, ajeno— es el 404 de siempre.
   */
  @Post(":id/collaboration-invitations/actions/expire-overdue")
  @HttpCode(200)
  @RequirePolicy("match.manage")
  async caducarDelDesafio(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const cuantas = await enTransaccion((tx) => matching.caducarVencidasDelDesafio(tx, ctx, id));
    return { expired: cuantas };
  }

  @Get(":id/candidates")
  @RequirePolicy("match.view")
  async listar(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => matching.listarCandidatos(tx, ctx, id));
    return filas.map(comoCandidato);
  }
}

/**
 * Acciones sobre un candidato o una invitación concretos, fuera del prefijo del
 * desafío: el servicio los localiza por su propio identificador y RLS los acota.
 */
@Controller()
export class MatchItemsController {
  /** RF-005 y RF-004: aquí se estampa quién decidió. */
  @Post("match-candidates/:id/actions/shortlist")
  @HttpCode(200)
  @RequirePolicy("match.manage")
  async shortlist(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoCandidato(
      await enTransaccion((tx) => matching.ponerEnShortlist(tx, ctx, id)),
    );
  }

  @Post("match-candidates/:id/actions/discard")
  @HttpCode(200)
  @RequirePolicy("match.manage")
  async descartar(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { reason?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoCandidato(
      await enTransaccion((tx) =>
        matching.descartarCandidato(tx, ctx, id, String(body?.reason ?? "")),
      ),
    );
  }

  /** RF-006. */
  @Post("match-candidates/:id/actions/invite")
  @HttpCode(201)
  @RequirePolicy("match.manage")
  async invitar(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { message?: string; expiresInDays?: number },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoInvitacion(
      await enTransaccion((tx) =>
        matching.invitar(tx, ctx, id, {
          message: body?.message,
          expiresInDays: body?.expiresInDays,
        }),
      ),
    );
  }

  /**
   * RF-007. Sólo aceptar o rechazar: la expiración la pone el tiempo.
   *
   * La responde la INVITADA (#343, I-19): la organización que la recibió, que
   * puede ser la propia dueña del desafío cuando la Secretaría Técnica la invitó
   * por una capacidad suya (#352 H1). Quien invita a OTRA organización recibe
   * 403 del servicio. Por eso desde #353 va con `match.respond` y no con
   * `match.manage`: gestionar el matching es de la Secretaría Técnica, y con esa
   * policy ninguna invitada podría responder. El servicio elige el camino por de
   * quién es la invitación; aquí sólo se decide qué campos recibe cada una.
   */
  @Post("collaboration-invitations/:id/actions/respond")
  @HttpCode(200)
  @RequirePolicy("match.respond")
  async responder(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { response?: string; note?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) =>
      matching.responderInvitacion(tx, ctx, id, String(body?.response ?? ""), body?.note),
    );
    return String(fila.organization_id) === String(ctx.organizationId)
      ? comoInvitacion(fila)
      : comoInvitacionRespondidaPorLaInvitada(fila);
  }

  /**
   * RF-007, tercera salida. Es idempotente y se puede llamar al abrir la
   * pantalla: no hay tarea programada en este despliegue, y una expiración que
   * depende de un cron que nadie montó es una expiración que no ocurre.
   */
  @Post("collaboration-invitations/actions/expire-overdue")
  @HttpCode(200)
  @RequirePolicy("match.manage")
  async caducar(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const cuantas = await enTransaccion((tx) => matching.caducarVencidas(tx, ctx));
    return { expired: cuantas };
  }
}
