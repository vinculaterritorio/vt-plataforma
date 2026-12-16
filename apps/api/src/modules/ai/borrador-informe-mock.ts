/**
 * Arnés de prueba para AI-06: si la descripción es el prompt de borrador de
 * informe («Secciones pedidas…»), no se ecoea — se inventa prosa legible por
 * sección. Sin corchetes, sin fechas ISO, sin instrucciones al redactor.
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

/**
 * Convierte líneas de seguimiento del prompt (ya anonimizadas hacia el modelo)
 * en frases naturales sin corchetes ni fechas ISO ni tipos internos.
 */
const hechosNaturales = (seguimientos: string): string[] => {
  const out: string[] = [];
  for (const linea of seguimientos.split("\n")) {
    let t = linea.trim();
    if (!t) continue;
    // Quita «AAAA-MM-DD · kind: » del frente.
    t = t.replace(/^\d{4}-\d{2}-\d{2}\s*·\s*[a-záéíóúñ_]+\s*:\s*/i, "");
    t = t
      .replace(/\[persona\]/gi, "la persona en práctica")
      .replace(/\[organización\]/gi, "la organización")
      .replace(/\s+/g, " ")
      .trim();
    // Evita «la la persona» si el original ya traía artículo.
    t = t.replace(/\b(de|con|a)\s+la la /gi, "$1 la ");
    if (t) out.push(t);
  }
  return out;
};

const prosa = (titulo: string, seguimientos: string, code: string): string => {
  const hechos = hechosNaturales(seguimientos);
  const cuerpo =
    hechos.length > 0
      ? hechos.map((h) => (/\.$/.test(h) ? h : `${h}.`)).join(" ")
      : "El avance de la práctica queda por precisar con el equipo.";

  if (/asist/i.test(code) || /asist/i.test(titulo)) {
    return (
      `La persona en práctica mantuvo actividad regular en el período. ${cuerpo} ` +
      `La asistencia refleja esa continuidad en el centro de práctica.`
    );
  }
  const inicio = cuerpo.charAt(0).toLowerCase() + cuerpo.slice(1);
  return (
    `En el período observado, ${inicio} ` +
    `Quedan registrados los avances del plan y el vínculo con la organización de acogida.`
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

  return secciones.map((s, i) => ({
    suggestionId: `sug-informe-${i + 1}`,
    kind: s.title,
    text: prosa(s.title, seguimientos, s.code),
    field: null,
    destino: null,
  }));
};
