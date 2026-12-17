/**
 * Endpoints de analítica operativa para tableros (territorio, embudo, tiempos,
 * calidad y rol). Vistas internas: sin umbral k=5.
 */
import { Controller, Get, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import { RequirePolicy, TambienLeePlataforma } from "../guards/policy.guard";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { enPlataforma } from "./plataforma";
import { requireCtx } from "./support";
import {
  analiticaCalidad,
  analiticaEmbudo,
  analiticaPracticas,
  analiticaRol,
  analiticaTerritorio,
  analiticaTiempos,
  type FiltrosAnalitica,
} from "../modules/analytics/analitica.service";

function filtrosDe(q: Record<string, string | undefined>): FiltrosAnalitica {
  const v = q.ventana;
  const out: FiltrosAnalitica = {
    comuna: q.comuna?.trim() || null,
    sector: q.sector?.trim() || null,
  };
  if (v === "3m" || v === "6m" || v === "12m" || v === "todo") {
    out.ventana = v;
  }
  return out;
}

@Controller("analytics")
export class AnalyticsController {
  @Get("territorio")
  @RequirePolicy("regional.analytics.view")
  @TambienLeePlataforma()
  async territorio(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const filtros = filtrosDe(q);
    if (requireCtx(req).platformAdmin) {
      return enPlataforma(req, (tx) => analiticaTerritorio(tx, requireCtx(req), filtros, { plataforma: true }));
    }
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => analiticaTerritorio(tx, ctx, filtros));
  }

  @Get("embudo")
  @RequirePolicy("regional.analytics.view")
  @TambienLeePlataforma()
  async embudo(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const filtros = filtrosDe(q);
    if (requireCtx(req).platformAdmin) {
      return enPlataforma(req, (tx) => analiticaEmbudo(tx, requireCtx(req), filtros, { plataforma: true }));
    }
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => analiticaEmbudo(tx, ctx, filtros));
  }

  @Get("tiempos")
  @RequirePolicy("regional.analytics.view")
  @TambienLeePlataforma()
  async tiempos(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const filtros = filtrosDe(q);
    if (requireCtx(req).platformAdmin) {
      return enPlataforma(req, (tx) => analiticaTiempos(tx, requireCtx(req), filtros, { plataforma: true }));
    }
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => analiticaTiempos(tx, ctx, filtros));
  }

  @Get("calidad")
  @RequirePolicy("regional.analytics.view")
  @TambienLeePlataforma()
  async calidad(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const filtros = filtrosDe(q);
    if (requireCtx(req).platformAdmin) {
      return enPlataforma(req, (tx) => analiticaCalidad(tx, requireCtx(req), filtros, { plataforma: true }));
    }
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => analiticaCalidad(tx, ctx, filtros));
  }

  @Get("rol")
  @RequirePolicy("need.view")
  async rol(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => analiticaRol(tx, ctx, filtrosDe(q)));
  }

  @Get("practicas")
  @RequirePolicy("internship.view")
  async practicas(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => analiticaPracticas(tx, ctx, filtrosDe(q)));
  }
}
