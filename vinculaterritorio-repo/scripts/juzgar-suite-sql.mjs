#!/usr/bin/env node
/**
 * Juzga la salida de una suite de `db/tests` sin que haga falta un humano.
 *
 * Sólo `cross-tenant.sql` imprime veredictos («PASA VT-TST-…», «FALLA VT-TST-…»).
 * Las otras nueve usan otra convención: rotulan cada bloque con
 *
 *     === (3) DEBE FALLAR: corregir lo ya registrado ===
 *     === (1) EL LADO QUE DEBE PASAR: una llamada con su consumo ===
 *
 * y llevan `ON_ERROR_STOP off` a propósito, porque atacan la base esperando que
 * el motor rechace cosas. El resultado es que psql termina en 0 pase lo que
 * pase: en CI esas nueve estarían siempre en verde sin comprobar nada, que es la
 * misma forma de teatro que este proyecto ya se encontró con ocho archivos de
 * prueba excluidos del marcador.
 *
 * Lo que hace este juez es leer la convención que ya existe:
 *
 *   · un bloque «DEBE FALLAR» tiene que producir al menos un ERROR del motor;
 *   · un bloque «DEBE FALLAR EN SILENCIO» es lo contrario: RLS no rechaza, deja
 *     la fila fuera de alcance y el UPDATE afecta a cero filas. Un ERROR ahí
 *     sería tan malo como un UPDATE 1;
 *   · un bloque «DEBE PASAR» no puede producir ninguno;
 *   · una suite sin veredictos ni bloques rotulados no se da por buena: no se
 *     distingue de una que no llegó a ejecutarse.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * POR QUÉ LOS ERRORES SE UBICAN POR NÚMERO DE LÍNEA Y NO POR ORDEN DE APARICIÓN
 *
 * La primera versión miraba en qué bloque caía cada ERROR según el orden del
 * texto, con la salida capturada como `psql … 2>&1`. Eso es una carrera: psql
 * escribe los resultados por stdout y los errores por stderr, y cuando stdout es
 * una tubería va en bloques mientras stderr sale sin buffer. Medido sobre cinco
 * corridas de la MISMA suite contra bases idénticas: 7/7, 5/7, 6/7, 7/7, 7/7.
 * El error del bloque 5 aparecía dentro del 6 y se reportaban dos defectos en
 * M06 que no existen.
 *
 * Un CI que falla un tercio de las veces sin motivo es peor que no tener CI:
 * enseña a ignorarlo. Así que los errores no se ubican por dónde salieron sino
 * por el número de línea que el propio psql pone delante —`psql:<stdin>:39:
 * ERROR: …`—, contrastado con las líneas del archivo .sql. Eso no depende del
 * buffering de nadie.
 *
 * Las señales que viven en stdout —los rótulos y los «UPDATE 0»— sí se leen por
 * orden, y eso es seguro: mezclar stderr puede intercalar líneas entre ellas,
 * pero no reordenar stdout consigo mismo.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Uso:  psql … -f - < db/tests/m12-….sql 2>&1 | node scripts/juzgar-suite-sql.mjs db/tests/m12-….sql
 * Sale 0 si la suite pasa, 1 si no.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const ruta = process.argv[2];
if (!ruta) {
  process.stderr.write("uso: juzgar-suite-sql.mjs <ruta del .sql>\n");
  process.exit(2);
}
const nombre = basename(ruta);

const ROTULO_SQL = /^\s*\\echo\s+'===\s*(?:\(\d+\)\s*)?(.*?)\s*==='/;
const ROTULO_SALIDA = /^===\s*(?:\(\d+\)\s*)?(.*?)\s*===\s*$/;
const ERROR_MOTOR = /^psql:[^:]*:(\d+):\s*ERROR:\s*(.*)$/;
/** Un veredicto explícito: «FALLA VT-…». No casa con «DEBE FALLAR:». */
const VEREDICTO_MAL = /(?:^|[\s|])FALLA\s+\S/;
const VEREDICTO_BIEN = /(?:^|[\s|])PASA\s+\S/;
const CERO_FILAS = /^(UPDATE|DELETE|INSERT)\s+0(\s+0)?\s*$/;

/**
 * Un ERROR que no es del control que se prueba sino del destrozo que dejó el
 * anterior. Contarlo como «el bloque falló bien» daría por bueno un bloque que
 * ni siquiera llegó a ejecutar su sentencia.
 */
const ARRASTRE = [/current transaction is aborted/i, /savepoint ".*" does not exist/i];

// ── Los bloques salen del ARCHIVO, con sus rangos de línea ───────────────────
const lineasSql = readFileSync(ruta, "utf8").split(/\r?\n/);
const bloques = [];
lineasSql.forEach((linea, i) => {
  const m = ROTULO_SQL.exec(linea);
  if (!m || !m[1]) return;
  const bloque = {
    titulo: m[1],
    desde: i + 1, // psql cuenta desde 1
    hasta: Infinity,
    errores: [],
    arrastre: [],
    ceroFilas: false,
  };
  if (bloques.length) bloques[bloques.length - 1].hasta = bloque.desde;
  bloques.push(bloque);
});

const paraLinea = (n) => bloques.find((b) => n >= b.desde && n < b.hasta);

// ── Las señales salen de la SALIDA ───────────────────────────────────────────
let texto = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (t) => (texto += t));
process.stdin.on("end", () => {
  let veredictosBien = 0;
  const veredictosMal = [];
  let enCurso = null; // sólo para señales de stdout
  const erroresSueltos = [];
  // Todas las líneas con ERROR, para poder decir DÓNDE cayeron cuando un bloque
  // sale marcado. Sin esto, «no fue rechazado por el motor» no se distingue de
  // «lo rechazó y yo lo atribuí a otro bloque», y esa confusión ya costó dos
  // defectos inventados en M06.
  const vistos = [];

  for (const linea of texto.split(/\r?\n/)) {
    const rotulo = ROTULO_SALIDA.exec(linea);
    if (rotulo) {
      enCurso = bloques.find((b) => b.titulo === rotulo[1]) ?? null;
      continue;
    }
    if (VEREDICTO_MAL.test(linea)) {
      veredictosMal.push(linea.trim());
      continue;
    }
    if (VEREDICTO_BIEN.test(linea)) {
      veredictosBien += 1;
      continue;
    }
    if (enCurso && CERO_FILAS.test(linea.trim())) enCurso.ceroFilas = true;

    const error = ERROR_MOTOR.exec(linea);
    if (!error) continue;
    vistos.push(Number(error[1]));
    const bloque = paraLinea(Number(error[1]));
    if (!bloque) {
      erroresSueltos.push(`línea ${error[1]}: ${error[2]}`);
    } else if (ARRASTRE.some((r) => r.test(error[2]))) {
      bloque.arrastre.push(error[2]);
    } else {
      bloque.errores.push(error[2]);
    }
  }

  const problemas = [...erroresSueltos.map((e) => `error fuera de todo bloque — ${e}`)];

  // Camino 1: la suite imprime veredictos (cross-tenant.sql).
  if (veredictosBien > 0 || veredictosMal.length > 0) {
    problemas.push(...veredictosMal);
    if (veredictosBien === 0) problemas.push("imprimió veredictos y ninguno fue PASA");
    return informar(problemas, `${veredictosBien} PASA, ${veredictosMal.length} FALLA`);
  }

  // Camino 2: la suite rotula bloques (las otras nueve).
  const rotulados = bloques.filter((b) => /DEBE\s+(FALLAR|PASAR)/i.test(b.titulo));
  if (rotulados.length === 0) {
    return informar(
      [...problemas, "no imprimió ni un veredicto ni un bloque rotulado: no se puede juzgar"],
      "0 bloques",
    );
  }

  let bien = 0;
  for (const bloque of rotulados) {
    const enSilencio = /EN\s+SILENCIO/i.test(bloque.titulo);
    const debeFallar = /DEBE\s+FALLAR/i.test(bloque.titulo) && !enSilencio;

    if (enSilencio) {
      if (bloque.errores.length > 0) {
        problemas.push(`«${bloque.titulo}» debía fallar en silencio y el motor dio: ${bloque.errores[0]}`);
      } else if (!bloque.ceroFilas) {
        problemas.push(`«${bloque.titulo}» no afectó a cero filas: el silencio no era silencio`);
      } else bien += 1;
      continue;
    }

    if (debeFallar && bloque.errores.length === 0) {
      problemas.push(
        `«${bloque.titulo}» (líneas ${bloque.desde}-${bloque.hasta === Infinity ? "fin" : bloque.hasta}) ` +
          `no fue rechazado por el motor` +
          (bloque.arrastre.length ? " (sólo arrastre de un bloque anterior)" : "") +
          (vistos.length ? ` — hubo ERROR en las líneas ${vistos.join(", ")}` : " — ningún ERROR en toda la salida"),
      );
    } else if (!debeFallar && bloque.errores.length > 0) {
      problemas.push(`«${bloque.titulo}» debía pasar y dio: ${bloque.errores[0]}`);
    } else if (bloque.arrastre.length > 0) {
      problemas.push(
        `«${bloque.titulo}» arrastra una transacción abortada: no llegó a ejecutar lo suyo`,
      );
    } else bien += 1;
  }

  informar(problemas, `${bien} de ${rotulados.length} bloques`);
});

function informar(problemas, resumen) {
  if (problemas.length === 0) {
    process.stdout.write(`${nombre}: ${resumen}\n`);
    process.exit(0);
  }
  process.stdout.write(`${nombre}: ${resumen} — ${problemas.length} problema(s)\n`);
  for (const p of problemas) process.stdout.write(`    · ${p}\n`);
  process.exit(1);
}
