/**
 * Apoyo de las pruebas: bases de usar y tirar, clonadas de la plantilla, y un
 * API falso para los controles que miran HTTP.
 *
 * Sin base, las pruebas que la necesitan FALLAN, no se saltan: una suite que
 * se salta sola sale verde sin haber probado nada (LEARN-014).
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DIR_SKILL, leerCriterios, psql, resolverConexion, type Api, type Conexion } from "../scripts/lib.ts";
import type { Contexto, Inventario } from "../scripts/checks.ts";

let contador = 0;

/** La base que se clona: VD_PLANTILLA, o la que se mide. */
export function plantilla(): Conexion {
  const env = { ...process.env, VD_BASE: process.env.VD_PLANTILLA ?? process.env.VD_BASE };
  const c = resolverConexion(env);
  if ("error" in c) throw new Error(`Las pruebas necesitan una base con la semilla: ${c.error}`);
  return c;
}

/**
 * Un clon de la plantilla con sus propias filas. `preparar` corre como
 * superusuario ANTES de devolverlo: es donde cada prueba siembra su defecto.
 */
export async function baseDePrueba(preparar = ""): Promise<{ conexion: Conexion; borrar: () => Promise<void> }> {
  const molde = plantilla();
  const nombre = `vd_prueba_${process.pid}_${++contador}`;
  try {
    await psql(molde, `CREATE DATABASE ${nombre} TEMPLATE ${molde.base};`, {}, "postgres");
  } catch (e) {
    throw new Error(
      `No se pudo clonar «${molde.base}»: ${(e as Error).message}. ` +
        "Si el API está conectado a esa base, da otra en VD_PLANTILLA.",
    );
  }
  const conexion = { ...molde, base: nombre };
  const borrar = async () => {
    await psql(molde, `DROP DATABASE IF EXISTS ${nombre} WITH (FORCE);`, {}, "postgres");
  };
  if (preparar) {
    try {
      await psql(conexion, preparar);
    } catch (e) {
      await borrar();
      throw e;
    }
  }
  return { conexion, borrar };
}

export const inventarioReal = (): Inventario =>
  JSON.parse(readFileSync(join(DIR_SKILL, "m10-inventario.json"), "utf8")) as Inventario;

export function contexto(partes: Partial<Contexto>): Contexto {
  return {
    conexion: null,
    api: null,
    motivoSinApi: "prueba sin API",
    apiTerritorial: null,
    motivoSinApiTerritorial: "prueba sin sesión territorial",
    criterios: leerCriterios(),
    inventario: inventarioReal(),
    env: process.env,
    ...partes,
  };
}

// Los identificadores de db/seed-dev.sql que usan las pruebas.
export const ORG_1 = "00000000-0000-4000-8000-000000000001";
export const NEED_ORG_1 = "00000000-0000-4000-8000-000000000051";
export const NEED_ORG_4 = "00000000-0000-4000-8000-000000000052";
export const IDENTIDAD_1 = "00000000-0000-4000-8000-000000000031";
export const IDENTIDAD_2 = "00000000-0000-4000-8000-000000000032";

type Manejador = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;

/**
 * Un API falso que responde por ruta (sin la cadena de consulta). Sirve para
 * probar la LÓGICA de los controles HTTP por los dos lados; la medición de
 * verdad es la corrida contra el API real.
 */
export async function apiFalso(
  rutas: Record<string, { status?: number; cuerpo: unknown; demoraMs?: number }>,
): Promise<{ api: Api; cerrar: () => Promise<void> }> {
  const manejador: Manejador = async (req, res) => {
    const camino = (req.url ?? "").split("?")[0]!.replace(/^\/api\/v1/, "");
    const r = rutas[camino];
    if (r?.demoraMs) await new Promise((ok) => setTimeout(ok, r.demoraMs));
    res.writeHead(r ? (r.status ?? 200) : 404, { "content-type": "application/json" });
    res.end(JSON.stringify(r ? r.cuerpo : { message: "no existe" }));
  };
  const servidor = createServer((req, res) => void manejador(req, res));
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  const puerto = (servidor.address() as { port: number }).port;
  return {
    api: { base: `http://127.0.0.1:${puerto}/api/v1`, sid: "prueba", organizationId: ORG_1 },
    cerrar: () => new Promise<void>((ok) => servidor.close(() => ok())),
  };
}
