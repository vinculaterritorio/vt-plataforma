/**
 * El territorio de Chile, leído del catálogo del Estado (migración 0057).
 *
 * ─────────────────────────────────────────────── POR QUÉ NO LLEVA TOPE NI PÁGINAS
 *
 * Todo listado de este producto lleva tope y lo declara, porque un listado
 * cortado en silencio hace creer que el ecosistema es más pequeño de lo que es.
 * Aquí NO, y es la excepción honesta: el tamaño de este listado no es función de
 * los datos de nadie —no crece con los inquilinos, ni con el uso, ni con el
 * tiempo—: son 16 regiones y 346 comunas porque así está dividido el país. Un
 * tope aquí sería un tope que nunca se alcanza, es decir, código que nadie
 * ejecuta y que nadie descubre roto.
 *
 * El día que cambie —Chile ha creado regiones dos veces en veinte años— lo que
 * cambia es una migración y las sumas de control que la acompañan, no esto.
 *
 * ──────────────────────────────────────────────────────────── EL ORDEN IMPORTA
 *
 * Las regiones van de NORTE A SUR por `orden`, no por su código: Arica y
 * Parinacota es la 15 y va primera. Ordenar por código pondría el país del revés
 * en cada desplegable, y es el error que se comete al mirar sólo la clave.
 *
 * Las comunas van por nombre dentro de su región, que es como se buscan a ojo en
 * una lista — y ordenadas EN ESPAÑOL, no con la colación de la base.
 *
 * Medido el 18-09-2026: la base colaciona en `en_US.utf8`, y con ella `Ñiquén`
 * sale la ÚLTIMA de Ñuble, después de Yungay. En español la eñe va justo después
 * de la ene. En un producto que nace en la región de Ñuble, que la eñe caiga al
 * final de cada desplegable no es un detalle tipográfico: es la lista mal
 * ordenada en la pantalla más usada.
 *
 * `COLLATE "es-CL-x-icu"` viene con PostgreSQL (ICU) y no hace falta instalar
 * nada. Se pone en la consulta y no en la columna a propósito: cambiar la
 * colación de la columna reescribe sus índices y afecta a comparaciones que hoy
 * nadie ha medido; esto ordena esta lista, que es lo que se pidió.
 */
import type { Tx } from "@vt/auth";

export interface Region {
  codigo: string;
  /** El oficial del Estado: «Metropolitana de Santiago». Identifica. */
  nombre: string;
  /** El que se lee: «Metropolitana». Es el que va en un desplegable. */
  nombreCorto: string;
  orden: number;
}

export interface Comuna {
  cut: string;
  nombre: string;
  region: string;
}

const filas = <T>(r: unknown): T[] =>
  Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []);

/** Las 16 regiones, de norte a sur. */
export const listarRegiones = async (tx: Tx): Promise<Region[]> => {
  const r = await tx.query(
    `SELECT codigo, nombre, nombre_corto, orden FROM region ORDER BY orden`,
  );
  return filas<{ codigo: string; nombre: string; nombre_corto: string; orden: number }>(r).map(
    (f) => ({
      codigo: f.codigo,
      nombre: f.nombre,
      nombreCorto: f.nombre_corto,
      orden: Number(f.orden),
    }),
  );
};

/**
 * Las comunas, todas o las de una región.
 *
 * `region` viaja SIEMPRE como parámetro. No se interpola aunque parezca inocente
 * —son dos dígitos—: el día que alguien acepte aquí el nombre de la región en vez
 * del código, la interpolación seguiría ahí y ya no sería inocente.
 */
export const listarComunas = async (tx: Tx, region?: string): Promise<Comuna[]> => {
  const r = region
    ? await tx.query(
        `SELECT cut, nombre, region_codigo FROM comuna
          WHERE region_codigo = $1
          ORDER BY nombre COLLATE "es-CL-x-icu"`,
        [region],
      )
    : await tx.query(
        `SELECT c.cut, c.nombre, c.region_codigo
           FROM comuna c JOIN region r ON r.codigo = c.region_codigo
          ORDER BY r.orden, c.nombre COLLATE "es-CL-x-icu"`,
      );
  return filas<{ cut: string; nombre: string; region_codigo: string }>(r).map((f) => ({
    cut: f.cut,
    nombre: f.nombre,
    region: f.region_codigo,
  }));
};

export interface SectorDelCanal {
  code: string;
  name: string;
}

/**
 * Los sectores del catálogo `need_sector` (#005, T005): lo que el formulario del
 * canal ofrece para clasificar el problema. Lee la tabla del catálogo y no una
 * lista escrita en el cliente: la taxonomía crecerá y una copia en el frontend
 * se desincroniza de la que valida el servidor (cero hardcoding). Misma
 * excepción de tope que regiones y comunas: el tamaño no es función de los
 * datos de nadie. Orden en español, como las comunas.
 */
export const listarSectoresDelCanal = async (tx: Tx): Promise<SectorDelCanal[]> => {
  const r = await tx.query(
    `SELECT code, name FROM need_sector ORDER BY name COLLATE "es-CL-x-icu"`,
  );
  return filas<{ code: string; name: string }>(r).map((f) => ({ code: f.code, name: f.name }));
};
