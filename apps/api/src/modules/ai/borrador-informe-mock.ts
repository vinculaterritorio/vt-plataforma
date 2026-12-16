/**
 * Arnés de prueba para AI-06: si la descripción es el prompt de borrador de
 * informe («Secciones pedidas…»), no se ecoea — se inventa prosa legible por
 * sección a partir de los seguimientos. El adaptador mock lo usa en VS-01.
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

const prosa = (titulo: string, seguimientos: string, code: string): string => {
  const lineas = seguimientos
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const hechos = lineas.length
    ? lineas.join(" ")
    : "todavía no hay hechos concretos en los seguimientos";
  if (/asist/i.test(code) || /asist/i.test(titulo)) {
    return (
      `Durante el período de la práctica, según los seguimientos (sin datos personales), ` +
      `${hechos}. ` +
      `Indica aquí las horas efectivas, las ausencias justificadas y cualquier ajuste ` +
      `de calendario. La asistencia no asigna nota ni firma.`
    );
  }
  return (
    `Síntesis de «${titulo}»: con base en los seguimientos registrados ` +
    `(sin datos personales), se observa lo siguiente. ${hechos}. ` +
    `Completa el matiz, los logros y los pendientes antes de firmar. ` +
    `La asistencia no asigna nota ni firma.`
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
