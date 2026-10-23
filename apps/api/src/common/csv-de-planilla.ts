/**
 * Leer una planilla como la exporta Excel en español.
 *
 * Vive fuera de los módulos de dominio para que la ingesta de organizaciones
 * y la carga del canal usen el mismo parser sin que un módulo importe el
 * interior del otro (ADR-001). El tope, el separador y las comillas son del
 * archivo, no de un dominio.
 */

/** Tope de filas de datos por envío. La cabecera no cuenta. */
export const FILAS_MAXIMAS = 400;

/**
 * Normaliza un nombre para compararlo.
 *
 * Minúsculas, espacios colapsados y sin acentos. «Universidad de Concepción»
 * y «Universidad de Concepcion» son la misma institución tecleada por dos
 * personas; sin esto la segunda carga crearía un duplicado.
 */
export function normalizarNombre(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parte una línea de CSV respetando las comillas.
 *
 * Campos simples, comillas dobles para envolver, y comillas dobladas (`""`)
 * para una comilla literal.
 */
export function partirLinea(linea: string, separador: string): string[] {
  const campos: string[] = [];
  let actual = "";
  let entreComillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (entreComillas) {
      if (c === '"') {
        if (linea[i + 1] === '"') {
          actual += '"';
          i++;
        } else {
          entreComillas = false;
        }
      } else {
        actual += c;
      }
    } else if (c === '"') {
      entreComillas = true;
    } else if (c === separador) {
      campos.push(actual);
      actual = "";
    } else {
      actual += c;
    }
  }
  campos.push(actual);
  return campos.map((c) => c.trim());
}

/**
 * Qué separador usa este archivo. Se decide con la cabecera. Gana el que
 * produzca más columnas; a igualdad, la coma.
 */
export function detectarSeparador(cabecera: string): string {
  const candidatos = [",", ";", "\t"];
  let mejor = ",";
  let mejorCuenta = -1;
  for (const s of candidatos) {
    const cuenta = partirLinea(cabecera, s).length;
    if (cuenta > mejorCuenta) {
      mejor = s;
      mejorCuenta = cuenta;
    }
  }
  return mejor;
}
