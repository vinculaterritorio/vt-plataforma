/**
 * AgreementsController — M06.
 *
 * Cada respuesta trae `status` —lo que la base guarda— **y** `effectiveStatus`
 * —lo que es hoy—. Los dos, no uno: si sólo saliera el efectivo, nadie podría
 * distinguir «vencido» de «terminado por alguien»; si sólo saliera el guardado,
 * la pantalla diría «vigente» de un convenio caducado.
 */
import { nombreDeArchivoSubido } from "../archivos/nombre";
import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  Req,
  Res,
  HttpCode,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Request, Response } from "express";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { validarTextoLibre } from "../common/sanitize";
import * as convenios from "../modules/agreements/agreement.service";
import * as papeles from "../modules/agreements/agreement-document.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";
import { comoDia } from "../bandeja/pendiente";

/**
 * Corte duro de multer, por encima del tope de negocio. Un archivo de entre 10
 * y 11 MiB llega entero y lo rechaza el servicio con una frase que se entiende;
 * solo por encima de 11 MiB corta multer con su 413 tecnico. Mismo criterio que
 * los documentos de una necesidad.
 */
const LIMITE_DURO_MULTER = 11 * 1024 * 1024;

/** Lo minimo del archivo de multer, sin depender de @types/multer. */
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
 * navegador manda multipart y un cliente de linea de comandos, JSON; sin el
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
  if (cuerpo?.contentBase64) {
    return {
      fileName: String(cuerpo.fileName ?? ""),
      mimeType: String(cuerpo.mimeType ?? ""),
      content: Buffer.from(String(cuerpo.contentBase64), "base64"),
    };
  }
  throw new DomainError(
    ErrorCodes.VALIDATION_FAILED,
    "Adjunta el archivo en el campo `file` o envia JSON {fileName, mimeType, contentBase64}.",
  );
}

type Row = Record<string, unknown>;

const comoConvenio = (f: Row) => ({
  id: f.id,
  title: f.title,
  kind: f.kind,
  summary: f.summary ?? null,
  signedOn: comoDia(f.signed_on),
  validFrom: comoDia(f.valid_from),
  validUntil: comoDia(f.valid_until),
  status: f.status,
  // Se calcula al responder. Ver la cabecera del servicio.
  effectiveStatus: convenios.estadoEfectivo(
    { status: String(f.status), valid_from: f.valid_from, valid_until: f.valid_until },
    new Date(),
  ),
  terminatedOn: comoDia(f.terminated_on),
  terminationNote: f.termination_note ?? null,
  createdAt: f.created_at,
});

@Controller("agreements")
export class AgreementsController {
  /** RF-001. */
  @Post()
  @HttpCode(201)
  @RequirePolicy("agreement.manage")
  async crear(@Body() body: convenios.ConvenioInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoConvenio(
      await enTransaccion((tx) => convenios.crearConvenio(tx, ctx, body ?? {})),
    );
  }

  /** RF-006: la medida sale de `effectiveStatus`, no de un contador guardado. */
  /*
   * Acotado con la MISMA forma que `needs`, `organizations` y `admin/persons`:
   * cabecera `X-Total-Count` mas `limit`/`offset`. No un `{data, meta}`, que
   * cambiaria la forma del cuerpo y rompería a la vez a todos los clientes; la
   * cabecera es compatible hacia atras y deja migrar los demas uno a uno.
   *
   * `passthrough: true`: sin el, tocar `res` hace que Nest deje de serializar lo
   * que devuelve el metodo y la respuesta sale vacia.
   */
  @Get()
  @RequirePolicy("agreement.view")
  async listar(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);
    const { filas, total } = await enTransaccion(async (tx) => ({
      filas: await convenios.listarConvenios(tx, ctx, { limite, desplazamiento }),
      total: await convenios.contarConvenios(tx, ctx),
    }));
    // El total es EXACTO sin escritura concurrente y APROXIMADO con ella: en READ
    // COMMITTED el conteo y la pagina son dos instantaneas distintas. Aceptado por
    // escrito en ADR-074 (#117, B-04) en vez de subir a REPEATABLE READ, que
    // cambiaria un desajuste de una fila por un error de serializacion visible.
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas.map(comoConvenio);
  }

  /**
   * RF-007. La ventana es un parámetro con valor por defecto: equivocarse aquí
   * no expone a nadie, sólo cambia cuántas filas se listan.
   */
  @Get("expiring")
  @RequirePolicy("agreement.view")
  async porVencer(@Req() req: Request, @Query("days") days?: string) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const dias = days === undefined ? convenios.DIAS_DE_AVISO_POR_DEFECTO : Number(days);
    const filas = await enTransaccion((tx) => convenios.porVencer(tx, ctx, dias));
    return filas.map(comoConvenio);
  }

  /** RF-003. */
  @Post(":id/actions/activate")
  @HttpCode(200)
  @RequirePolicy("agreement.manage")
  async activar(
    @Param("id") id: string,
    @Body() body: { validFrom?: string; validUntil?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoConvenio(
      await enTransaccion((tx) => convenios.activarConvenio(tx, ctx, id, body ?? {})),
    );
  }

  @Post(":id/actions/terminate")
  @HttpCode(200)
  @RequirePolicy("agreement.manage")
  async terminar(
    @Param("id") id: string,
    @Body() body: { reason?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoConvenio(
      await enTransaccion((tx) =>
        convenios.terminarConvenio(tx, ctx, id, String(body?.reason ?? "")),
      ),
    );
  }

  /** RF-002. */
  @Post(":id/organizations")
  @HttpCode(201)
  @RequirePolicy("agreement.manage")
  async sumarParte(
    @Param("id") id: string,
    @Body() body: { organizationId?: string; role?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) =>
      convenios.sumarParte(
        tx,
        ctx,
        id,
        String(body?.organizationId ?? ""),
        String(body?.role ?? "firmante"),
      ),
    );
    const filas = await enTransaccion((tx) => convenios.listarPartes(tx, ctx, id));
    return filas.map((f) => ({
      organizationId: f.organization_id,
      organizationName: f.legal_name,
      role: f.role,
    }));
  }

  @Get(":id/organizations")
  @RequirePolicy("agreement.view")
  async partes(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => convenios.listarPartes(tx, ctx, id));
    return filas.map((f) => ({
      organizationId: f.organization_id,
      organizationName: f.legal_name,
      role: f.role,
    }));
  }

  /**
   * RF-002, la vuelta atrás. El mismo argumento que desligar un proyecto:
   * relacionar una parte por error tiene que poder deshacerse; borrar el
   * convenio, no. Y quedarse sin ninguna parte se permite —el motivo está en
   * `desligarParte`, con la medición delante—.
   */
  @Delete(":id/organizations/:organizationId")
  @HttpCode(200)
  @RequirePolicy("agreement.manage")
  async desligarParte(
    @Param("id") id: string,
    @Param("organizationId") organizationId: string,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) => convenios.desligarParte(tx, ctx, id, organizationId));
    const filas = await enTransaccion((tx) => convenios.listarPartes(tx, ctx, id));
    return filas.map((f) => ({
      organizationId: f.organization_id,
      organizationName: f.legal_name,
      role: f.role,
    }));
  }

  /** RF-005. El proyecto se comprueba visible: la clave foránea no lo hace. */
  @Post(":id/projects")
  @HttpCode(201)
  @RequirePolicy("agreement.manage")
  async relacionarProyecto(
    @Param("id") id: string,
    @Body() body: { projectId?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) =>
      convenios.relacionarProyecto(tx, ctx, id, String(body?.projectId ?? "")),
    );
    return { ok: true };
  }

  /**
   * Desligar sí existe —y borrar el convenio no—: relacionar un proyecto por
   * error y no poder deshacerlo dejaría una relación falsa para siempre, y ahí
   * no hay nada firmado que proteger.
   */
  @Delete(":id/projects/:projectId")
  @HttpCode(200)
  @RequirePolicy("agreement.manage")
  async desligarProyecto(
    @Param("id") id: string,
    @Param("projectId") projectId: string,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) => convenios.desligarProyecto(tx, ctx, id, projectId));
    return { ok: true };
  }

  /**
   * RF-005, la otra mitad. Relacionar sin poder listar dejaba la pantalla sin
   * poder ensenar lo que ampara el convenio, que es para lo que sirve.
   */
  @Get(":id/projects")
  @RequirePolicy("agreement.view")
  async proyectos(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => convenios.listarProyectos(tx, ctx, id));
    return filas.map((f) => ({
      projectId: f.project_id,
      title: f.title,
      status: f.status,
      linkedAt: f.linked_at,
    }));
  }

  // ------------------------------------------------------------ RF-004

  /**
   * Adjuntar un documento. No hay reemplazo ni borrado: `file_asset` es
   * append-only y el orden de carga ES el historial de versiones (0017).
   */
  @Post(":id/documents")
  @HttpCode(201)
  @RequirePolicy("agreement.manage")
  @UseInterceptors(
    FileInterceptor("file", { limits: { fileSize: LIMITE_DURO_MULTER, files: 1 } }),
  )
  async adjuntar(
    @Param("id") id: string,
    @UploadedFile() file: ArchivoSubido | undefined,
    @Body() body: CuerpoJson | undefined,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const archivo = extraerArchivo(file, body);
    return enTransaccion((tx) => papeles.adjuntarDocumento(tx, ctx, id, archivo));
  }

  /** Metadatos, de la carga mas antigua a la mas nueva. Nunca los bytes. */
  @Get(":id/documents")
  @RequirePolicy("agreement.view")
  async documentos(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => papeles.listarDocumentos(tx, ctx, id));
  }

  /** Los bytes de uno. `nosniff` porque el mime lo declaro quien subio. */
  @Get(":id/documents/:docId/content")
  @RequirePolicy("agreement.view")
  async descargar(
    @Param("id") id: string,
    @Param("docId") docId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const doc = await enTransaccion((tx) => papeles.leerDocumento(tx, ctx, id, docId));
    res
      .status(200)
      .setHeader("Content-Type", doc.mimeType)
      .setHeader("Content-Length", String(doc.content.length))
      .setHeader("Content-Disposition", papeles.cabeceraDeDescarga(doc.fileName))
      .setHeader("X-Content-Type-Options", "nosniff");
    res.end(doc.content);
  }
}
