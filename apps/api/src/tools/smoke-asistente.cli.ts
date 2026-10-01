/**
 * Humo EN VIVO del asistente de estructuración, por el camino del producto.
 * Ejecutar DESDE `apps/api` (o dentro del contenedor del API):
 *
 *     pnpm exec tsx src/tools/smoke-asistente.cli.ts
 *
 * Sustituye a `scripts/smoke-gemini-live.mjs`, que daba un verde que no medía lo
 * que decía (revisión del 30-09): hacía su propio `fetch` con su propia
 * instrucción y, ante un 503, cambiaba de modelo por su cuenta. Un 200 de
 * Google así no acredita ni el adaptador ni el catálogo.
 *
 * Lo que éste recorre es lo mismo que `structure-with-ai`
 * (needs.controller.ts), sin la capa HTTP:
 *
 *   1. `obtenerAgente(tx, "AI-01")`  — la FILA VIVA de `ai_agent`, no el seed.
 *   2. `obtenerAsistentePara(agente)` — kill switch global, interruptor del
 *      agente, y proveedor/modelo del catálogo o del entorno.
 *   3. `asistente.estructurar(...)`   — el adaptador real, con su instrucción,
 *      su esquema y su validación de salida.
 *
 * Sin alternativa de modelo: si el configurado no responde, falla. Y si el
 * asistente resuelto es el mock, falla también salvo `--admitir-mock`: un humo
 * «en vivo» que pasa contra el mock es el falso verde que esto viene a quitar.
 *
 * El texto enviado es SINTÉTICO a propósito. Con `GEMINI_TIER=free` Google usa
 * el contenido para mejorar sus productos (P-27, VT-AI-PRIV-002): aquí no entra
 * nada de un tenant.
 *
 * No escribe en la base. Imprime JSON por stdout; el diagnóstico va por stderr.
 * Salida: 0 acreditado · 1 el proveedor no respondió (NO es un defecto del
 * código: cuota, caída, clave) · 2 configuración rota · 3 salida inválida.
 */
import "../env";
import { closePool, withTx } from "@vt/auth";
import { AgenteNoConfigurado, obtenerAgente } from "../modules/ai/agentes.service";
import { AiNoDisponible, DESTINO_POR_CLASE } from "../modules/ai/ai.port";
import { killSwitchActivo, obtenerAsistentePara } from "../modules/ai/ai.registry";

const AGENTE = "AI-01";

const ENTRADA_SINTETICA = {
  title: "Prototipo de secador solar para fruta de descarte (texto de prueba)",
  description:
    "Texto sintético para el humo del asistente. Una cooperativa ficticia pierde parte de su " +
    "cosecha por falta de secado y busca apoyo técnico para un prototipo de bajo costo.",
  territory: null,
  userId: "smoke-asistente",
};

async function principal(): Promise<number> {
  const admitirMock = process.argv.includes("--admitir-mock");

  let agente;
  try {
    agente = await withTx((tx) => obtenerAgente(tx, AGENTE));
  } catch (error) {
    if (error instanceof AgenteNoConfigurado) {
      console.error(`catálogo: ${error.message}`);
      return 2;
    }
    throw error;
  }
  console.error(
    `catálogo vivo: ${agente.code} enabled=${agente.enabled} ` +
      `provider=${agente.provider ?? "(hereda)"} model=${agente.model ?? "(hereda)"} ` +
      `prompt=${agente.promptVersion ?? "-"} · kill switch global=${killSwitchActivo()}`,
  );

  const empezo = Date.now();
  let asistente;
  let resultado;
  try {
    asistente = obtenerAsistentePara(agente);
    if (asistente.provider === "mock" && !admitirMock) {
      console.error(
        "el asistente resuelto es el MOCK: esto no es un humo en vivo. " +
          "Revisa AI_PROVIDER o la fila del catálogo (o pasa --admitir-mock).",
      );
      return 2;
    }
    resultado = await asistente.estructurar(ENTRADA_SINTETICA);
  } catch (error) {
    if (error instanceof AiNoDisponible) {
      // Mismo desenlace que el producto traduce a 503 VT_AI_PROVIDER_UNAVAILABLE.
      console.error(
        `NO DISPONIBLE tras ${Date.now() - empezo} ms ` +
          `(${asistente ? `${asistente.provider}/${asistente.model}` : "sin asistente"}): ${error.message}`,
      );
      return asistente ? 1 : 2;
    }
    throw error;
  }
  const latencyMs = Date.now() - empezo;

  const fueraDeClase = resultado.suggestions.filter(
    (s) => !(s.kind in DESTINO_POR_CLASE),
  );
  const sinDestino = resultado.suggestions.filter((s) => s.destino === null);

  process.stdout.write(
    `${JSON.stringify(
      {
        agente: agente.code,
        provider: resultado.provider,
        model: resultado.model,
        latencyMs,
        usage: resultado.usage ?? null,
        sugerencias: resultado.suggestions.map((s) => ({
          id: s.suggestionId,
          kind: s.kind,
          destino: s.destino,
          caracteres: s.text.length,
        })),
        fueraDeClase: fueraDeClase.length,
        sinDestino: sinDestino.length,
      },
      null,
      2,
    )}\n`,
  );

  if (fueraDeClase.length > 0) {
    console.error(`${fueraDeClase.length} sugerencia(s) con una clase fuera de la lista cerrada`);
    return 3;
  }
  console.error(
    `ACREDITADO: ${resultado.suggestions.length} sugerencia(s) de ` +
      `${resultado.provider}/${resultado.model} en ${latencyMs} ms`,
  );
  return 0;
}

principal()
  .then((codigo) => {
    process.exitCode = codigo;
  })
  .catch((error: unknown) => {
    console.error(`humo abortado: ${(error as Error)?.message ?? error}`);
    process.exitCode = 2;
  })
  .finally(() => closePool());
