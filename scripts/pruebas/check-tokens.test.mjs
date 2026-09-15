/**
 * El detector de tokens huérfanos, por los dos lados y con CSS sintético.
 *
 * La corrida real ya se probó por los dos lados el 14-09-2026 —44 huérfanas en
 * rojo antes de los reemplazos, 0 en verde después—; esto fija el DETECTOR para
 * que no pierda ninguno de sus casos sin que se note.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { definidosEn, referenciasHuerfanas } from "../check-tokens.mjs";

const TOKENS = `
:root {
  --vt-font-ui: system-ui;
  --vt-sem-text-primary: #111;
}
:root[data-vt-theme="dark"] {
  --vt-sem-text-primary: #eee;
  --vt-solo-oscuro: #000;
}`;

test("las definiciones se leen de TODOS los bloques, temas incluidos", () => {
  const d = definidosEn(TOKENS);
  assert.ok(d.has("--vt-font-ui"));
  assert.ok(d.has("--vt-solo-oscuro"), "un token definido sólo en el bloque oscuro también existe");
  assert.equal(d.size, 3);
});

test("una referencia a un token inexistente se caza, con su línea", () => {
  const css = `.x {\n  color: var(--vt-no-existe);\n}`;
  const fuera = referenciasHuerfanas(css, definidosEn(TOKENS));
  assert.equal(fuera.length, 1);
  assert.equal(fuera[0].token, "--vt-no-existe");
  assert.equal(fuera[0].linea, 2);
});

test("el respaldo no salva: var(--vt-no-existe, #fff) sigue siendo huérfana", () => {
  // El respaldo es justo lo que hace el fallo silencioso: se pinta ALGO y esa
  // parte de la interfaz queda fuera del sistema sin que nadie lo vea.
  const fuera = referenciasHuerfanas(`a { color: var(--vt-no-existe, #fff); }`, definidosEn(TOKENS));
  assert.equal(fuera.length, 1);
});

test("un respaldo que también es token huérfano cuenta dos veces", () => {
  // El caso real de AgreementsList: sunken con respaldo raised, ninguno existía.
  const fuera = referenciasHuerfanas(
    `a { background: var(--vt-sem-nada, var(--vt-sem-tampoco)); }`,
    definidosEn(TOKENS),
  );
  assert.equal(fuera.length, 2);
});

test("definirlo LOCALMENTE en el mismo archivo vale como definido", () => {
  const css = `.x { --vt-local-mio: 4px; padding: var(--vt-local-mio); }`;
  assert.equal(referenciasHuerfanas(css, definidosEn(TOKENS)).length, 0);
});

test("lo definido en tokens.css no se acusa, venga del bloque que venga", () => {
  const css = `.x { color: var(--vt-sem-text-primary); font: var(--vt-font-ui); border-color: var(--vt-solo-oscuro); }`;
  assert.equal(referenciasHuerfanas(css, definidosEn(TOKENS)).length, 0);
});

test("los custom properties ajenos al sistema (--otra-cosa) no son asunto de este control", () => {
  const css = `.x { width: var(--ancho-local, 10px); }`;
  assert.equal(referenciasHuerfanas(css, definidosEn(TOKENS)).length, 0);
});

test("un prefijo de familia en prosa (var(--vt-sem-*)) no es una referencia huérfana", () => {
  // Apareció en un comentario de oidc-mock.server.ts al extender el control a
  // .tsx: `var(--vt-sem-*)` captura `--vt-sem-`, que acaba en guión y es un
  // prefijo, no un token. Un token real nunca acaba en guión.
  const css = `/* la página usa var(--vt-sem-*) reales */ a { color: var(--vt-sem-text-primary); }`;
  assert.equal(referenciasHuerfanas(css, definidosEn(TOKENS)).length, 0);
});
