/**
 * La regla de los adjuntos, dicha UNA vez en la web.
 *
 * El servidor es quien decide (`documents.controller.ts`: lista blanca de tipos,
 * tope de 10 MB y análisis de los bytes). Esto no lo sustituye: lo ANTICIPA, para
 * que la persona sepa al elegir el archivo —y no después de guardar— que un Word
 * o un archivo de 30 MB no va a entrar, cuál es y qué hacer.
 *
 * Hasta el 02-10-2026 el formulario aceptaba cualquier archivo en la lista de
 * pendientes, creaba el borrador, el servidor rechazaba el adjunto y la ficha
 * decía «algún documento no se pudo adjuntar», sin nombre ni motivo.
 */

/** El mismo tope que el servidor y que el CHECK de `file_asset`. */
export const MAX_BYTES_ADJUNTO = 10 * 1024 * 1024;

/** Tipo por extensión, para cuando el navegador no lo declara. */
const TIPO_POR_EXTENSION: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};

const TIPOS_ADMITIDOS = new Set(Object.values(TIPO_POR_EXTENSION));

/** Valor del atributo `accept` del selector de archivos. */
export const TIPOS_DE_ARCHIVO = [
  ...TIPOS_ADMITIDOS,
  ...Object.keys(TIPO_POR_EXTENSION).map((ext) => `.${ext}`),
].join(',');

/** Lo que se admite, en palabras: va en la ayuda y en los avisos. */
export const FORMATOS_ADMITIDOS = 'PDF, texto (.txt), Markdown (.md), PNG o JPEG';

/** Formatos de oficina: no entran, pero todos se exportan a PDF desde su programa. */
const DE_OFICINA: Readonly<Record<string, string>> = {
  doc: 'Word',
  docx: 'Word',
  rtf: 'Word',
  odt: 'LibreOffice Writer',
  xls: 'Excel',
  xlsx: 'Excel',
  csv: 'Excel',
  ods: 'LibreOffice Calc',
  ppt: 'PowerPoint',
  pptx: 'PowerPoint',
  odp: 'LibreOffice Impress',
};

const extension = (nombre: string): string => {
  const punto = nombre.lastIndexOf('.');
  return punto < 0 ? '' : nombre.slice(punto + 1).toLowerCase();
};

/** «1,2 MB», «340 KB»: con coma decimal y sin cuatro cifras de kilobytes. */
export function pesoLegible(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

/**
 * El tipo admitido de un archivo, o `null` si no es de los admitidos.
 *
 * Manda la extensión cuando el navegador no declara tipo: Chrome en Windows
 * entrega `type: ''` para un `.md`, y el formulario lo mandaba como
 * `application/octet-stream`, que el servidor rechaza.
 */
export function tipoDeAdjunto(archivo: Pick<File, 'name' | 'type'>): string | null {
  const declarado = archivo.type.split(';')[0].trim().toLowerCase();
  if (TIPOS_ADMITIDOS.has(declarado)) return declarado;
  if (declarado && declarado !== 'application/octet-stream') return null;
  return TIPO_POR_EXTENSION[extension(archivo.name)] ?? null;
}

/**
 * `null` si el archivo puede adjuntarse; si no, el motivo, con el nombre del
 * archivo y lo que la persona puede hacer.
 */
export function revisarAdjunto(archivo: Pick<File, 'name' | 'type' | 'size'>): string | null {
  const nombre = `«${archivo.name}»`;
  if (tipoDeAdjunto(archivo) === null) {
    const programa = DE_OFICINA[extension(archivo.name)];
    if (programa) {
      return `${nombre} es un archivo de ${programa} y no se puede adjuntar así. Ábrelo en ${programa}, usa «Guardar como» o «Exportar» → PDF, y adjunta ese PDF.`;
    }
    return `${nombre} no es de un tipo admitido. Se adjuntan ${FORMATOS_ADMITIDOS}.`;
  }
  if (archivo.size === 0) {
    return `${nombre} está vacío. Revisa el archivo y vuelve a adjuntarlo.`;
  }
  if (archivo.size > MAX_BYTES_ADJUNTO) {
    return `${nombre} pesa ${pesoLegible(archivo.size)} y el máximo es 10 MB. Reduce su tamaño —por ejemplo, exportándolo a PDF con menor calidad de imagen— y vuelve a adjuntarlo.`;
  }
  return null;
}

/** El mismo archivo, con el tipo admitido puesto si el navegador no lo declaró. */
export function conTipoDeclarado(archivo: File): File {
  const tipo = tipoDeAdjunto(archivo);
  if (!tipo || archivo.type === tipo) return archivo;
  return new File([archivo], archivo.name, { type: tipo, lastModified: archivo.lastModified });
}

/** Un adjunto que no subió al registrar la necesidad: cuál y por qué. */
export interface AdjuntoFallido {
  nombre: string;
  motivo: string;
}

const clave = (needId: string) => `vt:adjuntos-fallidos:${needId}`;

/**
 * El alta crea la necesidad y navega a su ficha: lo que falló viaja por
 * `sessionStorage`, no por la URL —un nombre de archivo puede llevar datos
 * personales y la URL queda en el historial—.
 */
export function recordarAdjuntosFallidos(needId: string, fallidos: AdjuntoFallido[]): void {
  try {
    window.sessionStorage.setItem(clave(needId), JSON.stringify(fallidos));
  } catch {
    // Sin almacenamiento la ficha avisa igual, sin el detalle.
  }
}

/** Lee y BORRA lo recordado: recargar la ficha no repite el aviso. */
export function recogerAdjuntosFallidos(needId: string): AdjuntoFallido[] {
  try {
    const crudo = window.sessionStorage.getItem(clave(needId));
    window.sessionStorage.removeItem(clave(needId));
    const lista: unknown = crudo ? JSON.parse(crudo) : [];
    if (!Array.isArray(lista)) return [];
    return lista.filter(
      (x): x is AdjuntoFallido =>
        typeof x?.nombre === 'string' && typeof x?.motivo === 'string',
    );
  } catch {
    return [];
  }
}
