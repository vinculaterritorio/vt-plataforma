/**
 * `GET /mi-organizacion/datos` — la portabilidad del cliente, servida.
 *
 * ────────────────────────────────────── POR QUÉ NO ACEPTA «DE QUÉ ORGANIZACIÓN»
 *
 * La organización sale del CONTEXTO de la sesión, no de la URL. No hay parámetro
 * de ruta ni de consulta, y eso no es una omisión que se pueda añadir después sin
 * pensarlo: una ruta que acepta «los datos de esta organización» es una ruta por
 * la que alguien con sesión se lleva los de otra. Es la misma decisión que en
 * `GET /mis-datos-personales`, tomada por la misma razón.
 *
 * ────────────────────────────────────────────── POR QUÉ EL APUNTE VA EN `audit_event`
 *
 * Y no en `privacy_request`, que es donde va el derecho de acceso personal. La
 * diferencia no es de estilo: `privacy_request` cuelga de una IDENTIDAD y no
 * lleva organización —la migración 0058 lo explica—, porque una solicitud de
 * derechos de una persona no es de ningún inquilino. Esto es lo contrario: el
 * sujeto ES la organización, y que sus gestores puedan ver en su propia bitácora
 * que alguien se llevó una copia completa no es una fuga, es el punto.
 *
 * El detalle lleva contadores y códigos y ni un carácter de texto libre, que es
 * lo que impone el CHECK de la migración 0040 sobre `audit_event.detail`.
 *
 * ──────────────────────────────── POR QUÉ LA LECTURA Y EL APUNTE VAN JUNTOS
 *
 * En la MISMA transacción. Si el apunte se escribiera después, una caída entre
 * los dos dejaría datos entregados sin rastro de haberlos entregado — que es
 * exactamente lo que el apunte existe para evitar. Mismo orden que `/exports` y
 * que el derecho de acceso.
 */
import { Controller, Get, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { RequirePolicy } from "../guards/policy.guard";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { registrarEvento } from "../modules/audit/audit.service";
import { reunirDatosDeLaOrganizacion } from "../modules/portabilidad/portabilidad.service";

@Controller("mi-organizacion")
export class PortabilidadController {
  @Get("datos")
  @RequirePolicy("organization.export")
  async datos(@Req() req: Request, @Res() res: Response) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    const datos = await enTransaccion(async (tx) => {
      const reunidos = await reunirDatosDeLaOrganizacion(tx, ctx);

      await registrarEvento(tx, ctx, {
        eventType: "OrganizationDataExported",
        subjectType: "export",
        // El sujeto es la organización entera, no una fila.
        subjectId: String(ctx.organizationId),
        /*
         * Contadores y códigos, ni un carácter de texto libre: es lo que impone
         * el CHECK de la migración 0040 sobre `audit_event.detail` y lo que
         * exige la lista blanca de `bitacora/detalle.ts`.
         *
         * Se reutiliza `rowCount` para las filas y `status` para decir si la
         * copia salió entera, en vez de inventar dos claves más. La única nueva
         * es `tablas`, y hace falta: sin ella, en la bitácora una portabilidad
         * completa y una exportación de catálogo se parecen demasiado.
         */
        detail: {
          tablas: Object.keys(reunidos.datos).length,
          rowCount: Object.values(reunidos.datos).reduce((n, f) => n + f.length, 0),
          status: reunidos.completa ? "completa" : "recortada",
          format: "json",
        },
      });

      return reunidos;
    });

    /*
     * `Content-Disposition: attachment`. El derecho es a OBTENER los datos, no a
     * verlos en una pestaña: «formato estructurado y de uso común» significa un
     * archivo que otro sistema pueda leer, y un JSON que el navegador pinta no se
     * lleva a ninguna parte.
     */
    const fecha = new Date().toISOString().slice(0, 10);
    res
      .status(200)
      .type("application/json")
      .setHeader("Content-Disposition", `attachment; filename="mi-organizacion-${fecha}.json"`);
    res.send(JSON.stringify(datos, null, 2));
  }
}
