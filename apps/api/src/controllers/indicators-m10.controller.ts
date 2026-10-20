/**
 * IndicatorsM10Controller — M10.
 *
 * Va en `/indicators/definitions` y no en `/indicators` a secas porque ya existe
 * `IndicatorsController` con `/indicators/snapshot`, del esbozo anterior. Los dos
 * conviven: el snapshot es una foto calculada al vuelo; esto es el catálogo y
 * las mediciones registradas, que es lo que RF-001 a RF-008 piden.
 *
 * Nada de aquí presenta una definición `propuesta` como si estuviera acordada:
 * el estado viaja en cada respuesta, y la pantalla lo tiene que mostrar.
 */
import { Controller, Get, Post, Body, Param, Query, Req, HttpCode } from "@nestjs/common";
import { Request } from "express";
import * as indicadores from "../modules/indicators/indicator.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { enPlataforma } from "./plataforma";
import { RequirePolicy } from "../guards/policy.guard";
import { comoDia } from "../bandeja/pendiente";

type Row = Record<string, unknown>;

const comoDefinicion = (f: Row) => ({
  code: f.code,
  name: f.name,
  description: f.description ?? null,
  formulaNumerator: f.formula_numerator ?? null,
  formulaDenominator: f.formula_denominator ?? null,
  exclusions: f.exclusions ?? null,
  windowLabel: f.window_label ?? null,
  freshnessHours: f.freshness_hours ?? null,
  unit: f.unit,
  scopeLevel: f.scope_level,
  sourceRef: f.source_ref ?? null,
  // El estado NUNCA se omite. Una cifra sin saber si su fórmula está acordada
  // es una cifra que no se puede citar.
  status: f.status,
  signedAt: f.signed_at ?? null,
});

const comoMedicion = (f: Row) => ({
  id: f.id,
  code: f.code ?? null,
  scopeLevel: f.scope_level,
  periodStart: comoDia(f.period_start),
  periodEnd: comoDia(f.period_end),
  value: f.value === null ? null : Number(f.value),
  denominator: f.denominator === null ? null : Number(f.denominator),
  sampleSize: f.sample_size ?? null,
  source: f.source,
  definitionStatus: f.definition_status ?? null,
});

@Controller("indicators")
export class IndicatorsM10Controller {
  /** RF-001. */
  @Get("definitions")
  @RequirePolicy("indicator.view")
  async definiciones(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => indicadores.listarDefiniciones(tx, ctx));
    return filas.map(comoDefinicion);
  }

  /**
   * RF-001. Firmar es de plataforma: una fórmula acordada lo es para todo el
   * ecosistema, o las comparaciones dejan de significar nada.
   *
   * Por eso NO exige contexto de organización (#286, H-71-07): la definición
   * no es de ninguna —`indicator_definition` no lleva `organization_id` ni
   * RLS— y la firma guarda QUIÉN (`signed_by`, la identidad de la sesión), no
   * desde dónde. Es la única ruta de este controlador que va por
   * `enPlataforma`; las demás son de dominio y sí piden contexto.
   */
  @Post("definitions/:code/actions/sign")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async firmar(@Param("code") code: string, @Req() req: Request) {
    return comoDefinicion(
      await enPlataforma(req, (tx, ctx) => indicadores.firmarDefinicion(tx, ctx, code)),
    );
  }

  /** RF-002 y RF-003. */
  @Post("measurements")
  @HttpCode(201)
  @RequirePolicy("indicator.record")
  async registrar(@Body() body: indicadores.MedicionInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return comoMedicion(
      await enTransaccion((tx) => indicadores.registrarMedicion(tx, ctx, body ?? {})),
    );
  }

  @Get("definitions/:code/series")
  @RequirePolicy("indicator.view")
  async serie(
    @Param("code") code: string,
    @Req() req: Request,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => indicadores.serie(tx, ctx, code, from, to));
    return filas.map(comoMedicion);
  }

  /**
   * RF-006. Devuelve el motivo cuando NO se puede agregar, con 200 y no con
   * error: no agregar no es un fallo de quien pregunta, es una propiedad de los
   * datos, y la pantalla tiene que poder explicarlo.
   */
  @Get("definitions/:code/aggregate")
  @RequirePolicy("indicator.view")
  async agregado(
    @Param("code") code: string,
    @Req() req: Request,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => indicadores.serie(tx, ctx, code, from, to));
    return indicadores.agregar(filas);
  }

  /**
   * RF-007 y RF-008. El umbral es k = 5 (P-16, decidida el 28-09-2026, #245);
   * `VT_SMALL_N_THRESHOLD` sólo puede endurecerlo (`common/small-n.ts`).
   *
   * #332 (I-11): es la analítica AGREGADA del territorio —comparar entre
   * organizaciones—, así que la policy no es `indicator.view`: es
   * `regional.analytics.view`, la del gobierno regional con relación vigente
   * (#355, 0112) y de la administración de plataforma. Las cifras de la propia
   * organización (serie y agregado de arriba) siguen siendo de cualquier
   * membresía: I-1 conserva lo de cada uno sobre lo suyo.
   */
  @Get("definitions/:code/comparison")
  @RequirePolicy("regional.analytics.view")
  async comparacion(
    @Param("code") code: string,
    @Req() req: Request,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) =>
      indicadores.compararEntreOrganizaciones(tx, ctx, code, from, to, {
        umbral: indicadores.umbralSmallN(process.env),
      }),
    );
  }
}
