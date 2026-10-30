#!/usr/bin/env node
/**
 * Mide el tiempo hasta el PRIMER RESULTADO ÚTIL de la asistencia de IA,
 * por el camino del producto y con el proveedor real.
 *
 * ──────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * La obligación de servicio dice «señal o primer resultado útil ~5–8 s en
 * condiciones normales». La señal —la pantalla anuncia que la asistencia está
 * trabajando en cuanto se pulsa el botón (`NeedAssistant.tsx`: región
 * `role="status"`, `aria-busy` y botón en estado de carga)— vive en la
 * interfaz y es inmediata. Lo que faltaba medir es la otra mitad del «o»:
 * cuánto tarda de verdad el primer resultado útil cuando el proveedor ES REAL,
 * por el mismo camino que recorre una persona: HTTP, catálogo, adaptador,
 * proveedor, validación, linaje.
 *
 * Nada de llamar a Google por su cuenta: eso acreditó un 200 de red, no el
 * producto (lección del humo anterior, `smoke-asistente.cli.ts`). Aquí cada
 * muestra es una petición autenticada contra el API del stack local, con el
 * texto sintético que la creó. Con el nivel gratuito del proveedor, el texto
 * se usa para mejorar sus productos (VT-AI-PRIV-002): por eso el cuerpo de la
 * necesidad se marca como fila de medición y no lleva nada de ningún tenant.
 *
 * ────────────────────────────────── LA MUESTRA, QUE ES UNA DECISIÓN DECLARADA
 *
 *   · N = 12 peticiones, secuenciales. Ni concurrentes: el límite de peticiones
 *     es por identidad, y medir contra el limitador no mide al servidor.
 *     Ni 30 (el mínimo de `medir-latencias.mjs`): cada muestra gasta cuota REAL
 *     del nivel gratuito, que tiene techo diario. Doce muestras sobre un techo
 *     de 8 000 ms con latencias de segundos distinguen «cómodamente dentro»
 *     de «fuera»; no pretendan más que eso.
 *
 * **Lo que cuesta si está mal:** 12 muestras no dan percentiles finos: el p95
 * por rango más cercano es la muestra 12 ordenada, o sea el máximo. Una cola
 * larga y rara se disimularía. El día que la asistencia tenga uso real, esto se
 * vuelve a medir con el volumen que haya.
 *
 * ─────────────────────────── QUÉ CUENTA COMO MUESTRA, Y QUÉ NO
 *
 *   · Cuenta: 2xx cuyo cuerpo trae al menos UNA sugerencia. Un 200 con cero
 *     sugerencias no es un «primer resultado útil»: es una respuesta vacía.
 *   · No cuenta: 503 de asistencia no disponible (cuota agotada, caída) — se
 *     informa aparte, porque «el proveedor no respondió» no es latencia.
 *   · No cuenta: cualquier otro error. Un 401 tarda dos milisegundos y
 *     metido en el percentil mediría la velocidad a la que el producto dice
 *     que no.
 *
 * Uso:
 *
 *     SID=$(pnpm --dir apps/api exec tsx src/tools/acunar-sesion.cli.ts <identityId> <orgId> representante_empresarial)
 *     VT_MEDIR_SID=$SID node scripts/medir-asistencia-ia.mjs
 *
 * La sesión tiene que poder pedir asistencia: `need.update` (representante
 * empresarial o gestor institucional, en su organización). El guion crea UNA
 * necesidad borrador sintética en esa organización y sobre ella pide la
 * asistencia N veces; la necesidad queda en la base (lo dice el recibo).
 */
import { writeFileSync } from "node:fs";
import { percentil, veredicto } from "./percentiles.mjs";

const BASE = process.env.VT_MEDIR_BASE ?? "http://localhost:3001";
const SID = process.env.VT_MEDIR_SID ?? "";
const N = Number(process.env.VT_MEDIR_N ?? 12);
const MINIMO = Number(process.env.VT_MEDIR_MIN ?? 10);
/* «~5–8 s»: el techo de la franja es lo que se acredita contra. */
const UMBRAL_MS = Number(process.env.VT_MEDIR_UMBRAL ?? 8000);
const RECIBO = process.env.VT_MEDIR_RECIBO ?? "";
const MARCA = `medición de asistencia IA ${new Date().toISOString()}`;

const linea = (icono, texto) => console.log(`${icono} ${texto}`);
const ms = (v) => (v == null ? "—" : `${v} ms`);
const dormir = (msEspera) => new Promise((ok) => setTimeout(ok, msEspera));

async function fetchJson(ruta, opciones = {}) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), 60_000);
  const empezo = Date.now();
  try {
    const r = await fetch(`${BASE}${ruta}`, {
      ...opciones,
      headers: { cookie: `vt_sid=${SID}`, ...(opciones.headers ?? {}) },
      signal: control.signal,
    });
    let cuerpo = null;
    try {
      cuerpo = await r.json();
    } catch {
      /* un cuerpo que no es JSON se informa como null */
    }
    return { estado: r.status, cuerpo, ms: Date.now() - empezo, retryAfter: Number(r.headers.get("retry-after")) || null };
  } catch {
    return { estado: 0, cuerpo: null, ms: Date.now() - empezo, retryAfter: null };
  } finally {
    clearTimeout(reloj);
  }
}

async function crearNecesidadSintetica() {
  const r = await fetchJson("/api/v1/needs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: `${MARCA}`,
      description:
        "Texto sintético creado por scripts/medir-asistencia-ia.mjs. Una cooperativa " +
        "ficticia de la Región de Ñuble pierde parte de su cosecha de frambuesa por " +
        "falta de secado y busca apoyo técnico para un prototipo de secador solar de " +
        "bajo costo. No contiene datos de ninguna organización real.",
    }),
  });
  const id = r.cuerpo?.id ?? null;
  if (r.estado !== 201 || !id) {
    linea("✗", `no se pudo crear la necesidad sintética: HTTP ${r.estado}.`);
    console.log(`  cuerpo: ${JSON.stringify(r.cuerpo)?.slice(0, 300) ?? "(sin cuerpo)"}`);
    console.log("  La sesión tiene que ser de quien puede crear necesidades (need.create).");
    process.exit(1);
  }
  return { id, creadaEnMs: r.ms };
}

/*
 * Una petición de asistencia. 503 = proveedor no disponible (no es muestra);
 * 429 = límite por identidad: se espera lo que dice Retry-Atér y se repite,
 * y esa espera no entra en la muestra.
 */
async function unaAsistencia(id, intento = 0) {
  const r = await fetchJson(`/api/v1/needs/${id}/actions/structure-with-ai`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  if (r.estado === 429 && intento < 5) {
    await dormir(((r.retryAfter ?? 1) + 1) * 1000);
    return unaAsistencia(id, intento + 1);
  }
  const sugerencias = Array.isArray(r.cuerpo?.suggestions) ? r.cuerpo.suggestions.length : 0;
  return { ...r, sugerencias };
}

async function principal() {
  console.log("════ Asistencia de IA — primer resultado útil ════");
  console.log(`  destino : ${BASE}`);
  console.log(`  muestras: ${N} secuenciales (mínimo declarado: ${MINIMO})`);
  console.log(`  umbral  : ${ms(UMBRAL_MS)} («señal o primer resultado útil ~5–8 s»)`);
  console.log("");

  if (!SID) {
    linea("✗", "sin VT_MEDIR_SID no hay sesión, y sin sesión todo responde 401.");
    console.log("  Acuña una con `apps/api/src/tools/acunar-sesion.cli.ts` y expórtala.");
    process.exit(1);
  }

  const { id } = await crearNecesidadSintetica();
  linea("•", `necesidad sintética ${id} creada en la organización de la sesión.`);

  const muestras = [];
  const vacias = [];
  const noDisponible = [];
  const fallos = [];
  for (let i = 0; i < N; i++) {
    const r = await unaAsistencia(id);
    if (r.estado >= 200 && r.estado < 300 && r.sugerencias > 0) {
      muestras.push(r.ms);
      process.stdout.write(`  ${i + 1}/${N} … ${r.ms} ms (${r.sugerencias} sugerencias)\n`);
    } else if (r.estado === 503) {
      noDisponible.push(r.ms);
      process.stdout.write(`  ${i + 1}/${N} … 503 asistencia no disponible (${r.ms} ms)\n`);
    } else if (r.estado >= 200 && r.estado < 300) {
      vacias.push(r.ms);
      process.stdout.write(`  ${i + 1}/${N} … 2xx sin sugerencias (${r.ms} ms)\n`);
    } else {
      fallos.push({ estado: r.estado, ms: r.ms });
      process.stdout.write(`  ${i + 1}/${N} … HTTP ${r.estado} (${r.ms} ms)\n`);
    }
  }
  console.log("");

  const v = veredicto({ muestras, umbralMs: UMBRAL_MS, minimoMuestras: MINIMO });
  const recibo = {
    medidoEl: new Date().toISOString(),
    destino: BASE,
    necesidadSinteticaId: id,
    umbralMs: UMBRAL_MS,
    pedidas: N,
    muestras,
    p50: v.p50 ?? percentil(muestras, 50),
    p95: v.p95 ?? percentil(muestras, 95),
    maximo: muestras.length ? Math.max(...muestras) : null,
    respuestasVacias: vacias,
    noDisponible: noDisponible.length,
    fallos,
    cumple: v.cumple,
    sinMedir: v.cumple === null ? v.motivo : null,
    nota: "Texto sintético a propósito: con el nivel gratuito del proveedor el contenido se usa para mejorar sus productos (VT-AI-PRIV-002). La necesidad creada queda en la base local.",
  };

  if (v.cumple === null) {
    linea("~", `NO MEDIDO — ${v.motivo}.`);
    if (noDisponible.length) console.log(`  ${noDisponible.length} peticiones con asistencia no disponible (503).`);
    if (fallos.length) console.log(`  ${fallos.length} respuestas de error, p. ej. HTTP ${fallos[0].estado}.`);
  } else {
    linea(v.cumple ? "✓" : "✗", `p95 ${ms(v.p95)} · umbral ${ms(UMBRAL_MS)} · ${v.n} muestras`);
    console.log(`    p50 ${ms(v.p50)} · máximo ${ms(recibo.maximo)}`);
    if (noDisponible.length) console.log(`    ${noDisponible.length} petición(es) con asistencia no disponible (503), fuera del percentil`);
    if (vacias.length) console.log(`    ${vacias.length} respuesta(s) 2xx sin sugerencias, fuera del percentil`);
    if (fallos.length) console.log(`    ${fallos.length} respuesta(s) de error: ${fallos.map((f) => `HTTP ${f.estado}`).join(", ")}`);
  }

  const json = `${JSON.stringify(recibo, null, 2)}\n`;
  if (RECIBO) {
    writeFileSync(RECIBO, json);
    linea("•", `recibo escrito en ${RECIBO}`);
  } else {
    console.log("\n── recibo ──");
    process.stdout.write(json);
  }
  process.exit(v.cumple === false ? 1 : 0);
}

principal().catch((error) => {
  console.error(`medición abortada: ${error?.message ?? error}`);
  process.exit(2);
});
