/**
 * NeedsController — S-005, S-006, S-007.
 *
 * Toda lectura y escritura va a PostgreSQL a través de `need.service`, dentro de
 * `withTenantContext`. Antes había un `Map` en memoria que filtraba por organización
 * **en JavaScript**: eso es filtrado de servidor, no aislamiento, y S-004 dice
 * explícitamente que la separación debe ser verificable por la respuesta de la API y
 * no por un filtro de la aplicación (B4 §18). Ahora quien decide qué filas existen es
 * la política de RLS.
 *
 * El `organizationId` no aparece en ninguna firma: sale del contexto de la sesión
 * (ADR-026), y el servicio lo toma de ahí.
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
  UnauthorizedException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Request } from "express";
import type { RequestContext, NeedDraftInput } from "@vt/contracts";
import * as needService from "../modules/needs/need.service";
import { enTransaccion, hayBaseDeDatos } from "../db/pool";
import {
  AiNoDisponible,
  obtenerAsistente,
  registrarInteraccion,
  type AdjuntoDeEstructuracion,
} from "../modules/ai";
import { RequirePolicy } from "../guards/policy.guard";
import {
  listNeedDocumentsWithContent,
  type FileAssetWithContent,
} from "../db/file-asset.repository";

type Fila = Record<string, unknown>;

/** Exige sesión **con contexto activo**: sin organización no hay nada que consultar. */
export function exigirContexto(req: Request): RequestContext {
  const ctx: RequestContext | undefined = (req as any).context;
  if (!ctx) {
    throw new UnauthorizedException({
      error: {
        code: "VT_AUTH_REQUIRED",
        message: "Tu sesión no está activa. Vuelve a la pantalla de acceso.",
        correlationId: (req as any).correlationId || "",
      },
    });
  }
  if (!ctx.organizationId) {
    throw new UnauthorizedException({
      error: {
        code: "VT_CONTEXT_INVALID",
        message: "Elige un contexto de trabajo para continuar.",
        correlationId: (req as any).correlationId || "",
      },
    });
  }
  return ctx;
}

/** Sin base no se sirve dominio: es preferible decirlo a inventar datos. */
export function exigirBaseDeDatos(req: Request): void {
  if (!hayBaseDeDatos()) {
    throw new ServiceUnavailableException({
      error: {
        code: "VT_CONFLICT",
        message: "El servicio no está disponible en este momento. Inténtalo más tarde.",
        correlationId: (req as any).correlationId || "",
      },
    });
  }
}

/** Fila de `need` → forma del contrato (OpenAPI §Need). */
export function comoNecesidad(fila: Fila) {
  return {
    id: fila.id,
    title: fila.title,
    description: fila.description,
    originalText: fila.original_text ?? null,
    territory: fila.territory ?? null,
    status: fila.status,
    visibility: fila.visibility,
    createdAt: fila.created_at,
    updatedAt: fila.updated_at,
  };
}

const EVENTO_POR_DISPOSICION: Record<string, string> = {
  applied: "SuggestionApplied",
  applied_edited: "SuggestionAppliedWithEdits",
  discarded: "SuggestionDiscarded",
};

const AI_ATTACHMENTS_MAX_BYTES = 2_000_000;
const TEXT_MIMES = new Set(["text/plain", "text/markdown"]);
const INLINE_MIMES = new Set(["application/pdf", "image/png", "image/jpeg"]);

/** GD-1b: puerto de IA sin fileName (puede ser PII — no va a Gemini ni a audit). */
function comoAdjuntos(docs: FileAssetWithContent[]): AdjuntoDeEstructuracion[] {
  return docs.map((d) => {
    if (TEXT_MIMES.has(d.mimeType)) {
      return {
        mimeType: d.mimeType,
        sizeBytes: d.sizeBytes,
        texto: d.content.toString("utf8").slice(0, 20_000),
      };
    }
    if (INLINE_MIMES.has(d.mimeType)) {
      return {
        mimeType: d.mimeType,
        sizeBytes: d.sizeBytes,
        inlineBase64: d.content.toString("base64"),
      };
    }
    return { mimeType: d.mimeType, sizeBytes: d.sizeBytes };
  });
}

@Controller("needs")
export class NeedsController {
  /**
   * `?status=` y `?q=` los valida y aplica el servicio. Aquí sólo se recogen:
   * el controlador no decide qué es un estado válido, porque esa lista vive
   * junto al CHECK de la tabla y no en la capa HTTP.
   */
  @Get()
  @RequirePolicy("need.view")
  async listNeeds(
    @Req() req: Request,
    @Query("status") status?: string,
    @Query("q") q?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      needService.listarNecesidades(tx, ctx, { status, q }),
    );
    return filas.map(comoNecesidad);
  }

  @Post()
  @HttpCode(201)
  @RequirePolicy("need.create")
  async createNeed(@Body() input: NeedDraftInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    // Un borrador puede nacer sin título (S-005): no se valida aquí.
    const fila = await enTransaccion((tx) => needService.crearNecesidad(tx, ctx, input ?? {}));
    return comoNecesidad(fila);
  }

  @Get(":id")
  @RequirePolicy("need.view")
  async getNeed(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) => needService.obtenerNecesidad(tx, ctx, id));
    return comoNecesidad(fila);
  }

  @Patch(":id")
  @RequirePolicy("need.update")
  async updateNeedDraft(
    @Param("id") id: string,
    @Body() input: NeedDraftInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) => needService.guardarBorrador(tx, ctx, id, input ?? {}));
    return comoNecesidad(fila);
  }

  @Post(":id/actions/structure-with-ai")
  @HttpCode(200)
  @RequirePolicy("need.view")
  async structureWithAi(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    // Need + adjuntos bajo el mismo RLS (GD-1b). Need ajena → 404 antes de Gemini.
    const { necesidad, adjuntos } = await enTransaccion(async (tx) => {
      const necesidad = await needService.obtenerNecesidad(tx, ctx, id);
      const docs = await listNeedDocumentsWithContent(tx, ctx, id, {
        maxTotalBytes: AI_ATTACHMENTS_MAX_BYTES,
      });
      return { necesidad, adjuntos: comoAdjuntos(docs) };
    });

    const iaCaidaSimulada = req.headers["x-demo-ia-caida"] === "1";

    // RF-005 pide proveedor, modelo y CONSUMO. El reloj arranca aqui porque la
    // latencia forma parte de lo que cuesta una llamada: veinte segundos de
    // espera son un coste aunque no gasten un token.
    const empezo = Date.now();
    let asistenteUsado: { provider: string; model: string } | null = null;

    try {
      if (iaCaidaSimulada) throw new AiNoDisponible("caída simulada para pruebas");

      const asistente = obtenerAsistente();
      asistenteUsado = { provider: asistente.provider, model: asistente.model };
      // Contexto mínimo: texto + adjuntos de ESTA necesidad (VT-AI-PRIV-001).
      const resultado = await asistente.estructurar({
        title: String(necesidad.title ?? ""),
        description: String(necesidad.description ?? ""),
        territory: (necesidad.territory as string | null) ?? null,
        adjuntos,
      });

      // Linaje: qué produjo la sugerencia. Códigos estables, nunca texto libre.
      await enTransaccion((tx) =>
        needService.auditar(tx, ctx, "AiAssistanceRequested", "need", id, true, {
          provider: resultado.provider,
          model: resultado.model,
        }),
      );

      // RF-004 y RF-005. Que no se pueda anotar el gasto no es razon para
      // negarle la ayuda a quien la pidio: se avisa y se sigue.
      await enTransaccion((tx) =>
        registrarInteraccion(tx, ctx, {
          purpose: "estructurar_necesidad",
          subjectType: "need",
          subjectId: id,
          provider: resultado.provider,
          model: resultado.model,
          outcome: "ok",
          usage: resultado.usage,
          latencyMs: Date.now() - empezo,
        }),
      ).catch((e) => console.warn("[ia] no se pudo registrar el consumo:", (e as Error).message));

      return { suggestions: resultado.suggestions };
    } catch (error) {
      if (!(error instanceof AiNoDisponible)) throw error;

      // Se registra que se intentó y no se pudo: el historial no puede mentir por
      // omisión. El motivo va como código, no como el mensaje del proveedor.
      await enTransaccion((tx) =>
        needService.auditar(tx, ctx, "AiAssistanceUnavailable", "need", id, true, {
          outcomeCode: "VT_AI_PROVIDER_UNAVAILABLE",
        }),
      );

      // Una caida tambien es una interaccion, y sin consumo CONOCIDO: los
      // tokens van a NULL, que no es lo mismo que cero. Si el proveedor ni
      // siquiera se pudo construir, se anota como «desconocido» en vez de
      // callarse la llamada.
      await enTransaccion((tx) =>
        registrarInteraccion(tx, ctx, {
          purpose: "estructurar_necesidad",
          subjectType: "need",
          subjectId: id,
          provider: asistenteUsado?.provider ?? "desconocido",
          model: asistenteUsado?.model ?? "desconocido",
          outcome: "no_disponible",
          latencyMs: Date.now() - empezo,
        }),
      ).catch((e) => console.warn("[ia] no se pudo registrar la caida:", (e as Error).message));

      // Qué pasó y qué hacer. La indisponibilidad de la IA no impide guardar
      // (ADR-006, VT-AI-ARCH-003), y el texto lo dice.
      throw new ServiceUnavailableException({
        error: {
          code: "VT_AI_PROVIDER_UNAVAILABLE",
          message:
            "La asistencia de IA no está disponible en este momento. Puedes seguir trabajando y guardar con normalidad.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }
  }

  @Post(":id/actions/apply-suggestion")
  @HttpCode(200)
  @RequirePolicy("need.update")
  async applySuggestion(
    @Param("id") id: string,
    @Body()
    input: {
      suggestionId: string;
      finalText: string;
      disposition: "applied" | "applied_edited" | "discarded";
    },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    const disposicion = input?.disposition ?? "applied";
    const eventType = EVENTO_POR_DISPOSICION[disposicion] ?? "SuggestionApplied";

    return enTransaccion(async (tx) => {
      // Descartar no escribe nada en la necesidad; sólo deja constancia.
      const fila =
        disposicion === "discarded"
          ? await needService.obtenerNecesidad(tx, ctx, id)
          : await needService.guardarBorrador(tx, ctx, id, { description: input?.finalText ?? "" });

      // performed_by_ai distingue lo propuesto por IA de lo hecho por una persona
      // (HITL, DMR §32). En `detail` sólo van identificadores y códigos.
      await needService.auditar(tx, ctx, eventType, "need", id, true, {
        suggestionId: input?.suggestionId ?? null,
        disposition: disposicion,
      });

      return comoNecesidad(fila);
    });
  }

  @Post(":id/actions/convert")
  @HttpCode(201)
  @RequirePolicy("need.convert")
  async convertToChallenge(
    @Param("id") id: string,
    @Body() input: { title?: string; objective?: string; scope?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    // Una sola transacción: o se crea el desafío y la necesidad queda convertida,
    // o no ocurre ninguna de las dos cosas (S-007).
    const fila = await enTransaccion((tx) =>
      needService.convertirEnDesafio(tx, ctx, id, input ?? {}),
    );
    return {
      id: fila.id,
      needId: fila.need_id ?? null,
      title: fila.title,
      objective: fila.objective ?? null,
      scope: fila.scope ?? null,
      status: fila.status,
      visibility: fila.visibility,
      createdAt: fila.created_at,
      updatedAt: fila.updated_at,
    };
  }
}
