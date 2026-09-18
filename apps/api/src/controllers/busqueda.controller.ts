/**
 * `GET /search?q=` — VT-CORE-RF-002.
 *
 * ─────────────────────────────────────────────────── QUÉ POLÍTICA EXIGE, Y POR QUÉ
 *
 * `need.view`, la misma que la bandeja, y por la misma razón: el buscador no
 * enseña nada que quien lo usa no pudiera ver entrando a cada pantalla —RLS lo
 * acota igual—, así que inventar un permiso nuevo sería poner una puerta donde no
 * hay pared. Lo que un permiso propio SÍ permitiría es apagar el buscador sin
 * apagar el producto, y eso hoy no lo pide nadie.
 *
 * ──────────────────────────────────────────── POR QUÉ NO HAY 400 POR TEXTO CORTO
 *
 * Escribir una letra devuelve cero resultados, no un error. La caja de búsqueda
 * consulta mientras se teclea: contestar 400 a la primera letra llenaría la
 * consola del navegador de errores que no lo son y obligaría a la pantalla a
 * distinguir «error de verdad» de «todavía no has escrito bastante».
 */
import { Controller, Get, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import { RequirePolicy } from "../guards/policy.guard";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { buscar } from "../modules/search/search.service";
import { MINIMO_DE_LA_BUSQUEDA } from "../busqueda/consulta";

@Controller("search")
export class BusquedaController {
  @Get()
  @RequirePolicy("need.view")
  async buscar(@Req() req: Request, @Query("q") q?: string) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    const { items, consulta, hayMas } = await enTransaccion((tx) => buscar(tx, ctx, String(q ?? "")));

    return {
      items,
      // true si algún tipo o el total pasó su tope: la pantalla dice «hay más,
      // afina» en vez de enseñar una parte como si fuera todo (corte mudo).
      hayMas,
      // `consulta` es null cuando no había nada que buscar. La pantalla lo usa
      // para decir «escribe al menos dos letras» en vez de «sin resultados», que
      // son dos mensajes distintos y el segundo desanima.
      consulta,
      minimo: MINIMO_DE_LA_BUSQUEDA,
    };
  }
}
