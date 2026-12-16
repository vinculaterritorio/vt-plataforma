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
 * Prosa distinta por sección. Deja marcadores [persona]/[organización] para
 * que el servicio los rematerialice con nombres del tenant (no van al proveedor
 * en claro: el prompt ya llegó anonimizado).
 */
const prosa = (_titulo: string, _seguimientos: string, code: string): string => {
  if (/asist/i.test(code) || /asist/i.test(_titulo)) {
    return (
      "Se registraron las horas de asistencia previstas para el período. " +
      "[persona] mantuvo continuidad en el centro de práctica, " +
      "con asistencia regular alineada al plan de trabajo."
    );
  }
  if (/resumen/i.test(code) || /resumen/i.test(_titulo)) {
    return (
      "[persona] avanzó el plan de trabajo acordado con [organización]. " +
      "Las tareas del período quedaron al día según los seguimientos registrados."
    );
  }
  return (
    "[persona] registró avances del plan con [organización] durante el período."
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
