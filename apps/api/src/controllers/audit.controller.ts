/**
 * AuditController — S-008. Historial de negocio de un objeto (WF-10).
 *
 * Lee `audit_event` bajo RLS: la política de tenant decide qué eventos existen para
 * esta sesión, de modo que el historial de otra organización no es «vacío», es
 * inexistente. Antes se filtraba un array en memoria y se devolvía 200 con lista
 * vacía, lo que confirmaba que el objeto existía en alguna parte (contra B3 §33).
 *
 * Append-only: aquí no hay más que lectura.
 *
 * Y VT-BPM-004 (P0), «la historia de un proceso crítico debe poder reconstruirse
 * de extremo a extremo»: esto es esa reconstrucción. Cada acto deja su evento
 * con actor y fecha, y aquí salen en orden.
 *
 * ─── LA BITÁCORA GUARDA IDENTIFICADORES; ESTE LECTOR LOS RESUELVE ────────────
 *
 * `audit_event.detail` sólo admite ids, códigos y contadores —contrato de
 * `data/privacidad.md` §2, y desde la migración 0040 lo impone un CHECK del
 * motor—. Pero VT-M03-RF-010 pide que el historial se lea entero, con el motivo
 * en claro y la clasificación por su nombre y no por su uuid.
 *
 * Las dos cosas son ciertas a la vez, y la salida no es duplicar el texto en la
 * bitácora. El motivo vive en `challenge.closure_reason` y la solicitud de
 * antecedentes en `challenge.info_request`: el texto de una persona está en UN
 * solo sitio —su columna— y se lee de UN solo recurso, el desafío
 * (`GET /challenges/{id}`: `closureReason`, `infoRequest`), bajo sus permisos.
 *
 * ─── #287, SEGUNDA PARTE: `detail` SALE COMO ESTÁ ESCRITO ───────────────────
 *
 * Decisión del dueño del 06-10-2026: «la razón o la solicitud pasan al recurso
 * de dominio y `detail` queda con ids, códigos y contadores». Hasta el
 * 07-10-2026 este lector volvía a meter el motivo (`detail.reason`) y la
 * solicitud (`detail.request`) en el `detail` de la RESPUESTA: la base cumplía
 * el contrato y el endpoint no, con un esquema que declara «nunca texto libre».
 * Ya no viajan por aquí. Lo que este lector sí resuelve son dos NOMBRES DE
 * CATÁLOGO, que no son texto de una persona, y los sirve FUERA de `detail`,
 * en campos propios y declarados: `reviewerOrganizationName` (el directorio de
 * organizaciones) y `taxonomyLabel` (la taxonomía).
 *
 * Y `detail` pasa por `detalleParaLeer`: una fila anterior a la regla no se
 * reescribe ni se borra —la bitácora es append-only—, pero lo que no cumple el
 * contrato de hoy no se sirve.
 *
 * Hasta el 06-09-2026 se hacía al revés: el servicio copiaba el título del
 * desafío, la nota de antecedentes y los dos motivos dentro de `detail`, en el
 * campo que el documento de privacidad declara seguro «porque sólo contiene
 * IDs».
 */
import { Controller, Get, Param, Req, BadRequestException, NotFoundException } from "@nestjs/common";
import { Request } from "express";
import type { RequestContext } from "@vt/contracts";
import * as needService from "../modules/needs/need.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy, verNombreDelActor } from "../guards/policy.guard";
import { tiemposDe } from "../modules/audit/tiempos";
import { listarExportaciones, listarHistorial } from "../modules/audit/audit.service";
import { withTenantContext } from "@vt/auth";
import { isUuid } from "../db/membership.repository";
import { detalleParaLeer } from "../bitacora/detalle";

const TIPOS = ["need", "challenge", "project"] as const;

/**
 * Los tipos que registran de dónde vienen sus transiciones.
 *
 * Sólo el desafío escribe `{from, to}` en cada cambio de estado (VT-BPM-002).
 * Una necesidad y un proyecto también cambian de estado, pero sus eventos no
 * dicen desde dónde, así que `tiemposDe` no encuentra ninguna transición y
 * devuelve un ciclo vacío. Y un ciclo vacío **se lee como un dato**: «este
 * proyecto tardó cero» en vez de «esto no se mide todavía».
 *
 * Por eso la ruta los rechaza en vez de contestarles. El día que necesidades o
 * proyectos escriban su transición, se añaden aquí y la ruta empieza a
 * responderles; lo que no se puede es devolver un número que nadie calculó.
 */
const TIPOS_CON_TRANSICION = ["challenge"] as const;

/**
 * ¿El sujeto existe Y es visible en el tenant activo? RLS filtra, así que un
 * objeto ajeno responde igual que uno inexistente: esa es la base del 404
 * indistinguible (B3 §33). El nombre de tabla NO se interpola desde la ruta:
 * sale de este mapa, y `subjectType` ya viene validado contra TIPOS.
 */
const TABLA: Record<string, string> = {
  need: "need",
  challenge: "challenge",
  project: "project",
};

async function sujetoVisible(
  ctx: RequestContext,
  subjectType: string,
  subjectId: string,
): Promise<boolean> {
  const tabla = TABLA[subjectType];
  if (!tabla) return false;
  return enTransaccion((tx) =>
    withTenantContext(tx, ctx, async (t) => {
      const filas = (await t.query(`SELECT 1 FROM ${tabla} WHERE id = $1`, [subjectId])) as unknown[];
      return Array.isArray(filas) && filas.length > 0;
    }),
  );
}


@Controller("audit")
export class AuditController {
  /**
   * `audit.view` estaba en el catálogo de políticas y en la lista de lectura del
   * act-as, pero NINGÚN handler la declaraba: era metadato muerto, y esta era la
   * única ruta de dominio de las 33 que esquivaba el guard —`canActivate`
   * devuelve true sin evaluar cuando no hay policy—. Su única puerta era
   * `exigirContexto`. Contra ADR-027 regla 1, «denegar por defecto».
   *
   * Hoy no cambia nada observable: el CHECK de `membership.role` limita el rol a
   * los tres del catálogo, así que la comprobación extra del guard nunca puede
   * fallar con datos legítimos. Lo que cambia es que la decisión pasa a estar
   * donde se toman todas las demás, en vez de depender de que nadie relaje
   * `exigirContexto` en el futuro.
   */
  @Get(":subjectType/:subjectId")
  @RequirePolicy("audit.view")
  async getAuditHistory(
    @Param("subjectType") subjectType: string,
    @Param("subjectId") subjectId: string,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    if (!TIPOS.includes(subjectType as (typeof TIPOS)[number])) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: `El tipo de elemento debe ser uno de: ${TIPOS.join(", ")}.`,
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // El 404 mira la VISIBILIDAD del sujeto, no cuántos eventos tiene.
    //
    // Antes la condición era `eventos.length === 0`, apoyada en una premisa que
    // este mismo archivo daba por buena —«toda necesidad nace con su evento de
    // creación»— y que es falsa: la need del seed …051 es de UnACh, es visible
    // bajo RLS y tiene CERO filas en audit_event. Su propia gestora recibía 404
    // al abrir el historial, contra el criterio congelado que sí aplica aquí
    // (RTM VT-SEC-IAM-006: «consultable por actores autorizados»). Y al revés:
    // un evento huérfano de un objeto ya borrado devolvía 200 con el historial
    // de algo que no existe. El predicado estaba mal en las dos direcciones.
    //
    // La indistinguibilidad no se toca: ajeno, inexistente y malformado siguen
    // respondiendo lo MISMO. El id malformado además salía como 500 VT_CONFLICT
    // con el texto crudo de PostgreSQL —«invalid input syntax for type uuid:
    // "no-es-uuid"»— que es a la vez una fuga del driver y un código que el
    // cliente no puede distinguir de un conflicto real.
    if (!isUuid(subjectId) || !(await sujetoVisible(ctx, subjectType, subjectId))) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "No encontramos ese elemento en tu organización activa.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // Visible: el historial puede estar legítimamente vacío y eso es un 200.
    const eventos = await enTransaccion((tx) => listarHistorial(tx, ctx, subjectType, subjectId));

    const resuelto = await this.resolverTextos(
      ctx,
      subjectType,
      eventos as unknown as Array<Record<string, unknown>>,
    );

    /*
     * EL NOMBRE DE QUIEN ACTUÓ, SÓLO PARA QUIEN ADMINISTRA — ratificado por
     * el propietario el 06-10-2026, #287 (H-71-01). `person.full_name` es un
     * dato personal y `audit.view` la tiene cualquier rol con contexto. El nombre
     * sale para quien administra la organización o la plataforma
     * (`verNombreDelActor`); para el resto NO viaja la clave —un `null` no
     * distingue «no te lo digo»
     * de «no hubo persona»—, y el evento dice el tipo de actor y su rol.
     */
    const conNombre = verNombreDelActor(ctx);

    return eventos.map((evento, i) => ({
      eventType: evento.event_type,
      actorKind: evento.actor_kind,
      actorRole: evento.actor_role ?? null,
      /*
       * 0081. Cuando la decisión la tomó OTRA organización, lo que el historial
       * de la dueña dice es QUÉ ORGANIZACIÓN decidió
       * (`reviewerOrganizationName`), no el nombre de la persona: quien revisa no
       * es de esta organización y su nombre no hace falta para leer el
       * historial (minimización, data/privacidad.md §2). La identidad queda en
       * la fila, `actor_identity`, para quien tenga que peritarla.
       *
       * Las dos interinas del 02-10 se suman, no se pisan: la clave sólo viaja
       * para quien administra (#287) y, aun para esa persona, va en `null`
       * cuando decidió otra organización (0081).
       */
      ...(conNombre
        ? {
            actorDisplayName: resuelto[i]?.reviewerOrganizationName
              ? null
              : (evento.actor_name ?? null),
          }
        : {}),
      performedByAi: evento.performed_by_ai,
      occurredAt: evento.occurred_at,
      // Lo ESCRITO, y sólo lo que cumple el contrato: ids, códigos y contadores.
      // Ni el motivo ni la solicitud: están en el desafío (#287).
      detail: detalleParaLeer(String(evento.event_type), evento.detail),
      // Nombres de catálogo, fuera de `detail`. Sólo viajan cuando los hay.
      ...resuelto[i],
    }));
  }


  /**
   * Quién se descargó el catálogo, y cuántas veces — VT-SEC-EXP-001.
   *
   * Va ANTES de `:subjectType/:subjectId` porque si no, Express casa
   * `/audit/exports` con esa ruta —`exports` como tipo, sin id— y la respuesta
   * sería un 404 en vez de la lista. El orden de declaración es el contrato.
   *
   * Y va por organización, no por sujeto: la pregunta es «quién se ha llevado el
   * catálogo», y el sujeto de una exportación es el catálogo entero.
   */
  @Get("exports")
  @RequirePolicy("audit.view")
  async getExportaciones(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    const filas = await enTransaccion((tx) => listarExportaciones(tx, ctx));
    return filas.map((f) => ({
      eventType: f.event_type,
      occurredAt: f.occurred_at,
      detail: detalleParaLeer(String(f.event_type), f.detail as Record<string, unknown> | null),
    }));
  }

  /**
   * Cuánto tardó y cuánto lleva en cada estado — VT-BPM-008.
   *
   * Ruta aparte y no un campo más del historial: son dos preguntas distintas
   * —«qué pasó» y «cuánto tardó»— y quien pinta la línea de tiempo no siempre
   * quiere las dos. Colgarlo del historial obligaría a calcularlo en cada
   * apertura de la ficha, que es la mayoría de las veces que nadie lo mira.
   *
   * Las mismas comprobaciones que el historial, y en el mismo orden: el 404 mira
   * la VISIBILIDAD del sujeto, no cuántos eventos tiene, porque un objeto
   * legítimo puede no tener ninguno.
   */
  @Get(":subjectType/:subjectId/times")
  @RequirePolicy("audit.view")
  async getTiempos(
    @Param("subjectType") subjectType: string,
    @Param("subjectId") subjectId: string,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    if (!(TIPOS_CON_TRANSICION as readonly string[]).includes(subjectType)) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: `Hoy sólo se miden los tiempos de: ${TIPOS_CON_TRANSICION.join(", ")}. Los demás cambian de estado sin registrar desde dónde, y devolver un ciclo vacío se leería como que tardaron cero.`,
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    if (!isUuid(subjectId) || !(await sujetoVisible(ctx, subjectType, subjectId))) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "No encontramos ese elemento en tu organización activa.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    const eventos = await enTransaccion((tx) =>
      needService.listarAuditoria(tx, ctx, subjectType, subjectId),
    );

    return tiemposDe(
      eventos.map((e) => ({
        occurred_at: e.occurred_at,
        detail: e.detail as Record<string, unknown> | null,
      })),
    );
  }

  /**
   * Los dos nombres de CATÁLOGO que el historial de un desafío necesita para
   * leerse: qué organización decidió y cómo se llama la categoría.
   *
   * NO trae el motivo ni la solicitud de antecedentes (#287): son texto de una
   * persona y se leen del desafío. Tampoco lee ya la fila de `challenge`.
   *
   * Una consulta por vocabulario, no una por evento: el historial de un desafío
   * largo tiene decenas de filas y no puede costar decenas de viajes.
   */
  private async resolverTextos(
    ctx: RequestContext,
    subjectType: string,
    eventos: Array<Record<string, unknown>>,
  ): Promise<Array<Record<string, unknown>>> {
    if (subjectType !== "challenge") return eventos.map(() => ({}));

    const codigos = [
      ...new Set(
        eventos
          .map((e) => (e.detail as Record<string, unknown> | null)?.code)
          .filter((c): c is string => typeof c === "string"),
      ),
    ];

    // Las organizaciones que decidieron la admisibilidad desde fuera (0081).
    const revisoras = [
      ...new Set(
        eventos
          .map((e) => (e.detail as Record<string, unknown> | null)?.reviewerOrganizationId)
          .filter((id): id is string => typeof id === "string" && isUuid(id)),
      ),
    ];

    if (codigos.length === 0 && revisoras.length === 0) return eventos.map(() => ({}));

    const { etiquetas, organizaciones } = await enTransaccion((tx) =>
      withTenantContext(tx, ctx, async (t) => {
        const nodos =
          codigos.length === 0
            ? []
            : ((await t.query(
                `SELECT code, label FROM capability_taxonomy WHERE code = ANY($1::text[])`,
                [codigos],
              )) as Array<Record<string, unknown>>);
        // `organization` es el directorio y no lleva RLS; sólo se pide el nombre.
        const orgs =
          revisoras.length === 0
            ? []
            : ((await t.query(
                `SELECT id, legal_name FROM organization WHERE id = ANY($1::uuid[])`,
                [revisoras],
              )) as Array<Record<string, unknown>>);
        return {
          etiquetas: new Map(
            (Array.isArray(nodos) ? nodos : []).map((n) => [String(n.code), String(n.label)]),
          ),
          organizaciones: new Map(
            (Array.isArray(orgs) ? orgs : []).map((o) => [String(o.id), String(o.legal_name)]),
          ),
        };
      }),
    );

    return eventos.map((e) => {
      const detail = (e.detail as Record<string, unknown> | null) ?? {};
      // Quién decidió, por su nombre: el id solo obliga a ir a averiguarlo.
      const nombreRevisora = organizaciones.get(String(detail.reviewerOrganizationId));
      const quienDecidio: Record<string, unknown> = nombreRevisora
        ? { reviewerOrganizationName: nombreRevisora }
        : {};
      switch (e.event_type) {
        case "ChallengeAdmitted":
        case "ChallengeRejected":
        case "ChallengeInfoRequested":
          return quienDecidio;
        case "ChallengeClassified":
        case "ChallengeUnclassified": {
          const taxonomyLabel = etiquetas.get(String(detail.code));
          return taxonomyLabel ? { taxonomyLabel } : {};
        }
        default:
          return {};
      }
    });
  }
}
