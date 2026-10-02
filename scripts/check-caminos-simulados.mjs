#!/usr/bin/env node
/**
 * Ningún dato fijo o simulado queda al alcance del producto sin que alguien lo decida.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Orden del dueño del 01-10-2026 (#297): «No debes usar mock, se espera realidad.
 * Está prohibido usar datos hardcodeados.» Dos veces en una semana un camino
 * simulado llegó a enseñarse como real: un `provider = mock` en el catálogo de
 * agentes presentó texto fijo como sugerencias de IA (#292), y unas membresías
 * inventadas en `context.controller.ts` abrían sesión en una «Organización
 * Ejemplo» cuando faltaba la base (#317). Ninguna de las dos se descubrió con un
 * control: salieron de mirar.
 *
 * Este guion las cuenta. Recorre el código que NO es de pruebas y busca las
 * marcas por las que un dato simulado puede servirse: ficheros y módulos
 * simulados, quién los importa, identificadores y cabeceras de demostración,
 * identificadores y correos escritos a mano, valores de conexión por defecto y
 * los interruptores de entorno que abren esos caminos.
 *
 * ──────────────────────────────────────────────────────────── CÓMO DECIDE
 *
 * Cada marca encontrada tiene que estar DECLARADA en
 * `scripts/caminos-simulados.registro.json`, fichero por fichero, con cuántas
 * veces aparece, si es alcanzable en producción, qué se decidió (retirado,
 * restringido o justificado) y por qué. El número es EXACTO y no un máximo:
 *
 *  · una marca en un fichero que no está declarado → ROJO: camino nuevo;
 *  · más apariciones de las declaradas → ROJO: el camino creció;
 *  · menos apariciones → ROJO también: el registro dice algo que ya no es
 *    cierto, y un inventario que afirma de más deja de creerse;
 *  · una declaración sin fichero → ROJO: declaración muerta;
 *  · una guarda declarada (`exige`) que ya no está en el fichero → ROJO: el
 *    camino sigue ahí y lo que lo restringía no.
 *
 * Declarar es una decisión revisable en el commit; olvidarse no lo es.
 *
 * La tabla de `docs/architecture/DATOS-SIMULADOS.md` se GENERA de ese registro
 * (`--escribir`) y aquí se comprueba que no difiera: el documento que lee una
 * persona y el control que corre la puerta no pueden decir cosas distintas.
 *
 * ──────────────────────────────────────────────────────── QUÉ NO PUEDE VER
 *
 * Es una lectura ESTÁTICA y se dice. No ve:
 *  · un valor fijo sin ninguna de estas marcas (un `return [{ nombre: "X" }]`
 *    con un nombre cualquiera): para eso están la revisión y las pruebas;
 *  · lo que hay en la BASE: una fila `provider = 'mock'` en `ai_agent` o los
 *    datos de `db/seed-dev.sql` cargados en un entorno. De eso responden el
 *    registro de IA en tiempo de ejecución y `pnpm smoke:ia`;
 *  · si una guarda es correcta: sólo que el texto que la escribe sigue ahí.
 *
 * Uso:
 *   node scripts/check-caminos-simulados.mjs              comprueba (sale 1 si hay algo)
 *   node scripts/check-caminos-simulados.mjs --inventario lista cada marca encontrada
 *   node scripts/check-caminos-simulados.mjs --escribir   regenera la tabla del documento
 */
import { readFileSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { join, dirname, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
export const RUTA_DEL_REGISTRO = "scripts/caminos-simulados.registro.json";
export const RUTA_DEL_DOCUMENTO = "docs/architecture/DATOS-SIMULADOS.md";
export const INICIO_DE_TABLA = "<!-- tabla-generada:inicio (node scripts/check-caminos-simulados.mjs --escribir) -->";
export const FIN_DE_TABLA = "<!-- tabla-generada:fin -->";

/** Extensiones cuyo CONTENIDO se lee. De las demás sólo se mira la ruta. */
const CON_CODIGO = /\.(ts|tsx|js|jsx|mjs|cjs)$/;

/**
 * ¿Es un fichero de pruebas? Lo que vive aquí no llega al producto en
 * ejecución: lo corre vitest, y los dobles y datos fijos son su oficio.
 */
export function esDePruebas(ruta) {
  return (
    /\.test\.(ts|tsx|js|mjs)$/.test(ruta) ||
    /(^|\/)__tests__\//.test(ruta) ||
    /(^|\/)src\/pruebas\//.test(ruta) ||
    /(^|\/)(test-setup|vitest\.setup)\.ts$/.test(ruta)
  );
}

/** Raíces de palabra que nombran algo simulado, en inglés y en castellano. */
const RAICES = ["mock", "fake", "dummy", "stub", "fixture", "demo", "simulad"];

/**
 * ¿Este trozo de ruta o este identificador nombra algo simulado?
 *
 * Se parte en palabras por los límites de camelCase, guiones, puntos y guiones
 * bajos, y se mira cada una: `startOIDCMockServer` → [start, OIDC, Mock,
 * Server] sí; `demostrar` → [demostrar] no, porque la palabra entera no es
 * «demo». `simulad` es raíz y no palabra: cubre simulado, simulada, simulados.
 */
export function nombraAlgoSimulado(texto) {
  const palabras = texto
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((p) => p.toLowerCase());
  return palabras.some((p) =>
    RAICES.some((r) => (r === "simulad" ? p.startsWith(r) : p === r || p === `${r}s`)),
  );
}

/**
 * El código sin sus comentarios. Las cadenas se CONSERVAN: una cabecera
 * `"x-demo-…"` o un proveedor `"mock"` viven dentro de una cadena.
 *
 * No es un analizador de TypeScript. Sabe de `//`, del comentario de bloque, y de cadenas con
 * comilla simple, doble e invertida (para no tomar por comentario un `//`
 * dentro de una URL). Una comilla simple o doble no cruza de línea; si una
 * expresión regular lleva una comilla suelta, lo peor que ocurre es que el
 * resto de ESA línea se lea como cadena.
 */
export function sinComentarios(texto) {
  let salida = "";
  let i = 0;
  let cadena = null;
  while (i < texto.length) {
    const c = texto[i];
    const d = texto[i + 1];
    if (cadena) {
      salida += c;
      if (c === "\\") {
        salida += d ?? "";
        i += 2;
        continue;
      }
      if (c === cadena || (cadena !== "`" && c === "\n")) cadena = null;
      i += 1;
      continue;
    }
    if (c === "/" && d === "/") {
      while (i < texto.length && texto[i] !== "\n") i += 1;
      continue;
    }
    if (c === "/" && d === "*") {
      const fin = texto.indexOf("*/", i + 2);
      // Los saltos de línea se conservan: los números de línea siguen valiendo.
      const comentario = texto.slice(i, fin === -1 ? texto.length : fin + 2);
      salida += comentario.replace(/[^\n]/g, "");
      i += comentario.length;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") cadena = c;
    salida += c;
    i += 1;
  }
  return salida;
}

/** Las marcas que se cuentan, con lo que significan. El orden es el de la tabla. */
export const MARCAS = {
  "fichero-simulado": "El nombre o la carpeta del fichero dice que es simulado (mock, demo, fake, fixture, stub).",
  "importa-simulado": "Importa un módulo simulado: es por donde un dato simulado llega al producto.",
  "termino-simulado": "Un identificador o una cadena nombra algo simulado (mock, demo, fixture, simulado…).",
  "uuid-literal": "Un identificador (UUID) escrito a mano en el código.",
  "correo-literal": "Una dirección de correo escrita a mano en el código.",
  "host-local": "Un localhost o 127.0.0.1: valor de conexión por defecto.",
  interruptor: "Una variable de entorno que abre un camino simulado o de desarrollo.",
};

/**
 * Variables de entorno que ABREN un camino simulado o de desarrollo. La lista es
 * cerrada y escrita a mano: una variable nueva de esta clase hay que añadirla
 * aquí, y eso el control no lo puede adivinar (ver «Qué no puede ver»).
 */
const INTERRUPTORES =
  /\b(AUTH_DEV_LOGIN|VT_OIDC_MOCK|VT_ARNES_DE_PRUEBAS|VT_TEST_SESSION_SECRET)\b/g;
/**
 * El texto de ejemplo de un campo (`placeholder="persona@institucion.cl"`) no es
 * un dato que el producto sirva: enseña el FORMATO de lo que se espera. Se
 * retira antes de buscar correos; sin esto, cada formulario con un ejemplo
 * sería un «correo escrito a mano».
 */
const TEXTO_DE_EJEMPLO = /\bplaceholder\s*=\s*(["'])[^"'\n]*\1/g;
/**
 * En la RUTA, además, «test»: un fichero `test-…` que no es una prueba
 * (`*.test.ts`) es código de pruebas viviendo dentro del producto. No se busca
 * en los identificadores: `.test(` es el método de las expresiones regulares.
 */
const RUTA_DE_PRUEBAS = /(^|[/._-])tests?([/._-])/i;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const CORREO = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[a-z]{2,}/g;
const HOST_LOCAL = /\blocalhost\b|\b127\.0\.0\.1\b/g;
const IMPORTACION = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)(["'])([^"'\n]+)\1/g;
const IDENTIFICADOR = /[A-Za-z_$][A-Za-z0-9_$-]*/g;

const cuenta = (texto, patron) => (texto.match(patron) ?? []).length;

/**
 * Las marcas de UN fichero: `{ marca: cuántas }`, sólo las que aparecen.
 * `contenido` es `null` para lo que no es código (un .html, una imagen): de
 * eso sólo se mira la ruta.
 */
export function marcasDe(ruta, contenido) {
  const marcas = {};
  const poner = (marca, n) => {
    if (n > 0) marcas[marca] = n;
  };
  poner("fichero-simulado", nombraAlgoSimulado(ruta) || RUTA_DE_PRUEBAS.test(ruta) ? 1 : 0);
  if (contenido === null || contenido === undefined) return marcas;

  const codigo = sinComentarios(contenido);
  const importaciones = [...codigo.matchAll(IMPORTACION)].map((m) => m[2]);
  poner(
    "importa-simulado",
    importaciones.filter((i) => nombraAlgoSimulado(i) || RUTA_DE_PRUEBAS.test(i)).length,
  );

  // Las rutas de importación ya se contaron arriba: no cuentan otra vez como término.
  const sinImportaciones = codigo.replace(IMPORTACION, "");
  poner(
    "termino-simulado",
    (sinImportaciones.match(IDENTIFICADOR) ?? []).filter(nombraAlgoSimulado).length,
  );
  poner("uuid-literal", cuenta(codigo, UUID));
  poner("correo-literal", cuenta(codigo.replace(TEXTO_DE_EJEMPLO, ""), CORREO));
  poner("host-local", cuenta(codigo, HOST_LOCAL));
  poner("interruptor", cuenta(codigo, INTERRUPTORES));
  return marcas;
}

/**
 * Las tres salidas que admite la issue —retirar, restringir, justificar— y una
 * cuarta que no es una salida: `pendiente del dueño`. Existe porque hay caminos
 * que este repositorio no puede cerrar solo (contenido ya cargado en una base,
 * borrar un arnés que otros documentos citan). No pone el control en rojo, pero
 * se IMPRIME en cada corrida: una decisión pendiente no se esconde en un verde.
 */
export const PENDIENTE = "pendiente del dueño";
const DECISIONES = new Set(["retirado", "restringido", "justificado", PENDIENTE]);
const ALCANCES = new Set(["no", "sólo fuera de producción", "sí"]);

/** Defectos de FORMA del registro: se dicen antes de comparar nada. */
export function defectosDelRegistro(registro) {
  const defectos = [];
  const vistos = new Set();
  const rutas = new Set();
  for (const camino of registro.caminos ?? []) {
    const quien = camino.id ?? "(sin id)";
    if (!/^SIM-\d{2}$/.test(camino.id ?? "")) defectos.push(`${quien}: el id debe ser SIM-NN`);
    if (vistos.has(camino.id)) defectos.push(`${quien}: id repetido`);
    vistos.add(camino.id);
    if (!camino.que?.trim()) defectos.push(`${quien}: falta «que»`);
    if (!ALCANCES.has(camino.alcanzableEnProduccion)) {
      defectos.push(`${quien}: «alcanzableEnProduccion» debe ser uno de: ${[...ALCANCES].join(", ")}`);
    }
    if (!DECISIONES.has(camino.decision)) {
      defectos.push(`${quien}: «decision» debe ser una de: ${[...DECISIONES].join(", ")}`);
    }
    if ((camino.porQue ?? "").trim().length < 40) {
      defectos.push(`${quien}: «porQue» tiene que explicar la decisión, no nombrarla`);
    }
    // Lo que sigue alcanzable en producción no puede figurar como resuelto.
    if (camino.alcanzableEnProduccion === "sí" && !["justificado", PENDIENTE].includes(camino.decision)) {
      defectos.push(
        `${quien}: dice «${camino.decision}» y sigue alcanzable en producción. ` +
          `O ya no lo es, o la decisión es «justificado» o «${PENDIENTE}»`,
      );
    }
    if (camino.decision === PENDIENTE && !/\?/.test(camino.porQue ?? "")) {
      defectos.push(`${quien}: una decisión pendiente lleva la PREGUNTA concreta que hay que contestar`);
    }
    const sitios = [...Object.keys(camino.ficheros ?? {}), ...(camino.directorios ?? [])];
    if (sitios.length === 0 && camino.decision !== "retirado" && !(camino.fueraDelUniverso ?? []).length) {
      defectos.push(`${quien}: no declara ningún fichero ni directorio`);
    }
    for (const sitio of sitios) {
      if (rutas.has(sitio)) defectos.push(`${quien}: ${sitio} ya está declarado en otro camino`);
      rutas.add(sitio);
    }
    for (const dir of camino.directorios ?? []) {
      if (!dir.endsWith("/")) defectos.push(`${quien}: el directorio ${dir} debe acabar en /`);
    }
    for (const [fichero, declarado] of Object.entries(camino.ficheros ?? {})) {
      for (const marca of Object.keys(declarado.marcas ?? {})) {
        if (!(marca in MARCAS)) defectos.push(`${quien}: ${fichero} declara una marca que no existe: ${marca}`);
      }
    }
  }
  return defectos;
}

/**
 * El juicio. `ficheros` es `Map<ruta, contenido | null>` con TODO el universo
 * (las pruebas se descartan aquí, no antes: así la decisión de qué es prueba
 * también se prueba).
 */
export function analizar(ficheros, registro) {
  const violaciones = [...defectosDelRegistro(registro).map((d) => `registro mal formado — ${d}`)];
  const directorios = (registro.caminos ?? []).flatMap((c) =>
    (c.directorios ?? []).map((dir) => ({ dir, id: c.id })),
  );
  const declarados = new Map();
  for (const camino of registro.caminos ?? []) {
    for (const [ruta, declarado] of Object.entries(camino.ficheros ?? {})) {
      declarados.set(ruta, { id: camino.id, ...declarado });
    }
  }

  const hallazgos = [];
  let fueraDePruebas = 0;
  const vistosEnDirectorio = new Set();
  for (const [ruta, contenido] of ficheros) {
    if (esDePruebas(ruta)) continue;
    fueraDePruebas += 1;
    const marcas = marcasDe(ruta, CON_CODIGO.test(ruta) ? contenido : null);
    const enDirectorio = directorios.find((d) => ruta.startsWith(d.dir));
    if (enDirectorio) {
      // El directorio entero está declarado como simulado: lo que tenga dentro
      // no se cuenta marca a marca. Lo que sí se vigila es que nadie de fuera
      // lo importe, y eso sale como `importa-simulado` en el fichero de fuera.
      vistosEnDirectorio.add(enDirectorio.dir);
      continue;
    }
    if (Object.keys(marcas).length === 0 && !declarados.has(ruta)) continue;
    hallazgos.push({ ruta, marcas });

    const declarado = declarados.get(ruta);
    if (!declarado) {
      const detalle = Object.entries(marcas).map(([m, n]) => `${m}×${n}`).join(", ");
      violaciones.push(
        `${ruta}: camino simulado SIN DECLARAR (${detalle}). Retíralo, o decláralo en ` +
          `${RUTA_DEL_REGISTRO} con su decisión y su porqué.`,
      );
      continue;
    }
    const esperadas = declarado.marcas ?? {};
    for (const marca of new Set([...Object.keys(marcas), ...Object.keys(esperadas)])) {
      const hay = marcas[marca] ?? 0;
      const dice = esperadas[marca] ?? 0;
      if (hay > dice) {
        violaciones.push(
          `${ruta}: ${marca} aparece ${hay} veces y el registro declara ${dice} (${declarado.id}). ` +
            `Hay un camino simulado nuevo: retíralo, o sube el número explicando por qué.`,
        );
      } else if (hay < dice) {
        violaciones.push(
          `${ruta}: ${marca} aparece ${hay} veces y el registro declara ${dice} (${declarado.id}). ` +
            `Se retiró algo: baja el número en ${RUTA_DEL_REGISTRO} para que el inventario diga la verdad.`,
        );
      }
    }
    const codigo = contenido === null || contenido === undefined ? "" : sinComentarios(contenido);
    for (const guarda of declarado.exige ?? []) {
      if (!codigo.includes(guarda)) {
        violaciones.push(
          `${ruta}: falta la guarda «${guarda}» que el registro exige (${declarado.id}). ` +
            `El camino simulado sigue ahí y lo que lo restringía no.`,
        );
      }
    }
  }

  for (const [ruta, declarado] of declarados) {
    if (!ficheros.has(ruta)) {
      violaciones.push(`${ruta}: declarado en el registro (${declarado.id}) y no existe. Quita la declaración.`);
    }
  }
  for (const { dir, id } of directorios) {
    if (!vistosEnDirectorio.has(dir)) {
      violaciones.push(`${dir}: directorio declarado en el registro (${id}) y vacío o inexistente. Quita la declaración.`);
    }
  }

  return { hallazgos, violaciones, fueraDePruebas };
}

const celda = (texto) => String(texto).replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim();

/** La tabla del documento, generada del registro. Una fila por camino. */
export function tablaMarkdown(registro) {
  const filas = [
    "| ID | Qué es | Dónde | ¿Alcanzable en producción? | Decisión | Por qué |",
    "|---|---|---|---|---|---|",
  ];
  for (const camino of registro.caminos ?? []) {
    const donde = [
      ...(camino.directorios ?? []).map((d) => `\`${d}\` (el directorio entero)`),
      ...Object.entries(camino.ficheros ?? {}).map(([ruta, declarado]) => {
        const marcas = Object.entries(declarado.marcas ?? {}).map(([m, n]) => `${m}×${n}`).join(", ");
        return `\`${ruta}\`${marcas ? ` — ${marcas}` : ""}`;
      }),
      ...(camino.fueraDelUniverso ?? []).map((f) => `\`${f}\` (fuera del universo que se lee)`),
    ];
    filas.push(
      `| ${camino.id} | ${celda(camino.que)} | ${donde.length ? donde.join("<br>") : "—"} | ` +
        `${celda(camino.alcanzableEnProduccion)} | ${celda(camino.decision)} | ${celda(camino.porQue)} |`,
    );
  }
  return filas.join("\n");
}

/** El documento con su tabla sustituida. `null` si no tiene los marcadores. */
export function conTabla(documento, tabla) {
  const a = documento.indexOf(INICIO_DE_TABLA);
  const b = documento.indexOf(FIN_DE_TABLA);
  if (a === -1 || b === -1 || b < a) return null;
  return `${documento.slice(0, a + INICIO_DE_TABLA.length)}\n\n${tabla}\n\n${documento.slice(b)}`;
}

/** ¿El documento lleva la tabla que sale del registro? */
export function defectosDelDocumento(documento, registro) {
  if (documento === null) return [`${RUTA_DEL_DOCUMENTO}: no existe. Créalo con los marcadores de tabla y corre --escribir.`];
  const normal = documento.replace(/\r\n/g, "\n");
  const esperado = conTabla(normal, tablaMarkdown(registro));
  if (esperado === null) return [`${RUTA_DEL_DOCUMENTO}: faltan los marcadores de la tabla generada.`];
  if (esperado !== normal) {
    return [
      `${RUTA_DEL_DOCUMENTO}: la tabla no coincide con ${RUTA_DEL_REGISTRO}. ` +
        "Corre: node scripts/check-caminos-simulados.mjs --escribir",
    ];
  }
  return [];
}

function recorrer(directorio, salida) {
  for (const entrada of readdirSync(directorio, { withFileTypes: true })) {
    if (entrada.name === "node_modules" || entrada.name === "dist" || entrada.name === ".next") continue;
    const ruta = join(directorio, entrada.name);
    if (entrada.isDirectory()) recorrer(ruta, salida);
    else salida.push(ruta);
  }
}

/** Lee del disco el universo que declara el registro. */
export function leerRepositorio(raiz, universo) {
  const ficheros = new Map();
  for (const carpeta of universo) {
    const absoluta = join(raiz, carpeta);
    if (!existsSync(absoluta)) continue;
    const rutas = [];
    recorrer(absoluta, rutas);
    for (const ruta of rutas) {
      const relativa = relative(raiz, ruta).split(sep).join("/");
      ficheros.set(relativa, CON_CODIGO.test(relativa) ? readFileSync(ruta, "utf8") : null);
    }
  }
  return ficheros;
}

function principal() {
  const args = new Set(process.argv.slice(2));
  const registro = JSON.parse(readFileSync(join(RAIZ, RUTA_DEL_REGISTRO), "utf8"));
  const ficheros = leerRepositorio(RAIZ, registro.universo ?? []);
  const rutaDelDocumento = join(RAIZ, RUTA_DEL_DOCUMENTO);

  if (args.has("--escribir")) {
    const actual = readFileSync(rutaDelDocumento, "utf8").replace(/\r\n/g, "\n");
    const nuevo = conTabla(actual, tablaMarkdown(registro));
    if (nuevo === null) {
      console.error(`${RUTA_DEL_DOCUMENTO}: faltan los marcadores de la tabla generada.`);
      process.exit(1);
    }
    writeFileSync(rutaDelDocumento, nuevo);
    console.log(`${RUTA_DEL_DOCUMENTO}: tabla regenerada (${registro.caminos.length} caminos).`);
    return;
  }

  const { hallazgos, violaciones, fueraDePruebas } = analizar(ficheros, registro);

  if (args.has("--inventario")) {
    for (const { ruta, marcas } of hallazgos) {
      console.log(`${ruta}\t${Object.entries(marcas).map(([m, n]) => `${m}×${n}`).join(", ") || "(sin marcas)"}`);
    }
    return;
  }

  const documento = existsSync(rutaDelDocumento) ? readFileSync(rutaDelDocumento, "utf8") : null;
  violaciones.push(...defectosDelDocumento(documento, registro));

  const declarados = registro.caminos.reduce((n, c) => n + Object.keys(c.ficheros ?? {}).length, 0);
  const resumen =
    `${ficheros.size} ficheros leídos, ${fueraDePruebas} fuera de las pruebas · ` +
    `${hallazgos.length} con marcas · ${registro.caminos.length} caminos declarados ` +
    `(${declarados} ficheros, ${registro.caminos.reduce((n, c) => n + (c.directorios ?? []).length, 0)} directorios)`;

  if (violaciones.length > 0) {
    console.error(`CAMINOS SIMULADOS — ${violaciones.length} sin resolver\n`);
    for (const v of violaciones) console.error(`  ✗ ${v}`);
    console.error(`\n${resumen}`);
    process.exit(1);
  }
  // Un verde que no dice cuánto midió no informa (#233).
  if (fueraDePruebas === 0) {
    console.error("CAMINOS SIMULADOS — no se leyó ningún fichero: el control no midió nada.");
    process.exit(1);
  }
  const pendientes = registro.caminos.filter((c) => c.decision === PENDIENTE);
  for (const c of pendientes) console.log(`  ⚠ ${c.id} sigue ${PENDIENTE}: ${c.que}`);
  console.log(
    `caminos simulados: ninguno sin declarar · ${resumen}` +
      (pendientes.length ? ` · ${pendientes.length} ${PENDIENTE}` : ""),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) principal();
