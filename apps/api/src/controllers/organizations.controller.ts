/**
 * Directorio de organizaciones.
 *
 * Existe porque RF-003 —relacionar múltiples organizaciones con un proyecto— no
 * es operable sin él: el único listado que había, `/admin/organizations`, exige
 * `platform.admin`, y un gestor institucional no puede llamarlo. La alternativa
 * era una pantalla que pide un uuid escrito a mano, que no es una pantalla.
 *
 * Devuelve id y nombre legal, nada más. `organization` no está bajo RLS a
 * propósito (plano de identidad global, ADR-045): entre miembros del ecosistema
 * saber qué instituciones participan no es un secreto. Lo que sigue protegido es
 * todo lo que cuelga de cada una. Aun así exige contexto activo: no es público.
 */
import { Controller, Get, Query, Req } from "@nestjs/common";
import { Request } from "express";
import { withTenantContext } from "@vt/auth";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";

/** Tope duro: el selector de una pantalla no pagina, y el ecosistema crecerá. */
const MAXIMO = 50;

@Controller("organizations")
export class OrganizationsController {
  @Get()
  @RequirePolicy("organization.view")
  async listar(@Req() req: Request, @Query("q") q?: string) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    // El texto viaja como parámetro. Interpolarlo daría a cualquiera con sesión
    // un SELECT arbitrario, y aquí NO hay RLS que limite el daño.
    const filtro = (q ?? "").trim();
    const filas = await enTransaccion((tx) =>
      withTenantContext(tx, ctx, async (t) =>
        (await t.query(
          `SELECT id, legal_name
             FROM organization
            ${filtro ? "WHERE legal_name ILIKE $2" : ""}
            ORDER BY legal_name
            LIMIT $1`,
          filtro ? [MAXIMO, `%${filtro}%`] : [MAXIMO],
        )) as Record<string, unknown>[],
      ),
    );

    return filas.map((f) => ({ id: f.id, legalName: f.legal_name }));
  }
}
