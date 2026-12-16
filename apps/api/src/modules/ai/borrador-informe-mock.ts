/**
 * Arnés de prueba para AI-06: si la descripción es el prompt de borrador de
 * informe («Secciones pedidas…»), no se ecoea — se inventa prosa legible por
 * sección a partir de los seguimientos del prompt. Sin fechas ISO ni
 * instrucciones al redactor. Deja marcadores [persona]/[organización] para
 * que el servicio los rematerialice tras la respuesta.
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

/** Cierra con un solo punto. */
const cerrar = (frase: string): string => {
  const t = sinPuntoFinal(frase);
  return t ? `${t}.` : "";
};

/**
 * Hecho asignado a la sección `indice`: reparte sin que el mismo seguimiento
 * primario alimente todas las secciones cuando hay más de uno.
 */
const hechoDeSeccion = (hechos: string[], indice: number): string => {
  if (!hechos.length) {
    return "[persona] avanzó el plan acordado con [organización]";
  }
  return hechos[indice % hechos.length]!;
};

/**
 * Prosa natural por sección: ancla al seguimiento asignado, sin repetir el
 * rótulo de la sección ni frases de relleno del arnés.
 */
const prosa = (
  _titulo: string,
  code: string,
  hechos: string[],
  indice: number,
): string => {
  const clave = `${code}`;
  const primario = hechoDeSeccion(hechos, indice);
  // Si hay otro seguimiento, la sección siguiente del ciclo lo usa de apoyo
  // (no el mismo primario en todas).
  const apoyo =
    hechos.length > 1
      ? hechos[(indice + 1) % hechos.length]!
      : null;
  const foco = conMayuscula(primario);

  if (/asist/i.test(clave) || /asist/i.test(_titulo)) {
    return cerrar(
      `Se consignaron las horas de asistencia del período. ${foco}. Continuidad de [persona] en [organización]`,
    );
  }
  if (/activ/i.test(clave) || /activ/i.test(_titulo)) {
    return cerrar(`${foco}. Trabajo de [persona] en [organización]`);
  }
  if (/aprend/i.test(clave) || /aprend/i.test(_titulo)) {
    // Aprendizajes: el 2.º seguimiento si existe; si no, reformula sin pegar el
    // mismo párrafo de Actividades.
    if (hechos.length > 1) {
      return cerrar(
        `${conMayuscula(hechos[1]!)}. [persona] consolidó ese aprendizaje con [organización]`,
      );
    }
    return cerrar(
      `A partir de lo registrado, [persona] consolidó el aprendizaje con [organización]`,
    );
  }
  if (/evalu|desempeñ/i.test(clave) || /evalu|desempeñ/i.test(_titulo)) {
    // Evaluación: con ≥3 hechos usa el último; con 2, no repite el mismo
    // párrafo que Aprendizajes — valora el período sin pegar el hecho otra vez.
    if (hechos.length >= 3) {
      return cerrar(
        `${conMayuscula(hechos[hechos.length - 1]!)}. El período de [persona] en [organización] queda registrado`,
      );
    }
    return cerrar(
      `El período de [persona] en [organización] se valora según el avance y los informes parciales registrados`,
    );
  }
  if (/resumen/i.test(clave) || /resumen/i.test(_titulo)) {
    return cerrar(
      `${foco}. [persona] avanzó el plan acordado con [organización]`,
    );
  }
  const cierre =
    apoyo && sinPuntoFinal(apoyo).toLowerCase() !== sinPuntoFinal(primario).toLowerCase()
      ? ` También: ${sinPuntoFinal(apoyo).charAt(0).toLowerCase()}${sinPuntoFinal(apoyo).slice(1)}`
      : "";
  return cerrar(
    `${foco}${cierre}. [persona] con [organización]`,
  );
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
    text: prosa(s.title, s.code, hechos, i),
    field: null,
    destino: null,
  }));
};
