/**
 * La base como oráculo externo de las pruebas de navegador.
 *
 * Preguntarle al API si el API guardó lo que dijo que guardaba es un oráculo
 * circular: si el API miente, miente en las dos respuestas y el test sale
 * verde. Aquí se pregunta a PostgreSQL directamente, y como `postgres` —el
 * superusuario— a propósito: un oráculo mira la verdad entera, RLS incluida.
 * Con `vt_app_runtime` una tabla de tenant devuelve CERO FILAS sin error, que
 * es exactamente el síntoma que se lee como «el producto no guardó nada».
 *
 * La base tiene que ser la del par de servidores que levanta
 * `playwright.config.ts` (los puertos de `./entorno.ts`), no la de ningún frente:
 * si se mira otra, se mide la equivocada. Por eso ya no se nombra aquí —se
 * deriva de `DATABASE_URL`, que es de donde la saca la aplicación: ver
 * `resolverConexion`—, y `arnes-listo.ts` comprueba antes de la primera prueba
 * que el oráculo VE lo que la aplicación escribe.
 *
 * Nace como archivo aparte porque `m06-convenios.spec.ts` y `m12-ia.spec.ts`
 * llevan cada uno su propia copia de esta función y una tercera copia no era
 * defendible. Los dos pueden migrar aquí cuando alguien los toque; hoy son de
 * otros frentes y moverlos desde éste sólo produciría un choque.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

/** Cómo se invoca psql: el binario y lo que va antes de la consulta. */
export interface Conexion {
  binario: string;
  previos: string[];
  /** De dónde salió cada mitad, para poder pegarlo en un error. */
  origen: string;
}

/**
 * A qué base mira el oráculo, y por qué NO se elige a mano.
 *
 * Esto llevaba dos constantes: `vt_postgres` y `vt_dev`. La aplicación, en
 * cambio, lee `DATABASE_URL` —del entorno, o del `.env` de la raíz—. El día que esa
 * URL apunta a otro sitio, el oráculo sigue mirando el suyo y **el fallo se
 * disfraza de regresión del producto**: pasó el 21-09-2026 con la base en
 * `vt_ci` (55433) y el contenedor `vt_postgres` apagado hacía tres días. El
 * error que sale es «container is not running» dentro de una prueba de pantalla,
 * que no se parece en nada a la causa.
 *
 * Así que la base se DERIVA de la misma `DATABASE_URL` que usa la aplicación, y
 * el contenedor se DESCUBRE preguntándole a docker quién publica ese puerto. Las
 * dos mitades siguen la aplicación en vez de adivinarla. Los overrides se
 * conservan —`VT_PG_BASE`, `VT_PG_CONTENEDOR`— para el día que haga falta mirar
 * a mano, y `VT_PSQL` manda sobre todo lo demás (ver abajo).
 *
 * Y cuando no se puede resolver, LANZA con las dos mitades escritas. Un oráculo
 * que se va a una base por defecto en silencio es peor que uno que no arranca:
 * contesta, y contesta de otra base.
 *
 * `VT_PSQL` manda sobre todo lo demás, y es el camino de CI: allí el motor es un
 * `services:` del job y no hay ningún contenedor al que entrar, así que
 * descubrirlo por puerto no vale. Es la misma convención que `PSQL_BIN` en
 * `scripts/verificacion-autoritativa.sh` —la orden completa hasta el binario, con
 * sus argumentos de conexión—, y se le pasa la URL del superusuario, que es lo
 * que un oráculo necesita: mira la verdad entera, RLS incluida.
 *
 *     VT_PSQL="psql postgresql://postgres:...@127.0.0.1:5432/vt_ci"
 */
export function resolverConexion(
  /*
   * `Record<…>` y no `NodeJS.ProcessEnv` a propósito: ese tipo exige `NODE_ENV`,
   * y entonces una prueba no puede pasar un entorno de dos variables sin
   * inventarse el resto. El tipo estaría describiendo el process real, no lo que
   * esta función necesita, que son tres nombres y nada más.
   */
  entorno: Record<string, string | undefined>,
  quienPublica: (puerto: string) => string | null,
): Conexion {
  const comando = entorno.VT_PSQL?.trim();
  if (comando) {
    const [binario, ...previos] = comando.split(/\s+/);
    return { binario: binario!, previos, origen: "VT_PSQL" };
  }

  const url = entorno.DATABASE_URL?.trim();
  let puerto: string | undefined;
  let baseDeLaUrl: string | undefined;
  if (url) {
    try {
      const u = new URL(url);
      puerto = u.port || "5432";
      baseDeLaUrl = decodeURIComponent(u.pathname.replace(/^\//, "")) || undefined;
    } catch {
      // Una URL ilegible se trata como ausente: lo dice el error de abajo.
    }
  }

  const base = entorno.VT_PG_BASE ?? baseDeLaUrl;
  if (!base) {
    throw new Error(
      "EL ORÁCULO NO SABE A QUÉ BASE MIRAR.\n\n" +
        `  DATABASE_URL : ${url ? "ilegible: " + url.slice(0, 40) : "no está en el entorno"}\n` +
        "  VT_PG_BASE   : no está en el entorno\n\n" +
        "El oráculo tiene que mirar la MISMA base que la aplicación, y la saca de\n" +
        "`DATABASE_URL`. Expórtala, o pon `VT_PG_BASE` a mano si de verdad quieres\n" +
        "mirar otra.",
    );
  }

  const contenedor = entorno.VT_PG_CONTENEDOR ?? (puerto ? quienPublica(puerto) : null);
  if (!contenedor) {
    throw new Error(
      "EL ORÁCULO NO ENCUENTRA EL CONTENEDOR DE POSTGRESQL.\n\n" +
        `  base que busca   : ${base}\n` +
        `  puerto publicado : ${puerto ?? "(sin puerto en DATABASE_URL)"}\n\n` +
        "Nadie publica ese puerto según `docker ps --filter publish=<puerto>`.\n" +
        "Levanta el contenedor, o pon `VT_PG_CONTENEDOR` a mano, o pasa la orden\n" +
        "entera en `VT_PSQL` si PostgreSQL no vive en un contenedor.",
    );
  }

  return {
    binario: "docker",
    previos: ["exec", contenedor, "psql", "-U", "postgres", "-d", base],
    origen: `docker exec ${contenedor} · base ${base}` + (puerto ? ` · puerto ${puerto}` : ""),
  };
}

/** Quién publica un puerto, según docker. `null` si nadie, o si no hay docker. */
function quienPublicaElPuerto(puerto: string): string | null {
  try {
    const salida = execFileSync(
      "docker",
      ["ps", "--filter", `publish=${puerto}`, "--format", "{{.Names}}"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    const primero = salida
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l !== "")[0];
    return primero ?? null;
  } catch {
    return null;
  }
}

/**
 * La `DATABASE_URL` del `.env` de la RAÍZ, que es de donde la saca el API.
 *
 * El proceso de las pruebas normalmente NO trae la variable: quien la carga es
 * `apps/api/src/main.ts`, en su propio proceso y desde el `.env` de la raíz
 * —resuelto por `__dirname`, no por `cwd`, y ese detalle ya costó lo suyo—.
 * Leerla aquí es lo que hace que el oráculo siga a la aplicación sin que nadie
 * tenga que exportar nada a mano.
 */
function urlDelEnvDeLaRaiz(): string | undefined {
  try {
    /*
     * La ruta se calcula, así que el aviso de `detect-non-literal-fs-filename`
     * es inevitable y se calla aquí como ya se calla en `apps/api/src/env.ts`,
     * que lee este MISMO archivo por el mismo motivo. No es un aviso que
     * tragarse a la ligera: el tope de este paquete son 5 y hay 5.
     */
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    const texto = readFileSync(path.join(__dirname, "..", "..", "..", ".env"), "utf8");
    /*
     * A mano y sin expresión regular: la que había (`^\s*(?:export\s+)?…`)
     * disparaba `security/detect-unsafe-regex` por los dos cuantificadores
     * seguidos, que es la forma de un retroceso catastrófico. Un `.env` es
     * línea a línea; no hace falta nada más que cortar por el primer `=`.
     */
    for (const cruda of texto.split("\n")) {
      const linea = cruda.trim();
      const sinExport = linea.startsWith("export ") ? linea.slice(7).trimStart() : linea;
      if (!sinExport.startsWith("DATABASE_URL")) continue;
      const resto = sinExport.slice("DATABASE_URL".length).trimStart();
      if (!resto.startsWith("=")) continue;
      const valor = resto.slice(1).trim();
      const sinComillas = valor.replace(/^["']/, "").replace(/["']$/, "");
      return sinComillas === "" ? undefined : sinComillas;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Se resuelve UNA vez y se guarda: descubrir el contenedor cuesta un `docker ps`
 * y estas funciones se llaman muchas veces por prueba. Perezoso a propósito —al
 * importar el módulo todavía puede no haber contenedor ni `DATABASE_URL`—.
 */
let resuelta: Conexion | undefined;
function invocacion(): Conexion {
  resuelta ??= resolverConexion(
    { ...process.env, DATABASE_URL: process.env.DATABASE_URL ?? urlDelEnvDeLaRaiz() },
    quienPublicaElPuerto,
  );
  return resuelta;
}

/** Cómo se está conectando el oráculo, para los mensajes del arnés. */
export const comoSeConecta = (): string => invocacion().origen;

export interface Respuesta {
  ok: boolean;
  /** Última línea no vacía de la salida; con error, el texto del error. */
  ultima: string;
  /** Todas las líneas no vacías, en orden. */
  lineas: string[];
  todo: string;
}

/**
 * Una consulta contra la base real. `rol` sirve para preguntar como pregunta
 * la aplicación —`vt_app_runtime`, sometido a RLS y a los GRANT—, que es la
 * otra mitad de un control probado por los dos lados; sin `rol` pregunta el
 * superusuario.
 */
export function consultar(
  sql: string,
  opciones: { rol?: string; org?: string } = {},
): Respuesta {
  const partes: string[] = [];
  if (opciones.rol) partes.push(`set role ${opciones.rol};`);
  if (opciones.org) {
    partes.push(`select set_config('vt.organization_id', '${opciones.org}', false);`);
  }
  partes.push(sql);

  const { binario, previos } = invocacion();
  const argumentos = [...previos, "-v", "ON_ERROR_STOP=1", "-tAc", partes.join(" ")];

  try {
    const salida = execFileSync(binario, argumentos, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const lineas = salida
      .trim()
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l !== "");
    return { ok: true, ultima: lineas[lineas.length - 1] ?? "", lineas, todo: salida };
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? String(error);
    return { ok: false, ultima: stderr.trim(), lineas: [], todo: stderr };
  }
}

/**
 * Valor escalar. Lanza con la consulta puesta si la base dijo que no: un
 * oráculo que devuelve cadena vacía cuando falla la conexión hace pasar por
 * «no hay fila» lo que en realidad es «no se preguntó».
 */
export function valor(sql: string, opciones?: { rol?: string; org?: string }): string {
  const r = consultar(sql, opciones);
  if (!r.ok) throw new Error(`la consulta falló: ${sql}\n${r.ultima}`);
  return r.ultima;
}

/**
 * Planta una NECESIDAD anterior a la regla de #333 y devuelve su id.
 *
 * Desde la migración 0085 (decisión interina I-4 del 07-10-2026) una necesidad
 * NUEVA sólo se inserta en una organización de tipo empresa. Las que ya
 * existían en universidades y organismos del Estado siguen ahí —la copia de
 * producción del 01-10-2026 tiene 8— y el producto tiene que seguir
 * funcionando con ellas: una gestora institucional estructura la de su
 * universidad, la IA la asiste, se exporta. Los specs que miden eso necesitan
 * una necesidad así, y la base ya no deja insertarla.
 *
 * `insertar` es el INSERT SIN `returning`. Se ejecuta con el disparador de la
 * 0085 apagado y se vuelve a encender antes de devolver el id. Las cuatro
 * sentencias viajan en UN `psql -c`, que el servidor ejecuta como una sola
 * transacción: fuera de ella el disparador no se ve apagado en ningún momento,
 * y si algo falla se deshace todo, apagado incluido. Sólo puede hacerlo quien
 * es dueño de la tabla o superusuario, que es lo que es este oráculo; el rol
 * de la aplicación no puede (db/tests/rol-y-tipo-de-organizacion.sql, 333-18).
 *
 * NO es para una necesidad que pueda cumplir la regla: la de una empresa se
 * inserta con `valor`, o mejor, se registra por la pantalla.
 */
export function plantarNecesidadAnteriorALaRegla(insertar: string, org: string): string {
  return valor(
    `alter table need disable trigger need_la_registra_una_empresa;
     create temp table _necesidad_anterior on commit drop as
       with nueva as (${insertar} returning id) select id from nueva;
     alter table need enable trigger need_la_registra_una_empresa;
     select id from _necesidad_anterior;`,
    { org },
  );
}

/**
 * Sienta a una identidad en `platform_admin`, por fuera de la aplicación.
 *
 * Hasta #346 los specs que necesitaban a alguien administrando la plataforma
 * lo conseguían por `POST /admin/platform/actions/claim`: con la tabla vacía, la
 * primera sesión que lo pedía se quedaba el puesto. Esa ruta se retiró por orden
 * del dueño (07-10-2026: «esto jamás debe y puede ser un ofrecimiento real») y
 * el producto ya no tiene ninguna por la que una sesión se dé la capacidad a sí
 * misma. En una base real la da operación —un otorgamiento pendiente que el
 * ingreso aplica con correo verificado—; aquí, donde las sesiones se acuñan sin
 * ingreso, la escribe el oráculo, que es superusuario. Es una siembra explícita
 * de la prueba, y por eso vive junto a la otra que hay en este archivo.
 *
 * Devuelve `true` sólo si ESTA llamada la sentó: quien llama guarda ese valor y
 * suelta en su `afterAll` lo que tomó, y nada más (`soltarDePlataforma`).
 * No borra a nadie: `platform_admin` admite varias identidades desde la 0052.
 */
export function sentarEnPlataforma(identityId: string): boolean {
  const estaba = valor(
    `select count(*)::text from platform_admin where vt_identity_id = ${lit(identityId)}`,
  );
  if (estaba !== "0") return false;
  const r = consultar(`insert into platform_admin (vt_identity_id) values (${lit(identityId)})`);
  if (!r.ok) throw new Error(`no se pudo sentar a ${identityId} en platform_admin:\n${r.ultima}`);
  // Un INSERT que no alcanza no siempre falla: se cuenta lo que quedó.
  const quedo = valor(
    `select count(*)::text from platform_admin where vt_identity_id = ${lit(identityId)}`,
  );
  if (quedo !== "1") {
    throw new Error(`se insertó a ${identityId} en platform_admin y la tabla dice ${quedo}`);
  }
  return true;
}

/** Suelta SÓLO la fila de esa identidad; nunca `delete from platform_admin` a secas. */
export function soltarDePlataforma(identityId: string): void {
  consultar(`delete from platform_admin where vt_identity_id = ${lit(identityId)}`);
}

/** Escapa una comilla simple para un literal SQL. */
export const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
