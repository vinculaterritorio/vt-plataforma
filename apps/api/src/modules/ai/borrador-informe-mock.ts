/**
 * Arnés de prueba para AI-06: si la descripción es el prompt de borrador de
 * informe («Secciones pedidas…»), no se ecoea — se inventa prosa legible por
 * sección a partir de los seguimientos del prompt. Sin fechas ISO ni
 * instrucciones al redactor. Deja marcadores [persona]/[organización] para
 * que el servicio los rematerialice tras la respuesta.
 *
 * Cada sección tiene un propósito y un conjunto exclusivo de hechos:
 * Actividades = lo que hizo la estudiante; Aprendizajes = qué aprendió;
 * Evaluación = juicio anclado a evidencia, sin inventar adjetivos ni
 * repetir seguimientos ya usados. No atribuye a [persona] lo que hizo otra.
 */
import type { StructureSuggestion } from "./structure.adapter";

type SeccionPedida = { code: string; title: string };

const parsearSecciones = (bloque: string): SeccionPedida[] => {
  const out: SeccionPedida[] = [];
  for (const linea of bloque.split("\n")) {
    const m = linea.trim().match(/^-\s+([^:]+):\s*(.+)$/);
    if (!m) continue;
    out.push({ code: m[1]!.trim(), title: m[2]!.trim() });
  }
  return out;
};

/** Líneas de seguimiento ya anonimizadas, sin fecha ISO ni tipo interno. */
export const hechosDeSeguimientos = (seguimientos: string): string[] => {
  const out: string[] = [];
  for (const linea of seguimientos.split("\n")) {
    let t = linea.trim();
    if (!t) continue;
    t = t.replace(/^\d{4}-\d{2}-\d{2}\s*·\s*[a-záéíóúñ_]+\s*:\s*/i, "");
    t = t.replace(/\s+/g, " ").trim();
    if (t) out.push(t);
  }
  return out;
};

/** Quita puntos finales repetidos (evita «Ltda..» al cerrar la frase). */
const sinPuntoFinal = (frase: string): string =>
  String(frase ?? "")
    .trim()
    .replace(/\.+$/, "");

const conMayuscula = (frase: string): string => {
  const t = sinPuntoFinal(frase);
  if (!t) return t;
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const minPrimera = (frase: string): string => {
  const t = sinPuntoFinal(frase);
  if (!t) return t;
  return t.charAt(0).toLowerCase() + t.slice(1);
};

/** Cierra con un solo punto. */
const cerrar = (frase: string): string => {
  const t = sinPuntoFinal(frase);
  return t ? `${t}.` : "";
};

/**
 * Hecho de un tercero (otra persona marcada, tutora, visita externa).
 * No debe presentarse como actividad realizada por [persona].
 */
export const esHechoDeTercero = (hecho: string): boolean => {
  const t = hecho.trim();
  if (/\[persona:\d+\]/i.test(t)) return true;
  // Cualquier visita de un tercero (tutora, María González, …), no sólo «la tutora».
  if (/^visita de\b/i.test(t)) return true;
  if (/^la tutora\b/i.test(t)) return true;
  // Empieza con un nombre propio distinto del marcador de la estudiante.
  if (/^[A-ZÁÉÍÓÚÑ][\p{L}'-]+(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}'-]+){0,3}\s+(?:de|del)\s+/u.test(t)) {
    return true;
  }
  return false;
};

/** Une hechos con «y» / comas, en minúscula tras el primero. */
const unirHechos = (hechos: string[]): string => {
  const limpios = hechos.map((h) => sinPuntoFinal(h)).filter(Boolean);
  if (!limpios.length) return "";
  if (limpios.length === 1) return limpios[0]!;
  if (limpios.length === 2) {
    return `${limpios[0]!}, y ${minPrimera(limpios[1]!)}`;
  }
  const ultimo = limpios[limpios.length - 1]!;
  const previos = limpios.slice(0, -1).map((h, i) => (i === 0 ? h : minPrimera(h)));
  return `${previos.join("; ")}; y ${minPrimera(ultimo)}`;
};

/**
 * Reparte hechos en tres cestas exclusivas (actividades / aprendizajes /
 * evaluación). Los de terceros no van a Actividades.
 */
export const repartirHechos = (
  hechos: string[],
): { actividades: string[]; aprendizajes: string[]; evaluacion: string[] } => {
  const propios = hechos.filter((h) => !esHechoDeTercero(h));
  const terceros = hechos.filter((h) => esHechoDeTercero(h));

  if (!hechos.length) {
    return { actividades: [], aprendizajes: [], evaluacion: [] };
  }

  if (propios.length === 1 && terceros.length === 0) {
    return { actividades: [propios[0]!], aprendizajes: [], evaluacion: [] };
  }

  if (propios.length === 1 && terceros.length > 0) {
    // El primero de terceros va a aprendizajes (p. ej. visita de María);
    // el resto, a evaluación. Ninguno se omite.
    return {
      actividades: [propios[0]!],
      aprendizajes: terceros.slice(0, 1),
      evaluacion: terceros.slice(1),
    };
  }

  if (propios.length === 0) {
    return {
      actividades: [],
      aprendizajes: terceros.slice(0, Math.max(1, Math.ceil(terceros.length / 2))),
      evaluacion: terceros.slice(Math.max(1, Math.ceil(terceros.length / 2))),
    };
  }

  const aEnd = Math.max(1, Math.ceil(propios.length / 3));
  const apEnd = Math.max(
    aEnd + (propios.length > aEnd ? 1 : 0),
    Math.ceil((2 * propios.length) / 3),
  );
  const act = propios.slice(0, aEnd);
  const aprPropios = propios.slice(aEnd, apEnd);
  const evaPropios = propios.slice(apEnd);
  /*
   * Ningún tercero se omite: el primero va siempre a Aprendizajes (visita de
   * María / [persona:2]), el resto a Evaluación. Antes, si ya había propios en
   * Aprendizajes, los terceros caían sólo a Evaluación y a veces la prosa no
   * nombraba el marcador —la visita desaparecía del borrador.
   */
  const aprFinal = [...aprPropios, ...terceros.slice(0, 1)];
  const tercerosEval = terceros.slice(1);
  return {
    actividades: act,
    aprendizajes: aprFinal.length ? aprFinal : terceros.slice(0, 1),
    evaluacion: [...tercerosEval, ...evaPropios],
  };
};

/** ¿El texto ya empieza con un verbo conjugado o con [persona] como sujeto? */
const empiezaConVerboOSujeto = (hecho: string): boolean =>
  /^\[persona\]\b/i.test(hecho) ||
  /^(completó|completó|presentó|presento|avanzó|avanzo|registró|registro|entregó|entrego|propuso|propuso|realizó|realizo|comenzó|comenzo|inició|inicio|participó|participo)\b/i.test(
    hecho,
  );

/**
 * Convierte un hecho propio en predicado verbal: «inducción… completada» →
 * «completó la inducción…»; no deja «[persona] inducción…».
 */
export const predicadoDeActividad = (hecho: string): string => {
  let t = sinPuntoFinal(hecho)
    .replace(/^\[persona\]\s*/i, "")
    .trim();
  if (!t) return "avanzó las tareas del plan acordado";

  // «Inducción en bodega completada; comienza a registrar…»
  const participio = t.match(
    /^(.+?)\s+(completad[oa]s?|realizad[oa]s?|finalizad[oa]s?)\s*(?:;|,|$)\s*(.*)$/i,
  );
  if (participio) {
    const nucleo = minPrimera(participio[1]!);
    const resto = (participio[3] ?? "").trim();
    const cola = resto
      ? `; ${resto.replace(/\bcomienza a\b/gi, "comenzó a").replace(/\bcomienza\b/gi, "comenzó")}`
      : "";
    return `completó ${nucleo}${cola}`;
  }

  if (empiezaConVerboOSujeto(t) || /^\[persona\]/i.test(hecho)) {
    return minPrimera(t);
  }

  // Sintagma nominal u observación sin verbo de sujeto: anteponer «realizó».
  return `realizó lo siguiente: ${minPrimera(t)}`;
};

const INFINITIVO_DE: Record<string, string> = {
  avanzó: "avanzar",
  avanzo: "avanzar",
  revisó: "revisar",
  reviso: "revisar",
  completó: "completar",
  completo: "completar",
  presentó: "presentar",
  presento: "presentar",
  registró: "registrar",
  registro: "registrar",
  propuso: "proponer",
  entregó: "entregar",
  entrego: "entregar",
  entrega: "entregar",
  propone: "proponer",
};

/** Convierte el primer verbo conjugado conocido en «al + infinitivo». */
const alInfinitivo = (resto: string): string | null => {
  const m = resto
    .trim()
    .match(
      /^(avanzó|avanzo|revisó|reviso|completó|completo|presentó|presento|registró|registro|propuso|entregó|entrego|entrega|propone)\b\s*(.*)$/i,
    );
  if (!m) return null;
  const inf = INFINITIVO_DE[m[1]!.toLowerCase()];
  if (!inf) return null;
  const cola = (m[2] ?? "").trim();
  return cola ? `al ${inf} ${cola}` : `al ${inf}`;
};

/**
 * Sustancia de aprendizaje. Conserva marcadores de terceros ([persona:N])
 * y de organizaciones; no deja «aprendió a de Universidad…» ni «aprendió a
 * la universidad revisó…».
 */
export const sustanciaAprendizaje = (hecho: string): { texto: string; plantilla: "a" | "de" | "con" } => {
  let t = sinPuntoFinal(hecho);

  // Visita de tutora / de [persona:N] / de Nombre: conservar quién observa.
  const trasVisita = t.match(
    /^visita de\s+([^:]+):\s*(?:la estudiante\s+)?(.+)$/i,
  );
  if (trasVisita) {
    const quien = trasVisita[1]!.trim();
    const que = trasVisita[2]!.trim();
    if (/\bse recomienda\b|\bbuen desempeño\b|\breforzar\b/i.test(que)) {
      return { texto: minPrimera(que), plantilla: "con" };
    }
    // Mantener el marcador/nombre para rematerializar (María González).
    return { texto: `${quien} ${que}`.replace(/\s+/g, " ").trim(), plantilla: "de" };
  }

  // Conservar [persona:N] y [organización…] —son de terceros o del contexto.
  t = t
    .replace(/^\[persona\]\s*/i, "")
    .replace(/^la estudiante\s+/i, "")
    .trim();

  // «de [organización:…]» / «de Universidad…» al inicio tras quitar el sujeto.
  t = t
    .replace(/^(?:de|del|en|con)\s+(\[organización(?::[^\]]+)?\])/i, "$1")
    .replace(/^(?:de|del)\s+(?=[A-ZÁÉÍÓÚÑ])/u, "")
    .trim();

  // Si sigue un tercero ([persona:N] …), el aprendizaje es DE esa observación.
  if (/^\[persona:\d+\]/i.test(t)) {
    return { texto: minPrimera(t), plantilla: "de" };
  }

  // Recomendaciones / juicios no son «aprendió a …».
  if (/\bse recomienda\b|\bbuen desempeño\b|\breforzar\b/i.test(t)) {
    return { texto: minPrimera(t), plantilla: "con" };
  }

  // Infinitivos a partir de verbos conjugados frecuentes.
  let inf = t
    .replace(/\bentrega\b/gi, "entregar")
    .replace(/\bpropone\b/gi, "proponer")
    .replace(/\bavanzó\b/gi, "avanzar")
    .replace(/\bpresentó\b/gi, "presentar")
    .replace(/\bcompletó\b/gi, "completar")
    .replace(/\brevisó\b/gi, "revisar")
    .replace(/\bregistra(?:r)?\b/gi, "registrar")
    .replace(/\bcomienza a\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  // «aprendió a la universidad revisó» — si quedó un sujeto institucional + verbo.
  if (/^(la\s+)?(universidad|empresa|organización)\b/i.test(inf) || /^(la\s+)?(universidad|empresa|organización)\b/i.test(t)) {
    return { texto: minPrimera(t), plantilla: "de" };
  }

  if (!inf) {
    return { texto: "aplicar lo acordado en el plan de trabajo", plantilla: "a" };
  }

  // Si no parece un infinitivo/acción, usar «aprendió de».
  if (!/^(entregar|proponer|avanzar|presentar|completar|registrar|revisar|aplicar|inducci)/i.test(inf)) {
    if (/^(inducción|registro|informe|muestreo|plan)\b/i.test(inf)) {
      return { texto: minPrimera(inf), plantilla: "a" };
    }
    return { texto: minPrimera(inf), plantilla: "de" };
  }

  return { texto: minPrimera(inf), plantilla: "a" };
};

const prosaActividades = (cesta: string[]): string => {
  if (!cesta.length) {
    return cerrar(
      "[persona] avanzó las tareas propias del plan acordado con [organización]",
    );
  }
  if (cesta.length === 1) {
    const h = cesta[0]!;
    if (/^\[persona\]\b/i.test(h) && !/\[persona:\d+\]/i.test(h)) {
      return cerrar(`Durante el período en [organización], ${minPrimera(h)}`);
    }
    return cerrar(
      `Durante el período en [organización], [persona] ${predicadoDeActividad(h)}`,
    );
  }
  const predicados = cesta.map(predicadoDeActividad);
  return cerrar(
    `Durante el período en [organización], [persona] ${minPrimera(unirHechos(predicados))}`,
  );
};

const fraseAprendizaje = (parte: ReturnType<typeof sustanciaAprendizaje>): string => {
  if (parte.plantilla === "a") {
    // «aprendió a inducción…» → «aprendió en la inducción…» / «a completar…»
    if (/^(inducción|registro|informe|muestreo|plan)\b/i.test(parte.texto)) {
      return `[persona] aprendió durante ${parte.texto} en el contexto de [organización]`;
    }
    return `[persona] aprendió a ${parte.texto} en el contexto de [organización]`;
  }
  if (parte.plantilla === "con") {
    return `[persona] consolidó aprendizajes a partir de lo observado: ${parte.texto}, en el contexto de [organización]`;
  }
  // «de»: no concatenar una oración cruda («aprendió a partir de la universidad revisó…»).
  const t = parte.texto;
  const sujetoTer =
    t.match(
      /^(\[persona:\d+\](?:\s+de\s+\[organización(?::[^\]]+\])?)?)\s+(.+)$/i,
    ) ??
    t.match(
      /^((?:la\s+)?tutora(?:\s+académica)?|(?:la\s+)?universidad|(?:la\s+)?empresa)\s+(.+)$/i,
    );
  if (sujetoTer) {
    const sujeto = sujetoTer[1]!;
    const resto = sujetoTer[2]!.trim();
    const al = alInfinitivo(resto);
    if (al) {
      return `[persona] aprendió a partir de lo observado por ${sujeto} ${al}, en el contexto de [organización]`;
    }
    return `[persona] aprendió a partir de lo observado por ${sujeto}: ${minPrimera(resto)}, en el contexto de [organización]`;
  }
  if (/^visita de\b/i.test(t)) {
    return `[persona] aprendió a partir de la ${minPrimera(t)}, en el contexto de [organización]`;
  }
  if (/\b(revisó|avanzó|completó|presentó|registró|propuso|entregó)\b/i.test(t)) {
    return `[persona] aprendió a partir de lo observado (${minPrimera(t)}), en el contexto de [organización]`;
  }
  return `[persona] aprendió a partir de ${t}, en el contexto de [organización]`;
};

const prosaAprendizajes = (cesta: string[]): string => {
  if (!cesta.length) {
    return cerrar(
      "[persona] consolidó criterios de trabajo aplicables en [organización]",
    );
  }
  const partes = cesta.map(sustanciaAprendizaje).filter((p) => p.texto);
  if (!partes.length) {
    return cerrar(
      "[persona] consolidó criterios de trabajo aplicables en [organización]",
    );
  }
  if (partes.length === 1) {
    return cerrar(fraseAprendizaje(partes[0]!));
  }
  const primera = fraseAprendizaje(partes[0]!);
  const resto = partes
    .slice(1)
    .map((p) => {
      if (p.plantilla === "a") return `también a ${p.texto}`;
      if (p.plantilla === "con") return `también a partir de lo observado: ${p.texto}`;
      const sujetoTer = p.texto.match(
        /^(\[persona:\d+\](?:\s+de\s+\[organización(?::[^\]]+\])?)?)\s+(.+)$/i,
      );
      if (sujetoTer) {
        const al = alInfinitivo(sujetoTer[2]!.trim());
        if (al) {
          return `también a partir de lo observado por ${sujetoTer[1]!} ${al}`;
        }
        return `también a partir de lo observado por ${sujetoTer[1]!}: ${minPrimera(sujetoTer[2]!)}`;
      }
      return `también a partir de lo observado (${p.texto})`;
    })
    .join("; ");
  return cerrar(`${sinPuntoFinal(primera)}; ${resto}`);
};

const prosaEvaluacion = (
  cesta: string[],
  totalHechos: number,
): string => {
  if (!totalHechos) {
    return cerrar(
      "El desempeño de [persona] en [organización] quedó registrado según el plan del período",
    );
  }

  // Sólo hechos PROPIOS alimentan señales atribuidas a la estudiante.
  // Sin juicios inventados («responsabilidad», «apertura al feedback», «constancia»).
  const propios = cesta.filter((h) => !esHechoDeTercero(h));
  const terceros = cesta.filter((h) => esHechoDeTercero(h));
  const unidosPropios = propios.join(" ").toLowerCase();
  const señales: string[] = [];
  if (/puntual/i.test(unidosPropios)) señales.push("puntualidad en las entregas");
  if (/mejoras?/i.test(unidosPropios)) señales.push("propuestas de mejora");
  if (/avanz/i.test(unidosPropios)) señales.push("avance del plan de trabajo");
  // «informe» en un hecho propio (la estudiante presentó/entregó).
  if (/\b(presentó|entregó|entrega|elabor)\b.*\binforme|\binforme\b.*\b(present|entreg)/i.test(unidosPropios)) {
    señales.push("elaboración de informes");
  }
  if (/inducci[oó]n|muestra|laboratorio|calibre|bodega|stock|inventario/i.test(unidosPropios)) {
    señales.push("aplicación práctica en terreno");
  }

  const base =
    totalHechos === 1
      ? "Con el seguimiento del período"
      : `Con los ${totalHechos} seguimientos del período`;

  const refsTerceros = terceros
    .map((h) => sustanciaAprendizaje(h).texto)
    .filter(Boolean);

  if (señales.length && refsTerceros.length) {
    return cerrar(
      `${base}, el desempeño de [persona] en [organización] muestra ${unirHechos(señales)}; lo respaldan las observaciones de otros actores (${unirHechos(refsTerceros)})`,
    );
  }

  if (señales.length) {
    return cerrar(
      `${base}, el desempeño de [persona] en [organización] muestra ${unirHechos(señales)}`,
    );
  }

  if (refsTerceros.length) {
    return cerrar(
      `${base}, el desempeño de [persona] en [organización] quedó documentado con las observaciones de otros actores (${unirHechos(refsTerceros)})`,
    );
  }

  if (propios.length) {
    const ref = predicadoDeActividad(propios[0]!);
    return cerrar(
      `${base}, el desempeño de [persona] en [organización] quedó documentado al ${ref}`,
    );
  }

  return cerrar(
    `${base}, el desempeño de [persona] en [organización] quedó documentado según el plan del período`,
  );
};

const prosaAsistencia = (hechos: string[]): string => {
  const propios = hechos.filter((h) => !esHechoDeTercero(h));
  const ancla = propios[0] ? ` ${conMayuscula(predicadoDeActividad(propios[0]!))}` : "";
  return cerrar(
    `Se consignaron las horas de asistencia del período.${ancla ? ` ${minPrimera(ancla)}` : ""} Continuidad de [persona] en [organización]`,
  );
};

const prosaResumen = (hechos: string[]): string => {
  if (!hechos.length) {
    return cerrar("[persona] avanzó el plan acordado con [organización]");
  }
  const propios = hechos.filter((h) => !esHechoDeTercero(h));
  const foco = propios.length ? propios.map(predicadoDeActividad) : hechos.slice(0, 1);
  return cerrar(
    `Resumen del período de [persona] en [organización]: ${unirHechos(foco)}`,
  );
};

const prosaGenerica = (hechos: string[], indice: number): string => {
  if (!hechos.length) {
    return cerrar("[persona] avanzó el plan acordado con [organización]");
  }
  const primario = hechos[indice % hechos.length]!;
  return cerrar(conMayuscula(primario));
};

const prosa = (
  _titulo: string,
  code: string,
  hechos: string[],
  reparto: ReturnType<typeof repartirHechos>,
): string => {
  const clave = `${code}`;
  if (/asist/i.test(clave) || /asist/i.test(_titulo)) {
    return prosaAsistencia(hechos);
  }
  if (/activ/i.test(clave) || /activ/i.test(_titulo)) {
    return prosaActividades(reparto.actividades);
  }
  if (/aprend/i.test(clave) || /aprend/i.test(_titulo)) {
    return prosaAprendizajes(reparto.aprendizajes);
  }
  if (/evalu|desempeñ/i.test(clave) || /evalu|desempeñ/i.test(_titulo)) {
    return prosaEvaluacion(reparto.evaluacion, hechos.length);
  }
  if (/resumen/i.test(clave) || /resumen/i.test(_titulo)) {
    return prosaResumen(hechos);
  }
  return prosaGenerica(hechos, 0);
};

/**
 * Si `description` es el prompt de informe, devuelve una sugerencia por sección.
 * Si no, `null` y el mock sigue el camino de necesidad (deriveFromDocument).
 */
export const sugerenciasBorradorInformeDesdePrompt = (
  description: string,
): StructureSuggestion[] | null => {
  const texto = String(description ?? "");
  if (!/Secciones pedidas:/i.test(texto)) return null;

  const partes = texto.split(/\n\nSeguimientos \(sin nombres\):\n/i);
  const bloqueSecciones = (partes[0] ?? "").replace(/^Secciones pedidas:\n?/i, "");
  const seguimientos = (partes[1] ?? "").trim();
  const secciones = parsearSecciones(bloqueSecciones);
  if (!secciones.length) return null;

  const hechos = hechosDeSeguimientos(seguimientos);
  const reparto = repartirHechos(hechos);
  return secciones.map((s, i) => ({
    suggestionId: `sug-informe-${i + 1}`,
    kind: s.title,
    text: prosa(s.title, s.code, hechos, reparto),
    field: null,
    destino: null,
  }));
};
