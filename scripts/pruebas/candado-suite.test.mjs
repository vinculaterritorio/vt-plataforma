/**
 * #301: el candado de suite pesada. Con ficheros de verdad en un directorio
 * temporal y con procesos de verdad: lo que se mide es que la SEGUNDA no corre.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { adquirir, liberar, conCandado, partirPasos, procesoVivo, CODIGO_OCUPADO } from "../candado-suite.mjs";

const CLI = fileURLToPath(new URL("../candado-suite.mjs", import.meta.url));

function candadoTemporal(t) {
  const dir = mkdtempSync(join(tmpdir(), "vt-candado-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, ".vt-suite.lock");
}

/** Un PID que existió y ya no: el de un proceso que acaba de terminar. */
function pidMuerto() {
  const r = spawnSync(process.execPath, ["-e", ""]);
  assert.equal(r.status, 0);
  assert.equal(procesoVivo(r.pid), false, "el proceso de control debería haber terminado");
  return r.pid;
}

const cli = (ruta, ...args) =>
  spawnSync(process.execPath, [CLI, ...args], {
    encoding: "utf8",
    env: { ...process.env, VT_CANDADO_SUITE: ruta, VT_CANDADO_SUITE_PID: "" },
  });

test("se adquiere: el fichero dice PID, comando y hora", (t) => {
  const ruta = candadoTemporal(t);
  const toma = adquirir({ ruta, comando: "pnpm gate" });
  assert.equal(toma.ok, true);
  assert.equal(toma.huerfano, null);
  const escrito = JSON.parse(readFileSync(ruta, "utf8"));
  assert.equal(escrito.pid, process.pid);
  assert.equal(escrito.comando, "pnpm gate");
  assert.ok(!Number.isNaN(Date.parse(escrito.inicio)), "la hora tiene que ser una fecha");
});

test("se niega al segundo, y el mensaje dice quién lo tiene", (t) => {
  const ruta = candadoTemporal(t);
  assert.equal(adquirir({ ruta, comando: "pnpm e2e" }).ok, true);
  const segunda = adquirir({ ruta, comando: "pnpm gate" });
  assert.equal(segunda.ok, false);
  assert.equal(segunda.dueno.pid, process.pid);
  assert.match(segunda.mensaje, new RegExp(`PID ${process.pid}`));
  assert.match(segunda.mensaje, /pnpm e2e/);
  assert.match(segunda.mensaje, /desde \d{4}-\d{2}-\d{2}T/);
  // Y no lo pisó: sigue siendo del primero.
  assert.equal(JSON.parse(readFileSync(ruta, "utf8")).comando, "pnpm e2e");
});

test("se libera al terminar, y también si la tarea falla", async (t) => {
  const ruta = candadoTemporal(t);
  const bien = await conCandado({ ruta, comando: "pnpm verify" }, () => {
    assert.equal(existsSync(ruta), true, "durante la tarea el candado está tomado");
    return 7;
  });
  assert.deepEqual({ ok: bien.ok, resultado: bien.resultado }, { ok: true, resultado: 7 });
  assert.equal(existsSync(ruta), false);

  await assert.rejects(
    conCandado({ ruta, comando: "pnpm verify" }, () => {
      throw new Error("la suite reventó");
    }),
    /la suite reventó/,
  );
  assert.equal(existsSync(ruta), false, "un fallo no deja el candado puesto");
  assert.equal(adquirir({ ruta, comando: "pnpm gate" }).ok, true, "y la siguiente puede tomarlo");
});

test("con el candado tomado, conCandado NO corre la tarea", async (t) => {
  const ruta = candadoTemporal(t);
  assert.equal(adquirir({ ruta, comando: "pnpm e2e" }).ok, true);
  let corrio = false;
  const r = await conCandado({ ruta, comando: "pnpm gate", pid: process.pid + 1 }, () => {
    corrio = true;
  });
  assert.equal(r.ok, false);
  assert.equal(corrio, false);
  assert.equal(existsSync(ruta), true, "negarse no libera el candado del otro");
});

test("el huérfano se limpia: un PID que ya no existe no bloquea, y se dice de quién era", (t) => {
  const ruta = candadoTemporal(t);
  const muerto = pidMuerto();
  writeFileSync(ruta, JSON.stringify({ pid: muerto, comando: "pnpm e2e", inicio: "2026-10-01T10:00:00.000Z" }));
  const toma = adquirir({ ruta, comando: "pnpm gate" });
  assert.equal(toma.ok, true);
  assert.equal(toma.huerfano.pid, muerto);
  assert.equal(toma.huerfano.comando, "pnpm e2e");
  assert.equal(JSON.parse(readFileSync(ruta, "utf8")).pid, process.pid);
});

test("un candado ilegible y viejo se trata como huérfano; uno recién escrito, no", (t) => {
  const ruta = candadoTemporal(t);
  writeFileSync(ruta, "{ a medias");
  const reciente = adquirir({ ruta, comando: "pnpm gate" });
  assert.equal(reciente.ok, false);
  assert.match(reciente.mensaje, /ahora mismo/);
  const despues = adquirir({ ruta, comando: "pnpm gate", ahora: () => new Date(Date.now() + 60_000) });
  assert.equal(despues.ok, true);
  assert.equal(despues.huerfano.comando, "(candado ilegible)");
});

test("nadie libera el candado de otro", (t) => {
  const ruta = candadoTemporal(t);
  assert.equal(adquirir({ ruta, comando: "pnpm e2e" }).ok, true);
  assert.equal(liberar({ ruta, pid: process.pid + 1 }), false);
  assert.equal(existsSync(ruta), true);
  assert.equal(liberar({ ruta }), true);
  assert.equal(existsSync(ruta), false);
});

test("los pasos se parten por `++` y los argumentos sobrantes caen en el último", () => {
  assert.deepEqual(partirPasos(["node", "a.mjs", "--gate", "++", "node", "b.mjs", "--seguir"]), [
    ["node", "a.mjs", "--gate"],
    ["node", "b.mjs", "--seguir"],
  ]);
  assert.deepEqual(partirPasos(["++", "node", "a.mjs", "++"]), [["node", "a.mjs"]]);
});

test("CLI: corre los pasos en orden, se detiene en el primero que falla y suelta el candado", (t) => {
  const ruta = candadoTemporal(t);
  const marca = join(ruta, "..", "segundo-paso");
  const escribir = `require("fs").writeFileSync(${JSON.stringify(marca)}, "x")`;

  const verde = cli(ruta, "verify", "--", "node", "-e", "process.exit(0)", "++", "node", "-e", escribir);
  assert.equal(verde.status, 0, verde.stderr);
  assert.equal(existsSync(marca), true, "el segundo paso corrió");
  assert.equal(existsSync(ruta), false, "candado suelto tras un verde");

  rmSync(marca);
  const rojo = cli(ruta, "gate", "--", "node", "-e", "process.exit(3)", "++", "node", "-e", escribir);
  assert.equal(rojo.status, 3, "sale con el código del paso que falló");
  assert.equal(existsSync(marca), false, "tras un fallo no se sigue");
  assert.equal(existsSync(ruta), false, "candado suelto tras un rojo");
});

test("CLI: mientras una suite corre, la segunda se niega con 75 y no ejecuta nada", async (t) => {
  const ruta = candadoTemporal(t);
  const marca = join(ruta, "..", "no-debe-existir");
  const primera = spawn(process.execPath, [CLI, "e2e", "--", "node", "-e", "setTimeout(() => {}, 15000)"], {
    env: { ...process.env, VT_CANDADO_SUITE: ruta, VT_CANDADO_SUITE_PID: "" },
    stdio: "ignore",
  });
  t.after(() => primera.kill());

  for (let i = 0; i < 100 && !existsSync(ruta); i += 1) await new Promise((r) => setTimeout(r, 50));
  assert.equal(existsSync(ruta), true, "la primera tomó el candado");

  const segunda = cli(ruta, "gate", "--", "node", "-e", `require("fs").writeFileSync(${JSON.stringify(marca)}, "x")`);
  assert.equal(segunda.status, CODIGO_OCUPADO);
  assert.match(segunda.stderr, new RegExp(`PID ${primera.pid}`));
  assert.match(segunda.stderr, /pnpm e2e/);
  assert.equal(existsSync(marca), false, "la segunda no ejecutó su orden");

  // La primera muere sin soltarlo (se la mata): la tercera limpia el huérfano y corre.
  const muerta = new Promise((r) => primera.on("exit", r));
  primera.kill("SIGKILL");
  await muerta;
  const tercera = cli(ruta, "gate", "--", "node", "-e", "process.exit(0)");
  assert.equal(tercera.status, 0, tercera.stderr);
  assert.match(tercera.stdout, /huérfano limpiado/);
  assert.equal(existsSync(ruta), false);
});

test("CLI: sin etiqueta o sin orden es un error de uso, no un verde", (t) => {
  const ruta = candadoTemporal(t);
  assert.equal(cli(ruta, "--", "node", "-e", "0").status, 2);
  assert.equal(cli(ruta, "gate").status, 2);
});

test("worktrees comparten candado y otro repo sigue independiente", async (t) => {
  const { mkdirSync, copyFileSync } = await import("node:fs");
  const { rutaDelCandado } = await import("../candado-suite.mjs");
  const base = mkdtempSync(join(tmpdir(), "vt candado worktrees "));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const principal = join(base, "principal con espacios");
  const vinculada = join(base, "vinculada con espacios");
  const otro = join(base, "otro repositorio");
  const git = (...args) => {
    const r = spawnSync("git", args, { encoding: "utf8", windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
  };
  for (const raiz of [principal, otro]) {
    mkdirSync(join(raiz, "scripts"), { recursive: true });
    copyFileSync(CLI, join(raiz, "scripts", "candado-suite.mjs"));
    git("init", raiz);
    git("-C", raiz, "add", "scripts/candado-suite.mjs");
    git("-C", raiz, "-c", "user.name=Prueba", "-c", "user.email=prueba@example.invalid", "commit", "-m", "fixture");
  }
  git("-C", principal, "worktree", "add", "-b", "segunda", vinculada);
  const env = { ...process.env, VT_CANDADO_SUITE: "", VT_CANDADO_SUITE_PID: "" };
  const ruta = rutaDelCandado(principal, env);
  assert.equal(rutaDelCandado(vinculada, env), ruta);
  assert.notEqual(rutaDelCandado(otro, env), ruta);
  const ejecutar = (raiz, codigo) => spawnSync(process.execPath,
    [join(raiz, "scripts", "candado-suite.mjs"), "gate", "--", "node", "-e", codigo],
    { env, encoding: "utf8", windowsHide: true });
  const primera = spawn(process.execPath,
    [join(principal, "scripts", "candado-suite.mjs"), "gate", "--", "node", "-e", "setTimeout(() => {}, 4000)"],
    { env, stdio: "ignore", windowsHide: true });
  const final = new Promise((r) => primera.on("exit", r));
  t.after(() => primera.kill());
  for (let i = 0; i < 200 && !existsSync(ruta); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(existsSync(ruta));
  const marca = join(base, "hijo no ejecutado");
  const segunda = ejecutar(vinculada, `require("fs").writeFileSync(${JSON.stringify(marca)}, "x")`);
  assert.equal(segunda.status, CODIGO_OCUPADO, segunda.stderr);
  assert.equal(existsSync(marca), false);
  const independiente = ejecutar(otro, "process.exit(0)");
  assert.equal(independiente.status, 0, independiente.stderr);
  assert.equal(await final, 0);
  assert.equal(existsSync(ruta), false);
  const despues = ejecutar(vinculada, "process.exit(0)");
  assert.equal(despues.status, 0, despues.stderr);
});

test("ruta conserva override y noGit; metadata rota y bare cierran", async (t) => {
  const { rutaDelCandado } = await import("../candado-suite.mjs");
  const base = mkdtempSync(join(tmpdir(), "vt ruta candado "));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const env = { ...process.env, VT_CANDADO_SUITE: "" };
  assert.equal(rutaDelCandado(base, { ...env, VT_CANDADO_SUITE: " elegido " }), "elegido");
  assert.equal(rutaDelCandado(base, env), join(base, ".vt-suite.lock"));
  writeFileSync(join(base, ".git"), "gitdir: inexistente");
  assert.throws(() => rutaDelCandado(base, env), /repositorio del candado/);
  rmSync(join(base, ".git"));
  const r = spawnSync("git", ["init", "--bare", base], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.throws(() => rutaDelCandado(base, env), /bare/);
});

test("CLI: con una señal, el candado no se suelta hasta que el hijo termina su limpieza (#383, CONTRA H5)", async (t) => {
  const ruta = candadoTemporal(t);
  const marca = join(ruta, "..", "limpieza-hecha");
  // El hijo tarda 1,5 s en limpiar al recibir SIGTERM; mientras tanto el candado sigue tomado.
  const hijo = `process.on("SIGTERM", () => setTimeout(() => { require("fs").writeFileSync(${JSON.stringify(marca)}, "x"); process.exit(0); }, 1500)); setTimeout(() => {}, 30000);`;
  const primera = spawn(process.execPath, [CLI, "medir-rama", "--", "node", "-e", hijo], {
    env: { ...process.env, VT_CANDADO_SUITE: ruta, VT_CANDADO_SUITE_PID: "" },
    stdio: "ignore",
  });
  t.after(() => primera.kill("SIGKILL"));
  for (let i = 0; i < 100 && !existsSync(ruta); i += 1) await new Promise((r) => setTimeout(r, 50));
  assert.equal(existsSync(ruta), true, "la primera tomó el candado");
  await new Promise((r) => setTimeout(r, 300));

  const salida = new Promise((r) => primera.on("exit", (codigo) => r(codigo)));
  primera.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(existsSync(ruta), true, "a los 0,5 s el hijo sigue limpiando: el candado sigue tomado");
  assert.equal(cli(ruta, "gate", "--", "node", "-e", "process.exit(0)").status, CODIGO_OCUPADO, "otra suite se niega mientras tanto");
  assert.equal(await salida, 130);
  assert.equal(existsSync(marca), true, "la limpieza del hijo terminó antes de soltar");
  assert.equal(existsSync(ruta), false, "y después se soltó");
});
