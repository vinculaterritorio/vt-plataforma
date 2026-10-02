/**
 * Exportación masiva del catálogo — VT-SEC-EXP-001, VT-INT-EXP-001 (P0).
 *
 * Dos rutas, y las dos pasan por `exportar`, que es donde vive el tope y donde
 * se escribe la bitácora en la misma transacción que la lectura. El controlador
 * no decide nada: elige el catálogo, declara sus columnas y sirve el archivo.
 *
 * ------------------------------------------------ LAS COLUMNAS, UNA POR UNA
 *
 * No se exporta `SELECT *`. Las columnas están escritas aquí de una en una
 * porque una exportación que arrastra lo que haya en la tabla convierte
 * cualquier columna futura en una fuga silenciosa: el día que alguien añada
 * `internal_note` o `contact_email` al catálogo, saldría por aquí sin que nadie
 * lo decida. Con la lista escrita, incorporar una columna a la descarga es un
 * cambio visible en este archivo.
 *
 * Queda fuera `created_by`: es el identificador de una persona, y quien exporta
 * el catálogo no necesita saber quién escribió cada fila para llevárselo a una
 * hoja de cálculo. `data/privacidad.md` §1, minimización.
 */
import { Controller, Get, Query, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { RequirePolicy } from "../guards/policy.guard";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import * as needService from "../modules/needs/need.service";
import * as challengeService from "../modules/challenges/challenge.service";
import { exportar, FILAS_MAXIMAS, type ColumnaExportada } from "../modules/exports/export.service";

const COLUMNAS_NECESIDAD: readonly ColumnaExportada[] = [
  { clave: "id", cabecera: "id" },
  { clave: "title", cabecera: "titulo" },
  { clave: "description", cabecera: "descripcion" },
  { clave: "territory", cabecera: "territorio" },
  /*
   * #296: el territorio como DATO, no sólo como texto. Con comuna, `territorio`
   * es su nombre oficial y estas tres columnas dicen cuál es sin ambigüedad;
   * sin comuna van vacías, y eso distingue en la hoja de cálculo un texto libre
   * sin conciliar de una comuna del catálogo. Las tres salen del catálogo
   * público del Estado: ninguna es dato de una persona.
   */
  { clave: "commune_cut", cabecera: "comuna_cut" },
  { clave: "region_code", cabecera: "region_codigo" },
  { clave: "region_name", cabecera: "region" },
  { clave: "status", cabecera: "estado" },
  { clave: "visibility", cabecera: "visibilidad" },
  { clave: "created_at", cabecera: "creada_en" },
  { clave: "updated_at", cabecera: "actualizada_en" },
];

const COLUMNAS_DESAFIO: readonly ColumnaExportada[] = [
  { clave: "id", cabecera: "id" },
  { clave: "need_id", cabecera: "necesidad_id" },
  { clave: "title", cabecera: "titulo" },
  { clave: "objective", cabecera: "objetivo" },
  { clave: "scope", cabecera: "alcance" },
  { clave: "status", cabecera: "estado" },
  { clave: "visibility", cabecera: "visibilidad" },
  { clave: "created_at", cabecera: "creado_en" },
  { clave: "updated_at", cabecera: "actualizado_en" },
];

@Controller("exports")
export class ExportsController {
  @Get("needs.csv")
  @RequirePolicy("need.export")
  async exportarNecesidades(
    @Req() req: Request,
    @Res() res: Response,
    @Query("status") status?: string,
    @Query("q") q?: string,
    @Query("communeCut") communeCut?: string,
    @Query("territorio") territorio?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const salida = await enTransaccion((tx) =>
      exportar(tx, ctx, {
        sujeto: "need",
        columnas: COLUMNAS_NECESIDAD,
        // Los MISMOS filtros que el listado, y el mismo servicio. Si la
        // exportación consultara por su cuenta podría enseñar lo que el listado
        // esconde, y el permiso separado dejaría de significar nada.
        // Una fila MÁS que el tope: así se sabe que se pasó sin haber traído el
        // catálogo entero para descartarlo. Antes se leía todo y luego se
        // rechazaba, que es el trabajo hecho y tirado.
        leer: (t, c) =>
          needService.listarNecesidades(t, c, {
            status,
            q,
            communeCut,
            territorio,
            limite: FILAS_MAXIMAS + 1,
          }),
      }),
    );
    this.servir(res, salida.csv, salida.nombreDeArchivo);
  }

  @Get("challenges.csv")
  @RequirePolicy("challenge.export")
  async exportarDesafios(@Req() req: Request, @Res() res: Response) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const salida = await enTransaccion((tx) =>
      exportar(tx, ctx, {
        sujeto: "challenge",
        columnas: COLUMNAS_DESAFIO,
        leer: (t, c) => challengeService.listarDesafios(t, c, { limite: FILAS_MAXIMAS + 1 }),
      }),
    );
    this.servir(res, salida.csv, salida.nombreDeArchivo);
  }

  /**
   * `text/csv` con `nosniff` y descarga forzada. El nombre es una constante de
   * este archivo, no llega del cliente, así que no hay nada que sanear en el
   * header —a diferencia de la descarga de documentos, donde el nombre lo puso
   * quien subió el archivo y sí se sanea—.
   *
   * El BOM va delante a propósito: sin él, Excel en Windows abre el UTF-8 como
   * ANSI y «Ñuble» sale «Ã‘uble». No es cosmético en un producto cuyo corpus es
   * territorial chileno.
   */
  private servir(res: Response, csv: string, nombre: string): void {
    /*
   * `\uFEFF` DELETREADO, no el carácter dentro de la cadena.
   *
   * Hasta el 19-09-2026 aquí vivía el BOM literal, y esta línea se leía como
   * `Buffer.from("" + csv, "utf8")`: una concatenación con una cadena VACÍA, que
   * cualquiera simplificaría sin pensarlo y dejaría la exportación abriéndose mal en
   * Excel. El comentario de arriba explicaba el BOM; el código no lo enseñaba.
   * Mismos bytes, misma salida, y ahora se ve.
   */
  const cuerpo = Buffer.from("\uFEFF" + csv, "utf8");
    res
      .status(200)
      .setHeader("Content-Type", "text/csv; charset=utf-8")
      .setHeader("Content-Length", String(cuerpo.length))
      .setHeader("Content-Disposition", `attachment; filename="${nombre}"`)
      .setHeader("X-Content-Type-Options", "nosniff");
    res.end(cuerpo);
  }
}
