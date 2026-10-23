#!/usr/bin/env node
/**
 * Mide los percentiles de latencia del producto — la familia NFR-PERF.
 *
 * ──────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Los cuatro requisitos de rendimiento de la familia NFR llevaban declarados como
 * NO MEDIDO con el mismo motivo: «falta el instrumento, no el código». Esto es
 * el instrumento.
 *
 * Los identificadores NO se escriben aquí a propósito: el barrido de
 * trazabilidad cuenta como CITA cualquier mención dentro del universo, y
 * nombrarlos los daría por implementados. No lo están --ver el aviso del final--
 * así que el enlace vive en `scripts/trazabilidad-declarada.mjs`, que es donde
 * dice qué falta y por qué.
 *
 * No inventa una cifra: la mide, dice con cuántas muestras, y dice CONTRA QUÉ
 * CORPUS la midió. Eso último es lo que separa una medición de un adorno.
 *
 * ────────────────────────────────── LA CARGA BASELINE, QUE ES UNA DECISIÓN
 *
 * El requisito dice «bajo carga baseline» y no define cuál. Aquí se declara, y
 * como toda decisión de este repositorio, con lo que cuesta si está mal:
 *
 *   · 60 peticiones por clase, de 6 en 6 concurrentes.
 *   · Secuencial entre clases: medir lecturas mientras corren escrituras mide
 *     las dos a la vez y no se sabe cuál estorbó a cuál.
 *
 * **Lo que cuesta si está mal:** 6 concurrentes no es «carga» en ningún sentido
 * serio --es una persona usando el producto, o dos--. Un p95 verde aquí NO
 * promete nada bajo carga real; promete que sin carga el producto no es lento,
 * que es lo mínimo y hoy ni eso estaba medido. Subir la concurrencia es cambiar
 * un número, y el día que haya usuarios habrá que hacerlo.
 *
 * ──────────────────────────────────────── LAS ESCRITURAS NO VAN A PRODUCCIÓN
 *
 * Medir escrituras crea filas. Contra producción eso es ensuciar la base del
 * cliente para saber cuánto tarda, así que se niega salvo `--escribir-de-verdad`
 * y sólo contra un destino que no sea el dominio de producción.
 */
import { percentil, veredicto } from "./percentiles.mjs";

const BASE = process.env.VT_MEDIR_BASE ?? "http://localhost:3001";
const SID = process.env.VT_MEDIR_SID ?? "";
/*
 * Las escrituras van con OTRA sesión (#463): el alta de necesidades es del
 * representante empresarial (o de la territorial, por el canal), y la sesión de
 * lectura —una gestora universitaria— recibe 403 en cada POST. Con la misma
 * sesión la clase no medía nunca: todo era error y quedaba NO MEDIDO.
 */
const SID_ESCRITURA = process.env.VT_MEDIR_SID_ESCRITURA ?? "";
/*
 * Varias sesiones de lectura, separadas por coma (#468). El límite es POR
 * IDENTIDAD: con una sola, una prueba de capacidad mide el limitador y no el
 * servidor. Cien personas son cien identidades; las lecturas se reparten entre
 * las sesiones en turno rotativo. Sin la variable, la sesión de VT_MEDIR_SID.
 */
const SIDS_LECTURA = (process.env.VT_MEDIR_SIDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
let turno = 0;
const sesionDeLectura = () => (SIDS_LECTURA.length ? SIDS_LECTURA[turno++ % SIDS_LECTURA.length] : SID);
const PETICIONES = Number(process.env.VT_MEDIR_N ?? 60);
const CONCURRENCIA = Number(process.env.VT_MEDIR_CONCURRENCIA ?? 6);
const PRODUCCION = "plataforma.vinculaterritorio.cl";

/** Los cuatro requisitos, con su umbral y la ruta que los representa. */
const CLASES = [
  { id: "perf-1", nombre: "lecturas", umbralMs: 2000, metodo: "GET", ruta: "/api/v1/organizations?limit=20" },
  // Las lecturas habituales son también los listados que la gente abre a diario
  // (#462): necesidades y desafíos de su organización, con RLS por medio.
  { id: "perf-1", nombre: "lecturas · necesidades", umbralMs: 2000, metodo: "GET", ruta: "/api/v1/needs?limit=20" },
  { id: "perf-1", nombre: "lecturas · desafíos", umbralMs: 2000, metodo: "GET", ruta: "/api/v1/challenges?limit=20" },
  // La cola de quien valida el canal (UNACH en el piloto): devuelve TODOS los
  // borradores pendientes, sin paginar. Es la lectura más pesada del piloto.
  { id: "perf-1", nombre: "lecturas · cola del canal", umbralMs: 2000, metodo: "GET", ruta: "/api/v1/canal-territorial/borradores" },
  { id: "perf-3", nombre: "búsqueda", umbralMs: 3000, metodo: "GET", ruta: "/api/v1/search?q=universidad" },
  { id: "perf-5", nombre: "tablero", umbralMs: 5000, metodo: "GET", ruta: "/api/v1/indicators/snapshot" },
  { id: "perf-2", nombre: "escrituras", umbralMs: 2500, metodo: "POST", ruta: "/api/v1/needs", escritura: true, cuerpo: () => ({ title: `Medición de latencia ${Date.now()}`, description: "Fila sintética creada por scripts/medir-latencias.mjs" }) },
];

const linea = (icono, texto) => console.log(`${icono} ${texto}`);
const ms = (v) => (v == null ? "—" : `${v} ms`);

async function unaPeticion(clase) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), 30_000);
  const empezo = Date.now();
  try {
    const r = await fetch(`${BASE}${clase.ruta}`, {
      method: clase.metodo,
      headers: {
        cookie: `vt_sid=${clase.escritura ? SID_ESCRITURA : sesionDeLectura()}`,
        ...(clase.cuerpo ? { "content-type": "application/json" } : {}),
      },
      body: clase.cuerpo ? JSON.stringify(clase.cuerpo()) : undefined,
      signal: control.signal,
    });
    /*
     * Una respuesta de error NO cuenta como muestra. Un 401 tarda dos
     * milisegundos y metido en el percentil lo baja: sería medir la velocidad a
     * la que el producto dice que no.
     */
    const retryAfter = Number(r.headers.get("retry-after"));
    return {
      ok: r.status < 400,
      estado: r.status,
      ms: Date.now() - empezo,
      retryAfter: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
    };
  } catch {
    return { ok: false, estado: 0, ms: Date.now() - empezo };
  } finally {
    clearTimeout(reloj);
  }
}

/*
 * El API limita peticiones por identidad en ventana fija (VT-INT-API-002). El
 * instrumento mide con UNA sesión, así que pasado el límite todo es 429 y la
 * clase salía NO MEDIDO con 0 muestras (#462, 23-10). Un 429 no es latencia del
 * producto: se espera lo que dice `Retry-After` y la petición se repite. Esa
 * espera no entra en la muestra, y el número de esperas se informa.
 */
const ESPERAS_MAXIMAS = 5;
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
let esperasPorLimite = 0;

async function unaPeticionRespetandoElLimite(clase) {
  for (let intento = 0; ; intento++) {
    const r = await unaPeticion(clase);
    if (r.estado !== 429 || intento >= ESPERAS_MAXIMAS) return r;
    esperasPorLimite++;
    await dormir(((r.retryAfter ?? 1) + 1) * 1000);
  }
}

async function medirClase(clase) {
  const muestras = [];
  const fallos = [];
  for (let hecho = 0; hecho < PETICIONES; hecho += CONCURRENCIA) {
    const tanda = Math.min(CONCURRENCIA, PETICIONES - hecho);
    const res = await Promise.all(Array.from({ length: tanda }, () => unaPeticionRespetandoElLimite(clase)));
    for (const r of res) (r.ok ? muestras : fallos).push(r.ok ? r.ms : r.estado);
  }
  return { muestras, fallos };
}

async function principal() {
  const escribirDeVerdad = process.argv.includes("--escribir-de-verdad");
  const esProduccion = BASE.includes(PRODUCCION);

  console.log("════ Latencias, percentil 95 ════");
  console.log(`  destino     : ${BASE}`);
  console.log(`  baseline    : ${PETICIONES} peticiones por clase, ${CONCURRENCIA} concurrentes`);
  console.log(`  sesiones    : ${SIDS_LECTURA.length || 1} de lectura${SID_ESCRITURA ? ", 1 de escritura" : ""}`);
  console.log("");

  if (!SID) {
    linea("✗", "sin VT_MEDIR_SID no hay sesión, y sin sesión todo responde 401.");
    console.log("  Acuña una con `apps/api/src/tools/acunar-sesion.cli.ts` y expórtala.");
    process.exit(1);
  }

  let fallos = 0;
  for (const clase of CLASES) {
    if (clase.escritura && !SID_ESCRITURA && !esProduccion && escribirDeVerdad) {
      linea("~", `${clase.nombre} (${clase.id}): NO MEDIDO — sin VT_MEDIR_SID_ESCRITURA.`);
      console.log("  Las escrituras necesitan la sesión de quien puede escribirlas (un representante empresarial).");
      continue;
    }
    if (clase.metodo !== "GET" && (esProduccion || !escribirDeVerdad)) {
      linea("~", `${clase.nombre} (${clase.id}): NO MEDIDO — crea filas.`);
      console.log(
        esProduccion
          ? "  El destino es producción: medir escrituras ensuciaría la base del cliente."
          : "  Pasa `--escribir-de-verdad` si el destino es tuyo y aceptas las filas.",
      );
      continue;
    }

    const { muestras, fallos: malas } = await medirClase(clase);
    const v = veredicto({ muestras, umbralMs: clase.umbralMs });

    if (v.cumple === null) {
      linea("~", `${clase.nombre} (${clase.id}): NO MEDIDO — ${v.motivo}`);
      if (malas.length) console.log(`  ${malas.length} respuestas de error, p. ej. ${malas[0]}`);
      continue;
    }

    const icono = v.cumple ? "✓" : "✗";
    linea(
      icono,
      `${clase.nombre} (${clase.id}): p95 ${ms(v.p95)} · umbral ${ms(clase.umbralMs)} · ${v.n} muestras`,
    );
    console.log(`    p50 ${ms(v.p50)} · p99 ${ms(v.p99)}${malas.length ? ` · ${malas.length} con error` : ""}`);
    if (!v.cumple) fallos += 1;
  }

  /*
   * EL AVISO QUE IMPIDE EL SILENCIO, y es la mitad del valor de este guion.
   *
   * Un p95 verde sobre un corpus de tres organizaciones no dice nada sobre
   * escala: dice que el producto no es lento cuando no hay nada que buscar. Sin
   * este párrafo, el informe se leería como «rendimiento cumplido» y cerraría
   * cuatro requisitos que seguirían sin saberse. Misma forma que el gate de
   * procedencia: no detecta una mentira, impide el silencio.
   */
  console.log("");
  console.log("  AVISO: esto mide el producto CON LOS DATOS QUE HAY. Un p95 verde sobre");
  console.log("  un corpus pequeño no promete nada a escala nacional; promete que sin");
  console.log("  volumen no es lento. Para que estos números cierren los requisitos hace");
  console.log("  falta medirlos contra un corpus del tamaño que el requisito supone.");
  console.log("");
  if (esperasPorLimite > 0) {
    linea("~", `${esperasPorLimite} petición(es) esperaron al límite por identidad (429 + Retry-After); esa espera no entra en ninguna muestra.`);
  }
  console.log(fallos === 0 ? "════ Ningún umbral superado ════" : `════ ${fallos} umbral(es) superado(s) ════`);
  process.exit(fallos === 0 ? 0 : 1);
}

principal().catch((e) => {
  console.error(`✗ la medición falló: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
