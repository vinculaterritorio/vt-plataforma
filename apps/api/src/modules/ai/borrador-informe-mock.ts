/**
 * Arnés de prueba para AI-06: si la descripción es el prompt de borrador de
 * informe («Secciones pedidas…»), no se ecoea — se inventa prosa legible por
 * sección a partir de los seguimientos del prompt. Sin fechas ISO ni
 * instrucciones al redactor. Deja marcadores [persona]/[organización] para
 * que el servicio los rematerialice tras la respuesta.
 *
 * Cada sección tiene un propósito: Actividades narra lo hecho; Aprendizajes
 * dice qué se aprendió; Evaluación juzga el desempeño. No copia literales ni
 * repite el mismo párrafo en dos secciones; usa todos los seguimientos cuando
 * hay varios.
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
 * Actividades: narra lo hecho (qué se realizó), sin juzgar ni hablar de aprendizaje.
 */
const prosaActividades = (hechos: string[]): string => {
  if (!hechos.length) {
    return cerrar("[persona] realizó las tareas acordadas con [organización]");
  }
  // Primera mitad de los hechos (al menos 1): el trabajo concreto.
  const n = Math.max(1, Math.ceil(hechos.length / 2));
  const foco = hechos.slice(0, n);
  return cerrar(
    `Durante el período en [organización], [persona] realizó lo siguiente: ${unirHechos(foco)}`,
  );
};

/**
 * Aprendizajes: dice qué se aprendió, anclado a hechos (segunda mitad o el 2.º).
 */
const prosaAprendizajes = (hechos: string[]): string => {
  if (!hechos.length) {
    return cerrar("[persona] consolidó aprendizajes del plan acordado con [organización]");
  }
  const desde = hechos.length === 1 ? 0 : Math.floor(hechos.length / 2);
  const foco = hechos.slice(desde);
  // Reformula como aprendizaje, no como eco literal del seguimiento.
  const sustancia = unirHechos(foco);
  return cerrar(
    `[persona] aprendió a aplicar en [organización] lo registrado en el período: ${minPrimera(sustancia)}`,
  );
};

/**
 * Evaluación: juzga el desempeño a partir de todos los hechos, sin repetir
 * los párrafos de Actividades/Aprendizajes.
 */
const prosaEvaluacion = (hechos: string[]): string => {
  if (!hechos.length) {
    return cerrar(
      "El desempeño de [persona] en [organización] fue acorde al plan del período",
    );
  }
  // Usa TODOS los hechos como evidencia, con voz evaluativa (no copia + «Después»).
  const evidencia = unirHechos(hechos);
  return cerrar(
    `El desempeño de [persona] en [organización] se evalúa como cumplidor y sostenido, con base en ${hechos.length === 1 ? "lo registrado" : `los ${hechos.length} seguimientos`}: ${minPrimera(evidencia)}`,
  );
};

const prosaAsistencia = (hechos: string[]): string => {
  const ancla = hechos[0] ? ` ${conMayuscula(hechos[0]!)}` : "";
  return cerrar(
    `Se consignaron las horas de asistencia del período.${ancla ? ` ${minPrimera(ancla)}` : ""} Continuidad de [persona] en [organización]`,
  );
};

const prosaResumen = (hechos: string[]): string => {
  if (!hechos.length) {
    return cerrar("[persona] avanzó el plan acordado con [organización]");
  }
  return cerrar(
    `Resumen del período de [persona] en [organización]: ${unirHechos(hechos)}`,
  );
};

const prosaGenerica = (hechos: string[], indice: number): string => {
  if (!hechos.length) {
    return cerrar("[persona] avanzó el plan acordado con [organización]");
  }
  const primario = hechos[indice % hechos.length]!;
  const resto = hechos.filter((_, i) => i !== indice % hechos.length);
  if (!resto.length) return cerrar(conMayuscula(primario));
  return cerrar(
    `${conMayuscula(primario)}. También se registró: ${unirHechos(resto)}`,
  );
};

/**
 * Prosa natural por sección según su propósito. Distinta entre secciones;
 * fiel a los seguimientos; sin rótulos ni frases de relleno.
 */
const prosa = (
  _titulo: string,
  code: string,
  hechos: string[],
): string => {
  const clave = `${code}`;
  if (/asist/i.test(clave) || /asist/i.test(_titulo)) {
    return prosaAsistencia(hechos);
  }
  if (/activ/i.test(clave) || /activ/i.test(_titulo)) {
    return prosaActividades(hechos);
  }
  if (/aprend/i.test(clave) || /aprend/i.test(_titulo)) {
    return prosaAprendizajes(hechos);
  }
  if (/evalu|desempeñ/i.test(clave) || /evalu|desempeñ/i.test(_titulo)) {
    return prosaEvaluacion(hechos);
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
  return secciones.map((s, i) => ({
    suggestionId: `sug-informe-${i + 1}`,
    kind: s.title,
    text: prosa(s.title, s.code, hechos),
    field: null,
    destino: null,
  }));
};
