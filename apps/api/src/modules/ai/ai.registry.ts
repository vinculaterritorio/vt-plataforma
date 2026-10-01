/**
 * Registro de asistentes y kill switch — ADR-006 §1 y §5.
 *
 * Y **VT-AI-PRIV-002** (P0), «no asumir uso de datos confidenciales de clientes
 * para entrenamiento externo general»: éste es el único sitio donde se comprueba
 * el nivel del proveedor y el consentimiento de uso de datos, y por eso el
 * camino que lo esquivaba —borrado el 04-09— era el defecto exacto que este
 * requisito nombra: mandaba texto de necesidades reales al nivel gratuito, donde
 * la documentación de Google dice que el contenido se usa para mejorar sus
 * productos.
 *
 * Y **VT-AI-SEC-004** (P0), «disponer de kill switch para agente, modelo o tool»,
 * que es el mismo control que el de abajo dicho desde la familia de IA.
 *
 * Y **VT-SEC-AI-005** (P0), «permitir deshabilitar agente, modelo, integración
 * IA o tool ante incidente»: son los dos interruptores de abajo. El requisito de
 * seguridad y el del ADR piden lo mismo, y por eso el corte no exige desplegar.
 *
 * ADR-006 exige dos cosas que aquí se cumplen literalmente:
 *  · «ningún agente se invoca si no está registrado y habilitado»;
 *  · «cualquier agente, modelo, integración o tool puede deshabilitarse en caliente».
 *
 * Por eso la elección es perezosa y el kill switch se consulta en cada petición,
 * no al arrancar: cortar no exige desplegar.
 *
 * Hay DOS interruptores, y hacen falta los dos:
 *  · `AI_KILL_SWITCH` en el entorno apaga la IA entera (incidente grave);
 *  · `ai_agent.enabled=false` apaga UN agente (migración 0024). Antes sólo
 *    existía el global, así que apagar la estructuración de necesidades
 *    apagaba también todo lo demás — que no es lo que ADR-006 §5 pide.
 *
 * SIN PROVEEDOR CONFIGURADO NO HAY ASISTENCIA (#292, orden del dueño del
 * 01-10-2026: «no se usa mock, se espera realidad»). Hasta ese día una variable
 * ausente —o `ai_agent.provider = 'mock'`— devolvía texto fijo que la pantalla
 * presentaba como sugerencias de IA, con su linaje y todo. Ocurrió: tras dos
 * 429 de Gemini alguien puso `mock` en el catálogo y registró el ciclo como «en
 * vivo». Ahora el adaptador de pruebas sólo existe dentro de las suites
 * automáticas; en cualquier otro proceso, pedirlo es una configuración rota y
 * la respuesta es la misma que con el proveedor caído: asistencia no disponible.
 */
import type { AsistenteDeEstructuracion } from "./ai.port";
import { AiNoDisponible } from "./ai.port";
import { AsistenteMock } from "./mock.adapter";
import { AsistenteGemini, olvidarEstadoDeModelos } from "./gemini.adapter";
import { GeminiRateLimiter } from "./rate-limiter.service";
import type { AgenteConfigurado } from "./agentes.service";

/** Un asistente por combinación proveedor+modelo pedida. Ver `clave()`. */
const asistentes = new Map<string, AsistenteDeEstructuracion>();
const erroresDeConfiguracion = new Map<string, string>();
let avisadaVariableVieja = false;
let avisadoKillSwitchRaro: string | null = null;

/** Singleton de rate limiter para Gemini (P-27). */
const rateLimiter = new GeminiRateLimiter();

/**
 * Valores que el dueño de un despliegue escribe cuando quiere decir «sí» y
 * cuando quiere decir «no».
 *
 * Esto no es cosmética. El interruptor sólo entendía la palabra exacta `true`:
 * con `AI_KILL_SWITCH=1`, `TRUE` o `yes` —tres formas que cualquiera da por
 * válidas— la IA seguía encendida y NADIE avisaba. Un interruptor de seguridad
 * que falla ABIERTO ante un valor que su dueño creía válido no es un interruptor.
 */
const DICE_SI = new Set(["true", "1", "yes", "y", "si", "sí", "on", "encendido"]);
const DICE_NO = new Set(["false", "0", "no", "n", "off", "apagado"]);

export function killSwitchActivo(): boolean {
  const crudo = process.env.AI_KILL_SWITCH;
  // Ausente o declarada sin valor: no hay interruptor puesto.
  if (crudo === undefined) return false;
  const valor = crudo.trim().toLowerCase();
  if (valor === "") return false;

  if (DICE_SI.has(valor)) return true;
  if (DICE_NO.has(valor)) return false;

  // Un valor que nadie sabe leer se resuelve CORTANDO, no siguiendo. Quien
  // escribió algo ahí quería apagar la IA; interpretar su intención como «sigue
  // encendida» es la única lectura que no se puede defender.
  if (avisadoKillSwitchRaro !== valor) {
    avisadoKillSwitchRaro = valor;
    console.error(
      `[ia] AI_KILL_SWITCH="${crudo}" no es un valor que sepa leer. Se corta la ` +
        "asistencia por si acaso. Valores que entiende: true/1/yes/si/on y false/0/no/off.",
    );
  }
  return true;
}

/** Clave del asistente construido. `null` = «lo que diga el entorno». */
const clave = (provider: string | null, model: string | null) =>
  `${provider ?? "(entorno)"}|${model ?? "(entorno)"}`;

/**
 * `GEMINI_THINKING_BUDGET`: ausente o ilegible = 0 (razonamiento apagado, que es
 * lo que cabe en el reloj de la llamada); `auto` = no se envía y decide el
 * modelo; un entero >= 0 = ese presupuesto.
 */
/**
 * `GEMINI_FALLBACK_MODELS`: modelos reales de Gemini, separados por coma, a los
 * que se pasa cuando el principal responde 429, 503 o 404. Ausente = sin cadena.
 * Aquí no cabe otro proveedor ni el simulado: son nombres de modelo de Gemini.
 */
function modelosDeRespaldo(): string[] {
  return (process.env.GEMINI_FALLBACK_MODELS ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter((m) => /^gemini-[a-z0-9.-]+$/i.test(m));
}

function presupuestoDeRazonamiento(): number | null {
  const crudo = process.env.GEMINI_THINKING_BUDGET?.trim().toLowerCase();
  if (crudo === "auto") return null;
  const n = Number(crudo);
  return crudo && Number.isInteger(n) && n >= 0 ? n : 0;
}

/**
 * ¿Puede este proceso usar el adaptador de pruebas?
 *
 * Sólo las suites: vitest corre con `NODE_ENV=test`, y el arnés de Playwright
 * levanta su API declarando `VT_ARNES_DE_PRUEBAS=true`. En producción nunca,
 * diga lo que diga la otra variable: no hay combinación de entorno que haga
 * que producción sirva texto fijo como si fuera de un modelo.
 */
export function adaptadorDePruebasPermitido(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env.NODE_ENV === "production") return false;
  return env.NODE_ENV === "test" || env.VT_ARNES_DE_PRUEBAS === "true";
}

function construir(provider: string | null, model: string | null): AsistenteDeEstructuracion {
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
  //
  // Y el catálogo manda sobre el entorno: si la fila del agente dice con qué
  // proveedor corre, el entorno pasa a ser sólo el valor por defecto de los
  // agentes que no lo dicen (VT-M12-RF-003).
  const proveedor = (provider || process.env.AI_PROVIDER || "").trim().toLowerCase();

  if (proveedor === "") {
    throw new Error(
      "AI_PROVIDER no está configurado: sin proveedor no hay asistencia (no se sustituye por uno simulado).",
    );
  }

  if (proveedor === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) throw new Error("Falta GEMINI_API_KEY.");
    return new AsistenteGemini(
      {
        apiKey,
        model: model?.trim() || process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash",
        tier: process.env.GEMINI_TIER === "paid" ? "paid" : "free",
        aceptoUsoDeDatos: process.env.GEMINI_ACEPTO_USO_DE_DATOS === "true",
        timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 20_000,
        presupuestoDeRazonamiento: presupuestoDeRazonamiento(),
        modelosDeRespaldo: modelosDeRespaldo(),
      },
      rateLimiter, // P-27: inyectar rate limiter
    );
  }

  if (proveedor !== "mock") {
    throw new Error(`Proveedor de IA no registrado: "${proveedor}".`);
  }

  if (!adaptadorDePruebasPermitido()) {
    throw new Error(
      'El adaptador de pruebas ("mock") sólo existe dentro de las suites automáticas. ' +
        "Fuera de ellas no se presenta texto fijo como asistencia: configura un proveedor real.",
    );
  }

  return new AsistenteMock();
}

function resolver(provider: string | null, model: string | null): AsistenteDeEstructuracion {
  const k = clave(provider, model);
  const yaFallo = erroresDeConfiguracion.get(k);
  if (yaFallo) throw new AiNoDisponible(yaFallo);

  const yaEsta = asistentes.get(k);
  if (yaEsta) return yaEsta;

  try {
    const nuevo = construir(provider, model);
    asistentes.set(k, nuevo);
    return nuevo;
  } catch (error) {
    // Un error de configuración no tumba la API: apaga la IA y lo dice en el log,
    // una sola vez por combinación, sin volcar la clave.
    const motivo = (error as Error).message;
    erroresDeConfiguracion.set(k, motivo);
    console.error(`[ia] Asistencia deshabilitada: ${motivo}`);
    throw new AiNoDisponible(motivo);
  }
}

/**
 * Devuelve el asistente habilitado según el ENTORNO, sin mirar el catálogo. Es
 * la puerta de las herramientas de diagnóstico y de las pruebas del kill switch
 * global; el producto entra por `obtenerAsistentePara`.
 *
 * Lanza `AiNoDisponible` cuando no lo hay, que es lo que el producto traduce a
 * «puedes seguir trabajando y guardar con normalidad»: la indisponibilidad de la
 * IA nunca impide guardar (ADR-006, VT-AI-ARCH-003).
 */
export function obtenerAsistente(): AsistenteDeEstructuracion {
  if (killSwitchActivo()) throw new AiNoDisponible("asistencia deshabilitada por kill switch");
  return resolver(null, null);
}

/**
 * El asistente de UN agente del catálogo (VT-M12-RF-003).
 *
 * Orden de los cortes, y no es casual: primero el global —un incidente apaga
 * todo— y después el del agente. Si el agente trae proveedor o modelo propios se
 * construye con ellos; si no, hereda del entorno.
 */
export function obtenerAsistentePara(agente: AgenteConfigurado): AsistenteDeEstructuracion {
  if (killSwitchActivo()) throw new AiNoDisponible("asistencia deshabilitada por kill switch");

  if (!agente.enabled) {
    // ADR-006 §5, por agente. El motivo nombra al agente para que el log diga
    // cuál se apagó, y no «la IA».
    throw new AiNoDisponible(`agente ${agente.code} deshabilitado en el catálogo`);
  }

  return resolver(agente.provider, agente.model);
}

/** Sólo para pruebas: olvida la elección para poder cambiar el entorno. */
export function reiniciarAsistente(): void {
  asistentes.clear();
  erroresDeConfiguracion.clear();
  olvidarEstadoDeModelos();
  avisadaVariableVieja = false;
  avisadoKillSwitchRaro = null;
}

export { AiNoDisponible };
