/**
 * ¿Sirve producción lo que `main` declara? — la edad del API, sin credenciales.
 *
 * ──────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * El 21-09-2026 `/red` daba «Esa dirección no existe en el API» en producción.
 * La web estaba en el HEAD de `main` —Vercel despliega sola— y el API llevaba
 * seis días y seis migraciones por detrás, porque **no se despliega desde git**
 * (#70). Tres rutas que `main` sirve devolvían 404.
 *
 * `vigilar-produccion.mjs` no lo vio, y no por descuido: su comprobación de la
 * edad del API lee el commit de `railway logs`, y sin `railway` autenticado
 * degrada a NO MEDIDO **sin cambiar el veredicto**. Aquel día imprimió
 * «Producción responde y está al día» con el API seis días atrás.
 *
 * Esto mide lo mismo por otro camino, y el camino importa: **preguntando a las
 * rutas**. No necesita CLI, ni sesión de Railway, ni que la imagen declare su
 * commit. Funciona desde cualquier máquina con red, que es donde un vigía tiene
 * que funcionar.
 *
 * ────────────────────────────────── LA DISTINCIÓN QUE HACE QUE ESTO SIRVA
 *
 * Un 404 puede significar dos cosas muy distintas, y confundirlas haría inútil
 * la sonda:
 *
 *   · «esta RUTA no existe en el API»  → el API es más viejo que el código
 *   · «esa COSA no existe»             → el API está al día y respondió bien
 *
 * Se distinguen sin adivinar porque `app.module.ts` ya las separa: al 404 que
 * viene del framework —el `Cannot GET /api/v1/...` de Express— le pone un texto
 * fijo, y un 404 de dominio conserva el suyo. Esa marca es el oráculo.
 */

/** El texto que `app.module.ts` pone SÓLO cuando la ruta no existe. */
export const MARCA_DE_RUTA_AUSENTE = "Esa dirección no existe en el API";

/**
 * Las rutas que se pueden preguntar sin sesión y sin efectos.
 *
 * Sólo `GET`, y sólo sin parámetros en el camino. Lo primero porque un `POST`
 * de sondeo escribiría en producción, y una sonda que cambia lo que mide no es
 * una sonda. Lo segundo porque `/necesidades/:id` con un id inventado devuelve
 * 404 de dominio aunque la ruta exista, y entonces la señal se ahoga en ruido.
 */
export function rutasSondeables(rutas) {
  const caminos = [];
  for (const entrada of rutas) {
    const [metodo, camino] = entrada.split(" ");
    if (metodo !== "GET") continue;
    if (!camino || camino.includes(":")) continue;
    if (!caminos.includes(camino)) caminos.push(camino);
  }
  return caminos.sort();
}

/**
 * ¿Este 404 dice «la ruta no existe»?
 *
 * `cuerpo` puede llegar como texto o como objeto ya interpretado: la sonda no
 * debería obligar a quien la llama a elegir. Que NO sea ausente no significa que
 * esté: eso lo decide `rutaPresente`.
 */
export function rutaAusente(estado, cuerpo) {
  if (estado !== 404) return false;
  const texto = typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo ?? "");
  return texto.includes(MARCA_DE_RUTA_AUSENTE);
}

/**
 * ¿Esta respuesta prueba que la ruta existe en el API? — #236.
 *
 * Antes cualquier estado distinto del 404 marcado contaba como «la ruta está».
 * Pero un 502 con el API caído, o un 401 de la protección de despliegue de
 * Vercel, no los contesta el API: no prueban nada. Cuenta sólo lo que tiene la
 * forma del API:
 *
 *   · 2xx con cuerpo JSON
 *   · 4xx con el error de VT: `{ "error": { "code": "VT_…" } }`
 *
 * 3xx, 5xx, sin respuesta o con otra forma → no probado (ruta muda).
 */
export function rutaPresente(estado, cuerpo) {
  if (!Number.isInteger(estado) || estado < 200 || estado >= 500 || (estado >= 300 && estado < 400)) {
    return false;
  }
  let datos = cuerpo;
  if (typeof cuerpo === "string") {
    try {
      datos = JSON.parse(cuerpo);
    } catch {
      return false;
    }
  }
  if (datos === null || typeof datos !== "object") return false;
  if (estado < 300) return true;
  const codigo = datos.error?.code;
  return typeof codigo === "string" && codigo.startsWith("VT_");
}

/**
 * Las rutas que `main` declara y producción no sirve.
 *
 * `resultados` es una lista de `{ camino, estado, cuerpo }`. Devuelve sólo los
 * caminos ausentes, en el orden en que llegaron: si hay alguno, hay código del
 * API sin desplegar, y eso es rojo sin matices.
 */
export function ausentesEnProduccion(resultados) {
  return resultados.filter((r) => rutaAusente(r.estado, r.cuerpo)).map((r) => r.camino);
}
