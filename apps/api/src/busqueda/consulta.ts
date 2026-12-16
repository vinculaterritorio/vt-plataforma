/**
 * De lo que alguien escribe en el buscador a una consulta de texto — VT-CORE-RF-002.
 *
 * Aquí no hay base de datos: sólo la conversión, que es la parte que puede estar
 * mal de una forma que no se ve. Por eso vive aparte y tiene sus propias pruebas.
 *
 * ─────────────────────────────────────────── POR QUÉ NO SE PASA EL TEXTO TAL CUAL
 *
 * `to_tsquery` es un PARSER: si le llega `riego &` o `(` responde con un error de
 * sintaxis, no con cero resultados. Un buscador que se cae porque alguien escribió
 * un paréntesis es un buscador roto, y además el mensaje de error sería el primer
 * sitio donde mirar para intentar colar algo.
 *
 * La conversión sólo deja salir tokens de letras y dígitos. Todo lo demás
 * —comillas, paréntesis, `&`, `|`, `!`, `:`— se descarta antes de que exista una
 * consulta. No hay escapado que revisar: es que no se emite nada que haga falta
 * escapar.
 *
 * `websearch_to_tsquery` habría evitado el error de sintaxis por su cuenta, y aun
 * así no se usa: no hace PREFIJOS, y en un buscador global escribir «UnAC» y no
 * encontrar la universidad es exactamente el caso que la gente prueba primero.
 *
 * ────────────────────────────────────────────────────────────── LA EÑE, OTRA VEZ
 *
 * El mismo `translate` que la migración 0047 aplica al indexar se aplica aquí a
 * lo que se busca. Si sólo se hiciera en un lado, «Ñuble» quedaría indexado como
 * `nubl` y buscar «Ñuble» no lo encontraría: sería peor que no hacer nada.
 */

/** El tope de resultados POR TIPO. Impide que un tipo ruidoso tape a los demás. */
export const POR_TIPO = 10;

/** El tope de la respuesta entera, ya ordenada por relevancia. */
export const TOPE_DE_LA_BUSQUEDA = 40;

/** Lo más corto que se acepta buscar. Con una letra, todo se parece a todo. */
export const MINIMO_DE_LA_BUSQUEDA = 2;

/**
 * La misma normalización que la columna calculada de la 0047. Si cambia una,
 * cambia la otra: están atadas y hay una prueba que lo dice.
 */
export const sinEnhe = (texto: string): string =>
  texto.replace(/ñ/g, "n").replace(/Ñ/g, "N");

/**
 * Convierte lo escrito en un `tsquery` seguro, o `null` si no hay nada que
 * buscar.
 *
 * Al ÚLTIMO token se le pone `:*` y a los demás no. Es lo que hace que buscar
 * «riego arand» encuentre «riego para arándanos» mientras se escribe, sin que
 * «riego» de en medio se convierta en un comodín que traiga media base.
 */
export const aConsulta = (crudo: string): string | null => {
  const tokens = sinEnhe(String(crudo ?? ""))
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0);

  if (tokens.length === 0) return null;
  if (tokens.join("").length < MINIMO_DE_LA_BUSQUEDA) return null;

  return tokens.map((t, i) => (i === tokens.length - 1 ? `${t}:*` : t)).join(" & ");
};

/**
 * Dónde vive cada tipo de resultado en el front.
 *
 * Cuatro tienen ficha propia y ahí lleva el enlace. Los otros cinco no la tienen
 * —hoy son pantallas de lista— y el enlace lleva a su lista. **No es lo mismo y
 * conviene no disimularlo**: encontrar un convenio y aterrizar en la lista de
 * convenios es peor que aterrizar en el convenio. El día que esas cinco tengan
 * ficha, esto es una línea por tipo y el buscador no se entera.
 */
export const RUTA_DEL_TIPO: Record<string, { ruta: string; ficha: boolean }> = {
  need: { ruta: "/needs", ficha: true },
  challenge: { ruta: "/challenges", ficha: true },
  project: { ruta: "/projects", ficha: true },
  organization: { ruta: "/organizations", ficha: true },
  agreement: { ruta: "/agreements", ficha: false },
  capability: { ruta: "/capabilities", ficha: false },
  knowledge_asset: { ruta: "/knowledge", ficha: false },
  training_offer: { ruta: "/training", ficha: false },
  // Sin ruta `/internships/:id`; el aterrizaje profundo va por query (ver enlaceDe).
  internship_opportunity: { ruta: "/internships", ficha: false },
};

/** Cómo se llama cada tipo en la pantalla, en singular. */
export const NOMBRE_DEL_TIPO: Record<string, string> = {
  need: "Necesidad",
  challenge: "Desafío",
  project: "Proyecto",
  organization: "Organización",
  agreement: "Convenio",
  capability: "Capacidad",
  knowledge_asset: "Conocimiento",
  training_offer: "Formación",
  internship_opportunity: "Práctica",
};

export const enlaceDe = (tipo: string, id: string): string | null => {
  const d = RUTA_DEL_TIPO[tipo];
  if (!d) return null;
  // Práctica: no hay ficha `/internships/:id`. El resultado SIEMPRE lleva a la
  // oportunidad concreta (`?oportunidad=`), nunca a `/internships` genérico.
  if (tipo === "internship_opportunity") {
    return `${d.ruta}?oportunidad=${encodeURIComponent(id)}`;
  }
  return d.ficha ? `${d.ruta}/${id}` : d.ruta;
};

/**
 * Recorta los resultados a los topes y DICE si sobró algo (`hayMas`).
 *
 * Dos topes, y ninguno puede ser mudo: `porTipo` evita que un tipo ruidoso tape
 * a los demás, y `tope` acota la respuesta entera. Se asume `filas` ya ordenada
 * por relevancia (cada rama trae su top por rango). Si de un tipo llegan más de
 * `porTipo`, o en total más de `tope`, se recorta y `hayMas` queda en true: la
 * pantalla puede decir «hay más, afina» en vez de enseñar una parte como el todo.
 *
 * Pura y sin base de datos a propósito —es donde vive la decisión del recorte—,
 * con sus pruebas al lado. El SQL trae UNO de más por tipo para que este recorte
 * pueda detectar el desborde sin una segunda consulta de conteo.
 */
export function recortarResultados<T extends { tipo: string }>(
  filas: T[],
  porTipo: number,
  tope: number,
): { items: T[]; hayMas: boolean } {
  const cuenta = new Map<string, number>();
  let hayMas = false;
  const items: T[] = [];
  // Una pasada, preservando el orden de relevancia que trae `filas`.
  for (const f of filas) {
    const n = (cuenta.get(f.tipo) ?? 0) + 1;
    cuenta.set(f.tipo, n);
    // El (porTipo+1)-ésimo de su tipo: hay más de ese tipo, y no entra.
    if (n > porTipo) {
      hayMas = true;
      continue;
    }
    items.push(f);
  }
  // Y el tope global, aunque ningún tipo por separado lo pase.
  if (items.length > tope) {
    hayMas = true;
    items.length = tope;
  }
  return { items, hayMas };
}
