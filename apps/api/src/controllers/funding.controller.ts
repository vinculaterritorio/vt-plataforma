/**
 * FundingController — M13.
 *
 * Cada pre-evaluación sale con `binding: false` explícito. No es redundante con
 * el vocabulario: quien consuma este API desde fuera —una integración, un
 * informe— tiene que poder leer en el propio dato que esto no vincula, sin
 * conocer la tabla de valores permitidos.
 */
import { nombreDeArchivoSubido } from "../archivos/nombre";
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Req,
  Res,
  HttpCode,
  Delete,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Request, Response } from "express";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { validarTextoLibre } from "../common/sanitize";
import { frescuraDe } from "../modules/funding/frescura";
import * as financiamiento from "../modules/funding/funding.service";
import * as papeles from "../modules/funding/funding-document.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";
import { IdDeRuta } from "../common/uuid";

type Row = Record<string, unknown>;

/**
 * Corte duro de multer, POR ENCIMA del tope de negocio de 10 MiB. Un archivo de
 * entre 10 y 11 MiB llega entero y lo rechaza el servicio con una frase que se
 * entiende; sólo por encima de 11 MiB corta multer con su 413 técnico. Mismo
 * criterio que los documentos de una necesidad y los de un convenio.
 */
const LIMITE_DURO_MULTER = 11 * 1024 * 1024;

/** Lo mínimo del archivo de multer, sin depender de @types/multer. */
interface ArchivoSubido {
  originalname?: string;
  mimetype?: string;
  buffer?: Buffer;
}

interface CuerpoJson {
  fileName?: string;
  mimeType?: string;
  contentBase64?: string;
}

/**
 * multipart si viene, y si no el JSON con base64. Los dos caminos porque el
 * navegador manda multipart y un cliente de línea de comandos, JSON; sin el
 * segundo no se puede probar la ruta sin construir un formulario a mano.
 */
function extraerArchivo(
  archivo: ArchivoSubido | undefined,
  cuerpo: CuerpoJson | undefined,
): { fileName: string; mimeType: string; content: Buffer } {
  if (archivo?.buffer) {
    const fileName = nombreDeArchivoSubido(archivo.originalname);
    // El nombre multipart no pasa por el pipe global de cuerpos (#219).
    validarTextoLibre("fileName", fileName);
    return {
      fileName,
      mimeType: String(archivo.mimetype ?? ""),
      content: archivo.buffer,
    };
  }
  // `contentBase64` puede venir como cadena vacía —un archivo de cero bytes— y
  // eso NO es «no mandó nada»: es un adjunto vacío, que el servicio rechaza con
  // un mensaje propio. Por eso se mira si la clave está, no si tiene contenido.
  if (cuerpo && cuerpo.contentBase64 !== undefined) {
    return {
      fileName: String(cuerpo.fileName ?? ""),
      mimeType: String(cuerpo.mimeType ?? ""),
      content: Buffer.from(String(cuerpo.contentBase64), "base64"),
    };
  }
  throw new DomainError(
    ErrorCodes.VALIDATION_FAILED,
    "Adjunta el archivo en el campo `file` o envía JSON {fileName, mimeType, contentBase64}.",
  );
}

/**
 * El documento del ítem, o `null`. RF-009: la pantalla tiene que poder
 * distinguir el ítem que ya tiene su papel del que no, y `null` explícito dice
 * eso mejor que la ausencia de la clave —que en JSON se lee igual que «no me
 * acordé de incluirla»—.
 */
const comoDocumentoDeItem = (f: Row) =>
  f.doc_id
    ? {
        id: f.doc_id,
        fileName: f.doc_file_name,
        mimeType: f.doc_mime_type,
        sizeBytes: Number(f.doc_size_bytes),
        createdAt:
          f.doc_created_at instanceof Date
            ? f.doc_created_at.toISOString()
            : String(f.doc_created_at),
      }
    : null;

/**
 * Un `date` de PostgreSQL es un DÍA DE CALENDARIO, no un instante.
 *
 * `pg` lo entrega como un Date de JS a medianoche LOCAL del proceso, y al
 * serializar a JSON eso se convierte en un instante UTC: la fecha de entrega
 * «2026-09-01» salía por el cable como «2026-09-01T04:00:00.000Z». Cualquier
 * navegador al oeste de la zona del API la pinta como 31 de agosto. Medido el
 * 05-09-2026 con el API en America/Santiago.
 *
 * Se corta aquí, en el borde: el resto del sistema —y la pantalla— trabajan con
 * «AAAA-MM-DD», que no tiene zona y por tanto no se puede correr un día.
 */
const comoDia = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    const mes = String(v.getMonth() + 1).padStart(2, "0");
    const dia = String(v.getDate()).padStart(2, "0");
    return `${v.getFullYear()}-${mes}-${dia}`;
  }
  return String(v).slice(0, 10);
};

/*
 * VT-INT-FUND-002 y VT-AI-GOV-003 — la frescura se dice, no se supone.
 *
 * Las tres fichas del catálogo llevan `verified_on` desde la migración 0018, que
 * lo llama «lo que separa un dato de un rumor». Hasta hoy una convocatoria
 * comprobada hace ocho meses se veía igual que una comprobada ayer, así que ese
 * dato estaba y no decía nada. Va en las TRES —fuente, instrumento y
 * convocatoria— porque las tres lo tienen y una fuente vieja envejece todo lo
 * que cuelga de ella.
 */
const comoFuente = (f: Row) => ({
  id: f.id,
  name: f.name,
  kind: f.kind,
  officialUrl: f.official_url,
  verifiedOn: comoDia(f.verified_on),
  ...frescuraDe(f.verified_on),
  instrumentCount:
    f.instrument_count === undefined ? undefined : Number(f.instrument_count),
});

const comoInstrumento = (f: Row) => ({
  id: f.id,
  sourceId: f.source_id,
  sourceName: f.source_name ?? null,
  sourceKind: f.source_kind ?? null,
  name: f.name,
  description: f.description ?? null,
  officialUrl: f.official_url,
  verifiedOn: comoDia(f.verified_on),
  ...frescuraDe(f.verified_on),
});

const comoConvocatoria = (f: Row) => ({
  id: f.id,
  name: f.name,
  instrumentId: f.instrument_id,
  instrumentName: f.instrument_name ?? null,
  sourceName: f.source_name ?? null,
  sourceKind: f.source_kind ?? null,
  opensOn: comoDia(f.opens_on),
  closesOn: comoDia(f.closes_on),
  amountMax: f.amount_max === null || f.amount_max === undefined ? null : Number(f.amount_max),
  currency: f.currency,
  // RF-003: de dónde salió y cuándo se comprobó. Sin esto es un rumor.
  officialUrl: f.official_url,
  verifiedOn: comoDia(f.verified_on),
  ...frescuraDe(f.verified_on),
});

const comoPreEvaluacion = (f: Row) => ({
  id: f.id,
  callId: f.call_id,
  callName: f.call_name ?? null,
  subjectType: f.subject_type,
  subjectId: f.subject_id,
  origin: f.origin,
  outcome: f.outcome,
  rationale: f.rationale,
  createdAt: f.created_at,
  // RF-003 en la pantalla: una estimación cuelga de una convocatoria concreta y
  // quien la lee tiene que poder ir a comprobar cuál es y cuándo se miró.
  callCloseOn: comoDia(f.closes_on),
  // RF-006, dicho en el propio dato. Constante y no calculado: si algún día
  // dejara de ser `false`, tendría que cambiarlo alguien a mano y explicarlo.
  binding: false as const,
});

const comoPostulacion = (f: Row) => ({
  id: f.id,
  callId: f.call_id,
  callName: f.call_name ?? null,
  instrumentName: f.instrument_name ?? null,
  projectId: f.project_id ?? null,
  title: f.title,
  status: f.status,
  submittedOn: comoDia(f.submitted_on),
  submissionRef: f.submission_ref ?? null,
  officialResult: f.official_result ?? null,
  resultSourceUrl: f.result_source_url ?? null,
  resultVerifiedOn: comoDia(f.result_verified_on),
  // RF-002/RF-003. El instrumento y la fuente de la convocatoria SALÍAN ya del
  // servicio y la pantalla los tiraba: el requisito se cumplía guardando y se
  // incumplía mostrando.
  callCloseOn: comoDia(f.closes_on),
  callOfficialUrl: f.call_official_url ?? null,
  callVerifiedOn: comoDia(f.call_verified_on),
});

@Controller("funding")
export class FundingController {
  // ==========================================================================
  // RF-001 — mantener el catálogo. Lo abre 0023 y lo cierra por rol
  // `exigirQuienMantieneElCatalogo` dentro del servicio: `gestor_regional`.
  //
  // La @RequirePolicy sigue siendo `funding.manage` porque el catálogo de
  // políticas vive en `policy.guard.ts`, que es de todos los módulos y este
  // ciclo no lo toca. El filtro por rol NO puede quedarse sólo aquí en un
  // comentario: está en el servicio, junto a la escritura, y probado por los
  // dos lados en financiamiento-http.test.ts.
  // ==========================================================================

  @Get("sources")
  @RequirePolicy("funding.view")
  async fuentes(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => financiamiento.listarFuentes(tx, ctx));
    return filas.map(comoFuente);
  }

  @Post("sources")
  @HttpCode(201)
  @RequirePolicy("funding.manage")
  async crearFuente(@Body() body: financiamiento.FuenteInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoFuente(
      await enTransaccion((tx) => financiamiento.crearFuente(tx, ctx, body ?? {})),
    );
  }

  @Patch("sources/:id")
  @RequirePolicy("funding.manage")
  async editarFuente(
    @Param("id", IdDeRuta) id: string,
    @Body() body: financiamiento.FuenteInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoFuente(
      await enTransaccion((tx) => financiamiento.editarFuente(tx, ctx, id, body ?? {})),
    );
  }

  @Get("instruments")
  @RequirePolicy("funding.view")
  async instrumentos(@Req() req: Request, @Query("sourceId") sourceId?: string) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      financiamiento.listarInstrumentos(tx, ctx, sourceId),
    );
    return filas.map(comoInstrumento);
  }

  @Post("sources/:id/instruments")
  @HttpCode(201)
  @RequirePolicy("funding.manage")
  async crearInstrumento(
    @Param("id", IdDeRuta) id: string,
    @Body() body: financiamiento.InstrumentoInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoInstrumento(
      await enTransaccion((tx) => financiamiento.crearInstrumento(tx, ctx, id, body ?? {})),
    );
  }

  @Patch("instruments/:id")
  @RequirePolicy("funding.manage")
  async editarInstrumento(
    @Param("id", IdDeRuta) id: string,
    @Body() body: financiamiento.InstrumentoInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoInstrumento(
      await enTransaccion((tx) => financiamiento.editarInstrumento(tx, ctx, id, body ?? {})),
    );
  }

  @Post("instruments/:id/calls")
  @HttpCode(201)
  @RequirePolicy("funding.manage")
  async crearConvocatoria(
    @Param("id", IdDeRuta) id: string,
    @Body() body: financiamiento.ConvocatoriaInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoConvocatoria(
      await enTransaccion((tx) => financiamiento.crearConvocatoria(tx, ctx, id, body ?? {})),
    );
  }

  @Patch("calls/:id")
  @RequirePolicy("funding.manage")
  async editarConvocatoria(
    @Param("id", IdDeRuta) id: string,
    @Body() body: financiamiento.ConvocatoriaInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoConvocatoria(
      await enTransaccion((tx) => financiamiento.editarConvocatoria(tx, ctx, id, body ?? {})),
    );
  }

  /** RF-004. El catálogo es común: se lee desde cualquier organización. */
  /*
   * Acotado con la MISMA forma que el resto: `X-Total-Count` mas `limit`/`offset`.
   * El frontend YA mandaba `limit` via `conTope` y esto lo IGNORABA. El total va
   * CON el filtro puesto, con el mismo WHERE que la lista.
   *
   * `passthrough: true`: sin el, tocar `res` hace que Nest deje de serializar.
   */
  @Get("calls")
  @RequirePolicy("funding.view")
  async convocatorias(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query("q") q?: string,
    @Query("open") open?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filtros = { q, abiertas: open === "true" };
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);
    const { filas, total } = await enTransaccion(async (tx) => ({
      filas: await financiamiento.buscarConvocatorias(tx, ctx, filtros, { limite, desplazamiento }),
      total: await financiamiento.contarConvocatorias(tx, ctx, filtros),
    }));
    // El total es EXACTO sin escritura concurrente y APROXIMADO con ella: en READ
    // COMMITTED el conteo y la pagina son dos instantaneas distintas. Aceptado por
    // escrito en ADR-074 (#117, B-04) en vez de subir a REPEATABLE READ, que
    // cambiaria un desajuste de una fila por un error de serializacion visible.
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas.map(comoConvocatoria);
  }

  /** RF-005 a RF-007 y RF-012. */
  @Post("calls/:id/prescreens")
  @HttpCode(201)
  @RequirePolicy("funding.manage")
  async preEvaluar(
    @Param("id", IdDeRuta) id: string,
    @Body() body: financiamiento.PreEvaluacionInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoPreEvaluacion(
      await enTransaccion((tx) => financiamiento.crearPreEvaluacion(tx, ctx, id, body ?? {})),
    );
  }

  @Get("prescreens")
  @RequirePolicy("funding.view")
  async listarPreEvaluaciones(
    @Req() req: Request,
    @Query("subjectType") subjectType?: string,
    @Query("subjectId") subjectId?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      financiamiento.listarPreEvaluaciones(tx, ctx, subjectType, subjectId),
    );
    return filas.map(comoPreEvaluacion);
  }

  @Get("prescreens/:id/criteria")
  @RequirePolicy("funding.view")
  async criterios(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => financiamiento.listarCriterios(tx, ctx, id));
    return filas.map((f) => ({ label: f.label, status: f.status, note: f.note ?? null }));
  }

  /** RF-008, y RF-011 de M05. */
  @Post("calls/:id/applications")
  @HttpCode(201)
  @RequirePolicy("funding.manage")
  async crearPostulacion(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { title?: string; projectId?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoPostulacion(
      await enTransaccion((tx) => financiamiento.crearPostulacion(tx, ctx, id, body ?? {})),
    );
  }

  @Get("applications")
  @RequirePolicy("funding.view")
  async postulaciones(@Req() req: Request, @Query("projectId") projectId?: string) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      financiamiento.listarPostulaciones(tx, ctx, projectId),
    );
    return filas.map(comoPostulacion);
  }

  /** RF-010. */
  @Post("applications/:id/actions/submit")
  @HttpCode(200)
  @RequirePolicy("funding.manage")
  async presentar(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { submittedOn?: string; reference?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoPostulacion(
      await enTransaccion((tx) => financiamiento.presentarPostulacion(tx, ctx, id, body ?? {})),
    );
  }

  /** RF-011. Exige fuente verificable y fecha. */
  @Post("applications/:id/actions/record-result")
  @HttpCode(200)
  @RequirePolicy("funding.manage")
  async resultado(
    @Param("id", IdDeRuta) id: string,
    @Body() body: financiamiento.ResultadoInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoPostulacion(
      await enTransaccion((tx) =>
        financiamiento.registrarResultadoOficial(tx, ctx, id, body ?? {}),
      ),
    );
  }

  /** RF-009. */
  @Post("applications/:id/items")
  @HttpCode(201)
  @RequirePolicy("funding.manage")
  async agregarItem(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { label?: string; required?: boolean },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const f = await enTransaccion((tx) => financiamiento.agregarItem(tx, ctx, id, body ?? {}));
    // `document: null` explícito y no omitido: un ítem recién creado no tiene
    // documento, y la clave ausente se lee en JSON igual que «se me olvidó
    // incluirla». La pantalla usa el mismo tipo aquí que en el listado.
    return { id: f.id, label: f.label, required: f.required, done: f.done, document: null };
  }

  @Get("applications/:id/items")
  @RequirePolicy("funding.view")
  async items(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => financiamiento.listarItems(tx, ctx, id));
    return filas.map((f) => ({
      id: f.id,
      label: f.label,
      required: f.required,
      done: f.done,
      // RF-009, la mitad de documentos. `done` y `document` son independientes a
      // propósito: un ítem con documento y sin marcar sigue pendiente.
      document: comoDocumentoDeItem(f),
    }));
  }

  @Patch("applications/:id/items/:itemId")
  @RequirePolicy("funding.manage")
  async marcarItem(
    @Param("id", IdDeRuta) id: string,
    @Param("itemId", IdDeRuta) itemId: string,
    @Body() body: { done?: boolean },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const f = await enTransaccion((tx) =>
      financiamiento.marcarItem(tx, ctx, id, itemId, Boolean(body?.done)),
    );
    return { id: f.id, label: f.label, done: f.done };
  }

  // ==========================================================================
  // RF-009, la mitad de DOCUMENTOS. `funding_application_item.file_id` existe
  // desde 0018 y hasta ahora no lo escribía ni lo leía nadie.
  //
  // Las políticas son las mismas que las del resto de la checklist —`manage`
  // para escribir, `view` para leer— y no unas nuevas: adjuntar el papel que
  // pide un ítem es preparar la postulación, no una operación de otro rango.
  // ==========================================================================

  /**
   * Adjuntar el documento de un ítem. No hay borrado: `file_asset` es
   * append-only (0007). Volver a adjuntar reapunta `file_id` al nuevo y deja el
   * anterior donde estaba.
   */
  @Post("applications/:id/items/:itemId/document")
  @HttpCode(201)
  @RequirePolicy("funding.manage")
  @UseInterceptors(
    FileInterceptor("file", { limits: { fileSize: LIMITE_DURO_MULTER, files: 1 } }),
  )
  async adjuntarDocumentoDeItem(
    @Param("id", IdDeRuta) id: string,
    @Param("itemId", IdDeRuta) itemId: string,
    @UploadedFile() file: ArchivoSubido | undefined,
    @Body() body: CuerpoJson | undefined,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const archivo = extraerArchivo(file, body);
    return enTransaccion((tx) => papeles.adjuntarDocumento(tx, ctx, id, itemId, archivo));
  }

  /**
   * Los bytes del documento vigente. `nosniff` porque el mime lo declaró quien
   * subió: sin él, el navegador puede adivinar otro y ejecutar lo que adivine.
   */
  @Get("applications/:id/items/:itemId/document")
  @RequirePolicy("funding.view")
  async descargarDocumentoDeItem(
    @Param("id", IdDeRuta) id: string,
    @Param("itemId", IdDeRuta) itemId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const doc = await enTransaccion((tx) => papeles.leerDocumento(tx, ctx, id, itemId));
    res
      .status(200)
      .setHeader("Content-Type", doc.mimeType)
      .setHeader("Content-Length", String(doc.content.length))
      .setHeader("Content-Disposition", papeles.cabeceraDeDescarga(doc.fileName))
      .setHeader("X-Content-Type-Options", "nosniff");
    res.end(doc.content);
  }

  /** RF-013. */
  @Post("applications/:id/parties")
  @HttpCode(201)
  @RequirePolicy("funding.manage")
  async sumarParte(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { organizationId?: string; role?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) =>
      financiamiento.sumarParte(
        tx,
        ctx,
        id,
        String(body?.organizationId ?? ""),
        String(body?.role ?? ""),
      ),
    );
    return { ok: true };
  }

  /**
   * RF-013, la mitad que faltaba: había POST y ningún GET, así que la fila
   * entraba en la base y nada la devolvía. Un requisito que no se puede leer no
   * se puede satisfacer.
   */
  @Get("applications/:id/parties")
  @RequirePolicy("funding.view")
  async partes(@Param("id", IdDeRuta) id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => financiamiento.listarPartes(tx, ctx, id));
    return filas.map((f) => ({
      organizationId: f.organization_id,
      // El uuid solo no le dice a nadie con quién está postulando.
      organizationName: f.legal_name ?? null,
      role: f.role,
      addedAt: f.added_at,
    }));
  }

  @Delete("applications/:id/parties/:organizationId/:role")
  @HttpCode(204)
  @RequirePolicy("funding.manage")
  async quitarParte(
    @Param("id", IdDeRuta) id: string,
    @Param("organizationId", IdDeRuta) organizationId: string,
    @Param("role") role: string,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) => financiamiento.quitarParte(tx, ctx, id, organizationId, role));
  }
}
