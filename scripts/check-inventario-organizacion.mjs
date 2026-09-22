#!/usr/bin/env node
/**
 * El inventario de lo que es de UNA ORGANIZACIÓN cuadra con el esquema VIVO.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * La portabilidad —el derecho de la organización a llevarse lo suyo si se va—
 * lleva declarada «no está» desde que se midió, con este motivo:
 * «no hay exportación de los datos de una organización en ningún formato
 * COMPLETO». El obstáculo para cerrarlo nunca fue escribir la consulta: es saber
 * QUÉ es completo, y que siga siéndolo después de la próxima migración.
 *
 * Una lista de tablas escrita a mano envejece en silencio. Este control lo
 * impide, y hace tres cosas distintas:
 *
 *  1. **Descubre del esquema vivo**, no de un documento: toda tabla base de
 *     `public` que lleve una columna `organization_id`. Ése es el criterio
 *     mecánico de «esto pertenece a una organización», y es el mismo que usa la
 *     RLS del producto para aislar inquilinos.
 *
 *  2. **Exige que cada una esté clasificada** en
 *     `apps/api/src/modules/portabilidad/inventario-organizacion.ts`, como
 *     servida o como omitida CON MOTIVO. Lo que no está, sale ROJO. Y una
 *     entrada que el esquema ya no tiene también sale ROJA: un inventario con
 *     filas muertas se lee como cobertura y no lo es.
 *
 *  3. **Grita, sin ponerse rojo**, cuántas tablas están clasificadas como
 *     servidas mientras la exportación todavía no existe o no las sirve. Eso no
 *     se arregla declarando: hay que escribir el endpoint. Ponerlo rojo con el
 *     requisito abierto enseñaría a ignorar la puerta, que es peor. Mismo gesto
 *     que el gate `procedencia` de one-gamer: no detecta una mentira, impide el
 *     silencio.
 *
 * ─────────────────────────────────────────── POR QUÉ `organization_id` Y NO MÁS
 *
 * Hay datos de la organización que NO llevan esa columna: cuelgan de una fila
 * que sí la lleva —los hitos de un proyecto, las versiones de un documento—. Ese
 * segundo nivel no lo descubre este control, y se dice aquí en voz alta en vez
 * de dejarlo implícito: lo que esto garantiza es que ninguna tabla de PRIMER
 * nivel entre sin que alguien la mire. El segundo nivel viaja con su padre o no
 * viaja, y esa decisión se toma al escribir la exportación.
 *
 * ────────────────────────────────────────────────────────────────────────── USO
 *
 *   PSQL_BIN="docker exec -i vt_ci_pg psql" node scripts/check-inventario-organizacion.mjs
 *   node scripts/check-inventario-organizacion.mjs --esquema <archivo>   (sin base)
 *
 * El modo `--esquema` lee un volcado con el mismo formato que la consulta —una
 * tabla por línea— y existe para poder probar el control por los dos lados sin
 * levantar PostgreSQL.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, "..");
const INVENTARIO_TS = join(
  RAIZ,
  "apps",
  "api",
  "src",
  "modules",
  "portabilidad",
  "inventario-organizacion.ts",
);

/**
 * Toda tabla BASE de `public` con una columna `organization_id`.
 *
 * `relkind = 'r'` deja fuera vistas y vistas materializadas a propósito: una
 * vista no guarda nada, así que no hay nada suyo que llevarse; lo que guarda es
 * la tabla de debajo, que ya sale por su cuenta.
 */
const SQL = `
WITH con_org AS (
  SELECT c.oid, c.relname
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r'
     AND EXISTS (SELECT 1 FROM pg_attribute a
                  WHERE a.attrelid = c.oid AND a.attname = 'organization_id'
                    AND a.attnum > 0 AND NOT a.attisdropped)
), cols AS (
  SELECT a.attrelid AS oid, string_agg(a.attname, ',' ORDER BY a.attname) AS lista
    FROM pg_attribute a
   WHERE a.attnum > 0 AND NOT a.attisdropped
   GROUP BY 1
)
-- Primer nivel: lleva la columna organization_id.
SELECT '1|' || o.relname || '|' || coalesce(c.lista, '')
  FROM con_org o LEFT JOIN cols c ON c.oid = o.oid
UNION ALL
-- Segundo nivel: NO la lleva y apunta a una que si.
SELECT DISTINCT '2|' || h.relname || '|' || coalesce(c.lista, '')
  FROM pg_constraint k
  JOIN pg_class h ON h.oid = k.conrelid
  JOIN pg_namespace n ON n.oid = h.relnamespace AND n.nspname = 'public'
  JOIN con_org p ON p.oid = k.confrelid
  LEFT JOIN cols c ON c.oid = h.oid
 WHERE k.contype = 'f' AND h.oid NOT IN (SELECT oid FROM con_org)
 ORDER BY 1;
`;

/** Pide el esquema a la base. Sin shell: `PSQL_BIN` puede traer varias palabras. */
function descubrirEnLaBase() {
  const psql = (process.env.PSQL_BIN || "psql").trim().split(/\s+/);
  const base = process.env.BASE || "vt_ci";
  const superusuario = process.env.SUPERUSUARIO || "postgres";
  const salida = execFileSync(
    psql[0],
    [...psql.slice(1), "-U", superusuario, "-d", base, "-q", "-tA"],
    { input: SQL, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
  );
  return salida;
}

/**
 * Los nombres de tabla de UN nivel. El volcado trae `nivel|tabla|columnas`:
 * nivel 1 son las que llevan `organization_id`, nivel 2 las que cuelgan de
 * ellas por una llave foránea. Pura, y por eso probable.
 */
export function tablasDe(texto, nivel = 1) {
  return texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !l.startsWith("--"))
    .filter((l) => l.split("|")[0] === String(nivel))
    .map((l) => l.split("|")[1]);
}

/**
 * Lo mismo, pero quedándose con las columnas: `tabla|col1,col2,...`.
 *
 * Existe porque el 21-09-2026 el inventario nació con CUATRO órdenes escritos
 * por convención y no medidos --`membership.created_at`,
 * `collaboration_invitation.created_at`, `indicator_measurement.measured_on` y
 * `funding_application_party.funding_application_id`, y ninguna de las cuatro
 * existe--. El fallo NO salió por aquí: salió como un 500 en una prueba de
 * integración, con el mensaje genérico del manejador de errores. Un inventario
 * que nombra columnas inexistentes está roto, y romperse en silencio hasta que
 * alguien ejerce el derecho es justo lo que este control existe para impedir.
 */
export function columnasDe(texto) {
  const mapa = new Map();
  for (const linea of texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    if (linea.startsWith("--")) continue;
    const [, tabla, cols = ""] = linea.split("|");
    mapa.set(tabla, new Set(cols.split(",").map((c) => c.trim()).filter(Boolean)));
  }
  return mapa;
}

/**
 * Los órdenes del inventario que nombran una columna que la tabla no tiene.
 *
 * Con un mapa vacío --modo `--esquema` sobre un volcado sin columnas-- no
 * inventa problemas: no saber no es lo mismo que saber que está mal.
 */
export function ordenesRotos(entradas, columnasPorTabla) {
  const rotos = [];
  for (const e of entradas) {
    if (!e.sirve || e.clave !== "orden") continue;
    const cols = columnasPorTabla.get(e.tabla);
    if (!cols || cols.size === 0) continue;
    for (const col of e.valor.split(",").map((c) => c.trim()).filter(Boolean)) {
      if (!cols.has(col)) rotos.push(e.tabla + "." + col);
    }
  }
  return rotos;
}

/**
 * Lee las entradas del inventario del texto del módulo.
 *
 * Se parsea en vez de importarse porque el módulo es TypeScript y este guion
 * corre con node a secas, igual que su hermano de datos personales. El precio
 * está dicho: si cambia la FORMA del literal, esto deja de encontrar entradas —y
 * por eso cero entradas es ROJO y no «todo en orden», que sería el fallo mudo.
 */
export function entradasDe(ts) {
  const marca = ts.indexOf("INVENTARIO_ORGANIZACION");
  const abre = ts.indexOf("[", marca === -1 ? 0 : marca);
  // Se ACOTA el final del array. Sin esto, el lector seguía hasta el fin del
  // archivo y se llevaba por delante las entradas de INVENTARIO_COLGADAS, que
  // viven debajo: salían como doce «entradas que el esquema ya no tiene».
  const cierra = ts.indexOf("\n];", abre);
  const cuerpo = cierra === -1 ? ts.slice(abre) : ts.slice(abre, cierra);
  const entradas = [];
  for (const trozo of cuerpo.split('tabla: "').slice(1)) {
    const tabla = trozo.slice(0, trozo.indexOf('"'));
    const sirve = trozo.includes("sirve: true");
    // `orden` es SIEMPRE una sola cadena entrecomillada; `motivo` puede venir
    // partido en varias concatenadas con `+`, y por eso se lee aparte.
    const i = trozo.indexOf('orden: "');
    const orden = i === -1 ? "" : trozo.slice(i + 8, trozo.indexOf('"', i + 8));
    const motivo = motivoDe(trozo);
    const tieneMotivo = trozo.indexOf("motivo:") !== -1;
    entradas.push({
      tabla,
      sirve,
      clave: sirve || !tieneMotivo ? "orden" : "motivo",
      valor: sirve || !tieneMotivo ? orden : motivo,
    });
  }
  return entradas;
}

/**
 * Las columnas EXCLUIDAS declaradas en el inventario: `{ tabla, columna }`.
 *
 * Sin expresión regular, por lo mismo que `colgadasDe`: la estructura tiene un
 * array anidado y una expresión que leyera de menos diría «no hay exclusiones»,
 * que es verde. Con `indexOf` el fallo es visible.
 */
export function exclusionesDe(ts) {
  const marca = "INVENTARIO_ORGANIZACION";
  const desde = ts.indexOf(marca);
  if (desde === -1) return [];
  const cuerpo = ts.slice(ts.indexOf("[", desde));

  const fuera = [];
  for (const trozo of cuerpo.split('tabla: "').slice(1)) {
    const tabla = trozo.slice(0, trozo.indexOf('"'));
    const i = trozo.indexOf("sinColumnas:");
    if (i === -1) continue;
    // El bloque de exclusiones termina donde empieza la siguiente entrada; como
    // se partió por `tabla: "`, el trozo YA acaba ahí.
    for (const c of trozo.slice(i).split('columna: "').slice(1)) {
      const columna = c.slice(0, c.indexOf('"'));
      const j = c.indexOf('motivo:');
      const motivo = j === -1 ? "" : c.slice(j + 7).replace(/["+\s,}\]]/g, "");
      fuera.push({ tabla, columna, motivo });
    }
  }
  return fuera;
}

/**
 * Las exclusiones que no resuelven: columna inexistente, o motivo vacío.
 *
 * Una columna mal escrita en una exclusión NO da error: la exportación sigue
 * funcionando y entrega la columna que se quería dejar fuera. Es el fallo mudo
 * exacto que este control existe para impedir --y aquí lo que se escapa pueden
 * ser megas de contenido por fila, o el día de mañana algo peor.
 */
export function exclusionesRotas(exclusiones, columnasPorTabla) {
  const rotas = [];
  for (const e of exclusiones) {
    if (e.motivo.length === 0) {
      rotas.push(e.tabla + "." + e.columna + ": excluida SIN MOTIVO escrito");
      continue;
    }
    const cols = columnasPorTabla.get(e.tabla);
    if (!cols || cols.size === 0) continue;
    if (!cols.has(e.columna)) {
      rotas.push(e.tabla + "." + e.columna + ": la columna que se excluye no existe");
    }
  }
  return rotas;
}

/** El motivo de una omisión, o cadena vacía si la clave no está. */
function motivoDe(trozo) {
  const i = trozo.indexOf("motivo:");
  if (i === -1) return "";
  // Se queda SOLO con letras y dígitos para decidir si hay contenido. Con una
  // lista de caracteres a quitar, el que falte de la lista cuenta como motivo:
  // `motivo: ""` seguido de `}];` dejaba un `;` y pasaba por motivo escrito.
  // Lo cazó la prueba «una omisión con el motivo vacío».
  return trozo.slice(i + "motivo:".length).replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * Lee las entradas COLGADAS del inventario: las de segundo nivel.
 *
 * Sin expresión regular, a propósito. Su forma tiene un objeto anidado (`via`) y
 * la expresión que haría falta es de las que se escriben mal una vez y quedan
 * leyendo de menos para siempre --y leer de menos aquí significa «no hay nada
 * que clasificar», que es verde--. Con `indexOf` y `slice` el fallo es visible:
 * o encuentra la clave o no está.
 */
export function colgadasDe(ts) {
  const marca = "INVENTARIO_COLGADAS";
  const desde = ts.indexOf(marca);
  if (desde === -1) return [];
  const abre = ts.indexOf("[", desde);
  const cierra = ts.indexOf("\n];", abre);
  if (abre === -1 || cierra === -1) return [];
  const cuerpo = ts.slice(abre, cierra);

  const entradas = [];
  const trozos = cuerpo.split('tabla: "').slice(1);
  for (const trozo of trozos) {
    const tabla = trozo.slice(0, trozo.indexOf('"'));
    const sirve = trozo.includes("sirve: true");
    const leer = (clave) => {
      const i = trozo.indexOf(clave + ': "');
      if (i === -1) return "";
      const j = i + clave.length + 3;
      return trozo.slice(j, trozo.indexOf('"', j));
    };
    entradas.push({
      tabla,
      sirve,
      padre: leer("padre"),
      columna: leer("columna"),
      orden: leer("orden"),
      // Sin clave `motivo` el lector tiene que devolver CADENA VACÍA. Escrito
      // como `trozo.slice(trozo.indexOf("motivo:"))`, un `indexOf` que falla da
      // -1 y `slice(-1)` devuelve el ÚLTIMO CARÁCTER: una omisión sin motivo
      // alguno pasaba por tenerlo. Lo cazó la prueba «una omisión de segundo
      // nivel sin motivo es ROJA».
      motivo: sirve ? "" : motivoDe(trozo),
    });
  }
  return entradas;
}

/**
 * El veredicto del segundo nivel: qué falta, qué sobra y qué apunta a una
 * columna o a un padre que no existen.
 *
 * Un `via` mal escrito NO es un detalle: entra interpolado en un JOIN, así que
 * una columna inventada revienta la exportación entera el día que alguien
 * ejerce el derecho --y una tabla colgada sin clasificar sale del archivo en
 * silencio, que es peor porque nadie lo ve--.
 */
export function contrastarColgadas(descubiertas, entradas, columnasPorTabla, deNivel1) {
  const declaradas = new Map(entradas.map((e) => [e.tabla, e]));
  const enElEsquema = new Set(descubiertas);
  const primerNivel = new Set(deNivel1);

  const sinClasificar = descubiertas.filter((t) => !declaradas.has(t));
  const muertas = entradas.filter((e) => !enElEsquema.has(e.tabla)).map((e) => e.tabla);
  const sinMotivo = entradas.filter((e) => !e.sirve && e.motivo.length === 0).map((e) => e.tabla);

  const viaRota = [];
  for (const e of entradas) {
    if (!e.sirve) continue;
    if (!primerNivel.has(e.padre)) {
      viaRota.push(e.tabla + ": su padre declarado '" + e.padre + "' no es una tabla de primer nivel");
      continue;
    }
    const cols = columnasPorTabla.get(e.tabla);
    if (cols && cols.size > 0 && !cols.has(e.columna)) {
      viaRota.push(e.tabla + "." + e.columna + " no existe (columna declarada en `via`)");
    }
  }

  return { sinClasificar, muertas, sinMotivo, viaRota };
}

/**
 * El veredicto, puro: recibe lo descubierto y lo declarado, devuelve los
 * problemas. Separado de la entrada/salida para poder probarlo por los dos
 * lados sin base ni proceso.
 */
export function contrastar(descubiertas, entradas) {
  const declaradas = new Map(entradas.map((e) => [e.tabla, e]));
  const enElEsquema = new Set(descubiertas);

  const sinClasificar = descubiertas.filter((t) => !declaradas.has(t));
  const muertas = entradas.filter((e) => !enElEsquema.has(e.tabla)).map((e) => e.tabla);
  const sinMotivo = entradas
    .filter((e) => !e.sirve && (e.clave !== "motivo" || e.valor.length === 0))
    .map((e) => e.tabla);
  const duplicadas = entradas
    .map((e) => e.tabla)
    .filter((t, i, a) => a.indexOf(t) !== i);

  const servidas = entradas.filter((e) => e.sirve).map((e) => e.tabla);
  const omitidas = entradas.filter((e) => !e.sirve).map((e) => e.tabla);

  return { sinClasificar, muertas, sinMotivo, duplicadas, servidas, omitidas };
}

/**
 * ¿Existe ya la exportación que consume el inventario?
 *
 * Un inventario sin consumidor es teatro —la regla está escrita en el CLAUDE.md
 * de la fábrica: «todo entregable declarado bloqueante necesita un criterio de
 * aceptación que lo consuma»—. Mientras no exista, esto lo dice EN VOZ ALTA y en
 * verde, porque el trabajo que falta es escribir el endpoint, no declarar nada.
 */
export function hayExportacion(raiz = RAIZ) {
  return existsSync(
    join(raiz, "apps", "api", "src", "modules", "portabilidad", "portabilidad.service.ts"),
  );
}

// ────────────────────────────────────────────────────────────────── Ejecución

function principal() {
  if (!existsSync(INVENTARIO_TS)) {
    console.error("✗ No existe el inventario: " + INVENTARIO_TS);
    process.exit(1);
  }
  const entradas = entradasDe(readFileSync(INVENTARIO_TS, "utf8"));
  if (entradas.length === 0) {
    console.error(
      "✗ No se pudo leer ninguna entrada del inventario. ¿Cambió la forma del\n" +
        "  literal en inventario-organizacion.ts? Cero entradas es ROJO a propósito:\n" +
        "  un lector que no encuentra nada NO puede decir que todo está en orden.",
    );
    process.exit(1);
  }

  let crudo;
  const i = process.argv.indexOf("--esquema");
  if (i !== -1) {
    const ruta = process.argv[i + 1];
    if (!ruta || !existsSync(ruta)) {
      console.error("✗ --esquema necesita un archivo que exista.");
      process.exit(1);
    }
    crudo = readFileSync(ruta, "utf8");
  } else {
    try {
      crudo = descubrirEnLaBase();
    } catch (err) {
      console.error("✗ No se pudo leer el esquema de la base.");
      console.error("  PSQL_BIN=" + (process.env.PSQL_BIN || "(psql del PATH)"));
      console.error("  BASE=" + (process.env.BASE || "vt_ci"));
      console.error("  " + (err && err.message ? err.message : String(err)));
      process.exit(1);
    }
  }

  const descubiertas = tablasDe(crudo, 1);
  const colgadasEnEsquema = tablasDe(crudo, 2);
  const columnas = columnasDe(crudo);
  const colgadas = colgadasDe(readFileSync(INVENTARIO_TS, "utf8"));
  const r = contrastar(descubiertas, entradas);
  const rc = contrastarColgadas(colgadasEnEsquema, colgadas, columnas, descubiertas);
  const rotos = [
    ...ordenesRotos(entradas, columnas),
    ...ordenesRotos(
      colgadas.filter((e) => e.sirve).map((e) => ({ ...e, clave: "orden", valor: e.orden })),
      columnas,
    ),
  ];
  let rojo = false;

  if (rc.sinClasificar.length > 0) {
    rojo = true;
    console.error(
      "✗ " + rc.sinClasificar.length +
        " tabla(s) de SEGUNDO NIVEL sin clasificar (cuelgan de una que tiene dueno):",
    );
    for (const t of rc.sinClasificar) console.error("    " + t);
    console.error("  No llevan la columna, pero son de alguien: apuntan a una fila que sí");
    console.error("  la lleva. Declara por qué padre salen, o por qué no salen. Sin esto, el");
    console.error("  archivo copia las cabeceras de una institución y no la institución.");
  }

  if (rc.muertas.length > 0) {
    rojo = true;
    console.error("✗ colgada(s) declarada(s) que el esquema ya no tiene: " + rc.muertas.join(", "));
  }

  if (rc.sinMotivo.length > 0) {
    rojo = true;
    console.error("✗ colgada(s) omitida(s) SIN MOTIVO: " + rc.sinMotivo.join(", "));
  }

  if (rc.viaRota.length > 0) {
    rojo = true;
    console.error("✗ " + rc.viaRota.length + " `via` que no resuelve:");
    for (const v of rc.viaRota) console.error("    " + v);
    console.error("  El via entra INTERPOLADO en un JOIN: una columna o un padre inventados");
    console.error("  revientan la exportación entera el día que alguien ejerce el derecho.");
  }

  const exclusiones = exclusionesDe(readFileSync(INVENTARIO_TS, "utf8"));
  const exFallidas = exclusionesRotas(exclusiones, columnas);

  if (exFallidas.length > 0) {
    rojo = true;
    console.error("✗ " + exFallidas.length + " exclusión(es) de columna que no resuelven:");
    for (const e of exFallidas) console.error("    " + e);
    console.error("  Una columna mal escrita en una exclusión NO da error: la exportación");
    console.error("  sigue funcionando y ENTREGA la columna que se quería dejar fuera.");
  }

  if (rotos.length > 0) {
    rojo = true;
    console.error(
      "✗ " + rotos.length + " orden(es) del inventario nombran una columna que no existe:",
    );
    for (const c of rotos) console.error("    " + c);
    console.error(
      "  El `orden` entra INTERPOLADO en el SELECT de la exportación, así que una" +
        "\n  columna inventada no es un detalle de formato: es una consulta que revienta" +
        "\n  en producción el día que alguien ejerce el derecho. Escríbelos midiendo el" +
        "\n  esquema, no por convención.",
    );
  }

  if (r.sinClasificar.length > 0) {
    rojo = true;
    console.error(
      "✗ " +
        r.sinClasificar.length +
        " tabla(s) con `organization_id` SIN CLASIFICAR en el inventario:",
    );
    for (const t of r.sinClasificar) console.error("    " + t);
    console.error(
      "  Cada una es dato que pertenece a una organización. Decide si sale en su\n" +
        "  portabilidad (`sirve: true`) o no sale (`sirve: false` CON motivo). El\n" +
        "  silencio no es una tercera opción: es la que hace que un cliente pida\n" +
        "  irse y se lleve menos de lo suyo sin que nadie lo sepa.",
    );
  }

  if (r.muertas.length > 0) {
    rojo = true;
    console.error("✗ " + r.muertas.length + " entrada(s) que el esquema YA NO tiene:");
    for (const t of r.muertas) console.error("    " + t);
    console.error("  Un inventario con filas muertas se lee como cobertura y no lo es.");
  }

  if (r.sinMotivo.length > 0) {
    rojo = true;
    console.error("✗ " + r.sinMotivo.length + " omisión(es) SIN MOTIVO escrito:");
    for (const t of r.sinMotivo) console.error("    " + t);
  }

  if (r.duplicadas.length > 0) {
    rojo = true;
    console.error("✗ tabla(s) declarada(s) dos veces: " + r.duplicadas.join(", "));
  }

  if (rojo) process.exit(1);

  const linea =
    descubiertas.length +
    " tabla(s) de organización (" +
    r.servidas.length +
    " servidas, " +
    r.omitidas.length +
    " omitidas con motivo) · " +
    colgadasEnEsquema.length +
    " colgada(s) de segundo nivel (" +
    colgadas.filter((e) => e.sirve).length +
    " servidas) · " +
    exclusiones.length +
    " columna(s) excluida(s) con motivo";

  /*
   * El aviso va en UNA sola línea y va la ÚLTIMA, y las dos cosas son
   * deliberadas: la puerta autoritativa resume cada paso con la última línea de
   * su salida. Con el aviso partido en tres, el resumen mostraba el final de la
   * frase --«consumidor no sirve el derecho; sólo dice qué habría que servir»--,
   * que fuera de contexto no dice ni qué falta ni de qué iba. Medido en la
   * corrida del 21-09-2026, no supuesto.
   */
  console.log(linea);
  if (!hayExportacion()) {
    console.log(
      "⚠ LA PORTABILIDAD SIGUE ABIERTA: el inventario está completo y falta el " +
        "endpoint que lo consume; un inventario no sirve el derecho, sólo dice " +
        "qué habría que servir.",
    );
  }
}

if (process.argv[1] && process.argv[1].endsWith("check-inventario-organizacion.mjs")) {
  principal();
}
