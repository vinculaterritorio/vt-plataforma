/**
 * Entrar en la aplicación desde un test, sin abrir ninguna puerta.
 *
 * Hasta hoy las pruebas de navegador de este repositorio no entraban: los specs
 * viejos mandan `Cookie: vt_sid=mock-session-user-1`, un valor que el almacén de
 * sesiones rechaza por forma antes de mirar la tabla, así que respondían 401 y
 * no comprobaban nada. La otra salida era `AUTH_DEV_LOGIN=true`, que es una
 * escalada anónima reproducible y por eso está en `false`.
 *
 * Lo que se hace aquí es la tercera vía: acuñar la sesión FUERA de la
 * aplicación, con la herramienta de `apps/api/src/tools`, que sólo puede
 * ejecutar quien ya tiene la máquina y la base. El navegador recibe una cookie
 * de sesión que es real —la escribe `SessionService`, la lee el middleware— y
 * la aplicación no necesita saber que viene de un test.
 *
 * Se invoca por `node --import tsx` y no por `pnpm exec`: `pnpm` en Windows es
 * un `.cmd`, y lanzarlo sin `shell: true` falla con ENOENT. Poner `shell: true`
 * era la otra opción y no se toma: mete la línea completa por el intérprete de
 * comandos, y estos argumentos incluyen rutas.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import type { BrowserContext } from "@playwright/test";

const APPS_API = path.join(__dirname, "..", "..", "api");
const CLI = "src/tools/acunar-sesion.cli.ts";

/**
 * Personas del seed (`db/seed-dev.sql`). No se importan de `apps/api` para no
 * cruzar aplicaciones desde un test; si alguna dejara de existir, la herramienta
 * falla con el nombre puesto y este helper relanza ese mensaje.
 */
export const SEMILLA = {
  /** Carla Muñoz, gestor_institucional en la Universidad del Biobío. */
  carla: {
    identityId: "00000000-0000-4000-8000-000000000033",
    organizationId: "00000000-0000-4000-8000-000000000005",
  },
  /** María Fuentes, gestor_institucional en la UnACh. */
  maria: {
    identityId: "00000000-0000-4000-8000-000000000031",
    organizationId: "00000000-0000-4000-8000-000000000001",
  },
  /**
   * La misma María en su segundo contexto: gestor_regional en la Secretaría
   * Técnica de Ñuble. La matriz de aceptación de VS-01 exige que ahí no vea
   * ninguna necesidad, y sin este par no se puede comprobar que lo que cambia
   * la lista es el CONTEXTO y no la persona.
   */
  mariaRegional: {
    identityId: "00000000-0000-4000-8000-000000000031",
    organizationId: "00000000-0000-4000-8000-000000000002",
  },
  /** Rodrigo Pérez, representante_empresarial en Agrícola Las Vegas. */
  rodrigo: {
    identityId: "00000000-0000-4000-8000-000000000032",
    organizationId: "00000000-0000-4000-8000-000000000004",
  },
} as const;

export type Persona = keyof typeof SEMILLA;

/** Acuña una sesión y devuelve el sid. Lanza con el motivo si no se pudo. */
/**
 * Una persona que no está en el corpus sembrado, con sus identificadores
 * puestos a mano. Hace falta para lo que el corpus no puede dar: la revisión de
 * admisibilidad de M03 exige dos personas distintas en la MISMA organización, y
 * en UnACh sólo existe María.
 */
export interface Forastera {
  identityId: string;
  organizationId: string;
  /** Sólo para el mensaje de error si la acuñación falla. */
  nombre?: string;
}

export type Quien = Persona | Forastera;

const identificadores = (quien: Quien) =>
  typeof quien === "string" ? SEMILLA[quien] : quien;

const nombreDe = (quien: Quien) =>
  typeof quien === "string" ? quien : (quien.nombre ?? quien.identityId);

export function acunarSid(quien: Quien, conContexto = true): string {
  const { identityId, organizationId } = identificadores(quien);
  const args = ["--import", "tsx", CLI, identityId];
  if (conContexto) args.push(organizationId);

  let salida: string;
  try {
    salida = execFileSync(process.execPath, args, {
      cwd: APPS_API,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    const causa = (error as { stderr?: string })?.stderr?.trim() || String(error);
    // `new Error(mensaje, { cause })` es de ES2022 y el `lib` de este paquete no
    // llega; se encadena a mano para no perder la causa original.
    const fallo = new Error(`no se pudo acuñar la sesión de ${nombreDe(quien)}: ${causa}`);
    (fallo as Error & { cause?: unknown }).cause = error;
    throw fallo;
  }

  const sid = salida.trim().split("\n").pop()?.trim() ?? "";
  if (!/^[0-9a-f]{64}$/.test(sid)) {
    throw new Error(`la herramienta no devolvió un sid utilizable: ${JSON.stringify(salida)}`);
  }
  return sid;
}

/** Deja el contexto del navegador con la sesión puesta. */
export async function entrarComo(
  context: BrowserContext,
  quien: Quien,
  opciones: { conContexto?: boolean; baseURL?: string } = {},
): Promise<string> {
  const sid = acunarSid(quien, opciones.conContexto ?? true);
  await context.addCookies([
    {
      name: "vt_sid",
      value: sid,
      url: opciones.baseURL ?? "http://localhost:3000",
    },
  ]);
  return sid;
}
