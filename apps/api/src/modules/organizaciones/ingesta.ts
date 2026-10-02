/**
 * Ingesta masiva de organizaciones — leer un listado y decir qué pasaría.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Es el último hueco estructural para que esto se use a nivel nacional. Medido el
 * 19-09-2026: hay UNA sola ruta que crea organizaciones —`POST /admin/organizations`,
 * de una en una, escribiendo el nombre a mano— y lo único con CSV en el producto es
 * la EXPORTACIÓN. Abrir Chile así significa teclear cientos de instituciones.
 *
 * Y cierra un segundo hueco de paso: el modelo territorial (migración 0057) está
 * cableado de punta a punta —`network.service.ts` ya resuelve la región por el
 * catálogo oficial— y **no tiene un solo dato**. De las organizaciones del corpus,
 * CERO tienen comuna. Cargar el país es lo que puebla el territorio.
 *
 * ──────────────────────────────────────────────── ESTE ARCHIVO NO TOCA LA BASE
 *
 * Aquí sólo se lee el texto y se decide qué es cada fila. Sin `pg`, sin `Tx`, sin
 * red. Eso no es purismo: es lo que permite probar los casos que de verdad
 * aparecen —el punto y coma de Excel, la marca de orden de bytes, el nombre
 * entrecomillado con una coma dentro— sin levantar una base para cada uno.
 *
 * ────────────────────────────── LAS TRAMPAS DEL MUNDO REAL, UNA POR UNA
 *
 * · **El separador.** Excel en español guarda CSV con `;`, no con `,`. Un
 *   funcionario que exporta su planilla y la sube recibiría «falta la columna
 *   nombre_legal» sin entender por qué. Se detecta mirando la cabecera.
 *
 * · **La marca de orden de bytes (BOM).** Excel escribe UTF-8 con BOM, así que la
 *   primera cabecera llega como `\uFEFFnombre_legal` y no coincide con nada. Se
 *   quita antes de mirar.
 *
 * · **Las comillas.** «Universidad de Chile, Sede Norte» lleva una coma dentro. Un
 *   `split(",")` la parte en dos y corrompe el listado en silencio, que es peor que
 *   fallar.
 *
 * · **Los finales de línea.** Windows manda `\r\n`; sin quitarlo, el último campo
 *   de cada fila termina en un retorno de carro invisible y ningún CUT valida.
 */

import { MIN_NOMBRE_LEGAL_ORGANIZACION } from "@vt/contracts";

/** Los cuatro tipos que la base admite (CHECK `organization_kind_check`). */
export const TIPOS = ["universidad", "empresa", "estado", "operador"] as const;
export type TipoOrganizacion = (typeof TIPOS)[number];

/**
 * Tope de filas por envío. Declarado, y nunca se recorta en silencio.
 *
 * ─────────────────────────────── DE DÓNDE SALE 400, QUE NO ES UN NÚMERO REDONDO
 *
 * No lo decide el dominio: lo decide el TRANSPORTE, y por eso se escribe aquí en vez
 * de quedar como una casualidad. El cuerpo JSON de esta plataforma admite 100 KB
 * (el valor por defecto de Express, sin configurar). Una fila en el peor caso mide
 * el nombre legal máximo que admite el esquema —200 caracteres— más el tipo y el
 * CUT: unos 219 bytes.
 *
 *      400 filas x 219 bytes = 87.622 bytes   CABE
 *      500 filas x 219 bytes = 109.522 bytes  NO CABE
 *
 * El primer intento puso 2000 porque sonaba razonable, y fue MENTIRA: medido, 2000
 * filas con nombres de largo realista pesan 180 KB, y el servidor respondía
 * «request entity too large»… como un **500**. O sea, el producto decía «error
 * interno del servidor» cuando el problema era que el archivo pasaba de tamaño, y
 * el tope declarado aquí no se podía alcanzar nunca.
 *
 * El tope se fija por el PEOR caso y no por el habitual —un nombre real ronda los
 * 55 caracteres— porque un tope que sólo se cumple con datos amables no es un tope.
 *
 * Y alcanza de sobra para lo que esto es: las 346 comunas de Chile entran en un solo
 * envío, y también las universidades del país. Una carga mayor se parte, que es
 * justo lo que el informe por envío permite hacer sin perder la cuenta.
 *
 * SI ALGÚN DÍA HACE FALTA MÁS: hay que subir el límite del cuerpo, y no basta con
 * tocar este número. `ingesta-organizaciones-http.test.ts` manda el tope con
 * nombres del largo máximo, así que se pondrá rojo aquí y no en producción.
 */
export const FILAS_MAXIMAS = 400;

export interface FilaLeida {
  /** 1 = la primera fila de datos. La cabecera no cuenta: así se lee en Excel. */
  numero: number;
  nombreLegal: string;
  tipo: string;
  cut: string;
}

export type Veredicto =
  /**
   * Se crearía. `organizationId` viaja SÓLO cuando se aplicó de verdad: en un
   * ensayo no existe todavía, y rellenarlo con algo inventado haría que el informe
   * del ensayo y el de la aplicación se parecieran más de lo que son.
   */
  | {
      estado: "nueva";
      fila: FilaLeida;
      organizationId?: string;
      /**
       * El CUT al que se resolvió la columna de comuna, que NO tiene por qué ser lo
       * que traía el archivo: ahí puede venir «Chillán» y aquí «16101». Se guarda
       * aparte en vez de reescribir `fila`, porque el informe tiene que poder
       * enseñar lo que la persona escribió junto a lo que el sistema entendió.
       */
      cutResuelto?: string | null;
    }
  /** Ya hay una organización con ese nombre: no se toca nada. */
  | { estado: "ya-existe"; fila: FilaLeida; organizationId: string }
  /** No se puede procesar, y se dice por qué en castellano. */
  | { estado: "rechazada"; fila: FilaLeida; motivo: string };

export interface LecturaDelListado {
  filas: FilaLeida[];
  /** Problemas del ARCHIVO, no de una fila: cabecera mala, vacío, demasiado grande. */
  problemas: string[];
  /** Con qué separador se leyó. Viaja en la respuesta para que no haya misterio. */
  separador: string;
}

/**
 * Normaliza un nombre para compararlo.
 *
 * Minúsculas, espacios colapsados y sin acentos. Lo de los acentos NO es cosmético:
 * «Universidad de Concepción» y «Universidad de Concepcion» son la misma
 * institución tecleada por dos personas distintas, y sin esto la segunda carga
 * crearía un duplicado que nadie vería hasta que los convenios estuvieran repartidos
 * entre las dos fichas.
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
 * Se escribe aquí y no se trae una dependencia porque el formato que hay que
 * soportar es exactamente éste: campos simples, comillas dobles para envolver, y
 * comillas dobladas (`""`) para una comilla literal. Traer un paquete para esto es
 * más superficie que código.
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
 * Qué separador usa este archivo.
 *
 * Se decide con la CABECERA y no con el cuerpo: es la línea que sabemos cómo tiene
 * que ser. Gana el que produzca más columnas reconocibles; a igualdad, la coma,
 * que es el estándar. Un archivo de una sola columna no tiene separador que
 * detectar y da lo mismo cuál se elija.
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

/** Cabeceras aceptadas por columna. En castellano, que es el idioma del producto. */
const CABECERAS = {
  nombreLegal: ["nombre_legal", "nombre legal", "nombre", "legal_name"],
  tipo: ["tipo", "kind"],
  cut: ["cut", "comuna_cut", "codigo_comuna", "comuna"],
};

/** Lee el texto completo. No decide si una fila es válida: sólo la extrae. */
export function leerListado(texto: string): LecturaDelListado {
  const problemas: string[] = [];
  // La marca de orden de bytes de Excel, fuera antes de mirar nada.
  const limpio = texto.replace(/^\uFEFF/, "");
  const lineas = limpio.split(/\r?\n/).filter((l) => l.trim().length > 0);

  if (lineas.length === 0) {
    return { filas: [], problemas: ["El archivo está vacío."], separador: "," };
  }

  const separador = detectarSeparador(lineas[0]!);
  const cabecera = partirLinea(lineas[0]!, separador).map((c) => normalizarNombre(c));

  const indiceDe = (alias: string[]) =>
    cabecera.findIndex((c) => alias.some((a) => normalizarNombre(a) === c));

  const iNombre = indiceDe(CABECERAS.nombreLegal);
  const iTipo = indiceDe(CABECERAS.tipo);
  const iCut = indiceDe(CABECERAS.cut);

  if (iNombre === -1) {
    problemas.push(
      `Falta la columna del nombre legal. Se aceptan: ${CABECERAS.nombreLegal.join(", ")}. ` +
        `La cabecera leída fue: ${cabecera.join(" | ")} (separador «${separador}»).`,
    );
  }
  if (iTipo === -1) {
    problemas.push(
      `Falta la columna del tipo. Se aceptan: ${CABECERAS.tipo.join(", ")}. ` +
        `Los valores válidos son ${TIPOS.join(", ")}.`,
    );
  }
  /*
   * La columna del CUT NO es obligatoria, y es deliberado: un listado sin comunas
   * sigue sirviendo para dar de alta las instituciones. Exigirla dejaría fuera el
   * caso más probable de la primera carga, que es una lista de nombres.
   *
   * Pero se dice en voz alta cuántas filas se quedan sin territorio, porque una
   * organización sin comuna no aparece en el mapa y eso no puede descubrirse mirando
   * un mapa vacío.
   */

  if (problemas.length > 0) return { filas: [], problemas, separador };

  const cuerpo = lineas.slice(1);
  if (cuerpo.length > FILAS_MAXIMAS) {
    problemas.push(
      `El archivo trae ${cuerpo.length} filas y el tope por envío es ${FILAS_MAXIMAS}. ` +
        `NO se ha procesado ninguna: pártelo, en vez de cargar una parte sin saber cuál.`,
    );
    return { filas: [], problemas, separador };
  }

  const filas: FilaLeida[] = cuerpo.map((linea, i) => {
    const campos = partirLinea(linea, separador);
    return {
      numero: i + 1,
      nombreLegal: campos[iNombre] ?? "",
      tipo: (campos[iTipo] ?? "").toLowerCase(),
      cut: iCut === -1 ? "" : (campos[iCut] ?? ""),
    };
  });

  return { filas, problemas, separador };
}

/**
 * Juzga una fila SIN mirar la base: forma, nada más.
 *
 * Devuelve el motivo en castellano y con el número de fila, porque quien corrige el
 * archivo lo tiene abierto en una hoja de cálculo y necesita saber a qué línea ir.
 * `null` = la forma está bien y ahora toca preguntarle a la base.
 */
export function motivoDeRechazo(fila: FilaLeida): string | null {
  const nombre = fila.nombreLegal.trim();
  // El mismo mínimo que el alta de una en una (`platform-admin.controller.ts`):
  // una organización no puede entrar por el listado con un nombre que la
  // pantalla de alta rechazaría.
  if (nombre.length < MIN_NOMBRE_LEGAL_ORGANIZACION || nombre.length > 200) {
    return `El nombre legal tiene que medir entre ${MIN_NOMBRE_LEGAL_ORGANIZACION} y 200 caracteres.`;
  }
  if (!(TIPOS as readonly string[]).includes(fila.tipo)) {
    return `«${fila.tipo || "(vacío)"}» no es un tipo. Los válidos son: ${TIPOS.join(", ")}.`;
  }
  /*
   * Sólo se juzga aquí lo que PARECE un código: una tira de dígitos que no mide 5.
   * Cualquier otra cosa --«Chillán», «los angeles»-- es un nombre de comuna y se
   * resuelve contra el catálogo, que es una pregunta a la base y no una cuestión de
   * forma. Antes esto rechazaba todo lo que no fueran 5 dígitos, y eso obligaba a
   * que cada planilla del país trajera códigos que nadie se sabe de memoria.
   */
  if (/^\d+$/.test(fila.cut) && fila.cut.length !== 5) {
    return `«${fila.cut}» no tiene forma de código territorial: son 5 dígitos (CUT).`;
  }
  return null;
}

/**
 * Las dos grafías donde el uso corriente y el Estado no coinciden.
 *
 * No son «parecidos»: aquí NO hay coincidencia aproximada de ninguna clase, porque
 * adivinar pondría una institución en la comuna equivocada del mapa nacional y
 * nadie lo vería. Son dos casos concretos, documentados en
 * `db/territorio/PROCEDENCIA.md`, donde hay dos grafías oficiales en circulación:
 *
 *   · «Marchigüe» es como se escribe en la calle; el decreto dice «Marchihue».
 *   · «Trehuaco» es como lo escribe el decreto de 2018; SUBDERE usa hoy «Treguaco».
 *
 * Cada alias se comprueba contra el catálogo antes de usarse: uno que apuntara a un
 * código inexistente no puede colarse en silencio.
 */
export const ALIAS_DE_COMUNA: ReadonlyMap<string, string> = new Map([
  ["marchigue", "06204"],
  ["trehuaco", "16207"],
]);

export interface CatalogoTerritorial {
  porCut: ReadonlySet<string>;
  /** Nombre normalizado → los CUT que lo llevan. Es una lista por lo que puede pasar. */
  porNombre: ReadonlyMap<string, readonly string[]>;
}

export function catalogoDe(
  comunas: readonly { cut: string; nombre: string }[],
): CatalogoTerritorial {
  const porNombre = new Map<string, string[]>();
  for (const c of comunas) {
    const clave = normalizarNombre(c.nombre);
    const ya = porNombre.get(clave);
    if (ya) ya.push(c.cut);
    else porNombre.set(clave, [c.cut]);
  }
  return { porCut: new Set(comunas.map((c) => c.cut)), porNombre };
}

/**
 * Convierte lo que venga en la columna de comuna en un CUT, o dice por qué no.
 *
 * ──────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Porque ninguna institución de Chile tiene los 346 códigos a mano. Sus planillas
 * dicen «Chillán», y exigirles «16101» convierte una carga masiva en un ejercicio
 * de búsqueda fila por fila. Medido sobre el catálogo oficial: los 346 nombres son
 * ÚNICOS incluso ignorando tildes y mayúsculas, así que resolver por nombre es
 * determinista y no una adivinanza.
 *
 * Aun así NO se confía en esa medición: si dos comunas compartieran nombre, esto
 * rechaza la fila diciendo cuáles son. Una propiedad del mundo que hoy se cumple
 * no es una garantía, y el día que deje de cumplirse el silencio pondría una
 * institución en la comuna de otra.
 */
export function resolverComuna(
  valor: string,
  catalogo: CatalogoTerritorial,
): { cut: string | null } | { motivo: string } {
  const crudo = valor.trim();
  if (crudo === "") return { cut: null };

  if (/^\d+$/.test(crudo)) {
    if (crudo.length !== 5) {
      return { motivo: `«${crudo}» no tiene forma de código territorial: son 5 dígitos (CUT).` };
    }
    return catalogo.porCut.has(crudo)
      ? { cut: crudo }
      : { motivo: `No existe ninguna comuna con el código ${crudo}. Consulta /territorio/comunas.` };
  }

  const clave = normalizarNombre(crudo);
  const porNombre = catalogo.porNombre.get(clave);
  if (porNombre && porNombre.length === 1) return { cut: porNombre[0]! };
  if (porNombre && porNombre.length > 1) {
    return {
      motivo:
        `Hay ${porNombre.length} comunas que se llaman «${crudo}» (${porNombre.join(", ")}). ` +
        `Escribe el código en vez del nombre.`,
    };
  }

  const alias = ALIAS_DE_COMUNA.get(clave);
  if (alias && catalogo.porCut.has(alias)) return { cut: alias };

  return {
    motivo: `No reconozco la comuna «${crudo}». Escríbela como la escribe el Estado, o pon su código de 5 dígitos. Consulta /territorio/comunas.`,
  };
}


/**
 * Los duplicados DENTRO del propio archivo.
 *
 * Es un caso distinto del duplicado contra la base y hay que separarlo: una planilla
 * que trae dos veces la misma institución no es un error de quien la sube contra lo
 * que ya existe, es un error de la planilla. Si no se mirara, la primera se crearía
 * y la segunda diría «ya existe» —creada por ella misma tres filas antes—, y el
 * informe parecería correcto.
 */
export function repetidasEnElArchivo(filas: FilaLeida[]): Map<number, number> {
  const primeraVez = new Map<string, number>();
  const repetidas = new Map<number, number>();
  for (const fila of filas) {
    const clave = normalizarNombre(fila.nombreLegal);
    if (clave === "") continue;
    const anterior = primeraVez.get(clave);
    if (anterior !== undefined) repetidas.set(fila.numero, anterior);
    else primeraVez.set(clave, fila.numero);
  }
  return repetidas;
}

export interface Informe {
  separador: string;
  /** Problemas del archivo entero. Si trae alguno, no se ha leído ni una fila. */
  problemas: string[];
  leidas: number;
  nuevas: number;
  yaExistian: number;
  rechazadas: number;
  /** Cuántas de las nuevas se quedarían SIN comuna, o sea, fuera del mapa. */
  sinTerritorio: number;
  /** Si se escribió de verdad. `false` = ensayo. */
  aplicado: boolean;
  veredictos: Veredicto[];
}

/** Cuenta el informe a partir de los veredictos. Una sola definición de las cifras. */
export function resumir(
  veredictos: Veredicto[],
  separador: string,
  problemas: string[],
  aplicado: boolean,
): Informe {
  const nuevas = veredictos.filter((v) => v.estado === "nueva");
  return {
    separador,
    problemas,
    leidas: veredictos.length,
    nuevas: nuevas.length,
    yaExistian: veredictos.filter((v) => v.estado === "ya-existe").length,
    rechazadas: veredictos.filter((v) => v.estado === "rechazada").length,
    sinTerritorio: nuevas.filter((v) => v.fila.cut === "").length,
    aplicado,
    veredictos,
  };
}
