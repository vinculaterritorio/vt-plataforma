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
  if (/^visita de la tutora/i.test(t)) return true;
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

  // Un solo hecho propio: Actividades lo narra; Aprendizajes y Evaluación
  // reformulan sin volver a citar el mismo texto (cestas vacías → prosa propia).
  if (propios.length === 1 && terceros.length === 0) {
    return { actividades: [propios[0]!], aprendizajes: [], evaluacion: [] };
  }

  if (propios.length === 1 && terceros.length > 0) {
    return {
      actividades: [propios[0]!],
      aprendizajes: terceros.slice(0, 1),
      evaluacion: terceros.slice(1),
    };
  }

  if (propios.length === 0) {
    // Sólo terceros: no inventar actividad de la estudiante con ellos.
    return {
      actividades: [],
      aprendizajes: terceros.slice(0, Math.max(1, Math.ceil(terceros.length / 2))),
      evaluacion: terceros.slice(Math.max(1, Math.ceil(terceros.length / 2))),
    };
  }

  // ≥2 propios: tres cestas exclusivas (sin solape).
  const aEnd = Math.max(1, Math.ceil(propios.length / 3));
  const apEnd = Math.max(
    aEnd + (propios.length > aEnd ? 1 : 0),
    Math.ceil((2 * propios.length) / 3),
  );
  const act = propios.slice(0, aEnd);
  const apr = propios.slice(aEnd, apEnd);
  const evaPropios = propios.slice(apEnd);
  // Si no hay propios para aprendizajes, se toma un tercero — y no se reutiliza en evaluación.
  const aprFinal = apr.length ? apr : terceros.slice(0, 1);
  const tercerosEval = apr.length ? terceros : terceros.slice(1);
  return {
    actividades: act,
    aprendizajes: aprFinal,
    evaluacion: [...tercerosEval, ...evaPropios],
  };
};

/** Extrae sustancia de aprendizaje sin eco literal del seguimiento. */
const sustanciaAprendizaje = (hecho: string): string => {
  let t = sinPuntoFinal(hecho);
  // «visita de la tutora académica: la estudiante entrega X» → «entregar X»
  const trasTutora = t.match(
    /visita de la tutora[^:]*:\s*(?:la estudiante\s+)?(.+)$/i,
  );
  if (trasTutora?.[1]) {
    t = trasTutora[1]!;
  }
  t = t
    .replace(/^\[persona(?::\d+)?\]\s*/i, "")
    .replace(/\s+de\s+\[organización(?::[^\]]+)?\]/gi, "")
    .replace(/\s+en\s+\[organización(?::[^\]]+)?\]/gi, "")
    .replace(/\s+con\s+\[organización(?::[^\]]+)?\]/gi, "")
    .replace(/^la estudiante\s+/i, "")
    .trim();

  // Infinitivos a partir de verbos conjugados frecuentes.
  t = t
    .replace(/\bentrega\b/gi, "entregar")
    .replace(/\bpropone\b/gi, "proponer")
    .replace(/\bavanzó\b/gi, "avanzar")
    .replace(/\bpresentó\b/gi, "presentar")
    .replace(/\bcompletó\b/gi, "completar")
    .replace(/\bregistra(?:r)?\b/gi, "registrar")
    .replace(/\bcomienza a\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!t) return "aplicar lo acordado en el plan de trabajo";
  return minPrimera(t);
};

/**
 * Actividades: sólo lo que hizo la estudiante. Nunca introduce un hecho de
 * tercero con «[persona] realizó lo siguiente: …».
 */
const prosaActividades = (cesta: string[]): string => {
  if (!cesta.length) {
    return cerrar(
      "[persona] avanzó las tareas propias del plan acordado con [organización]",
    );
  }
  if (cesta.length === 1) {
    const h = cesta[0]!;
    // Si el hecho ya habla de [persona], no anteponer «realizó lo siguiente».
    if (/\[persona\]/i.test(h) && !/\[persona:\d+\]/i.test(h)) {
      return cerrar(`Durante el período en [organización], ${minPrimera(h)}`);
    }
    return cerrar(
      `Durante el período en [organización], [persona] ${minPrimera(h)}`,
    );
  }
  return cerrar(
    `Durante el período en [organización], [persona] ${minPrimera(unirHechos(cesta))}`,
  );
};

/**
 * Aprendizajes: dice qué se aprendió, reformulado; no copia el seguimiento
 * tras dos puntos.
 */
const prosaAprendizajes = (cesta: string[]): string => {
  if (!cesta.length) {
    return cerrar(
      "[persona] consolidó criterios de trabajo aplicables en [organización]",
    );
  }
  const partes = cesta.map(sustanciaAprendizaje).filter(Boolean);
  if (partes.length === 1) {
    return cerrar(
      `[persona] aprendió a ${partes[0]!} en el contexto de [organización]`,
    );
  }
  return cerrar(
    `[persona] aprendió a ${partes[0]!}, y también a ${partes.slice(1).map(minPrimera).join("; ")}, en el contexto de [organización]`,
  );
};

/**
 * Evaluación: juicio anclado a evidencia de la cesta (y recuento total),
 * sin adjetivos inventados («cumplidor y sostenido») ni volcar todos los
 * seguimientos.
 */
const prosaEvaluacion = (
  cesta: string[],
  totalHechos: number,
): string => {
  if (!totalHechos) {
    return cerrar(
      "El desempeño de [persona] en [organización] quedó registrado según el plan del período",
    );
  }

  // Señales evaluativas presentes en la cesta (no inventadas).
  const unidos = cesta.join(" ").toLowerCase();
  const señales: string[] = [];
  if (/puntual/i.test(unidos)) señales.push("puntualidad en las entregas");
  if (/mejoras?/i.test(unidos)) señales.push("propuestas de mejora");
  if (/avanz/i.test(unidos)) señales.push("avance del plan de trabajo");
  if (/informe/i.test(unidos)) señales.push("elaboración de informes");
  if (/inducci[oó]n|muestra|laboratorio|calibre/i.test(unidos)) {
    señales.push("aplicación práctica en terreno");
  }

  const base =
    totalHechos === 1
      ? "Con el seguimiento del período"
      : `Con los ${totalHechos} seguimientos del período`;

  if (señales.length) {
    return cerrar(
      `${base}, el desempeño de [persona] en [organización] muestra ${unirHechos(señales)}`,
    );
  }

  if (cesta.length) {
    // Evidencia externa (p. ej. tutora / tercero) sin atribuirla como acto propio.
    const ref = sustanciaAprendizaje(cesta[0]!);
    return cerrar(
      `${base}, el desempeño de [persona] en [organización] se contrastó con ${ref}`,
    );
  }

  return cerrar(
    `${base}, el desempeño de [persona] en [organización] quedó documentado sin observaciones adicionales en esta sección`,
  );
};

const prosaAsistencia = (hechos: string[]): string => {
  const propios = hechos.filter((h) => !esHechoDeTercero(h));
  const ancla = propios[0] ? ` ${conMayuscula(propios[0]!)}` : "";
  return cerrar(
    `Se consignaron las horas de asistencia del período.${ancla ? ` ${minPrimera(ancla)}` : ""} Continuidad de [persona] en [organización]`,
  );
};

const prosaResumen = (hechos: string[]): string => {
  if (!hechos.length) {
    return cerrar("[persona] avanzó el plan acordado con [organización]");
  }
  const propios = hechos.filter((h) => !esHechoDeTercero(h));
  const foco = propios.length ? propios : hechos.slice(0, 1);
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

/**
 * Prosa natural por sección según su propósito. Distinta entre secciones;
 * fiel a los seguimientos; sin rótulos ni frases de relleno.
 */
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
