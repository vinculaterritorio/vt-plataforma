/**
 * `GET /mis-datos-personales` — el derecho de acceso, servido.
 *
 * ───────────────────────────────────────────────────── POR QUÉ NO PIDE CONTEXTO
 *
 * Esta ruta usa `exigirIdentidad` y no `exigirContexto`, y es la única del
 * producto que lo hace. `exigirContexto` devuelve `VT_CONTEXT_INVALID` cuando no
 * hay organización elegida, y aquí eso sería un error: quien acaba de entrar y
 * todavía no eligió dónde trabajar tiene el mismo derecho a sus datos que quien
 * lleva un año dentro. Y quien se quedó SIN membresía también —de hecho es
 * entonces cuando más probable es que lo ejerza—.
 *
 * ─────────────────────────────────────────── POR QUÉ NO ACEPTA «DE QUIÉN»
 *
 * La identidad sale de la sesión. No hay parámetro, ni de ruta ni de consulta, y
 * eso no es una omisión que se pueda añadir después sin pensarlo: una ruta que
 * acepta «los datos de esta persona» es una ruta por la que cualquiera con
 * sesión se lleva los de otra. Si algún día hace falta que alguien atienda una
 * solicitud en nombre de un tercero —y hará falta, porque hay ocho columnas que
 * no se alcanzan por identidad— será OTRA ruta, con otro permiso y con su propia
 * bitácora.
 *
 * ──────────────────────────────────────────────── POR QUÉ SE ESCRIBE UN REGISTRO
 *
 * Porque la propia ley obliga a poder demostrar que una solicitud se atendió. El
 * apunte lleva el derecho ejercido, el canal y unos contadores; NI UNA LETRA del
 * contenido entregado. `privacy_request.detalle` comparte el CHECK de
 * `audit_event.detail` —«ids, códigos, contadores»— porque volcar aquí el nombre
 * o el correo convertiría el registro en una segunda copia de lo que se está
 * entregando: una fuga creada por el propio mecanismo de cumplimiento.
 */
import { Controller, Get, Req, Res, UnauthorizedException } from "@nestjs/common";
import type { Request, Response } from "express";
import type { RequestContext } from "@vt/contracts";
import { RequirePolicy } from "../guards/policy.guard";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos } from "./needs.controller";
import { reunirDatosPersonales } from "../modules/privacidad/datos-personales.service";

/**
 * Exige sesión y NADA MÁS. Es la diferencia con `exigirContexto`, y está aquí
 * —y no junto a él— para que nadie la use por costumbre en una ruta de dominio:
 * una ruta de dominio SIN organización no sabe qué inquilino está mirando.
 */
export function exigirIdentidad(req: Request): RequestContext {
  const ctx: RequestContext | undefined = (req as { context?: RequestContext }).context;
  if (!ctx?.identityId) {
    throw new UnauthorizedException({
      error: {
        code: "VT_AUTH_REQUIRED",
        message: "Tu sesión no está activa. Vuelve a la pantalla de acceso.",
        correlationId: (req as { correlationId?: string }).correlationId || "",
      },
    });
  }
  return ctx;
}

@Controller()
export class DatosPersonalesController {
  @Get("mis-datos-personales")
  @RequirePolicy("self.data.view")
  async mios(@Req() req: Request, @Res() res: Response) {
    const ctx = exigirIdentidad(req);
    exigirBaseDeDatos(req);

    const datos = await enTransaccion(async (tx) => {
      const reunidos = await reunirDatosPersonales(tx, String(ctx.identityId));
      /*
       * El registro va en LA MISMA transacción que la lectura, igual que en
       * `/exports`. Si se escribiera después, una caída entre las dos dejaría
       * datos entregados sin rastro de haberlos entregado — que es justo lo que
       * el apunte existe para evitar.
       *
       * Y va en `privacy_request` y NO en `audit_event`. Se intentó lo segundo y
       * la base lo impidió por dos razones buenas, las dos medidas ejecutando:
       * `audit_event.organization_id` es NOT NULL con clave foránea —y una
       * solicitud de derechos no es de ningún inquilino—, y `audit_event` lleva
       * RLS forzada por organización, así que ponerle una organización habría
       * dejado que SUS administradores leyeran que esta persona ejerció un
       * derecho. La migración 0058 lo cuenta entero.
       *
       * `responder_antes_de` se deja NULO: el plazo legal es una cifra jurídica
       * sin decidir (P-04), y calcularlo aquí sería inventarla.
       */
      await tx.query(
        `INSERT INTO privacy_request (vt_identity_id, derecho, canal, estado,
                                      respondida_en, correlation_id, detalle)
         VALUES ($1, 'acceso', 'portal', 'atendida', now(), $2, $3::jsonb)`,
        [
          ctx.identityId,
          (req as { correlationId?: string }).correlationId || null,
          JSON.stringify({
            secciones: Object.keys(reunidos).length,
            cortadas: reunidos.cortadas.length,
            organizaciones: reunidos.alcanceLimitadoA.length,
          }),
        ],
      );
      return reunidos;
    });

    /*
     * `Content-Disposition: attachment`. El derecho es a OBTENER los datos, no a
     * verlos en una pestaña: un JSON que el navegador pinta no se puede llevar a
     * ninguna parte, y «formato estructurado y de uso común» significa un
     * archivo que otro sistema pueda leer.
     */
    const fecha = new Date().toISOString().slice(0, 10);
    res
      .status(200)
      .type("application/json")
      .setHeader("Content-Disposition", `attachment; filename="mis-datos-${fecha}.json"`);
    res.send(JSON.stringify(datos, null, 2));
  }
}
