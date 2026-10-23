#!/usr/bin/env node
/**
 * ¿La base de pruebas tiene filas que no son corpus C1 ni fixture de arnés? (#404)
 *
 *   node scripts/residuos-de-prueba.mjs            # la base de DATABASE_MIGRATION_URL (entorno, si no el .env raíz)
 *   node scripts/residuos-de-prueba.mjs --json
 *
 * Salida: 0 limpia · 1 hay residuos (los lista) · 2 NO MEDIDO (sin URL o sin conexión).
 *
 * POR QUÉ EXISTE. VT-SEC-SDLC-001
 * (`apps/api/src/aceptacion/seguridad-datos-archivos-privacidad.test.ts`) exige
 * que la base sobre la que corre la suite sólo tenga el corpus C1 y fixtures con
 * marca de corrida. Si `vt_dev` trae residuos de corridas anteriores —de esta
 * rama o de otra—, ese caso sale en rojo sin que el cambio que se mide tenga
 * nada que ver. Esto lo dice ANTES de lanzar la suite completa, con los nombres
 * y los ids, para separar «rojo por mi cambio» de «rojo del arnés».
 *
 * SÓLO LEE: una transacción READ ONLY que se deshace. No borra nada; limpiar
 * filas ajenas de una base compartida es de quien las dejó o del dueño.
 *
 * La regla es la MISMA que la del caso de aceptación: los dos conjuntos de
 * nombres y la expresión de la marca se copian de allí, y
 * `scripts/pruebas/residuos-de-prueba.test.mjs` falla si dejan de coincidir.
 */
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** El corpus C1 (data/roles.md §3): las tres personas del seed. */
export const CORPUS_PERSONAS = Object.freeze(["María Fuentes", "Rodrigo Pérez", "Carla Muñoz"]);
/** … y las cinco organizaciones. */
export const CORPUS_ORGS = Object.freeze([
  "Universidad Adventista de Chile",
  "Secretaría Técnica Ñuble",
  "Consultora Andes SpA",
  "Agrícola Las Vegas Ltda.",
  "Universidad del Biobío",
  "Corporación Territorial de Chillán",
]);
/** Fixture de arnés: nombre prefijado con la marca de su corrida (minúsculas y guiones) y un espacio. */
export const MARCA_DE_ARNES = /^[a-z0-9][a-z0-9-]*[a-z0-9] /;

/** Las filas que VT-SEC-SDLC-001 rechazaría. */
export function residuos(personas, organizaciones) {
  const p = new Set(CORPUS_PERSONAS);
  const o = new Set(CORPUS_ORGS);
  return {
    personas: personas.filter((r) => !p.has(r.nombre) && !MARCA_DE_ARNES.test(r.nombre)),
    organizaciones: organizaciones.filter((r) => !o.has(r.nombre) && !MARCA_DE_ARNES.test(r.nombre)),
  };
}

function urlDeLaBase() {
  if (!process.env.DATABASE_MIGRATION_URL) {
    const env = fileURLToPath(new URL("../.env", import.meta.url));
    if (existsSync(env)) process.loadEnvFile(env);
  }
  return process.env.DATABASE_MIGRATION_URL ?? null;
}

async function principal(args) {
  const comoJson = args.includes("--json");
  const url = urlDeLaBase();
  if (!url) {
    console.error("NO MEDIDO: no hay DATABASE_MIGRATION_URL (ni en el entorno ni en el .env raíz).");
    return 2;
  }
  const destino = new URL(url);
  const donde = `${destino.hostname}:${destino.port || 5432}/${destino.pathname.slice(1)}`;
  const { Client } = createRequire(new URL("../apps/api/package.json", import.meta.url))("pg");
  const cliente = new Client({ connectionString: url });
  try {
    await cliente.connect();
  } catch (e) {
    console.error(`NO MEDIDO: no se pudo conectar a ${donde} (${e.code ?? e.message}).`);
    return 2;
  }
  let r;
  try {
    await cliente.query("BEGIN READ ONLY");
    // person y organization no llevan RLS: se leen enteras, como las lee el caso de aceptación.
    const personas = (await cliente.query("SELECT id, full_name AS nombre FROM person ORDER BY full_name")).rows;
    const orgs = (await cliente.query("SELECT id, legal_name AS nombre FROM organization ORDER BY legal_name")).rows;
    r = { base: donde, personas: personas.length, organizaciones: orgs.length, residuos: residuos(personas, orgs) };
  } finally {
    await cliente.query("ROLLBACK").catch(() => undefined); // sólo se leyó: no hay error que tapar
    await cliente.end();
  }
  const n = r.residuos.personas.length + r.residuos.organizaciones.length;
  if (comoJson) {
    console.log(JSON.stringify(r, null, 2));
  } else {
    console.log(`base ${r.base}: ${r.personas} personas, ${r.organizaciones} organizaciones`);
    if (n === 0) {
      console.log("✓ sólo corpus C1 y fixtures de arnés: VT-SEC-SDLC-001 no tiene residuos que ver");
    } else {
      console.log(`✗ ${n} filas que no son corpus C1 ni fixture de arnés (VT-SEC-SDLC-001 saldrá en rojo por ellas):`);
      for (const f of r.residuos.personas) console.log(`  person        ${f.id}  ${f.nombre}`);
      for (const f of r.residuos.organizaciones) console.log(`  organization  ${f.id}  ${f.nombre}`);
      console.log("  No se borra nada aquí. Si son de otra corrida, se reconstruye la base o las retira quien las dejó.");
    }
  }
  return n === 0 ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal(process.argv.slice(2)).then(
    (codigo) => process.exit(codigo),
    (e) => {
      console.error(`NO MEDIDO: ${e.message}`);
      process.exit(2);
    },
  );
}
