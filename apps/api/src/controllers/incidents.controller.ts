/**
 * Incidentes de seguridad — VT-SEC-IR-001 (P0).
 *
 * Cuelga de `/admin` y exige `platform.admin` en las tres rutas, por lo mismo
 * que la tabla no lleva RLS: un incidente de seguridad es de la plataforma, no
 * de un tenant. Una organización no registra el incidente que la alcanzó, ni ve
 * los que alcanzaron a otras.
 *
 * Que eso sea así **hoy** es una decisión, no una omisión: notificar a la
 * organización afectada es la condición de `VT-US-0017` que no existe, y está
 * escrita en `DECISIONES_PENDIENTES` como parte de CR-VT-0001. Cuando se decida,
 * la columna `affected_organizations` ya guarda a quién hay que avisar.
 *
 * Por eso mismo NINGUNA ruta exige contexto de organización (#286, H-71-07):
 * la autoridad es el puesto (`platform.admin`) y lo único que el registro
 * necesita de la sesión es la identidad, para `reported_by`. Hasta el 01-10-2026
 * las cuatro llamaban además a `exigirContexto`, y quien administra la
 * plataforma sin haber elegido organización recibía 403 `VT_CONTEXT_INVALID`
 * al declarar un incidente. Van por `enPlataforma` (ADR-077). Lo prueba
 * `plataforma-sin-contexto-http.test.ts`.
 */
import { Body, Controller, Get, HttpCode, Param, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { RequirePolicy } from "../guards/policy.guard";
import { IdDeRuta } from "../common/uuid";
import { enPlataforma } from "./plataforma";
import * as incidentes from "../modules/audit/incident.service";

type Fila = Record<string, unknown>;

const comoIncidente = (f: Fila) => ({
  id: f.id,
  detectedAt: f.detected_at,
  severity: f.severity,
  title: f.title,
  scope: f.scope,
  impact: f.impact,
  actions: f.actions,
  affectedOrganizations: f.affected_organizations ?? [],
  status: f.status,
  closedAt: f.closed_at ?? null,
  closureNote: f.closure_note ?? null,
  /*
   * La notificación regulatoria (migración 0059). Viaja SIEMPRE, aunque esté sin
   * decidir: `pendiente` es información --alguien tiene que mirarlo-- y omitir el
   * campo lo haría indistinguible de «esta pantalla no lo sabe».
   */
  notificationDecision: f.decision_de_notificar ?? "pendiente",
  notifiedAgencyAt: f.notificada_agencia_en ?? null,
  notifiedSubjectsAt: f.notificados_titulares_en ?? null,
  /* Vacío a propósito: el plazo legal es una cifra sin decidir (P-04). */
  notifyBefore: f.notificar_antes_de ?? null,
  decisionReason: f.motivo_de_la_decision ?? null,
  createdAt: f.created_at,
});

@Controller("admin/incidents")
export class IncidentsController {
  @Post()
  @HttpCode(201)
  @RequirePolicy("platform.admin")
  async registrar(@Body() body: incidentes.IncidenteInput, @Req() req: Request) {
    return comoIncidente(
      await enPlataforma(req, (tx, ctx) => incidentes.registrarIncidente(tx, ctx, body ?? {})),
    );
  }

  @Get()
  @RequirePolicy("platform.admin")
  async listar(@Req() req: Request) {
    return (await enPlataforma(req, (tx) => incidentes.listarIncidentes(tx))).map(comoIncidente);
  }

  /**
   * Va como acción y no como PATCH por lo mismo que cerrar un proyecto: cambiar
   * el estado de un incidente no es editar un campo.
   */
  /**
   * Registrar qué se decidió sobre notificar el incidente — Ley 21.719.
   *
   * Es una acción APARTE de `set-status` y no un campo más suyo: cerrar un
   * incidente y decidir si se notifica son dos actos distintos, los hace a menudo
   * gente distinta, y mezclarlos permitiría cerrar «de paso», que es exactamente lo
   * que la migración 0059 impide.
   */
  @Post(":id/actions/decide-notification")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async decidirNotificacion(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { decision?: string; reason?: string; notifiedAgencyAt?: string },
    @Req() req: Request,
  ) {
    return comoIncidente(
      await enPlataforma(req, (tx) =>
        incidentes.decidirNotificacion(
          tx,
          id,
          String(body?.decision ?? ""),
          String(body?.reason ?? ""),
          body?.notifiedAgencyAt ? String(body.notifiedAgencyAt) : null,
        ),
      ),
    );
  }

  @Post(":id/actions/set-status")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async cambiarEstado(
    @Param("id", IdDeRuta) id: string,
    @Body() body: { status?: string; closureNote?: string },
    @Req() req: Request,
  ) {
    return comoIncidente(
      await enPlataforma(req, (tx) =>
        incidentes.cambiarEstado(tx, id, String(body?.status ?? ""), String(body?.closureNote ?? "")),
      ),
    );
  }
}
