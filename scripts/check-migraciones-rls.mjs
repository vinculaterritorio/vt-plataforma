#!/usr/bin/env node
/**
 * Una migración que lee o toca filas no puede hacerlo «a ciegas» — #339, LEARN-061.
 *
 * EL DEFECTO. `vt_migrator` es dueño de las tablas y, por `FORCE ROW LEVEL
 * SECURITY`, está sujeto a sus políticas. Sin inquilino fijado ve 0 filas. Así:
 *
 *   · `ADD CONSTRAINT … FOREIGN KEY` y `VALIDATE CONSTRAINT` terminan con
 *     `convalidated = true` sin haber mirado ninguna fila que la viole;
 *   · un `UPDATE`, un `DELETE` o un `INSERT … SELECT` de limpieza tocan 0 filas
 *     en silencio.
 *
 * Reproducido dos veces sobre PostgreSQL 18.6 (diseño de #335, §6.2 y §13.3).
 *
 * LA REGLA. Toda migración NUEVA que añada o valide una clave foránea, o que
 * haga `UPDATE`, `DELETE` o `INSERT … SELECT`, lleva
 *
 *     SET LOCAL row_security = off;
 *
 * Con eso, si el rol no puede saltarse la RLS, la sentencia FALLA en vez de ver
 * 0 filas: el silencio pasa a ser un error. No se intenta adivinar qué tablas
 * están forzadas —varias migraciones lo hacen en bucle y un análisis estático
 * se equivocaría hacia el lado peligroso—: la regla es más ancha a propósito.
 *
 * LA SALIDA, ESCRITA. Si de verdad no aplica (la tabla nace en esa misma
 * migración y está vacía, por ejemplo), la migración lo dice con una línea
 *
 *     -- rls-no-aplica: <motivo>
 *
 * y el control la deja pasar imprimiendo el motivo. Sin motivo no vale.
 *
 * LAS ANTERIORES. Las migraciones hasta la 0084 ya están selladas y aplicadas:
 * no se pueden editar. Su alcance está medido en #339 (5 claves sobre tablas
 * forzadas; `0037` y `0046` señaladas). Este control mira de la 0085 en
 * adelante.
 *
 * Uso: node scripts/check-migraciones-rls.mjs [directorio]   (por defecto db/migrations)
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Última migración anterior a la regla. */
export const ULTIMA_ANTERIOR_A_LA_REGLA = 84;

/**
 * Migraciones posteriores a la 0084 que ya se aplicaron y sellaron en
 * producción sin la línea `-- rls-no-aplica:` (editar el SQL rompería el
 * recibo de `schema_migration` que exige `scripts/migrar.mjs`). Cada entrada
 * lleva motivo técnico verificado; ninguna migración nueva se añade aquí.
 */
export const EXCEPCIONES_SELLADAS = new Map([
  [
    "0138_marco_de_practicas_univ_empresa.sql",
    "framework_id nace NULL en columna nueva sobre internship_opportunity (sin filas no nulas que validar); ya aplicada y sellada en producción el 2026-12-16",
  ],
]);

/** Quita comentarios SQL y los cuerpos de función: lo que queda corre AL MIGRAR. */
export function loQueCorreAlMigrar(sql) {
  let s = sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
  // El cuerpo de una función o un procedimiento es conducta futura, no de la
  // migración. Un bloque DO sí corre al migrar, y se conserva.
  s = s.replace(
    /CREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE)[\s\S]*?AS\s+(\$[A-Za-z_]*\$)[\s\S]*?\1/gi,
    " ",
  );
  return s;
}

/** Qué hace la migración que exige ver filas. Devuelve los motivos, o []. */
export function exigeVerFilas(sql) {
  const s = loQueCorreAlMigrar(sql);
  const motivos = [];
  if (/ALTER\s+TABLE[^;]*?\bADD\b[^;]*?(?:FOREIGN\s+KEY|\bREFERENCES\b)/i.test(s)) motivos.push("añade una clave foránea");
  if (/VALIDATE\s+CONSTRAINT/i.test(s)) motivos.push("valida una restricción");
  if (/(?:^|;|\bTHEN\b|\bBEGIN\b|\bLOOP\b|\bELSE\b)\s*UPDATE\s+(?:ONLY\s+)?[a-z_"]/im.test(s)) motivos.push("hace UPDATE");
  if (/(?:^|;|\bTHEN\b|\bBEGIN\b|\bLOOP\b|\bELSE\b)\s*DELETE\s+FROM\b/im.test(s)) motivos.push("hace DELETE");
  if (/INSERT\s+INTO[^;]*?\bSELECT\b/i.test(s)) motivos.push("hace INSERT … SELECT");
  return motivos;
}

export function llevaLaLinea(sql) {
  return /SET\s+LOCAL\s+row_security\s*(?:=|TO)\s*off\b/i.test(loQueCorreAlMigrar(sql));
}

/** El motivo escrito de la excepción, o null. Un motivo vacío no cuenta. */
export function excepcion(sql) {
  const m = sql.match(/^[ 	]*--[ 	]*rls-no-aplica:[ 	]*(\S.*)$/m);
  return m ? m[1].trim() : null;
}

export function revisar(directorio) {
  const fallos = [];
  const avisos = [];
  let revisadas = 0;
  for (const nombre of readdirSync(directorio).sort()) {
    const m = nombre.match(/^(\d{4})_.*\.sql$/);
    if (!m || Number(m[1]) <= ULTIMA_ANTERIOR_A_LA_REGLA) continue;
    revisadas++;
    const sql = readFileSync(join(directorio, nombre), "utf8");
    const motivos = exigeVerFilas(sql);
    if (motivos.length === 0 || llevaLaLinea(sql)) continue;
    const porQue = excepcion(sql) ?? EXCEPCIONES_SELLADAS.get(nombre) ?? null;
    if (porQue) avisos.push(`${nombre}: ${motivos.join(", ")}; excepción escrita: ${porQue}`);
    else fallos.push(`${nombre}: ${motivos.join(", ")} y no lleva «SET LOCAL row_security = off» ni «-- rls-no-aplica: <motivo>»`);
  }
  return { fallos, avisos, revisadas };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const directorio = process.argv[2] ?? fileURLToPath(new URL("../db/migrations", import.meta.url));
  const { fallos, avisos, revisadas } = revisar(directorio);
  for (const a of avisos) console.log(`~ ${a}`);
  for (const f of fallos) console.error(`✗ ${f}`);
  console.log(
    `migraciones posteriores a la ${String(ULTIMA_ANTERIOR_A_LA_REGLA).padStart(4, "0")} revisadas: ${revisadas} · ` +
      `con excepción escrita: ${avisos.length} · en falta: ${fallos.length}`,
  );
  if (fallos.length > 0) {
    console.error("Bajo RLS forzada el migrador ve 0 filas: una clave foránea queda «validada» sin mirar nada (#339).");
    process.exit(1);
  }
}
