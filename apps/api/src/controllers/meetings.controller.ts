/**
 * MeetingsController — M09.
 *
 * El recorte de nombres NO está aquí: está en `meeting.service`, junto a su
 * prueba. Ponerlo en el controlador lo dejaría fuera de las pruebas unitarias y
 * a merced de que la siguiente ruta se acuerde de repetirlo.
 */
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  HttpCode,  Res,
} from "@nestjs/common";
import { Request, Response } from "express";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import * as reuniones from "../modules/meetings/meeting.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";

type Row = Record<string, unknown>;

/**
 * `due_on` es un `date`: un DÍA DE CALENDARIO, no un instante.
 *
 * `pg` lo entrega como Date de JS a medianoche LOCAL del proceso, y al
 * serializar a JSON eso se vuelve un instante UTC. Medido el 05-09-2026 contra
 * este mismo API: con el proceso en America/Santiago, «2026-09-15» salía por el
 * cable como «2026-09-15T03:00:00.000Z»; con el proceso en UTC, como
 * «2026-09-15T00:00:00.000Z». El navegador de Chillán lee el segundo como las
 * 21:00 del 14 y marca el acuerdo «Vencido» un día antes de que lo esté.
 *
 * Se corta aquí, en el borde, igual que `comoDia` de funding.controller.ts
 * (M13): «AAAA-MM-DD» no tiene zona y por tanto no se puede correr un día.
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

const comoReunion = (f: Row) => ({
  id: f.id,
  title: f.title,
  heldAt: f.held_at,
  modality: f.modality,
  place: f.place ?? null,
  subjectType: f.subject_type ?? null,
  subjectId: f.subject_id ?? null,
  visibility: f.visibility,
  createdAt: f.created_at,
});

const comoParticipante = (f: Row) => ({
  id: f.id,
  role: f.role,
  attended: f.attended,
  // Uno de los dos, nunca ambos. `fullName` llega en null cuando la persona es
  // de otra organización, y eso NO es un dato que falte: es el recorte.
  fullName: f.full_name ?? null,
  externalLabel: f.external_label ?? null,
  organizationName: f.legal_name ?? null,
});

const comoAcuerdo = (f: Row) => ({
  id: f.id,
  meetingId: f.meeting_id,
  description: f.description,
  assigneeMembershipId: f.assignee_membership_id ?? null,
  dueOn: comoDia(f.due_on),
  status: f.status,
  completedAt: f.completed_at ?? null,
  completionNote: f.completion_note ?? null,
});

const comoActa = (f: Row) => ({
  id: f.id,
  version: f.version,
  content: f.content,
  createdAt: f.created_at,
});

@Controller("meetings")
export class MeetingsController {
  /** RF-001 y RF-002. */
  @Post()
  @HttpCode(201)
  @RequirePolicy("meeting.manage")
  async crear(@Body() body: reuniones.ReunionInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoReunion(
      await enTransaccion((tx) => reuniones.crearReunion(tx, ctx, body ?? {})),
    );
  }

  /** Con filtro por objeto: es como se ve el historial de reuniones de un proyecto. */
  /*
   * Acotado con la MISMA forma que el resto: `X-Total-Count` mas `limit`/`offset`.
   * El total va CON el filtro y respeta la salida temprana del `subjectId` mal
   * formado —lo garantiza `dondeDeReunion`, compartido entre contar y listar—,
   * porque ensenar cero filas y decir «de 47» afirma 47 que no existen.
   *
   * `passthrough: true`: sin el, tocar `res` hace que Nest deje de serializar.
   */
  @Get()
  @RequirePolicy("meeting.view")
  async listar(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query("subjectType") subjectType?: string,
    @Query("subjectId") subjectId?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);
    const { filas, total } = await enTransaccion(async (tx) => ({
      filas: await reuniones.listarReuniones(tx, ctx, { subjectType, subjectId }, { limite, desplazamiento }),
      total: await reuniones.contarReuniones(tx, ctx, { subjectType, subjectId }),
    }));
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));
    return filas.map(comoReunion);
  }

  /** RF-003. */
  @Post(":id/participants")
  @HttpCode(201)
  @RequirePolicy("meeting.manage")
  async agregarParticipante(
    @Param("id") id: string,
    @Body() body: reuniones.ParticipanteInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    await enTransaccion((tx) => reuniones.agregarParticipante(tx, ctx, id, body ?? {}));
    const filas = await enTransaccion((tx) => reuniones.listarParticipantes(tx, ctx, id));
    return filas.map(comoParticipante);
  }

  @Get(":id/participants")
  @RequirePolicy("meeting.view")
  async participantes(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => reuniones.listarParticipantes(tx, ctx, id));
    return filas.map(comoParticipante);
  }

  /** RF-004 y RF-009. */
  @Post(":id/agreements")
  @HttpCode(201)
  @RequirePolicy("meeting.manage")
  async crearAcuerdo(
    @Param("id") id: string,
    @Body() body: reuniones.AcuerdoInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoAcuerdo(
      await enTransaccion((tx) => reuniones.crearAcuerdo(tx, ctx, id, body ?? {})),
    );
  }

  @Get(":id/agreements")
  @RequirePolicy("meeting.view")
  async acuerdos(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => reuniones.listarAcuerdos(tx, ctx, id));
    return filas.map(comoAcuerdo);
  }

  /** RF-008. Emitir, nunca reescribir: la base tampoco concede UPDATE. */
  @Post(":id/minutes")
  @HttpCode(201)
  @RequirePolicy("meeting.manage")
  async emitirActa(
    @Param("id") id: string,
    @Body() body: { content?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoActa(
      await enTransaccion((tx) =>
        reuniones.emitirActa(tx, ctx, id, String(body?.content ?? "")),
      ),
    );
  }

  @Get(":id/minutes")
  @RequirePolicy("meeting.view")
  async actas(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => reuniones.listarActas(tx, ctx, id));
    return filas.map(comoActa);
  }
}

/** Cerrar un acuerdo va sobre el acuerdo, que el servicio localiza por su id. */
@Controller("meeting-agreements")
export class MeetingAgreementsController {
  @Post(":id/actions/close")
  @HttpCode(200)
  @RequirePolicy("meeting.manage")
  async cerrar(
    @Param("id") id: string,
    @Body() body: { status?: string; note?: string },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoAcuerdo(
      await enTransaccion((tx) =>
        reuniones.cerrarAcuerdo(tx, ctx, id, String(body?.status ?? ""), body?.note),
      ),
    );
  }
}
