/**
 * `GET /territorio/regiones` y `GET /territorio/comunas` — el catálogo del Estado.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Las dieciséis regiones vivían HARDCODEADAS EN EL FRONTEND
 * (`apps/web/src/lib/regionesChile.ts`), que es el único sitio donde nadie puede
 * consultarlas: ni el API, ni un informe, ni quien dé de alta una organización
 * desde otra pantalla. Las 346 comunas no existían en ninguna parte. Mientras el
 * territorio sea una cadena que cada quien escribe, «lo que pasa en Chillán
 * Viejo» no se puede preguntar.
 *
 * ──────────────────────────────────────────────────────── QUÉ PERMISO, Y POR QUÉ
 *
 * `organization.view`, el mismo que el directorio y que la red, y por el mismo
 * motivo: esto no enseña nada de nadie. Es la división administrativa de Chile,
 * pública por definición y publicada por el Estado. El permiso está para que sólo
 * lo pida quien ya está dentro del producto, no para proteger el dato.
 *
 * Y va en su propio controlador, no colgando de `/organizations`: el territorio
 * existe aunque no haya ni una organización, y colgarlo de ellas lo ataría a su
 * permiso de escritura el día que alguien reorganice las rutas.
 */
import { Controller, Get, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import { RequirePolicy } from "../guards/policy.guard";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { listarRegiones, listarComunas, listarSectoresDelCanal } from "../modules/territorio/territorio.service";

/** Dos dígitos: es la forma del código de región en el CUT. */
const ES_CODIGO_DE_REGION = /^\d{2}$/;

@Controller("territorio")
export class TerritorioController {
  @Get("regiones")
  @RequirePolicy("organization.view")
  async regiones(@Req() req: Request) {
    exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => listarRegiones(tx));
  }

  @Get("comunas")
  @RequirePolicy("organization.view")
  async comunas(@Req() req: Request, @Query("region") region?: string) {
    exigirContexto(req);
    exigirBaseDeDatos(req);
    /*
     * Un `region` que no tiene forma de código NO se pasa a la consulta: se
     * ignora y se devuelven todas. Filtrar por algo imposible devolvería una
     * lista vacía, y una lista vacía se lee como «esa región no tiene comunas»
     * en vez de como «lo que escribiste no es una región». Son dos cosas
     * distintas y la segunda no es un estado del país.
     */
    const codigo = region && ES_CODIGO_DE_REGION.test(region) ? region : undefined;
    return enTransaccion((tx) => listarComunas(tx, codigo));
  }

  /**
   * Los sectores del catálogo del canal (#005): lo lee cualquier sesión, como
   * regiones y comunas (`organization.view`). El formulario del canal lo pide
   * para ofrecer exactamente lo que el servidor valida en `sectorCode`.
   */
  @Get("sectores")
  @RequirePolicy("organization.view")
  async sectores(@Req() req: Request) {
    exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => listarSectoresDelCanal(tx));
  }
}
