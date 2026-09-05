/**
 * FundingController — M13.
 *
 * Cada pre-evaluación sale con `binding: false` explícito. No es redundante con
 * el vocabulario: quien consuma este API desde fuera —una integración, un
 * informe— tiene que poder leer en el propio dato que esto no vincula, sin
 * conocer la tabla de valores permitidos.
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
} from "@nestjs/common";
import { Request } from "express";
import * as financiamiento from "../modules/funding/funding.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";

type Row = Record<string, unknown>;

const comoConvocatoria = (f: Row) => ({
  id: f.id,
  name: f.name,
  instrumentName: f.instrument_name ?? null,
  sourceName: f.source_name ?? null,
  sourceKind: f.source_kind ?? null,
  opensOn: f.opens_on ?? null,
  closesOn: f.closes_on ?? null,
  amountMax: f.amount_max === null || f.amount_max === undefined ? null : Number(f.amount_max),
  currency: f.currency,
  // RF-003: de dónde salió y cuándo se comprobó. Sin esto es un rumor.
  officialUrl: f.official_url,
  verifiedOn: f.verified_on,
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
  submittedOn: f.submitted_on ?? null,
  submissionRef: f.submission_ref ?? null,
  officialResult: f.official_result ?? null,
  resultSourceUrl: f.result_source_url ?? null,
  resultVerifiedOn: f.result_verified_on ?? null,
});

@Controller("funding")
export class FundingController {
  /** RF-004. El catálogo es común: se lee desde cualquier organización. */
  @Get("calls")
  @RequirePolicy("funding.view")
  async convocatorias(
    @Req() req: Request,
    @Query("q") q?: string,
    @Query("open") open?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) =>
      financiamiento.buscarConvocatorias(tx, ctx, { q, abiertas: open === "true" }),
    );
    return filas.map(comoConvocatoria);
  }

  /** RF-005 a RF-007 y RF-012. */
  @Post("calls/:id/prescreens")
  @HttpCode(201)
  @RequirePolicy("funding.manage")
  async preEvaluar(
    @Param("id") id: string,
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
  async criterios(@Param("id") id: string, @Req() req: Request) {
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
    @Param("id") id: string,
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
    @Param("id") id: string,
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
    @Param("id") id: string,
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
    @Param("id") id: string,
    @Body() body: { label?: string; required?: boolean },
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const f = await enTransaccion((tx) => financiamiento.agregarItem(tx, ctx, id, body ?? {}));
    return { id: f.id, label: f.label, required: f.required, done: f.done };
  }

  @Get("applications/:id/items")
  @RequirePolicy("funding.view")
  async items(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => financiamiento.listarItems(tx, ctx, id));
    return filas.map((f) => ({
      id: f.id,
      label: f.label,
      required: f.required,
      done: f.done,
    }));
  }

  @Patch("applications/:id/items/:itemId")
  @RequirePolicy("funding.manage")
  async marcarItem(
    @Param("id") id: string,
    @Param("itemId") itemId: string,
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

  /** RF-013. */
  @Post("applications/:id/parties")
  @HttpCode(201)
  @RequirePolicy("funding.manage")
  async sumarParte(
    @Param("id") id: string,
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
}
