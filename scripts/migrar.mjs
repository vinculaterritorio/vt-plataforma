#!/usr/bin/env node
/**
 * Aplica las migraciones que le faltan a una base — y se niega a hacerlo cuando
 * lo que hay en disco ya no es lo que se aplicó.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Hay CINCUENTA Y DOS migraciones y ningún runner: se aplican a mano por
 * `ssh vt-pg`, y así está escrito en `docs/operaciones/CI-LOCAL.md`. La puerta las
 * corre todas sobre una base VACÍA, que es otro problema —comprueba que el esquema
 * se puede construir desde cero, no que una base con datos se pueda actualizar—.
 *
 * Aplicar a mano falla de tres formas que nadie ve hasta que es tarde: se salta una,
 * se aplica dos veces, o se aplica una versión del archivo distinta de la que se
 * revisó.
 *
 * ────────────────────────────────── LO QUE ESTE GUION COMPRUEBA ANTES DE TOCAR NADA
 *
 * 1. **Que cada archivo tenga sello.** `SELLOS.txt` es el registro de qué contenido
 *    fue bendecido. Un archivo sin sello es una migración que nadie revisó.
 *
 * 2. **Que el archivo EN DISCO sea el sellado.** El sello es el sha del blob de git,
 *    y aquí se calcula a mano —`sha1("blob <n>\0" + contenido)`— en vez de llamar a
 *    `git`: un contenedor de despliegue suele llevar el código sin `.git`, y un
 *    control que no puede ejecutarse en producción no es un control.
 *
 * 3. **Que lo ya aplicado siga siendo lo mismo.** Esto es lo que no existía. La
 *    tabla `schema_migration` guarda el sello con el que se aplicó cada una; si el
 *    archivo cambió después, este guion PARA. Una migración editada tras aplicarse
 *    significa que esa base y este repositorio dejaron de contar la misma historia,
 *    y aplicar lo que falte encima sólo entierra la divergencia más hondo.
 *
 * ──────────────────────────────────────────────── ENSAYO POR DEFECTO
 *
 * Sin `--aplicar` no escribe: dice qué haría y se va. Mismo criterio que la ingesta
 * de organizaciones y por el mismo motivo —el daño no es simétrico—, sólo que aquí
 * es peor: una migración aplicada por error no se deshace con un DELETE.
 *
 * ────────────────────────────── EL ORDEN DE APLICAR Y APUNTAR, Y POR QUÉ ASÍ
 *
 * Se aplica PRIMERO y se apunta DESPUÉS. Hay una ventana —si el proceso muere entre
 * las dos cosas, la migración queda aplicada y sin registrar— y está elegida a
 * sabiendas, porque el fallo contrario es mucho peor:
 *
 *   · Aplicada y sin apuntar → la siguiente corrida la intenta otra vez y casi
 *     siempre revienta en voz alta (`CREATE TABLE` sobre una que ya existe). Se ve.
 *   · Apuntada y sin aplicar → se salta para siempre, en silencio, y la base se
 *     queda sin ese cambio sin que nada lo diga.
 *
 * Entre un fallo ruidoso y uno mudo, se elige el ruidoso.
 *
 * ──────────────────────────────────────────── LA CONTRASEÑA NO VA EN LA LÍNEA
 *
 * `psql` recibe host, puerto, base y usuario por el entorno del hijo, y la
 * contraseña en `PGPASSWORD`. Pasar la URL completa como argumento la dejaría en la
 * lista de procesos, que en Linux puede leer cualquiera desde `/proc`.
 *
 * ──────────────────────────────────────────────── MIGRACIONES RETENIDAS (#327)
 *
 * Una migración puede estar escrita, sellada y en `main` y NO deber aplicarse
 * todavía en producción: la 0092 abre un listado que la web aún no sabe pintar.
 * Que eso estuviera escrito en un documento no era un control: este guion
 * aplicaba, en orden, TODO lo que no tuviera recibo.
 *
 * `db/migrations/RETENIDAS.txt` es la lista, versionada: una línea por
 * migración, `fichero · motivo · qué la libera`. Y la regla:
 *
 *   · En PRODUCCIÓN (`VT_DESTINO=produccion`, que es como se migra allá: ver
 *     `docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md`) una migración
 *     retenida NO se aplica. Se salta nombrándola, con su motivo, y las
 *     posteriores que no lo están SÍ se aplican: el hueco se admite. El ensayo
 *     las lista como «retenida». Al terminar no dice «Al día» a secas: dice
 *     «Al día salvo N retenida(s)». La salida sigue siendo 0.
 *   · En cualquier OTRO destino —una base local, la copia del ensayo, la
 *     puerta— se aplican todas, para que el esquema se siga construyendo
 *     entero. Con `--como-produccion` una copia se trata como producción: es lo
 *     que pide el runbook, «aplicar en la copia exactamente como se piensa
 *     aplicar en producción».
 *   · No hay forma de aplicar una retenida en producción desde aquí. Se libera
 *     retirando su línea, en un commit.
 *
 * El fichero no puede nombrar una migración que no existe (un nombre mal
 * escrito no retendría nada, y nadie lo notaría) ni, donde se respetan, una que
 * ya esté aplicada (retenerla no la deshace). Las dos cosas paran el guion
 * antes de tocar la base.
 *
 * LO QUE ESTO NO CUBRE: `VT_DESTINO` lo declara quien ejecuta. El único camino
 * que hoy llega a producción —`scripts/psql-como-migrador.mjs`, por `ssh
 * vt-pg`— lo exige, así que no se olvida; pero quien aplique una migración a
 * mano (runbook, 4.2) no pasa por aquí. Una retenida no se aplica a mano.
 *
 * Uso:
 *   DATABASE_MIGRATION_URL=postgres://… node scripts/migrar.mjs            (ensayo)
 *   DATABASE_MIGRATION_URL=postgres://… node scripts/migrar.mjs --aplicar
 *   … node scripts/migrar.mjs [--aplicar] --como-produccion   (una copia, con las retenidas saltadas)
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(RAIZ, "db", "migrations");
const SELLOS = join(DIR, "SELLOS.txt");
const RETENIDAS = join(DIR, "RETENIDAS.txt");

/**
 * El sello: el identificador que git le daría al contenido de un archivo.
 *
 * Es `sha1("blob " + longitud + NUL + contenido)`. Se calcula aquí en vez de llamar
 * a `git hash-object` para que el guion funcione donde no hay repositorio, que es
 * justo donde se despliega. Comprobado contra `SELLOS.txt`: coincide.
 */
export function selloDeBlob(contenido) {
  return createHash("sha1")
    .update(`blob ${contenido.length}\u0000`)
    .update(contenido)
    .digest("hex");
}

/**
 * ¿Es este contenido el que se selló? Se admiten LAS DOS FORMAS del archivo.
 *
 * ─────────────────────────────── EL ESCARMIENTO QUE ESTE REPOSITORIO YA TENÍA
 *
 * El primer intento comparaba el sha del disco tal cual, y al correrlo contra una
 * base de verdad dijo que **48 de 52 migraciones estaban adulteradas**. Ninguna lo
 * estaba: en Windows `core.autocrlf` saca los archivos con CRLF y git sella la
 * versión con LF, que es la que guarda el índice. CLAUDE.md ya lo dice con todas
 * las letras —«el congelado usa `git ls-files -s`, jamás `sha256sum`»— y aquí se
 * repitió el error por no leerlo.
 *
 * Se prueban el contenido CRUDO y el NORMALIZADO a LF, y vale cualquiera de los
 * dos. No es laxitud: git guarda el archivo normalizado cuando lo trata como texto
 * y tal cual cuando lleva `-text`, así que las dos formas son legítimamente «el
 * contenido sellado». Lo que ninguna de las dos admite es un byte distinto.
 */
export function coincideConSello(contenido, sello) {
  if (selloDeBlob(contenido) === sello) return true;
  const comoLoGuardaGit = Buffer.from(
    contenido.toString("utf8").replace(/\r\n/g, "\n"),
    "utf8",
  );
  return selloDeBlob(comoLoGuardaGit) === sello;
}

/** `SELLOS.txt` como mapa nombre → sello. Pura, y por eso se prueba. */
export function leerSellos(texto) {
  const mapa = new Map();
  for (const linea of texto.split(/\r?\n/)) {
    const t = linea.trim();
    if (t === "" || t.startsWith("#")) continue;
    const [sello, archivo] = t.split(/\s+/);
    if (sello && archivo) mapa.set(archivo, sello);
  }
  return mapa;
}

/**
 * Lo que impide aplicar nada. Sale ROJO y no se toca la base.
 *
 * `enDisco` es `Map<nombre, sello calculado del contenido>`; `sellos` lo que dice
 * `SELLOS.txt`; `aplicadas` lo que dice la base, `Map<nombre, sello guardado>`.
 */
export function problemas({ enDisco, sellos, aplicadas }) {
  const malos = [];

  for (const [archivo, contenido] of enDisco) {
    const bendecido = sellos.get(archivo);
    if (!bendecido) {
      malos.push(
        `${archivo} — está en disco y NO tiene sello. Una migración sin sello es ` +
          `una que nadie revisó. Séllala con: node scripts/check-migraciones-selladas.mjs --sellar`,
      );
      continue;
    }
    if (!coincideConSello(contenido, bendecido)) {
      malos.push(
        `${archivo} — el contenido en disco NO es el sellado. Se aplicaría algo ` +
          `distinto de lo que se revisó. Sello esperado ${bendecido.slice(0, 12)}…, ` +
          `disco ${selloDeBlob(contenido).slice(0, 12)}…`,
      );
    }
  }

  /*
   * La comprobación que no existía: lo YA aplicado contra lo que el repositorio
   * dice hoy. No se compara con el disco sino con el SELLO, porque el disco ya se
   * validó arriba y porque el sello es lo que la base guardó.
   */
  for (const [archivo, selloAplicado] of aplicadas) {
    const hoy = sellos.get(archivo);
    if (!hoy) {
      malos.push(
        `${archivo} — la base dice que se aplicó y el repositorio ya no la tiene. ` +
          `Esta base y este código cuentan historias distintas.`,
      );
      continue;
    }
    if (hoy !== selloAplicado) {
      malos.push(
        `${archivo} — se aplicó con el sello ${selloAplicado.slice(0, 12)}… y hoy el ` +
          `repositorio dice ${hoy.slice(0, 12)}…. La migración CAMBIÓ después de ` +
          `aplicarse aquí: aplicar lo que falte encima entierra la divergencia. ` +
          `Hay que decidirlo a mano.`,
      );
    }
  }

  return malos;
}

/** Las que faltan, en el orden del nombre, que es el contrato. */
export function pendientes({ enDisco, aplicadas }) {
  return [...enDisco.keys()].filter((a) => !aplicadas.has(a)).sort();
}

// ─────────────────────────────────────────────────────── Migraciones retenidas

/**
 * El separador de los tres campos de una línea de `RETENIDAS.txt`: «·», el punto
 * medio (U+00B7). Por su código y no como literal: que este fichero se guarde
 * con otra codificación no puede cambiar con qué se parte la línea.
 */
const SEPARADOR_DE_RETENIDAS = String.fromCharCode(0xb7);

/**
 * `RETENIDAS.txt` → las migraciones retenidas y los defectos de FORMA del
 * fichero. Pura, y por eso se prueba.
 *
 * Una línea por migración: `fichero · motivo · qué la libera`. Los tres campos
 * son obligatorios: una retención sin motivo, o sin decir qué la levanta, es una
 * migración que se queda fuera para siempre sin que nadie sepa por qué. El
 * tercer campo puede llevar más «·» dentro. Líneas vacías y las que empiezan
 * por `#` se saltan.
 *
 * No lanza: devuelve los defectos para que quien llama los diga TODOS juntos,
 * con los demás problemas, antes de tocar la base.
 */
export function leerRetenidas(texto) {
  const retenidas = [];
  const defectos = [];
  texto.split(/\r?\n/).forEach((cruda, i) => {
    const t = cruda.trim();
    if (t === "" || t.startsWith("#")) return;
    const [archivo = "", motivo = "", ...resto] = t.split(SEPARADOR_DE_RETENIDAS).map((p) => p.trim());
    const libera = resto.join(` ${SEPARADOR_DE_RETENIDAS} `).trim();
    if (!archivo || !motivo || !libera) {
      defectos.push(
        `línea ${i + 1}: se esperan tres campos separados por « ${SEPARADOR_DE_RETENIDAS} » ` +
          `—fichero ${SEPARADOR_DE_RETENIDAS} motivo ${SEPARADOR_DE_RETENIDAS} qué la libera— y falta alguno`,
      );
      return;
    }
    if (retenidas.some((r) => r.archivo === archivo)) {
      defectos.push(`línea ${i + 1}: ${archivo} está retenida dos veces`);
      return;
    }
    retenidas.push({ archivo, motivo, libera });
  });
  return { retenidas, defectos };
}

/**
 * ¿En este destino se respetan las retenidas?
 *
 * En producción, siempre. En cualquier otro, sólo si se pide tratarlo como
 * producción (`--como-produccion`): el ensayo sobre la copia. Sin eso, una base
 * local, la copia o la puerta las aplican todas.
 */
export function respetaRetenidas({ destino, comoProduccion }) {
  return destino === "produccion" || comoProduccion === true;
}

/**
 * Lo que `RETENIDAS.txt` tiene mal. Sale ROJO y no se toca la base.
 *
 * Que nombre una migración que NO existe es un error en CUALQUIER destino: el
 * fichero está mal lo lea quien lo lea, y un nombre mal escrito no retiene
 * nada. Que nombre una YA APLICADA sólo es un error donde las retenidas se
 * respetan: en una base local se aplican todas, así que ahí estarlo es lo normal.
 */
export function problemasDeRetenidas({ retenidas, defectos, enDisco, aplicadas, respeta }) {
  const malos = defectos.map((d) => `RETENIDAS.txt, ${d}.`);
  for (const r of retenidas) {
    if (!enDisco.has(r.archivo)) {
      malos.push(
        `RETENIDAS.txt retiene ${r.archivo}, que NO existe en db/migrations. Un nombre ` +
          `mal escrito no retiene nada: la migración de verdad se aplicaría. Corrige el nombre o retira la línea.`,
      );
      continue;
    }
    if (respeta && aplicadas.has(r.archivo)) {
      malos.push(
        `RETENIDAS.txt retiene ${r.archivo}, que YA está aplicada en este destino. ` +
          `Retenerla no la deshace. Si ya puede estar aplicada, retira la línea; si se aplicó ` +
          `por error, hay que decidirlo a mano.`,
      );
    }
  }
  return malos;
}

/**
 * El plan: qué se aplica y qué se salta. Pura.
 *
 * Donde las retenidas se respetan, las que faltan y están retenidas pasan a
 * `saltadas` y el resto se aplica en su orden: el hueco se admite. Donde no,
 * se aplican todas, y `retenidasAqui` dice cuáles de las que se van a aplicar
 * están retenidas en producción, para que se vea.
 */
export function plan({ enDisco, aplicadas, retenidas, respeta }) {
  const faltan = pendientes({ enDisco, aplicadas });
  const porArchivo = new Map(retenidas.map((r) => [r.archivo, r]));
  const lasRetenidas = faltan.filter((a) => porArchivo.has(a)).map((a) => porArchivo.get(a));
  if (!respeta) return { aplicar: faltan, saltadas: [], retenidasAqui: lasRetenidas };
  return { aplicar: faltan.filter((a) => !porArchivo.has(a)), saltadas: lasRetenidas, retenidasAqui: [] };
}

// ─────────────────────────────────────────────────────── Hablar con la base

/** Parte la URL en lo que `psql` espera por entorno. La contraseña no va en argv. */
export function entornoDe(url) {
  const u = new URL(url);
  const entorno = {
    PGHOST: u.hostname,
    PGPORT: u.port || "5432",
    PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, "")),
    PGUSER: decodeURIComponent(u.username),
  };
  if (u.password) entorno.PGPASSWORD = decodeURIComponent(u.password);
  const ssl = u.searchParams.get("sslmode");
  if (ssl) entorno.PGSSLMODE = ssl;
  return entorno;
}

function psql(entorno, argumentos, entrada) {
  const partes = (process.env.PSQL_BIN || "psql").trim().split(/\s+/);
  return execFileSync(partes[0], [...partes.slice(1), ...argumentos], {
    input: entrada,
    encoding: "utf8",
    env: { ...process.env, ...entorno },
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Lo que la base dice que ya tiene. Vacío si la tabla aún no existe. */
function aplicadasEnLaBase(entorno) {
  const salida = psql(
    entorno,
    ["-q", "-tA", "-F", "|", "-v", "ON_ERROR_STOP=1"],
    `SELECT nombre, sello FROM schema_migration ORDER BY nombre;`,
  );
  const mapa = new Map();
  for (const linea of salida.split(/\r?\n/)) {
    const [nombre, sello] = linea.trim().split("|");
    if (nombre && sello) mapa.set(nombre, sello);
  }
  return mapa;
}

/**
 * Registra un lote. Devuelve `false` --sin gritar-- cuando la tabla aún no existe,
 * que en una base desde cero es lo normal hasta que corre la 0054.
 */
function apuntar(entorno, sellos, nombres) {
  if (nombres.length === 0) return true;
  const valores = nombres
    .map((n) => `('${n}','${sellos.get(n)}')`)
    .join(", ");
  try {
    psql(
      entorno,
      ["-q", "-v", "ON_ERROR_STOP=1"],
      `INSERT INTO schema_migration (nombre, sello) VALUES ${valores} ON CONFLICT (nombre) DO NOTHING;`,
    );
    return true;
  } catch (e) {
    const detalle = String(e.stderr || e.message);
    if (/schema_migration/.test(detalle) && /does not exist|no existe/.test(detalle)) return false;
    throw e;
  }
}

function principal() {
  const url = process.env.DATABASE_MIGRATION_URL?.trim();
  if (!url) {
    console.error("✗ Falta DATABASE_MIGRATION_URL. Sin base a la que migrar no hay nada que hacer.");
    process.exit(1);
  }
  if (!existsSync(SELLOS)) {
    console.error(`✗ No existe ${SELLOS}. Sin el registro de sellos no se puede saber qué es legítimo.`);
    process.exit(1);
  }

  const aplicar = process.argv.includes("--aplicar");
  const sellos = leerSellos(readFileSync(SELLOS, "utf8"));

  // Las retenidas (#327). Sin fichero no hay ninguna: es el caso de siempre.
  const destino = (process.env.VT_DESTINO ?? "").trim();
  const respeta = respetaRetenidas({ destino, comoProduccion: process.argv.includes("--como-produccion") });
  const { retenidas, defectos } = existsSync(RETENIDAS)
    ? leerRetenidas(readFileSync(RETENIDAS, "utf8"))
    : { retenidas: [], defectos: [] };

  const enDisco = new Map();
  for (const archivo of readdirSync(DIR).filter((a) => a.endsWith(".sql")).sort()) {
    // El CONTENIDO, no un sello precalculado: la comparación admite dos formas.
    enDisco.set(archivo, readFileSync(join(DIR, archivo)));
  }
  if (enDisco.size === 0) {
    console.error(`✗ No hay ni una migración en ${DIR}. Eso no es una base al día: es un directorio vacío.`);
    process.exit(1);
  }

  const entorno = entornoDe(url);
  let aplicadas;
  try {
    aplicadas = aplicadasEnLaBase(entorno);
  } catch (e) {
    /*
     * Una base NUEVA no tiene `schema_migration` —la crea la 0054—, y eso no es un
     * error: es el primer despliegue. Se distingue por el mensaje, no por el código
     * de salida, porque psql devuelve 1 para casi todo.
     */
    const detalle = String(e.stderr || e.message);
    if (/schema_migration/.test(detalle) && /does not exist|no existe/.test(detalle)) {
      aplicadas = new Map();
      console.log("La base no tiene `schema_migration`: se trata como primer despliegue.");
    } else {
      console.error("✗ No se pudo consultar la base.");
      console.error(`  ${detalle.trim().split("\n")[0]}`);
      process.exit(1);
    }
  }

  const malos = [
    ...problemas({ enDisco, sellos, aplicadas }),
    ...problemasDeRetenidas({ retenidas, defectos, enDisco, aplicadas, respeta }),
  ];
  console.log(
    `${enDisco.size} migraciones en disco · ${aplicadas.size} ya aplicadas en ` +
      `${entorno.PGDATABASE} (${entorno.PGHOST}:${entorno.PGPORT}).`,
  );

  if (malos.length > 0) {
    console.error(`\n✗ ${malos.length} problema(s). NO se ha tocado la base:`);
    for (const m of malos) console.error(`  · ${m}`);
    process.exit(1);
  }

  const { aplicar: faltan, saltadas, retenidasAqui } = plan({ enDisco, aplicadas, retenidas, respeta });
  const decirSaltadas = () => {
    for (const r of saltadas) console.log(`  ⏸ retenida: ${r.archivo} — ${r.motivo}. La libera: ${r.libera}.`);
  };

  if (faltan.length === 0) {
    if (saltadas.length === 0) {
      console.log("✓ Al día: no falta ninguna.");
    } else {
      console.log(`✓ Al día salvo ${saltadas.length} retenida(s), que en este destino NO se aplican:`);
      decirSaltadas();
    }
    return;
  }

  console.log(`\nFaltan ${faltan.length}, en este orden:`);
  for (const a of faltan) console.log(`  · ${a}`);
  if (saltadas.length > 0) {
    console.log(`\nY ${saltadas.length} retenida(s), que en este destino NO se aplican:`);
    decirSaltadas();
  }
  if (retenidasAqui.length > 0) {
    console.log(
      `\nDe ésas, ${retenidasAqui.length} está(n) retenida(s) en producción y AQUÍ se aplica(n), ` +
        `porque este destino no es producción: ${retenidasAqui.map((r) => r.archivo).join(", ")}. ` +
        `Para ensayar el plan de producción, --como-produccion.`,
    );
  }

  if (!aplicar) {
    console.log(
      "\nEsto fue un ENSAYO: no se ha escrito nada. Para aplicarlas de verdad, " +
        "vuelve a llamarlo con --aplicar.",
    );
    return;
  }

  /*
   * El candado es de la sesión, no del guion: dos despliegues a la vez aplicarían
   * la misma migración dos veces, y la segunda fallaría a mitad dejando la base en
   * un estado que nadie pidió. `pg_advisory_lock` con un número fijo de esta casa.
   */
  const CANDADO = "873019";
  /** Lo aplicado que todavía no se pudo registrar. Ver la nota de más abajo. */
  const porApuntar = [];
  let aplicadasAhora = 0;
  try {
    psql(entorno, ["-q", "-tA", "-v", "ON_ERROR_STOP=1"], `SELECT pg_advisory_lock(${CANDADO});`);
  } catch {
    console.error("✗ No se pudo tomar el candado: ¿hay otro despliegue migrando ahora mismo?");
    process.exit(1);
  }

  for (const archivo of faltan) {
    const sql = readFileSync(join(DIR, archivo), "utf8");
    try {
      psql(entorno, ["-q", "-v", "ON_ERROR_STOP=1"], sql);
    } catch (e) {
      console.error(`\n✗ Falló ${archivo}. Se aplicaron ${aplicadasAhora} antes que ella.`);
      console.error(`  ${String(e.stderr || e.message).trim().split("\n").slice(0, 6).join("\n  ")}`);
      process.exit(1);
    }
    /*
     * Apuntar DESPUÉS de aplicar (ver la cabecera), y ENCOLANDO mientras la tabla
     * aún no exista.
     *
     * `schema_migration` la crea la migración 0054, que va a mitad de la lista: en
     * una base desde cero, las 53 anteriores se aplican cuando la tabla todavía no
     * existe y el INSERT revienta. Medido ejecutando contra una base nueva: el
     * runner murió en la 0001 dejando cinco tablas creadas y nada registrado.
     *
     * La puerta ya conocía esta trampa --su `aplicar_migraciones` registra después
     * del bucle por el mismo motivo, con la medición escrita al lado-- y este
     * guion la repitió por no mirarla.
     */
    porApuntar.push(archivo);
    if (apuntar(entorno, sellos, porApuntar)) porApuntar.length = 0;
    aplicadasAhora += 1;
    console.log(`  ✓ ${archivo}`);
  }

  /*
   * Y el último intento, por si la cola quedó con algo. Si AQUÍ sigue fallando es
   * un problema de verdad: significa que se aplicaron todas y `schema_migration`
   * no existe, o sea que la 0054 no estaba en el lote.
   */
  if (porApuntar.length > 0 && !apuntar(entorno, sellos, porApuntar)) {
    console.error(
      `
✗ Se aplicaron ${aplicadasAhora} migraciones y NO se pudieron registrar ` +
        `${porApuntar.length}. La base quedó cambiada sin constancia: la próxima ` +
        `corrida intentará aplicarlas otra vez y fallará en voz alta, que es lo ` +
        `que hay que mirar.`,
    );
    process.exit(1);
  }

  console.log(`\n✓ ${aplicadasAhora} migración(es) aplicada(s) y registrada(s).`);
  if (saltadas.length > 0) {
    console.log(`✓ Al día salvo ${saltadas.length} retenida(s), que NO se aplicaron:`);
    decirSaltadas();
  }
  console.log(
    "  Esto NO dice que el esquema esté bien: dice que se aplicó lo que faltaba. " +
      "Quien juzga el esquema es la puerta (`pnpm gate`), y corre contra una base vacía.",
  );
}

if (process.argv[1] && process.argv[1].endsWith("migrar.mjs")) {
  principal();
}
