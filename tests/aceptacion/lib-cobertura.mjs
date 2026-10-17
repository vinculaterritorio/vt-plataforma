/**
 * Motor de la cobertura de aceptación 1:1 contra `definicion/` (ANX-01 + ANX-02).
 *
 * La fuente de verdad de QUÉ hay que demostrar es `requisitos.json` (367
 * requisitos VT-*, con prioridad, obligación normalizada y criterio operacional
 * del RTM). La fuente de verdad de QUÉ se demuestra son los propios ficheros
 * de prueba del repositorio, escaneados aquí. `cobertura.test.mjs` afirma la
 * correspondencia; `reporte.mjs` la vuelca en tabla.
 *
 * Reglas de clasificación, por requisito:
 *
 *   verde             · tiene prueba dedicada en un directorio `aceptacion/`
 *                       (apps/api/src/aceptacion, apps/web/src/aceptacion,
 *                       apps/web/e2e/aceptacion) donde su ID aparece en el
 *                       nombre de al menos un `it`/`test`. Una mención en
 *                       comentario NO cuenta.
 *   xfail-documentado · su ID aparece en un `it.skip`/`test.skip` de un
 *                       fichero dedicado y esa línea nombra su issue `#N`.
 *   verde-via-existente · un test preexistente de las suites vigentes lleva el
 *                       ID en el nombre de un `it`/`describe` (no basta un
 *                       comentario).
 *   mencionado        · el ID aparece en algún test preexistente, pero sólo en
 *                       prosa/comentario. No cuenta como cobertura.
 *   bloqueado         · entrada manual en `bloqueados.json` con `razon` e
 *                       `issue`, para obligaciones que ninguna prueba
 *                       automatizada puede demostrar (p. ej. operación de
 *                       despliegue). Cuenta como justificado, no como verde.
 *   sin-cobertura     · todo lo demás. Un P0 así pone el trinquete en rojo.
 *
 * Un requisito puede tener varias pruebas; manda la clasificación más fuerte
 * en el orden: verde > xfail-documentado > verde-via-existente > mencionado >
 * bloqueado > sin-cobertura.
 */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ID_VT = /VT-[A-Z0-9]+(?:-[A-Z0-9]+)*-\d{3}/g;

/** Directorios de pruebas DEDICADAS de aceptación. */
const DEDICADOS = [
  "apps/api/src/aceptacion",
  "apps/web/src/aceptacion",
  "apps/web/e2e/aceptacion",
];

/** Suites vigentes que pueden demostrar una obligación sin ser aceptación. */
const EXISTENTES = [
  "apps/api/src",
  "apps/web/src/__tests__",
  "apps/web/src/components",
  "apps/web/e2e",
];

const ES_PRUEBA = (p) =>
  /\.(test|spec)\.(ts|tsx|js|jsx|mjs)$/.test(p) && !p.includes("node_modules");

function archivosBajo(dir, acc = []) {
  const abs = join(RAIZ, dir);
  if (!existsSync(abs)) return acc;
  for (const e of readdirSync(abs, { withFileTypes: true })) {
    const p = join(abs, e.name);
    if (e.isDirectory()) archivosBajo(relative(RAIZ, p), acc);
    else if (ES_PRUEBA(e.name)) acc.push(p);
  }
  return acc;
}

/** Los IDs VT- mencionados en un fichero, con la línea donde aparecen. */
function mencionesDe(archivo) {
  const texto = readFileSync(archivo, "utf8");
  const porId = new Map();
  texto.split("\n").forEach((linea, i) => {
    for (const m of linea.matchAll(ID_VT)) {
      const id = m[0];
      if (!porId.has(id)) porId.set(id, []);
      porId.get(id).push({ linea: i + 1, texto: linea.trim() });
    }
  });
  return porId;
}

const RE_IT = /\b(?:it|test)\s*\(\s*["'`][^"'`]*\b/;
const RE_SKIP = /\b(?:it|test)\.skip\s*\(\s*["'`][^"'`]*\b/;
const RE_ISSUE = /#\d{1,4}\b/;

export function calcularCobertura() {
  const requisitos = JSON.parse(
    readFileSync(join(RAIZ, "tests/aceptacion/requisitos.json"), "utf8"),
  );
  const bloqueados = existsSync(join(RAIZ, "tests/aceptacion/bloqueados.json"))
    ? JSON.parse(readFileSync(join(RAIZ, "tests/aceptacion/bloqueados.json"), "utf8"))
    : {};

  const dedicados = DEDICADOS.flatMap((d) => archivosBajo(d));
  const existentes = EXISTENTES.flatMap((d) => archivosBajo(d)).filter(
    (p) => !dedicados.some((d) => d === p),
  );

  /** @type {Map<string, object>} */
  const hallazgos = new Map(requisitos.map((r) => [r.id, { requisito: r }]));

  const anota = (id, datos) => {
    const h = hallazgos.get(id);
    if (!h) return; // mención a un ID que no está en el baseline: no se anota aquí
    const fuerza = ["verde", "xfail-documentado", "verde-via-existente", "mencionado", "sin-cobertura"];
    if (!h.cobertura || fuerza.indexOf(datos.estado) < fuerza.indexOf(h.cobertura.estado)) {
      h.cobertura = datos;
    }
  };

  for (const archivo of dedicados) {
    const rel = relative(RAIZ, archivo).split("\\").join("/");
    for (const [id, menciones] of mencionesDe(archivo)) {
      const enSkip = menciones.find((m) => RE_SKIP.test(m.texto) && m.texto.includes(id));
      const enIt = menciones.find((m) => RE_IT.test(m.texto) && !/\.skip/.test(m.texto) && m.texto.includes(id));
      if (enSkip) {
        const issue = (enSkip.texto.match(RE_ISSUE) ?? [null])[0];
        anota(id, {
          estado: "xfail-documentado",
          prueba: rel,
          linea: enSkip.linea,
          issue,
          detalle: enSkip.texto,
          faltaIssue: !issue,
        });
      } else if (enIt) {
        anota(id, { estado: "verde", prueba: rel, linea: enIt.linea, detalle: enIt.texto });
      }
      // Una mención suelta (comentario, docstring) NO cuenta: la cobertura se
      // demuestra nombrando el requisito en un it/test, no hablando de él.
    }
  }

  for (const archivo of existentes) {
    const rel = relative(RAIZ, archivo).split("\\").join("/");
    for (const [id, menciones] of mencionesDe(archivo)) {
      const enNombre = menciones.find((m) => RE_IT.test(m.texto) || /\bdescribe\s*\(/.test(m.texto));
      if (enNombre) {
        anota(id, { estado: "verde-via-existente", prueba: rel, linea: enNombre.linea, detalle: enNombre.texto });
      } else {
        anota(id, { estado: "mencionado", prueba: rel, linea: menciones[0].linea });
      }
    }
  }

  for (const [id, b] of Object.entries(bloqueados)) {
    if (!hallazgos.has(id)) continue;
    const justificacion = b.issue || b.doc;
    anota(id, {
      estado: "bloqueado",
      razon: b.razon,
      issue: b.issue ?? null,
      doc: b.doc ?? null,
      faltaIssue: !justificacion || (!RE_ISSUE.test(String(justificacion)) && !/^gobernanza\//.test(String(justificacion))),
      faltaRazon: !b.razon || b.razon.trim().length < 10,
    });
  }

  for (const [id, h] of hallazgos) {
    if (!h.cobertura) h.cobertura = { estado: "sin-cobertura" };
  }

  return { requisitos, hallazgos, dedicados, existentes };
}

export function resumenPorPrioridad(requisitos, hallazgos) {
  const niveles = ["P0", "P0/P1", "P1", "P2"];
  const resumen = {};
  for (const nivel of niveles) {
    const ids = requisitos.filter((r) => r.prioridad === nivel).map((r) => r.id);
    const conteo = { total: ids.length, verde: 0, xfail: 0, viaExistente: 0, mencionado: 0, bloqueado: 0, sinCobertura: 0 };
    for (const id of ids) {
      const e = hallazgos.get(id).cobertura.estado;
      if (e === "verde") conteo.verde++;
      else if (e === "xfail-documentado") conteo.xfail++;
      else if (e === "verde-via-existente") conteo.viaExistente++;
      else if (e === "mencionado") conteo.mencionado++;
      else if (e === "bloqueado") conteo.bloqueado++;
      else conteo.sinCobertura++;
    }
    resumen[nivel] = conteo;
  }
  return resumen;
}
