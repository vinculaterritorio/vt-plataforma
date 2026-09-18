/**
 * El control de «ninguna imagen corre como root», probado POR LOS DOS LADOS.
 *
 * Un control que sólo se prueba con el caso que debe pasar puede estar roto y se
 * ve exactamente igual: verde. Aquí cada forma de estar mal tiene su caso, y el
 * Dockerfile bueno —el mismo patrón que usan los tres del repositorio— tiene el
 * suyo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { problemaDe } from "../check-dockerfiles.mjs";

const BUENO = `
FROM node:22-alpine
WORKDIR /app
COPY . .
RUN chown -R node:node /app
USER node
CMD ["pnpm", "exec", "tsx", "src/main.ts"]
`;

test("el patrón bueno pasa", () => {
  assert.equal(problemaDe(BUENO), null);
});

test("sin USER, rojo", () => {
  const p = problemaDe(`FROM node:22-alpine\nCOPY . .\nCMD ["node","x.js"]`);
  assert.match(p ?? "", /no declara USER/);
});

test("USER root, rojo", () => {
  const p = problemaDe(`FROM node:22-alpine\nCOPY . .\nUSER root\nCMD ["node","x.js"]`);
  assert.match(p ?? "", /es root/);
});

test("USER 0 también es root", () => {
  const p = problemaDe(`FROM node:22-alpine\nCOPY . .\nUSER 0\nCMD ["node","x.js"]`);
  assert.match(p ?? "", /es root/);
});

test("USER antes del último COPY, rojo: lo de después vuelve a ser root", () => {
  const p = problemaDe(`FROM node:22-alpine\nUSER node\nCOPY . .\nCMD ["node","x.js"]`);
  assert.match(p ?? "", /antes del último COPY/);
});

test("USER después del CMD, rojo: no alcanza al proceso que arranca", () => {
  const p = problemaDe(`FROM node:22-alpine\nCOPY . .\nCMD ["node","x.js"]\nUSER node`);
  assert.match(p ?? "", /DESPUÉS del CMD/);
});

test("sólo manda la ÚLTIMA etapa: un USER en la de construcción no salva a la final", () => {
  const p = problemaDe(
    `FROM node:22-alpine AS builder\nUSER node\nRUN echo hola\n` +
      `FROM node:22-alpine\nCOPY --from=builder /app /app\nCMD ["node","x.js"]`,
  );
  assert.match(p ?? "", /no declara USER/);
});

test("y la última etapa con USER propio, verde, aunque la de construcción no lo tenga", () => {
  const p = problemaDe(
    `FROM node:22-alpine AS builder\nRUN echo hola\n` +
      `FROM node:22-alpine\nCOPY --from=builder /app /app\nUSER node\nCMD ["node","x.js"]`,
  );
  assert.equal(p, null);
});
