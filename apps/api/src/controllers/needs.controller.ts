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
  Headers,
  Param,
  Query,
  Req,
  Res,
  HttpCode,
  UnauthorizedException,
  ServiceUnavailableException,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { Request, Response } from "express";
import type { RequestContext, NeedDraftInput } from "@vt/contracts";
import * as needService from "../modules/needs/need.service";
import { enTransaccion, hayBaseDeDatos } from "../db/pool";
import {
  AGENTE_ESTRUCTURACION,
  AiNoDisponible,
  AgenteNoConfigurado,
  adaptadorDePruebasPermitido,
  cacheDeAgentes,
  listarInteracciones,
  obtenerAgente,
  obtenerAsistentePara,
  registrarInteraccion,
  type AdjuntoDeEstructuracion,
  type AgenteConfigurado,
} from "../modules/ai";
import { RequirePolicy } from "../guards/policy.guard";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import {
  marcarOrigen,
  origenesDe,
  ORIGEN_POR_DISPOSICION,
} from "../modules/needs/origen-del-dato";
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

/**
 * La misma ficha, MENOS el texto original. Es lo que devuelve el listado.
 *
 * No es cosmético: `original_text` es lo que escribió una persona de la empresa,
 * y la exportación en CSV lo excluyó a mano el 06-09 por minimización. Que el
 * listado sí lo llevara era el mismo dato con dos criterios, y el más laxo
 * ganaba. Al abrir UNA necesidad sigue estando, que es donde hace falta.
 */
export function comoNecesidadDeListado(fila: Fila) {
  const { originalText: _fuera, ...resto } = comoNecesidad(fila);
  return resto;
}

/**
 * #355 (0112, interina I-29): la FICHA MÍNIMA de una necesidad que lee quien la
 * OBSERVA —el gobierno regional—. Título, estado y región (la que declara la
 * organización dueña, que es la que la 0112 comparó), y `observada: true` para
 * que la pantalla lo diga. NADA más: ni descripción, ni texto original, ni
 * comuna, ni fechas, ni versión, ni de quién es, ni el desafío. Lo ya leído no
 * se puede deshacer (acta del 15-10-2026, §1, «Reversa»), y por eso es mínima
 * hasta que el dueño decida qué campos ve (X-01).
 */
export function comoNecesidadObservada(fila: Fila) {
  return {
    id: fila.id,
    title: fila.title,
    status: fila.status,
    region: fila.organization_region ?? null,
    observada: true as const,
    ownedByActiveOrganization: false as const,
  };
}

/**
 * ¿Es AJENA y la lee un organismo del Estado? Entonces va la ficha mínima.
 *
 * Falla cerrado: se mira el TIPO de quien lee, no si la relación de observación
 * está vigente. Un organismo del Estado sólo lee necesidades ajenas por la 0112
 * (la 0081 exige operador; la 0083 y la 0092, universidad), y uno que leyera
 * una ajena por otra vía que se abra mañana recibiría igual la ficha mínima,
 * hasta que alguien la nombre aquí.
 */
export const laLeeQuienObserva = (fila: Fila, ctx: RequestContext): boolean =>
  String(fila.organization_id) !== String(ctx.organizationId) && ctx.organizationKind === "estado";

/** Fila de `need` → forma del contrato (OpenAPI §Need). */
export function comoNecesidad(fila: Fila) {
  return {
    id: fila.id,
    title: fila.title,
    description: fila.description,
    originalText: fila.original_text ?? null,
    territory: fila.territory ?? null,
    /*
     * #296: el territorio como DATO. `communeCut` es lo que se guarda
     * (`need.commune_cut`, 0069) y los otros tres se derivan del catálogo en la
     * consulta (`CON_COMUNA` en need.service). Sin comuna van los cuatro en
     * null y `territory` conserva el texto libre de antes; con comuna,
     * `territory` es el mismo nombre que `communeName`, y sigue saliendo para
     * no romper a quien aún no lee los campos nuevos.
     */
    communeCut: fila.commune_cut ?? null,
    communeName: fila.commune_name ?? null,
    regionCode: fila.region_code ?? null,
    regionName: fila.region_name ?? null,
    status: fila.status,
    visibility: fila.visibility,
    createdAt: fila.created_at,
    updatedAt: fila.updated_at,
    /*
     * B-06, y no es un campo decorativo: SIN ESTO el bloqueo optimista no se
     * puede usar. `guardarBorrador` compara `input.expectedVersion` con la fila,
     * y el cliente no tiene de dónde sacar ese número si la lectura no se lo
     * devuelve. Quedaría un control escrito y jamás ejercido.
     *
     * El contrato lo pide en el `required` de `Need` desde el merge del
     * 08-09-2026, y lo cazó `openapi-contract-smoke.test.ts`: «GET /needs HTTP
     * 200[0].version: expected { …(8) } to have property "version"».
     */
    version: fila.version,
  };
}

/*
 * VT-M12-RF-010 — de dónde salió cada campo.
 *
 * Va en el CONTROLADOR y no en el servicio, que es lo contrario de lo que este
 * repositorio hace con las invariantes, y a propósito: el motor puede impedir un
 * dato imposible, pero no puede saber si un texto lo escribió una persona o lo
 * propuso una máquina. Eso es intención, y la intención sólo la conoce la puerta
 * por la que entró la petición.
 *
 * La consecuencia está en el módulo: editar a mano un campo que vino de la IA lo
 * devuelve a 'manual', porque quien lo reescribe se hace responsable de lo que
 * queda.
 */
const CAMPOS_DE_NECESIDAD = ["title", "description", "territory"] as const;

/** Los que el cliente mandó de verdad: ausente ≠ vacío (guardado progresivo). */
const camposMandados = (input: object | undefined | null): string[] => {
  const trae = (c: string) => input != null && Object.prototype.hasOwnProperty.call(input, c);
  // Elegir la comuna ES escribir el territorio (#296): `communeCut` no es un
  // campo aparte para el origen del dato, cambia `territory`.
  return CAMPOS_DE_NECESIDAD.filter((c) => trae(c) || (c === "territory" && trae("communeCut")));
};

import {
  guardarSugerencias,
  sugerenciasSinMarcas,
  sugerenciaGuardada,
  sugerenciasVigentes,
  disposicionMedida,
  EVENTO_POR_DISPOSICION,
} from "../modules/ai/sugerencias.repo";

const AI_ATTACHMENTS_MAX_BYTES = 2_000_000;
const TEXT_MIMES = new Set(["text/plain", "text/markdown"]);
const INLINE_MIMES = new Set(["application/pdf", "image/png", "image/jpeg"]);

/**
 * ¿Se acepta la cabecera que finge una caída de la IA?
 *
 * `x-demo-ia-caida: 1` existe para enseñar el camino degradado en una demo. El
 * problema es que la ruta de producción la escuchaba igual: cualquiera con
 * sesión podía meter caídas inventadas —fila `outcome='no_disponible'`, evento
 * `AiAssistanceUnavailable`— en dos registros que NO admiten UPDATE ni DELETE
 * (0022, VT-SEC-AUD-001). Un registro de incidentes al que un usuario puede
 * añadirle incidentes falsos deja de servir para lo que existe.
 *
 * SÓLO DENTRO DE LAS SUITES (#297, orden del dueño del 01-10-2026: «no se usa
 * mock, se espera realidad»). Hasta el 02-10-2026 bastaba con no estar en
 * producción: en la base local, en una de ensayo o en cualquier despliegue con
 * otro `NODE_ENV`, cualquiera con sesión seguía pudiendo escribir caídas que no
 * ocurrieron en dos registros que no se pueden corregir. Ahora la regla es la
 * misma que la del adaptador de pruebas —`adaptadorDePruebasPermitido`: vitest
 * o el arnés de Playwright, y nunca producción—, y no hay una segunda lista de
 * entornos que mantener a la par. Quien quiera enseñar el camino degradado en
 * una demostración lo hace con el interruptor real (`AI_KILL_SWITCH` o
 * `ai_agent.enabled`), que deja el registro que le corresponde.
 *
 * Se lee el entorno en cada petición y no al arrancar: así una prueba puede
 * comprobar los dos lados sin levantar dos procesos.
 */
export function caidaSimuladaPedida(req: Request): boolean {
  if (req.headers["x-demo-ia-caida"] !== "1") return false;
  if (!adaptadorDePruebasPermitido()) {
    console.warn(
      "[ia] Alguien mandó x-demo-ia-caida fuera de las suites de prueba. Se ignora: " +
        "el registro de consumo no admite caídas inventadas.",
    );
    return false;
  }
  return true;
}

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
  /**
   * Con tope y paginado — corrección de seguridad del 07-09-2026.
   *
   * Sin `limit`, esto devolvía el catálogo entero y anulaba el permiso separado
   * de exportación masiva: quien recibía 403 en `/exports/needs.csv` pedía
   * `/needs` y se llevaba lo mismo, sin tope y sin bitácora. El porqué completo
   * está en `listado/tope.ts`.
   *
   * Y el listado devuelve MENOS que la ficha: `originalText` —el texto crudo que
   * escribió la empresa— sale sólo al abrir una necesidad concreta. Iba en el
   * listado sin que nadie lo decidiera, y la exportación en CSV lo había
   * excluido a mano por minimización: dos criterios distintos para el mismo dato.
   */
  /*
   * El corte SE DICE, y no es un adorno — corregido el 07-09-2026.
   *
   * El tope se puso el 06-09 y se puso mudo: quien pedía `GET /needs` recibía
   * cien filas y **ninguna forma de saber si eran todas**. Lo cazó una prueba de
   * aceptación que llevaba meses en verde: la necesidad de la miel, que es del
   * corpus y por tanto la más vieja, dejó de aparecer el día que su organización
   * pasó de 100 necesidades. Cien filas de cien y cien filas de ciento tres se
   * leen exactamente igual.
   *
   * `X-Total-Count` y no un objeto con `{items, total}`: cambiar la forma del
   * cuerpo rompe el contrato que ya consumen el front y catorce pruebas, y lo que
   * falta no es un dato del dominio —es metadato del transporte, que es
   * literalmente para lo que existen las cabeceras—.
   *
   * `passthrough: true` en la respuesta: sin él, tocar `res` hace que Nest deje
   * de serializar lo que devuelve el método y la respuesta sale vacía.
   */
  @Get()
  @RequirePolicy("need.view")
  async listNeeds(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query("status") status?: string,
    @Query("q") q?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
    // #296: por comuna (CUT) y por clase de territorio. Los valida el servicio.
    @Query("communeCut") communeCut?: string,
    @Query("territorio") territorio?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);
    /*
     * #327 (decisiones I-5 e I-6, ratificadas el 13-10-2026). Este listado es
     * el único que pide las necesidades ajenas de la región: la página y el
     * total con la MISMA opción, para que cuenten las mismas filas. Quién las
     * recibe lo deciden el servicio (rol y tipo atados) y la base (migración
     * 0092); para una empresa o para la Secretaría Técnica no cambia nada. La
     * exportación en CSV usa el mismo servicio SIN la opción.
     */
    const conLasDeLaRegion = { conLasDeLaRegion: true } as const;
    const { filas, total } = await enTransaccion(async (tx) => ({
      filas: await needService.listarNecesidades(
        tx,
        ctx,
        { status, q, communeCut, territorio, limite, desplazamiento },
        conLasDeLaRegion,
      ),
      total: await needService.contarNecesidades(
        tx,
        ctx,
        { status, q, communeCut, territorio },
        conLasDeLaRegion,
      ),
    }));
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas.map((fila) =>
      laLeeQuienObserva(fila, ctx)
        ? comoNecesidadObservada(fila)
        : {
      ...comoNecesidadDeListado(fila),
      // De quién es cada fila y si es de la organización del contexto: lo dice
      // el servidor, no una lista de roles en la pantalla. El `organizationId`
      // no viaja, y de quien la creó no viaja nada (ni su id ni su nombre).
      organizationName: fila.organization_name ?? null,
      ownedByActiveOrganization: String(fila.organization_id) === String(ctx.organizationId),
          },
    );
  }

  @Post()
  @HttpCode(201)
  @RequirePolicy("need.create")
  // Las marcas HTML las rechaza `TextoSinMarcasPipe`, global (#219): la misma
  // regla para POST y PATCH, y para toda ruta que venga después.
  async createNeed(
    @Body() input: NeedDraftInput,
    @Req() req: Request,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    // Un borrador puede nacer sin título (S-005): no se valida aquí.
    const fila = await enTransaccion(async (tx) => {
      const creada = await needService.crearNecesidad(tx, ctx, input ?? {}, idempotencyKey);
      await marcarOrigen(tx, ctx, "need", String(creada.id), camposMandados(input), "manual");
      return creada;
    });
    return comoNecesidad(fila);
  }

  /**
   * VT-M12-RF-005, la mitad que faltaba: LEER el consumo.
   *
   * La escritura estaba entera y la lectura no existía. `listarInteracciones`
   * llevaba desde el principio exportada y sin un solo llamador, así que lo que
   * gasta una organización en IA sólo se podía ver entrando a psql — es decir,
   * no se podía ver. Un registro de consumo que nadie puede consultar no informa
   * ninguna decisión, que es lo único para lo que existe.
   *
   * Devuelve agregado, no la fila a fila: la pregunta es «cuánto y en qué», y
   * las filas sueltas traen `subject_id` de necesidades concretas. RLS decide
   * que sólo se ve lo propio; aquí no hay ningún filtro por organización escrito
   * en JavaScript (S-004).
   *
   * Dos segmentos —`/needs/ai/usage`— y no uno, para que no compita con
   * `GET /needs/:id`. Su sitio natural es `/ai/usage` en un controlador propio,
   * y eso exige tocar `app.module.ts`, que es de todos: va en el informe.
   */
  @Get("ai/usage")
  @RequirePolicy("audit.view")
  async aiUsage(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => listarInteracciones(tx, ctx));
    return {
      usage: filas.map((f) => ({
        agentCode: f.agent_code ?? null,
        // El nombre de ANX-09, unido en la consulta. NULL cuando la fila no
        // tiene agente: no se inventa un «Desconocido» que nadie escribió.
        agentName: f.agent_name ?? null,
        provider: f.provider,
        model: f.model,
        outcome: f.outcome,
        calls: Number(f.llamadas),
        // NULL se conserva: «no lo sabemos» no es cero, y convertirlo aquí
        // sería inventarse una suma que la base se negó a hacer.
        tokens: f.tokens === null ? null : Number(f.tokens),
        latencyTotalMs: f.latencia_total_ms === null ? null : Number(f.latencia_total_ms),
        lastAt: f.ultima,
      })),
    };
  }

  /**
   * VT-M12-RF-010: la ficha dice de dónde salió cada campo.
   *
   * Va en la lectura de UNA necesidad y no en el listado: en el listado sería
   * una consulta por fila, y la pregunta «¿esto lo propuso la máquina?» se hace
   * mirando algo, no barriendo una lista.
   */
  @Get(":id")
  @RequirePolicy("need.view")
  async getNeed(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    // `obtenerNecesidadParaLeer` y no `obtenerNecesidad`: quien revisa la
    // admisibilidad de un desafío que le enviaron lee aquí su necesidad de
    // origen (0081), y una universidad la necesidad convertida de una empresa
    // (0083, decisión del dueño del 02-10-2026). Toda ESCRITURA de esta ruta hacia abajo sigue usando
    // `obtenerNecesidad`, que sólo ve lo de la organización del contexto.
    const { fila, origenes } = await enTransaccion(async (tx) => ({
      fila: await needService.obtenerNecesidadParaLeer(tx, ctx, id),
      origenes: await origenesDe(tx, ctx, "need", id),
    }));
    const propia = String(fila.organization_id) === String(ctx.organizationId);
    // #355 (0112, I-29): el gobierno regional recibe la ficha mínima, y nada de
    // lo que sigue (ni orígenes, ni desafío): ver `comoNecesidadObservada`.
    if (laLeeQuienObserva(fila, ctx)) return comoNecesidadObservada(fila);
    /*
     * #329 — DECISIÓN INTERINA del concilio del 13-10-2026 (D2), hasta que el
     * dueño decida: el TEXTO ORIGINAL y el origen de cada campo de una
     * necesidad ajena sólo los conserva quien la lee para REVISAR LA
     * ADMISIBILIDAD de su desafío (0081 y 0082, ratificado por el dueño el
     * 07-10-2026). A la universidad que lee la convertida de una empresa de su
     * región (0083, 0093) le llegan `originalText: null` y `fieldOrigins: {}`.
     *
     * Cómo se distingue, sin tocar el servicio: las dos lecturas ajenas entran
     * por el mismo alcance (`withAdmissibilityReviewContext`) y cuál abre la
     * fila lo decide la base, pero las separa el TIPO de quien lee y no se
     * solapan. La de revisión exige `kind = 'operador'`
     * (`vt_organizaciones_en_revision`, 0081); la de la universidad exige
     * `kind = 'universidad'` (0083). Así que una fila ajena leída desde un
     * operador sólo pudo abrirla la revisión. Se mira el tipo y NO el rol, a
     * propósito: la 0083 tampoco mira el rol (C2 de
     * `necesidad-convertida-en-su-region-http.test.ts`).
     *
     * FALLA CERRADO: lo conserva la dueña y quien revisa; cualquier otra
     * lectura ajena —la de hoy o una que se abra mañana— no lo recibe hasta que
     * alguien la nombre aquí. Si un día la revisión deja de ser sólo del
     * operador, o la universidad pasa a revisar, esta condición hay que
     * volver a pensarla junto con la migración.
     */
    const conservaElOriginal = propia || ctx.organizationKind === "operador";
    const necesidad = comoNecesidad(fila);
    // Un campo sin fila de origen es un dato que existía antes de que esto se
    // registrara: se dice «desconocido» en vez de suponer que lo escribió una
    // persona, que es la suposición cómoda y la que el requisito quiere evitar.
    return {
      ...necesidad,
      originalText: conservaElOriginal ? necesidad.originalText : null,
      fieldOrigins: conservaElOriginal ? origenes : {},
      // 0081. De quién es y si es de la organización del contexto: la pantalla
      // la muestra en sólo lectura cuando no lo es. El `organizationId` no viaja.
      organizationName: fila.organization_name ?? null,
      ownedByActiveOrganization: propia,
      // El desafío nacido de esta necesidad, si quien lee puede verlo. La
      // universidad que lee una necesidad convertida (0083) no ve el desafío:
      // aquí le llega null y la ficha no enlaza.
      challengeId: fila.challenge_id ?? null,
      challengeStatus: fila.challenge_status ?? null,
    };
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
    const fila = await enTransaccion(async (tx) => {
      const guardada = await needService.guardarBorrador(tx, ctx, id, input ?? {});
      await marcarOrigen(tx, ctx, "need", id, camposMandados(input), "manual");
      return guardada;
    });
    return comoNecesidad(fila);
  }

  /**
   * VT-M12-RF-002 «Aplicar permisos del usuario a retrieval y tools».
   *
   * Estaba con `need.view`, que satisface CUALQUIER membresía activa — y hasta
   * un administrador de plataforma actuando como la organización, que según el
   * propio guard sólo debería poder CONSULTAR. Así que un gestor regional, al
   * que la pantalla ni siquiera le muestra el botón, podía disparar la IA por
   * HTTP: gastar tokens del tenant, mandar el texto de la necesidad y sus
   * adjuntos al proveedor, y dejar filas en dos registros que no se corrigen.
   * El permiso existía en el navegador y no llegaba a la herramienta.
   *
   * `need.update` es el conjunto correcto y ya está definido: «industria (edita
   * su borrador) y gestor_institucional (estructura)» (policy.guard.ts, C1 Brief
   * L36). Estructurar con IA es exactamente eso, hecho con ayuda.
   *
   * Por qué NO se cierra a `gestor_institucional` a secas, que es lo que la
   * pantalla ofrece (`canStructureNeed`): las necesidades las ingresa la
   * industria en SU organización, y RLS no deja que una universidad vea la
   * necesidad de una empresa. Medido en la base de este módulo: la única
   * necesidad de Agrícola Las Vegas vive en una organización donde no hay
   * ningún gestor institucional, así que con esa regla NADIE podría
   * estructurarla y la función quedaría inalcanzable en el flujo normal. La
   * diferencia entre pantalla y API queda dicha en el informe.
   */
  @Post(":id/actions/structure-with-ai")
  @HttpCode(200)
  @RequirePolicy("need.update")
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

    const iaCaidaSimulada = caidaSimuladaPedida(req);

    // RF-005 pide proveedor, modelo y CONSUMO. El reloj arranca aqui porque la
    // latencia forma parte de lo que cuesta una llamada: veinte segundos de
    // espera son un coste aunque no gasten un token.
    const empezo = Date.now();
    let asistenteUsado: { provider: string; model: string } | null = null;
    // RF-003: qué agente atiende esto. La fila del catálogo decide si está
    // habilitado y con qué proveedor corre; el caché vive lo que la petición.
    let agente: AgenteConfigurado | null = null;

    try {
      if (iaCaidaSimulada) throw new AiNoDisponible("caída simulada para pruebas");

      const cache = cacheDeAgentes();
      // Const además de la variable de fuera: dentro de los callbacks de abajo
      // TypeScript no conserva el estrechamiento de un `let` reasignable.
      const elAgente = await enTransaccion((tx) =>
        obtenerAgente(tx, AGENTE_ESTRUCTURACION, cache),
      );
      agente = elAgente;

      const asistente = obtenerAsistentePara(elAgente);
      asistenteUsado = { provider: asistente.provider, model: asistente.model };
      // Contexto mínimo: texto + adjuntos de ESTA necesidad (VT-AI-PRIV-001).
      // P-27: Pasar userId para rate limiting por usuario (15 req/min).
      const crudo = await asistente.estructurar({
        title: String(necesidad.title ?? ""),
        description: String(necesidad.description ?? ""),
        territory: (necesidad.territory as string | null) ?? null,
        adjuntos,
        userId: ctx.identityId, // Para rate limiting de Gemini
      });
      // #219: lo que escribe el modelo tampoco se guarda ni se muestra con
      // marcas HTML. Se filtra ANTES de guardar y de responder, para que la
      // pantalla no ofrezca una sugerencia que `apply-suggestion` no encuentra.
      const { conservadas, descartadas } = sugerenciasSinMarcas(crudo.suggestions);
      if (descartadas > 0) {
        console.warn(`[ia] ${descartadas} sugerencia(s) descartada(s) por traer marcas HTML`);
      }
      const resultado = { ...crudo, suggestions: conservadas };

      // Linaje: qué produjo la sugerencia. Códigos estables, nunca texto libre.
      //
      // El código del agente va aquí desde que `CLAVES_DE_DETALLE`
      // (need.service.ts) lo admite. El proveedor y el modelo ya no bastan para
      // saber QUÉ produjo una sugerencia: dos agentes de ANX-09 pueden correr
      // sobre el mismo modelo con prompts distintos. La lista blanca existe para
      // que un descuido no deje texto libre en una tabla que no admite UPDATE, y
      // 'AI-01' es un código del catálogo, no texto libre.
      const duracionMs = Date.now() - empezo;
      await enTransaccion(async (tx) => {
        await needService.auditar(tx, ctx, "AiAssistanceRequested", "need", id, true, {
          agentCode: elAgente.code,
          provider: resultado.provider,
          model: resultado.model,
          ...(resultado.usage?.totalTokens != null
            ? { totalTokens: resultado.usage.totalTokens }
            : {}),
          latencyMs: duracionMs,
        });
        /*
         * Se guarda lo propuesto, y no por gusto de archivar.
         *
         * Sin esto, `apply-suggestion` no tiene contra qué comparar el texto que
         * le llega, y la unica forma de saber si la persona edito la sugerencia
         * es preguntarselo al cliente — que es lo que se hacia, y por eso la
         * bitacora podia decir «aplicada sin editar» sobre un texto que la IA
         * nunca escribio. Va en la MISMA transaccion que el evento: o consta que
         * se pidio asistencia y queda lo propuesto, o no consta ninguna de las
         * dos cosas.
         *
         * Y deja ademas el evento `SuggestionEmitted` con cuantas se emitieron
         * (#283): el juego se reemplaza en cada peticion, asi que sin ese
         * registro M-08 perdia del denominador todo lo reemplazado. Lo escribe
         * `guardarSugerencias`, no esta ruta, para que no se pueda guardar un
         * juego sin dejar constancia de su emision.
         */
        await guardarSugerencias(tx, ctx, id, resultado.suggestions, elAgente.code);
      });

      // RF-004 y RF-005. Que no se pueda anotar el gasto no es razon para
      // negarle la ayuda a quien la pidio: se avisa y se sigue.
      await enTransaccion((tx) =>
        registrarInteraccion(tx, ctx, {
          // RF-003: el código del agente, no un literal. `purpose` estaba en
          // 'estructurar_necesidad', una cadena que sólo existía aquí y que
          // ninguna suma podía cruzar con el catálogo de ANX-09.
          purpose: elAgente.code,
          agentCode: elAgente.code,
          promptVersion: elAgente.promptVersion,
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
      // Un código de agente que no está en el catálogo NO se resuelve eligiendo
      // otro asistente: eso convertiría un despliegue mal montado en llamadas
      // silenciosas al mock, y ADR-006 §1 dice lo contrario («ningún agente se
      // invoca si no está registrado y habilitado»). Se grita en el log —es un
      // problema de configuración, no del proveedor— y para quien pidió ayuda
      // el desenlace es el mismo que una caída: puede seguir guardando.
      if (error instanceof AgenteNoConfigurado) {
        console.error(`[ia] CONFIGURACIÓN ROTA: ${error.message}`);
      } else if (!(error instanceof AiNoDisponible)) {
        throw error;
      } else {
        // El motivo se queda en el log: hasta el 01-10-2026 un 429 de cuota y
        // una caída de red eran indistinguibles para quien operaba. No lleva
        // texto del proveedor ni de la necesidad, sólo códigos y nombres de modelo.
        console.warn(`[ia] asistencia no disponible (${agente?.code ?? AGENTE_ESTRUCTURACION}): ${error.message}`);
      }
      // VT-NFR-RES-001, «aislar fallas según criticidad del componente», y
      // VT-BPM-003, «los procesos deben degradarse de manera controlada cuando
      // fallen funciones no críticas»: la IA es exactamente eso. Si el proveedor
      // cae o el agente no está configurado, quien está escribiendo su necesidad
      // SIGUE pudiendo guardarla; lo único que pierde son las sugerencias.

      // Se registra que se intentó y no se pudo: el historial no puede mentir por
      // omisión. El motivo va como código, no como el mensaje del proveedor.
      await enTransaccion((tx) =>
        // `false`: la IA no llegó a correr (C-19, #299). El acto es de la persona
        // que pidió asistencia y no la obtuvo.
        needService.auditar(tx, ctx, "AiAssistanceUnavailable", "need", id, false, {
          outcomeCode: "VT_AI_PROVIDER_UNAVAILABLE",
        }),
      );

      // Una caida tambien es una interaccion, y sin consumo CONOCIDO: los
      // tokens van a NULL, que no es lo mismo que cero. Si el proveedor ni
      // siquiera se pudo construir, se anota como «desconocido» en vez de
      // callarse la llamada.
      //
      // `agentCode` va a NULL cuando el agente no se pudo leer: lleva clave
      // foránea al catálogo, así que escribir ahí un código que no existe haría
      // fallar el INSERT y perderíamos justo la fila que dice que esto falló.
      // `purpose` sí conserva la función que se pidió — el CHECK la admite
      // aunque la fila del catálogo no esté.
      await enTransaccion((tx) =>
        registrarInteraccion(tx, ctx, {
          purpose: AGENTE_ESTRUCTURACION,
          agentCode: agente?.code ?? null,
          promptVersion: agente?.promptVersion ?? null,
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

  /**
   * Las sugerencias VIGENTES de la necesidad, con lo que se hizo con cada una.
   *
   * Existe porque recargar la ficha las perdía (medido el 01-10-2026: cuatro en
   * pantalla, cero tras recargar): estaban guardadas y no había ruta para
   * leerlas. Devuelve la misma forma que `structure-with-ai` más `disposition`.
   *
   * `need.update`, como las dos rutas vecinas: quien no puede pedir ni aplicar
   * sugerencias tampoco las lee, y la pantalla no le ofrece el panel. La
   * necesidad se busca PRIMERO y bajo RLS: una ajena, una inexistente y un id
   * malformado responden el mismo 404, y no «lista vacía», que diría que ahí
   * hay una necesidad.
   *
   * Sólo lee: no llama al proveedor, no audita y no registra consumo.
   */
  @Get(":id/suggestions")
  @RequirePolicy("need.update")
  async listSuggestions(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    const vigentes = await enTransaccion(async (tx) => {
      await needService.obtenerNecesidad(tx, ctx, id);
      return sugerenciasVigentes(tx, ctx, id);
    });

    return {
      suggestions: vigentes.map((s) => ({
        suggestionId: s.ref,
        kind: s.kind,
        text: s.text,
        field: s.field,
        destino: s.destino,
        disposition: s.disposition,
      })),
    };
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

    /*
     * DESCARTAR es lo unico que el cliente decide, porque es una INTENCION y no
     * hay forma de deducirla: sólo la persona sabe que no quiso esa sugerencia.
     * Todo lo demas —a que campo va y si la edito— lo decide el servidor.
     */
    const descarta = input?.disposition === "discarded";
    const ref = input?.suggestionId ?? null;
    const textoFinal = input?.finalText ?? "";

    return enTransaccion(async (tx) => {
      /*
       * La sugerencia se busca BAJO RLS y por (necesidad, ref). Si no aparece
       * —porque no existe, o porque es de otra organizacion y la politica no la
       * devuelve— la respuesta es la misma. Distinguir los dos casos le diria a
       * quien pregunta que ahi hay algo suyo que no puede ver.
       */
      const propuesta = ref ? await sugerenciaGuardada(tx, ctx, id, ref) : null;

      if (!propuesta) {
        throw new NotFoundException(
          "Esa sugerencia ya no está disponible. Vuelve a pedir asistencia y aplica sobre las nuevas.",
        );
      }

      /*
       * Una sugerencia orientativa NO SE APLICA A NADA, y el servidor lo impide
       * en vez de confiar en que la pantalla esconda el boton.
       *
       * Hasta el 13-09-2026 aplicar «Objetivo esperado» escribia el objetivo
       * encima de la descripcion que habia escrito la persona. `need` tiene tres
       * campos de texto editables y tres de las cuatro clases que devuelve el
       * modelo no corresponden a ninguno. El porque de cada una esta en
       * `CAMPO_POR_CLASE` (modules/ai/ai.port.ts).
       */
      if (!descarta && propuesta.field === null) {
        /*
         * Dos negativas distintas, y decirlas igual seria mentir por omision.
         *
         * Una sugerencia para el DESAFIO no es inaplicable: tiene destino y la
         * persona puede usarla hoy, en el paso de conversion (S-007). Responder
         * «no se escribe en ningun campo» la mandaria a la basura.
         */
        if (propuesta.destino?.entidad === "challenge") {
          throw new BadRequestException(
            `«${propuesta.kind}» no va en la necesidad: va en el desafío, al convertirla. ` +
              "Úsala desde el paso de conversión.",
          );
        }
        throw new BadRequestException(
          `«${propuesta.kind}» es orientativa: no se escribe en ningún campo. ` +
            "Úsala para decidir qué escribir tú, o descártala.",
        );
      }

      /*
       * La disposicion se MIDE, no se acepta. Comparar el texto final con el que
       * propuso el modelo es la unica forma de que «aplicada con edicion»
       * signifique algo; antes llegaba en el cuerpo de la peticion y la bitacora
       * repetia lo que dijera el navegador.
       */
      const disposicion = descarta
        ? "discarded"
        : disposicionMedida(propuesta.text, textoFinal);
      const eventType = EVENTO_POR_DISPOSICION[disposicion] ?? "SuggestionApplied";
      const campo = propuesta.field;

      // Descartar no escribe nada en la necesidad; sólo deja constancia.
      const fila = descarta
        ? await needService.obtenerNecesidad(tx, ctx, id)
        : await needService.guardarBorrador(tx, ctx, id, { [campo!]: textoFinal });

      // performed_by_ai distingue lo propuesto por IA de lo hecho por una persona
      // (HITL, DMR §32). En `detail` sólo van identificadores y códigos.
      /*
       * `performed_by_ai = false` (C-19, #299, decisión del dueño del 01-10-2026).
       * El campo dice QUIÉN EJECUTÓ el acto, y aplicar, editar o descartar lo
       * decide una persona. Que el contenido venga de la IA lo dice el propio
       * tipo de evento y `detail.suggestionId`. Con `true` un descarte salía en
       * el historial como «Aplicada con IA», y quien sólo dispuso sugerencias no
       * contaba como persona activa en M-02.
       */
      await needService.auditar(tx, ctx, eventType, "need", id, false, {
        suggestionId: ref,
        disposition: disposicion,
      });

      // VT-M12-RF-010. Descartar no cambia el dato, así que tampoco su origen:
      // lo que hubiera antes sigue siendo lo que hay. Y el origen se marca en el
      // campo que REALMENTE cambio, no siempre en `description`.
      const origen = ORIGEN_POR_DISPOSICION[disposicion];
      if (origen && campo) await marcarOrigen(tx, ctx, "need", id, [campo], origen);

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
      // B-06: esto devuelve un Challenge, y el contrato lo pide en su `required`.
      // Es una segunda forma de armar la respuesta, distinta de la de
      // `challenges.controller.ts`, así que el campo hay que añadirlo también
      // aquí: el `openapi-contract-smoke` lo cazó por separado
      // («POST /needs/{id}/actions/convert HTTP 201.version»).
      version: fila.version,
    };
  }
}
