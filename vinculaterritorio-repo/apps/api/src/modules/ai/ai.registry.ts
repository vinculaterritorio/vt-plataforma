/**
 * Registro de asistentes y kill switch — ADR-006 §1 y §5.
 *
 * ADR-006 exige dos cosas que aquí se cumplen literalmente:
 *  · «ningún agente se invoca si no está registrado y habilitado»;
 *  · «cualquier agente, modelo, integración o tool puede deshabilitarse en caliente».
 *
 * Por eso la elección es perezosa y `AI_KILL_SWITCH=true` corta sin desplegar: se
 * consulta en cada petición, no al arrancar.
 *
 * El adaptador por defecto es el mock. Que aparezca un proveedor real exige
 * configurarlo a propósito; ninguna variable ausente enciende nada.
 */
import type { AsistenteDeEstructuracion } from "./ai.port";
import { AiNoDisponible } from "./ai.port";
import { AsistenteMock } from "./mock.adapter";
import { AsistenteGemini } from "./gemini.adapter";

let asistente: AsistenteDeEstructuracion | null = null;
let errorDeConfiguracion: string | null = null;
let avisadaVariableVieja = false;

export function killSwitchActivo(): boolean {
  return process.env.AI_KILL_SWITCH === "true";
}

function construir(): AsistenteDeEstructuracion {
  // Una sola variable decide el proveedor. Hubo dos —este registro leia
  // AI_PROVIDER y structure.adapter leia VT_AI_PROVIDER— y el entorno real
  // ponia la segunda: la asistencia corria en mock mientras la configuracion
  // decia "gemini". Una variable que nadie lee es peor que una ausente, asi
  // que si sigue puesta se avisa en vez de ignorarla en silencio.
  if (process.env.VT_AI_PROVIDER !== undefined && !avisadaVariableVieja) {
    avisadaVariableVieja = true;
    console.warn(
      "[ia] VT_AI_PROVIDER esta definida y NO se lee. La variable que decide " +
        "el proveedor es AI_PROVIDER. Renombrala en el entorno y en el despliegue.",
    );
  }

  // Vacia cuenta como ausente: una variable declarada sin valor es un olvido
  // de configuracion, no la peticion de un proveedor llamado "".
  const proveedor = (process.env.AI_PROVIDER || "mock").trim().toLowerCase();

  if (proveedor === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) throw new Error("Falta GEMINI_API_KEY.");
    return new AsistenteGemini({
      apiKey,
      model: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash-lite",
      tier: process.env.GEMINI_TIER === "paid" ? "paid" : "free",
      aceptoUsoDeDatos: process.env.GEMINI_ACEPTO_USO_DE_DATOS === "true",
      timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 20_000,
    });
  }

  if (proveedor !== "mock") {
    throw new Error(`Proveedor de IA no registrado: "${proveedor}".`);
  }

  return new AsistenteMock();
}

/**
 * Devuelve el asistente habilitado. Lanza `AiNoDisponible` cuando no lo hay, que es
 * lo que el producto traduce a «puedes seguir trabajando y guardar con normalidad»:
 * la indisponibilidad de la IA nunca impide guardar (ADR-006, VT-AI-ARCH-003).
 */
export function obtenerAsistente(): AsistenteDeEstructuracion {
  if (killSwitchActivo()) throw new AiNoDisponible("asistencia deshabilitada por kill switch");

  if (!asistente && !errorDeConfiguracion) {
    try {
      asistente = construir();
    } catch (error) {
      // Un error de configuración no tumba la API: apaga la IA y lo dice en el log,
      // una sola vez, sin volcar la clave.
      errorDeConfiguracion = (error as Error).message;
      console.error(`[ia] Asistencia deshabilitada: ${errorDeConfiguracion}`);
    }
  }

  if (errorDeConfiguracion) throw new AiNoDisponible(errorDeConfiguracion);
  return asistente!;
}

/** Sólo para pruebas: olvida la elección para poder cambiar el entorno. */
export function reiniciarAsistente(): void {
  asistente = null;
  errorDeConfiguracion = null;
  avisadaVariableVieja = false;
}

export { AiNoDisponible };
