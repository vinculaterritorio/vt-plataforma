/**
 * Migraciones RETENIDAS, probadas con el guion ENTERO (#327).
 *
 * `migrar.test.mjs` prueba el juicio con mapas sintéticos. Aquí se prueba lo
 * que ese fichero deja fuera: que el guion de verdad, de punta a punta, NO le
 * manda a la base la migración retenida. Una función que decide bien y un
 * bucle que no la consulta dan «verde» en la primera y aplican la migración en
 * la segunda.
 *
 * Cómo: se monta un árbol desechable con una COPIA de `scripts/migrar.mjs`
 * —que localiza `db/migrations` desde su propia ruta— y tres migraciones
 * sintéticas, y se le da por `PSQL_BIN` un `psql` falso que apunta en un
 * fichero cada sentencia que recibe. No hay base: lo que se mide es qué SQL
 * sale del guion, que es exactamente lo que llegaría a producción.
 *
 * Con mapas sintéticos, por lo mismo que en `migrar.test.mjs`: si esto usara
 * `db/migrations/RETENIDAS.txt` de verdad, el día que se libere la 0092 dejaría
 * de medir nada sin ponerse rojo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { selloDeBlob } from "../migrar.mjs";

const GUION = join(dirname(fileURLToPath(import.meta.url)), "..", "migrar.mjs");

const MIGRACIONES = {
  "0001_a.sql": "-- 0001_a\nSELECT 1;\n",
  "0002_b.sql": "-- 0002_b\nSELECT 2;\n",
  "0003_c.sql": "-- 0003_c\nSELECT 3;\n",
};
const sello = (nombre) => selloDeBlob(Buffer.from(MIGRACIONES[nombre], "utf8"));
const RETIENE_LA_0002 = "# comentario\n\n0002_b.sql · espera la web · se retira esta línea al integrar la web\n";

/**
 * Un `psql` de mentira. Lee de `estado.json` los recibos que «tiene la base»,
 * y apunta ahí cada migración que el guion le manda ejecutar (su primera
 * línea) y cada recibo que le manda insertar.
 */
const PSQL_FALSO = `
import { readFileSync, writeFileSync } from "node:fs";
const estado = JSON.parse(readFileSync("estado.json", "utf8"));
const sql = readFileSync(0, "utf8");
if (/SELECT nombre, sello FROM schema_migration/.test(sql)) {
  for (const [nombre, sello] of Object.entries(estado.recibos)) console.log(nombre + "|" + sello);
} else if (/pg_advisory_lock/.test(sql)) {
  console.log("");
} else if (/INSERT INTO schema_migration/.test(sql)) {
  for (const m of sql.matchAll(/\\('([^']+)','([^']+)'\\)/g)) estado.recibos[m[1]] = m[2];
} else {
  estado.ejecutadas.push(sql.split("\\n")[0]);
}
writeFileSync("estado.json", JSON.stringify(estado));
`;

/** Monta el árbol y corre el guion. Devuelve lo que dijo y lo que le llegó a la «base». */
function migrar({ retenidas, aplicadas = [], destino, args = [] }) {
  const raiz = mkdtempSync(join(tmpdir(), "vt-retenidas-"));
  try {
    mkdirSync(join(raiz, "scripts"));
    mkdirSync(join(raiz, "db", "migrations"), { recursive: true });
    copyFileSync(GUION, join(raiz, "scripts", "migrar.mjs"));
    for (const [nombre, contenido] of Object.entries(MIGRACIONES)) {
      writeFileSync(join(raiz, "db", "migrations", nombre), contenido);
    }
    writeFileSync(
      join(raiz, "db", "migrations", "SELLOS.txt"),
      Object.keys(MIGRACIONES).map((n) => `${sello(n)}  ${n}`).join("\n") + "\n",
    );
    if (retenidas !== undefined) writeFileSync(join(raiz, "db", "migrations", "RETENIDAS.txt"), retenidas);
    writeFileSync(join(raiz, "psql-falso.mjs"), PSQL_FALSO);
    writeFileSync(
      join(raiz, "estado.json"),
      JSON.stringify({ recibos: Object.fromEntries(aplicadas.map((n) => [n, sello(n)])), ejecutadas: [] }),
    );

    const entorno = { ...process.env, PSQL_BIN: "node psql-falso.mjs", DATABASE_MIGRATION_URL: "postgresql://vt_migrator@destino.invalid/vt" };
    delete entorno.VT_DESTINO;
    if (destino !== undefined) entorno.VT_DESTINO = destino;
    // El directorio de trabajo es el árbol: así `PSQL_BIN` no lleva ninguna
    // ruta, que el guion partiría por los espacios si los tuviera.
    const r = spawnSync(process.execPath, [join(raiz, "scripts", "migrar.mjs"), ...args], {
      cwd: raiz,
      env: entorno,
      encoding: "utf8",
    });
    const estado = JSON.parse(readFileSync(join(raiz, "estado.json"), "utf8"));
    return {
      salida: r.status,
      dijo: `${r.stdout}\n${r.stderr}`,
      ejecutadas: estado.ejecutadas,
      recibos: Object.keys(estado.recibos).sort(),
    };
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
}

// ─────────────────────────────────────────────────────────── en producción

test("PRODUCCIÓN: la retenida NO se aplica, se nombra con su motivo, y las demás sí — el hueco", () => {
  const r = migrar({ retenidas: RETIENE_LA_0002, destino: "produccion", args: ["--aplicar"] });
  assert.equal(r.salida, 0, r.dijo);
  // Lo que importa: a la base le llegaron la 0001 y la 0003, y NO la 0002.
  assert.deepEqual(r.ejecutadas, ["-- 0001_a", "-- 0003_c"]);
  assert.deepEqual(r.recibos, ["0001_a.sql", "0003_c.sql"]);
  assert.match(r.dijo, /retenida: 0002_b\.sql/);
  assert.match(r.dijo, /espera la web/);
  assert.match(r.dijo, /se retira esta línea al integrar la web/);
  assert.match(r.dijo, /Al día salvo 1 retenida\(s\)/);
});

test("PRODUCCIÓN, ensayo: no ejecuta nada y lista la retenida como «retenida», aparte de las que faltan", () => {
  const r = migrar({ retenidas: RETIENE_LA_0002, destino: "produccion" });
  assert.equal(r.salida, 0, r.dijo);
  assert.deepEqual(r.ejecutadas, []);
  assert.match(r.dijo, /Faltan 2, en este orden/);
  assert.match(r.dijo, /retenida: 0002_b\.sql/);
  assert.doesNotMatch(r.dijo, /· 0002_b\.sql/, "la retenida no puede figurar entre las que se aplicarían");
  assert.match(r.dijo, /ENSAYO/);
});

test("PRODUCCIÓN, ya con el hueco: «Al día salvo 1 retenida(s)», no «Al día» a secas; y sale con 0", () => {
  const r = migrar({ retenidas: RETIENE_LA_0002, aplicadas: ["0001_a.sql", "0003_c.sql"], destino: "produccion", args: ["--aplicar"] });
  assert.equal(r.salida, 0, r.dijo);
  assert.deepEqual(r.ejecutadas, []);
  assert.match(r.dijo, /Al día salvo 1 retenida\(s\)/);
  assert.match(r.dijo, /retenida: 0002_b\.sql/);
  assert.doesNotMatch(r.dijo, /Al día: no falta ninguna/);
});

test("PRODUCCIÓN, al liberarla: retirada la línea, se aplica aunque las posteriores ya estén", () => {
  const r = migrar({ retenidas: "# nada retenido\n", aplicadas: ["0001_a.sql", "0003_c.sql"], destino: "produccion", args: ["--aplicar"] });
  assert.equal(r.salida, 0, r.dijo);
  assert.deepEqual(r.ejecutadas, ["-- 0002_b"]);
  assert.deepEqual(r.recibos, ["0001_a.sql", "0002_b.sql", "0003_c.sql"]);
});

// ──────────────────────────────────────────────────── en cualquier otro destino

test("COPIA: la misma retenida SÍ se aplica, y se dice que está retenida en producción", () => {
  const r = migrar({ retenidas: RETIENE_LA_0002, destino: "copia:vt_ensayo", args: ["--aplicar"] });
  assert.equal(r.salida, 0, r.dijo);
  assert.deepEqual(r.ejecutadas, ["-- 0001_a", "-- 0002_b", "-- 0003_c"]);
  assert.deepEqual(r.recibos, ["0001_a.sql", "0002_b.sql", "0003_c.sql"]);
  assert.match(r.dijo, /retenida\(s\) en producción y AQUÍ se aplica/);
  assert.doesNotMatch(r.dijo, /Al día salvo/);
});

test("SIN DESTINO declarado (una base local): se aplican todas, como siempre", () => {
  const r = migrar({ retenidas: RETIENE_LA_0002, args: ["--aplicar"] });
  assert.equal(r.salida, 0, r.dijo);
  assert.deepEqual(r.ejecutadas, ["-- 0001_a", "-- 0002_b", "-- 0003_c"]);
});

test("COPIA con --como-produccion: se trata como producción y la retenida se salta (el ensayo del runbook)", () => {
  const r = migrar({ retenidas: RETIENE_LA_0002, destino: "copia:vt_ensayo", args: ["--aplicar", "--como-produccion"] });
  assert.equal(r.salida, 0, r.dijo);
  assert.deepEqual(r.ejecutadas, ["-- 0001_a", "-- 0003_c"]);
  assert.match(r.dijo, /Al día salvo 1 retenida\(s\)/);
});

test("COPIA: que la retenida ya esté aplicada ahí NO es un error (ahí se aplican todas)", () => {
  const r = migrar({ retenidas: RETIENE_LA_0002, aplicadas: Object.keys(MIGRACIONES), destino: "copia:vt_ensayo", args: ["--aplicar"] });
  assert.equal(r.salida, 0, r.dijo);
  assert.match(r.dijo, /Al día: no falta ninguna/);
});

// ───────────────────────────────────────────────────── el fichero, mal escrito

test("rojo: RETENIDAS.txt nombra una migración que NO existe — en cualquier destino, y sin tocar la base", () => {
  for (const destino of ["produccion", "copia:vt_ensayo", undefined]) {
    const r = migrar({ retenidas: "0002_bb.sql · espera la web · al integrarla\n", destino, args: ["--aplicar"] });
    assert.equal(r.salida, 1, `${destino}: ${r.dijo}`);
    assert.match(r.dijo, /0002_bb\.sql, que NO existe/);
    assert.match(r.dijo, /NO se ha tocado la base/);
    assert.deepEqual(r.ejecutadas, [], `${destino}: con el fichero mal no se aplica nada`);
  }
});

test("rojo: RETENIDAS.txt retiene una migración YA APLICADA en producción", () => {
  const r = migrar({ retenidas: RETIENE_LA_0002, aplicadas: ["0001_a.sql", "0002_b.sql"], destino: "produccion", args: ["--aplicar"] });
  assert.equal(r.salida, 1, r.dijo);
  assert.match(r.dijo, /0002_b\.sql, que YA está aplicada/);
  assert.deepEqual(r.ejecutadas, [], "ni siquiera la 0003: primero se arregla el fichero");
});

test("rojo: una línea sin motivo, o sin decir qué la libera, no vale", () => {
  for (const linea of ["0002_b.sql\n", "0002_b.sql · espera la web\n", "0002_b.sql ·  · al integrarla\n"]) {
    const r = migrar({ retenidas: linea, destino: "produccion", args: ["--aplicar"] });
    assert.equal(r.salida, 1, `${JSON.stringify(linea)}: ${r.dijo}`);
    assert.match(r.dijo, /RETENIDAS\.txt, línea 1/);
    assert.deepEqual(r.ejecutadas, []);
  }
});

test("sin RETENIDAS.txt todo sigue como antes, también en producción", () => {
  const r = migrar({ retenidas: undefined, destino: "produccion", args: ["--aplicar"] });
  assert.equal(r.salida, 0, r.dijo);
  assert.deepEqual(r.ejecutadas, ["-- 0001_a", "-- 0002_b", "-- 0003_c"]);
  assert.doesNotMatch(r.dijo, /retenida/);
});
