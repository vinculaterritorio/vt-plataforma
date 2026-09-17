/**
 * La decisión de CORS, fuera del arranque — #174.
 *
 * ──────────────────────────────────────────────── POR QUÉ VIVE AQUÍ
 *
 * Estaba escrita dentro de `main.ts`, que las pruebas no ejecutan: `AppModule`
 * se compila sin pasar por el `bootstrap`. Resultado, medido el 17-09-2026: un
 * defecto de CORS llegó a producción y sólo se vio sondeando el servicio desde
 * fuera con `curl`.
 *
 * Aquí hay **lógica** —qué orígenes valen y qué se responde a uno que no—, y el
 * cableado se queda en `main.ts`. Lo que es lógica se prueba.
 *
 * ─────────────────────────────────────── EL DEFECTO QUE ESTO CORRIGE
 *
 * El rechazo era `callback(new Error("CORS: origen no permitido: …"), false)`.
 * Ese `Error` caía en el `@Catch()` global como excepción no controlada y el
 * cliente recibía **500**. Con esta consecuencia, medida en producción:
 *
 *   GET /api/v1/health  sin Origin ............................. 200
 *   GET /api/v1/health  Origin: https://evil.example.com ....... 500
 *
 * Una ruta pública se caía por llevar una cabecera que cualquiera puede mandar.
 * Las ocho líneas `[error-no-controlado]` de la vida entera del despliegue eran
 * todas esto, cada una con una cadena del cliente dentro, y la tasa de 5xx del
 * servicio quedaba inflable desde fuera.
 *
 * **La protección no cambia.** La decisión de CORS la aplica el navegador: sin
 * `Access-Control-Allow-Origin` bloquea igual. Lo que desaparece es el 500.
 */

/**
 * Los orígenes permitidos, a partir del entorno.
 *
 * `APP_BASE_URL` más `CORS_ALLOWED_ORIGINS` (lista separada por comas) y, sólo
 * fuera de `production`, el localhost de desarrollo. Se normaliza a `origin`
 * —esquema + host + puerto— para que `https://x.cl/` y `https://x.cl/algo` no
 * cuenten como orígenes distintos.
 *
 * Un valor mal formado **se ignora**: nunca abre el CORS.
 */
export function construirOrigenesPermitidos(
  env: Record<string, string | undefined> = process.env,
): Set<string> {
  const permitidos = new Set<string>();

  const sumar = (crudo: string | undefined) => {
    const t = crudo?.trim();
    if (!t) return;
    try {
      permitidos.add(new URL(t.includes("://") ? t : `https://${t}`).origin);
    } catch {
      /* valor mal formado: se ignora, no se abre el CORS */
    }
  };

  sumar(env.APP_BASE_URL);
  for (const pieza of (env.CORS_ALLOWED_ORIGINS ?? "").split(",")) sumar(pieza);

  if (env.NODE_ENV !== "production") {
    sumar("http://localhost:3000");
    sumar("http://127.0.0.1:3000");
  }

  return permitidos;
}

/** Lo que hay que contestar a un `Origin` concreto. */
export type DecisionCors =
  /** Same-origin, `curl`, SSR: no hay `Origin` que reflejar y no hay nada que decidir. */
  | { permitido: true; motivo: "sin-origen" }
  /** Está en la lista: se refleja el origen exacto, nunca `*`. */
  | { permitido: true; motivo: "en-la-lista" }
  /** No está: **sin** cabecera y **sin** error. El navegador bloquea. */
  | { permitido: false; motivo: "fuera-de-la-lista" };

export function decidirOrigen(
  origen: string | undefined,
  permitidos: Set<string>,
): DecisionCors {
  if (!origen) return { permitido: true, motivo: "sin-origen" };
  if (permitidos.has(origen)) return { permitido: true, motivo: "en-la-lista" };
  return { permitido: false, motivo: "fuera-de-la-lista" };
}
