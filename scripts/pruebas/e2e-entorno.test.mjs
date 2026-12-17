/**
 * #301: la suite de navegador corre en puertos y base propios. Sin red ni
 * Docker: se prueba la decisión, el orden de construcción de la base y que las
 * tres órdenes pesadas pasan por el candado.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolverEntornoE2e, evaluarPuertosE2e, sinClave, POR_DEFECTO, PUERTOS_DE_USO } from "../e2e-entorno.mjs";
import { construirBase, ordenDePsql } from "../e2e.mjs";

const RAIZ = fileURLToPath(new URL("../..", import.meta.url));

test("por defecto la suite NO usa los puertos ni la base del stack de uso", () => {
  const e = resolverEntornoE2e({});
  assert.deepEqual(e.puertos, { web: 3100, api: 3101, oidc: 9190, pg: 55432 });
  for (const p of [e.puertos.web, e.puertos.api, e.puertos.oidc]) assert.equal(PUERTOS_DE_USO.includes(p), false);
  assert.equal(e.base, "vt_e2e");
  assert.match(e.variables.DATABASE_URL, /^postgresql:\/\/vt_app:.*@127\.0\.0\.1:55432\/vt_e2e$/);
  assert.match(e.variables.DATABASE_MIGRATION_URL, /^postgresql:\/\/vt_migrator:.*@127\.0\.0\.1:55432\/vt_e2e$/);
  assert.equal(e.variables.VT_E2E_WEB_PORT, "3100");
  assert.equal(e.variables.AUTH_DEV_LOGIN, "false");
});

test("los puertos y la base se cambian por variable", () => {
  const e = resolverEntornoE2e({ VT_E2E_WEB_PORT: "4100", VT_E2E_API_PORT: "4101", VT_E2E_OIDC_PORT: "4102", VT_E2E_BASE: "vt_e2e_sesion2", VT_E2E_PG_PORT: "55433" });
  assert.deepEqual(e.puertos, { web: 4100, api: 4101, oidc: 4102, pg: 55433 });
  assert.equal(e.urlWeb, "http://localhost:4100");
  assert.match(e.variables.DATABASE_URL, /:55433\/vt_e2e_sesion2$/);
});

test("se niega a correr sobre los puertos del stack de uso, y dice cuál", () => {
  assert.throws(() => resolverEntornoE2e({ VT_E2E_WEB_PORT: "3000" }), /3000 es del stack de uso/);
  assert.throws(() => resolverEntornoE2e({ VT_E2E_API_PORT: "3001" }), /3001 es del stack de uso/);
  assert.throws(() => resolverEntornoE2e({ VT_E2E_OIDC_PORT: "9090" }), /9090 es del stack de uso/);
  assert.throws(() => resolverEntornoE2e({ VT_E2E_WEB_PORT: "3101" }), /tres distintos/);
  assert.throws(() => resolverEntornoE2e({ VT_E2E_WEB_PORT: "ochenta" }), /no es un puerto/);
});

test("se niega a usar como base de la suite cualquiera que no nazca para eso", () => {
  for (const base of ["vt", "vt_dev", "vt_ci", "postgres", "vt_e2e; drop database vt", "VT_E2E"]) {
    assert.throws(() => resolverEntornoE2e({ VT_E2E_BASE: base }), /no vale/, base);
  }
});

test("la contraseña no sale al imprimir la conexión", () => {
  const e = resolverEntornoE2e({ CLAVE_APP: "secreto-de-prueba" });
  assert.equal(sinClave(e.variables.DATABASE_URL).includes("secreto-de-prueba"), false);
  assert.match(sinClave(e.variables.DATABASE_URL), /vt_app:\*\*\*@/);
});

test("puertos propios ocupados: NO LISTO, y el arreglo ya no es detener el stack", () => {
  const puertos = resolverEntornoE2e({}).puertos;
  assert.equal(evaluarPuertosE2e({ puertos, ocupados: [] }).estado, "LISTO");
  const mal = evaluarPuertosE2e({ puertos, ocupados: [3101] });
  assert.equal(mal.estado, "NO LISTO");
  assert.match(mal.detalle, /ocupados 3101/);
  assert.match(mal.detalle, /No detengas vt_api ni vt_web/);
  assert.doesNotMatch(mal.detalle, /docker stop/);
  const pedido = evaluarPuertosE2e({ puertos, ocupados: [3100, 3101], reutilizar: true });
  assert.equal(pedido.estado, "LISTO");
  assert.match(pedido.detalle, /VT_E2E_REUTILIZAR=1/);
});

test("las dos mitades del par coinciden: apps/web/e2e/entorno.ts dice los mismos puertos", () => {
  const ts = readFileSync(join(RAIZ, "apps/web/e2e/entorno.ts"), "utf8");
  const de = (nombre) => Number(new RegExp(`const ${nombre} = (\\d+);`).exec(ts)?.[1]);
  assert.equal(de("PUERTO_WEB_POR_DEFECTO"), POR_DEFECTO.web);
  assert.equal(de("PUERTO_API_POR_DEFECTO"), POR_DEFECTO.api);
  assert.equal(de("PUERTO_OIDC_POR_DEFECTO"), POR_DEFECTO.oidc);
  for (const variable of ["VT_E2E_WEB_PORT", "VT_E2E_API_PORT", "VT_E2E_OIDC_PORT"]) assert.ok(ts.includes(`"${variable}"`), variable);
});

test("la configuración de Playwright y los specs que corren no llevan 3000/3001 escritos a mano", () => {
  const config = readFileSync(join(RAIZ, "apps/web/playwright.config.ts"), "utf8");
  const sinComentarios = config.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(sinComentarios, /\b(3000|3001|9090)\b/, "playwright.config.ts");
  assert.doesNotMatch(sinComentarios, /reuseExistingServer:\s*!process\.env\.CI/);
  assert.match(sinComentarios, /retries:\s*0/);

  const bloque = /testMatch:\s*\[([\s\S]*?)\]/.exec(config)[1];
  const corren = [...bloque.matchAll(/"\*\*\/([^"]+)"/g)].map((m) => m[1]);
  assert.ok(corren.length > 20, `sólo ${corren.length} specs leídos de testMatch`);
  for (const archivo of [...corren, "sesion.ts", "arnes-listo.ts", "oraculo.ts"]) {
    const texto = readFileSync(join(RAIZ, "apps/web/e2e", archivo), "utf8");
    assert.doesNotMatch(texto, /["'`]https?:\/\/(localhost|127\.0\.0\.1):(3000|3001|9090)/, archivo);
  }
});

test("verify, gate y e2e pasan por el candado de suite pesada", () => {
  const { scripts } = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8"));
  for (const nombre of ["verify", "gate", "e2e"]) {
    assert.match(scripts[nombre], new RegExp(`^node scripts/candado-suite\\.mjs ${nombre} -- `), nombre);
  }
  assert.match(scripts.gate, /preflight-entorno\.mjs --gate \+\+ .*verificacion-autoritativa\.sh$/);
  assert.match(scripts.e2e, /scripts\/e2e\.mjs$/);
});

test("psql se resuelve por PSQL_BIN, o dentro del contenedor que publica el puerto; si no hay, se dice", () => {
  assert.deepEqual(ordenDePsql({ PSQL_BIN: "psql -h localhost -p 5432" }, 55432, () => null), ["psql", "-h", "localhost", "-p", "5432"]);
  assert.deepEqual(ordenDePsql({}, 55432, (p) => (p === 55432 ? "vt_postgres" : null)), ["docker", "exec", "-i", "vt_postgres", "psql"]);
  assert.throws(() => ordenDePsql({}, 55432, () => null), /nadie publica el puerto 55432/);
});

test("la base se construye desde el árbol: borrar, crear, migrar en orden, recibos, sembrar", (t) => {
  const raiz = mkdtempSync(join(tmpdir(), "vt-e2e-base-"));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  mkdirSync(join(raiz, "db/migrations"), { recursive: true });
  mkdirSync(join(raiz, "db/seeds"), { recursive: true });
  const nombres = Array.from({ length: 21 }, (_, i) => `${String(i + 1).padStart(4, "0")}_m.sql`);
  // Escritas en desorden: el orden lo pone el nombre, no el disco.
  for (const n of [...nombres].reverse()) writeFileSync(join(raiz, "db/migrations", n), `-- ${n}\n`);
  writeFileSync(join(raiz, "db/migrations/SELLOS.txt"), nombres.map((n, i) => `${"a".repeat(39)}${i % 10} ${n}`).join("\n"));
  writeFileSync(join(raiz, "db/seed-dev.sql"), "-- semilla\n");
  writeFileSync(join(raiz, "db/seeds/gobierno-regional-dev.sql"), "-- gore\n");
  writeFileSync(join(raiz, "db/seeds/indicadores-propuestos.sql"), "-- indicadores\n");

  const llamadas = [];
  const psql = (usuario, base, args, entrada) => {
    llamadas.push({ usuario, base, sql: args.includes("-f") ? String(entrada) : args[args.length - 1] });
    const sql = llamadas[llamadas.length - 1].sql;
    if (/FROM pg_roles/.test(sql)) return "1\n";
    if (/count\(\*\) FROM pg_tables/.test(sql)) return "73\n";
    if (/count\(\*\) FROM schema_migration/.test(sql)) return "21\n";
    return "";
  };
  const r = construirBase({ base: "vt_e2e_prueba", clave: "x", raiz, psql });
  assert.deepEqual(r, { migraciones: 21, tablas: 73, recibos: 21 });

  const textos = llamadas.map((l) => l.sql);
  const posicion = (patron) => textos.findIndex((s) => patron.test(s));
  assert.ok(posicion(/DROP DATABASE IF EXISTS vt_e2e_prueba/) < posicion(/CREATE DATABASE vt_e2e_prueba OWNER vt_migrator/));
  assert.deepEqual(textos.filter((s) => /^-- \d{4}_m\.sql/.test(s)).map((s) => s.trim().slice(3)), nombres);
  assert.ok(posicion(/-- 0021_m\.sql/) < posicion(/INSERT INTO schema_migration/), "los recibos van después de migrar");
  assert.ok(posicion(/INSERT INTO schema_migration/) < posicion(/-- semilla/), "se siembra sobre el esquema completo");
  assert.equal((textos[posicion(/INSERT INTO schema_migration/)].match(/_m\.sql/g) ?? []).length, 21);
  // Nada toca otra base que la suya (o `postgres`, para crearla), y jamás un rol ya existente.
  assert.deepEqual([...new Set(llamadas.map((l) => l.base))].sort(), ["postgres", "vt_e2e_prueba"]);
  assert.equal(textos.some((s) => /ALTER ROLE|CREATE ROLE/.test(s)), false);
});

test("una migración sin sello detiene la construcción: no se prueba sobre lo que nadie revisó", (t) => {
  const raiz = mkdtempSync(join(tmpdir(), "vt-e2e-base-"));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  mkdirSync(join(raiz, "db/migrations"), { recursive: true });
  const nombres = Array.from({ length: 21 }, (_, i) => `${String(i + 1).padStart(4, "0")}_m.sql`);
  for (const n of nombres) writeFileSync(join(raiz, "db/migrations", n), `-- ${n}\n`);
  writeFileSync(join(raiz, "db/migrations/SELLOS.txt"), nombres.slice(0, 20).map((n) => `${"b".repeat(40)} ${n}`).join("\n"));
  assert.throws(() => construirBase({ base: "vt_e2e_prueba", clave: "x", raiz, psql: () => "1\n" }), /sin sello: 0021_m\.sql/);
});
