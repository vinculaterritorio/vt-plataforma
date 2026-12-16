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
const hechosDeSeguimientos = (seguimientos: string): string[] => {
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

const conMayuscula = (frase: string): string => {
  const t = frase.trim();
  if (!t) return t;
  const cuerpo = /\.$/.test(t) ? t : `${t}.`;
  return cuerpo.charAt(0).toUpperCase() + cuerpo.slice(1);
};

/**
 * Prosa distinta por sección: parte de los seguimientos reales y cambia el
 * ángulo según el título/código y el índice (nunca reutiliza el mismo párrafo).
 */
const prosa = (
  titulo: string,
  code: string,
  hechos: string[],
  indice: number,
): string => {
  const hecho = hechos.length
    ? conMayuscula(hechos[indice % hechos.length]!)
    : "El avance de la práctica queda por precisar con el equipo.";
  const otro =
    hechos.length > 1
      ? conMayuscula(hechos[(indice + 1) % hechos.length]!)
      : hecho;
  const rotulo = titulo.trim() || code;

  if (/asist/i.test(code) || /asist/i.test(titulo)) {
    return (
      `Se registraron las horas de asistencia del período. ` +
      `En coherencia con el seguimiento («${hecho.replace(/\.$/, "")}»), ` +
      `[persona] mantuvo continuidad en el centro de [organización].`
    );
  }
  if (/activ/i.test(code) || /activ/i.test(titulo)) {
    return (
      `En ${rotulo}, [persona] concretó lo observado en los seguimientos. ` +
      `${hecho} Eso se realizó en el centro de [organización].`
    );
  }
  if (/aprend/i.test(code) || /aprend/i.test(titulo)) {
    return (
      `Respecto a ${rotulo}, lo aprendido se apoya en los hechos registrados. ` +
      `${otro} [persona] consolidó ese aprendizaje con [organización].`
    );
  }
  if (/evalu|desempeñ/i.test(code) || /evalu|desempeñ/i.test(titulo)) {
    return (
      `En ${rotulo} se valora el avance del período. ` +
      `${hecho} El desempeño de [persona] frente a [organización] queda sujeto a revisión humana.`
    );
  }
  if (/resumen/i.test(code) || /resumen/i.test(titulo)) {
    return (
      `Resumen del período: ${hecho} ` +
      `[persona] avanzó el plan acordado con [organización].`
    );
  }
  // Resto: ángulo por índice para no repetir entre secciones genéricas.
  const enfoques = [
    `Sobre ${rotulo}: ${hecho} [persona] lo abordó con [organización].`,
    `Para ${rotulo}, el seguimiento indica: ${otro} Queda registrado el vínculo de [persona] con [organización].`,
    `${rotulo}. ${hecho} [persona] sostuvo esas tareas en [organización].`,
  ];
  return enfoques[indice % enfoques.length]!;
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
