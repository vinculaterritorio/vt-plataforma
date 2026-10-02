/**
 * El control de caminos simulados, probado POR LOS DOS LADOS (#297).
 *
 * Con fuentes SINTÉTICAS: lo que se mide es el juicio, no el estado del
 * repositorio. Si estas pruebas leyeran el código de verdad dirían «verde» para
 * siempre y no habría forma de saber si el control puede ponerse rojo. La última
 * prueba sí lee el repositorio: que el control corra de verdad y diga cuánto midió.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  analizar,
  conTabla,
  defectosDelDocumento,
  defectosDelRegistro,
  esDePruebas,
  leerRepositorio,
  marcasDe,
  nombraAlgoSimulado,
  sinComentarios,
  tablaMarkdown,
  FIN_DE_TABLA,
  INICIO_DE_TABLA,
  PENDIENTE,
  RUTA_DEL_DOCUMENTO,
  RUTA_DEL_REGISTRO,
} from "../check-caminos-simulados.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PORQUE = "Sólo se instancia dentro de las suites, detrás de la guarda que se exige abajo.";

/** Un camino bien formado; cada prueba cambia lo que mide. */
const camino = (extra = {}) => ({
  id: "SIM-01",
  que: "Adaptador simulado",
  alcanzableEnProduccion: "no",
  decision: "restringido",
  porQue: PORQUE,
  ficheros: {},
  ...extra,
});

const mapa = (objeto) => new Map(Object.entries(objeto));

// ───────────────────────────────────────────────────────────── qué es una prueba

test("lo que es de pruebas no cuenta, y lo que sólo se parece sí", () => {
  for (const ruta of [
    "apps/api/src/needs.test.ts",
    "apps/web/src/components/NeedForm.test.tsx",
    "apps/web/src/__tests__/smoke.test.ts",
    "apps/api/src/pruebas/migrador-con-tenant.ts",
    "apps/api/src/test-setup.ts",
  ]) {
    assert.equal(esDePruebas(ruta), true, ruta);
  }
  for (const ruta of [
    // Código de pruebas viviendo dentro del producto: NO es una prueba.
    "apps/api/src/controllers/test-session.controller.ts",
    "apps/api/src/mocks/mock-corpus.ts",
    "apps/api/src/demo/server.ts",
    "apps/api/src/modules/ai/mock.adapter.ts",
  ]) {
    assert.equal(esDePruebas(ruta), false, ruta);
  }
});

// ───────────────────────────────────────────────────────────── el vocabulario

test("reconoce lo simulado por palabras enteras, en camelCase, en rutas y en cadenas", () => {
  for (const texto of [
    "MOCK_MEMBERSHIPS",
    "AsistenteMock",
    "startOIDCMockServer",
    "oidcIsLocalMock",
    "mock",
    "x-demo-ia-caida",
    "registerFixture",
    "caidaSimuladaPedida",
    "datosSimulados",
    "fakeUser",
    "apps/api/src/mocks/mock-corpus.ts",
    "apps/api/src/demo/server.ts",
  ]) {
    assert.equal(nombraAlgoSimulado(texto), true, texto);
  }
});

test("no confunde palabras que sólo empiezan igual", () => {
  for (const texto of ["demostrar", "democracia", "stubborn", "mockingbird", "fixtureless", "simular"]) {
    assert.equal(nombraAlgoSimulado(texto), false, texto);
  }
});

// ───────────────────────────────────────────────────────────── los comentarios

test("los comentarios no cuentan; las cadenas sí, y una URL no es un comentario", () => {
  const codigo = sinComentarios(
    [
      "// aquí hubo un MOCK_MEMBERSHIPS",
      "/* y un fakeUser",
      "   en dos líneas */",
      'const url = "http://localhost:3000"; // el mock de antes',
      "const cabecera = 'x-demo-ia-caida';",
    ].join("\n"),
  );
  assert.equal(codigo.includes("MOCK_MEMBERSHIPS"), false);
  assert.equal(codigo.includes("fakeUser"), false);
  assert.equal(codigo.includes("el mock de antes"), false);
  assert.equal(codigo.includes("http://localhost:3000"), true, "la URL se tomó por comentario");
  assert.equal(codigo.includes("x-demo-ia-caida"), true);
  // Los números de línea se conservan.
  assert.equal(codigo.split("\n").length, 5);
});

// ─────────────────────────────────────────────────────────────── las marcas

test("cuenta cada marca de un fichero", () => {
  const marcas = marcasDe(
    "apps/api/src/controllers/context.controller.ts",
    [
      'import { AsistenteMock } from "../modules/ai/mock.adapter";',
      'const MOCK_MEMBERSHIPS = [{ id: "00000000-0000-4000-8000-000000000011", email: "maria@unach.cl" }];',
      'const base = process.env.DATABASE_URL || "postgresql://vt_app@127.0.0.1:55432/vt";',
      'if (process.env.AUTH_DEV_LOGIN === "true") usar(MOCK_MEMBERSHIPS);',
    ].join("\n"),
  );
  assert.deepEqual(marcas, {
    "importa-simulado": 1,
    // AsistenteMock + MOCK_MEMBERSHIPS dos veces; la ruta importada no cuenta dos veces.
    "termino-simulado": 3,
    "uuid-literal": 1,
    // El de la persona. El `vt_app@127.0.0.1` de la URL de conexión no es un
    // correo (no acaba en un dominio) y ya cuenta como `host-local`.
    "correo-literal": 1,
    "host-local": 1,
    interruptor: 1,
  });
});

test("un fichero limpio no tiene marcas", () => {
  assert.deepEqual(
    marcasDe(
      "apps/api/src/modules/needs/need.service.ts",
      'import { withTenantContext } from "@vt/auth";\nexport const listar = () => [];\n// antes había un mock\n',
    ),
    {},
  );
});

test("el texto de ejemplo de un campo no es un correo escrito a mano", () => {
  assert.deepEqual(
    marcasDe("apps/web/src/components/Ficha.tsx", '<Input label="Correo" placeholder="contacto@institucion.cl" />'),
    {},
  );
  // Fuera de un placeholder sí cuenta.
  assert.deepEqual(
    marcasDe("apps/web/src/components/Ficha.tsx", 'const contacto = "contacto@institucion.cl";'),
    { "correo-literal": 1 },
  );
});

test("un fichero `test-…` que no es una prueba se marca por su ruta, igual que importarlo", () => {
  assert.deepEqual(marcasDe("apps/api/src/controllers/test-session.controller.ts", "export class C {}"), {
    "fichero-simulado": 1,
  });
  assert.deepEqual(
    marcasDe("apps/api/src/app.module.ts", 'import { C } from "./controllers/test-session.controller";'),
    { "importa-simulado": 1 },
  );
  // De lo que no es código sólo se mira la ruta.
  assert.deepEqual(marcasDe("apps/api/src/demo/index.html", null), { "fichero-simulado": 1 });
});

// ───────────────────────────────────────────────────────────────── el juicio

const REGISTRO_LIMPIO = {
  caminos: [
    camino({
      ficheros: {
        "apps/api/src/modules/ai/mock.adapter.ts": { marcas: { "fichero-simulado": 1, "termino-simulado": 1 } },
        "apps/api/src/modules/ai/ai.registry.ts": {
          marcas: { "importa-simulado": 1, "termino-simulado": 2 },
          exige: ["if (!adaptadorDePruebasPermitido()) {"],
        },
      },
    }),
  ],
};
const FUENTES_LIMPIAS = {
  "apps/api/src/modules/ai/mock.adapter.ts": "export class AsistenteMock {}",
  "apps/api/src/modules/ai/ai.registry.ts": [
    'import { AsistenteMock } from "./mock.adapter";',
    "export function construir() {",
    "  if (!adaptadorDePruebasPermitido()) {",
    '    throw new Error("sólo en suites");',
    "  }",
    "  return new AsistenteMock();",
    "}",
  ].join("\n"),
  "apps/api/src/modules/needs/need.service.ts": "export const listar = () => [];",
  // Las pruebas pueden usar lo que quieran.
  "apps/api/src/modules/ai/ai.test.ts": 'import { AsistenteMock } from "./mock.adapter"; const MOCK_X = 1;',
};

test("VERDE: todo lo simulado está declarado con su número exacto y su guarda", () => {
  const { violaciones, hallazgos, fueraDePruebas } = analizar(mapa(FUENTES_LIMPIAS), REGISTRO_LIMPIO);
  assert.deepEqual(violaciones, []);
  assert.equal(hallazgos.length, 2);
  assert.equal(fueraDePruebas, 3, "la prueba no cuenta como fichero del producto");
});

test("ROJO: un fichero del producto IMPORTA un módulo simulado sin declararlo", () => {
  const { violaciones } = analizar(
    mapa({
      ...FUENTES_LIMPIAS,
      "apps/api/src/controllers/needs.controller.ts": 'import { ORG_UNACH } from "../mocks/mock-corpus";',
    }),
    REGISTRO_LIMPIO,
  );
  assert.equal(violaciones.length, 1);
  assert.match(violaciones[0], /needs\.controller\.ts: camino simulado SIN DECLARAR \(importa-simulado×1\)/);
  // Dice qué hacer, no sólo qué pasó.
  assert.match(violaciones[0], /Retíralo, o decláralo en scripts\/caminos-simulados\.registro\.json/);
});

test("ROJO: reaparecen las membresías inventadas de #317", () => {
  const { violaciones } = analizar(
    mapa({
      ...FUENTES_LIMPIAS,
      "apps/api/src/controllers/context.controller.ts":
        'const MOCK_MEMBERSHIPS = [{ id: "membership-1", organizationName: "Organización Ejemplo" }];',
    }),
    REGISTRO_LIMPIO,
  );
  assert.equal(violaciones.length, 1);
  assert.match(violaciones[0], /context\.controller\.ts: camino simulado SIN DECLARAR \(termino-simulado×1\)/);
});

test("ROJO: un fichero declarado gana una aparición más", () => {
  const { violaciones } = analizar(
    mapa({
      ...FUENTES_LIMPIAS,
      "apps/api/src/modules/ai/mock.adapter.ts": "export class AsistenteMock {}\nexport const otroMock = 1;",
    }),
    REGISTRO_LIMPIO,
  );
  assert.equal(violaciones.length, 1);
  assert.match(violaciones[0], /termino-simulado aparece 2 veces y el registro declara 1 \(SIM-01\)/);
  assert.match(violaciones[0], /camino simulado nuevo/);
});

test("ROJO también si hay MENOS: el registro no puede afirmar lo que ya no existe", () => {
  const { violaciones } = analizar(
    mapa({ ...FUENTES_LIMPIAS, "apps/api/src/modules/ai/mock.adapter.ts": "export class Asistente {}" }),
    REGISTRO_LIMPIO,
  );
  assert.equal(violaciones.length, 1);
  assert.match(violaciones[0], /termino-simulado aparece 0 veces y el registro declara 1/);
  assert.match(violaciones[0], /baja el número/);
});

test("ROJO: la guarda que restringía el camino ya no está", () => {
  const { violaciones } = analizar(
    mapa({
      ...FUENTES_LIMPIAS,
      "apps/api/src/modules/ai/ai.registry.ts": FUENTES_LIMPIAS["apps/api/src/modules/ai/ai.registry.ts"].replace(
        "if (!adaptadorDePruebasPermitido()) {",
        "if (false) {",
      ),
    }),
    REGISTRO_LIMPIO,
  );
  assert.equal(violaciones.length, 1);
  assert.match(violaciones[0], /falta la guarda «if \(!adaptadorDePruebasPermitido\(\)\) \{»/);
});

test("una guarda que sólo queda en un comentario no cuenta como guarda", () => {
  const { violaciones } = analizar(
    mapa({
      ...FUENTES_LIMPIAS,
      "apps/api/src/modules/ai/ai.registry.ts": FUENTES_LIMPIAS["apps/api/src/modules/ai/ai.registry.ts"].replace(
        "  if (!adaptadorDePruebasPermitido()) {",
        "  // if (!adaptadorDePruebasPermitido()) {\n  if (false) {",
      ),
    }),
    REGISTRO_LIMPIO,
  );
  assert.equal(violaciones.filter((v) => /falta la guarda/.test(v)).length, 1);
});

test("ROJO: una declaración sin fichero es una declaración muerta", () => {
  const sin = { ...FUENTES_LIMPIAS };
  delete sin["apps/api/src/modules/ai/mock.adapter.ts"];
  const { violaciones } = analizar(mapa(sin), REGISTRO_LIMPIO);
  assert.ok(violaciones.some((v) => /mock\.adapter\.ts: declarado en el registro \(SIM-01\) y no existe/.test(v)));
});

test("un directorio declarado cubre lo que tiene dentro, pero no a quien lo importa desde fuera", () => {
  const registro = {
    caminos: [...REGISTRO_LIMPIO.caminos, camino({ id: "SIM-02", directorios: ["apps/api/src/demo/"] })],
  };
  const fuentes = {
    ...FUENTES_LIMPIAS,
    "apps/api/src/demo/server.ts": 'import { seed } from "./mem-db"; const fake = "x-demo-ia-caida";',
    "apps/api/src/demo/index.html": null,
  };
  assert.deepEqual(analizar(mapa(fuentes), registro).violaciones, []);

  const conFuga = analizar(
    mapa({ ...fuentes, "apps/api/src/main.ts": 'import { arrancar } from "./demo/server";' }),
    registro,
  ).violaciones;
  assert.equal(conFuga.length, 1);
  assert.match(conFuga[0], /main\.ts: camino simulado SIN DECLARAR \(importa-simulado×1\)/);

  // Y un directorio declarado que ya no existe se dice.
  const vacio = analizar(mapa(FUENTES_LIMPIAS), registro).violaciones;
  assert.ok(vacio.some((v) => /apps\/api\/src\/demo\/: directorio declarado en el registro \(SIM-02\)/.test(v)));
});

// ───────────────────────────────────────────────────── la forma del registro

test("el registro exige decisión, alcance y un porqué que explique", () => {
  assert.deepEqual(defectosDelRegistro(REGISTRO_LIMPIO), []);

  const defectos = (extra) => defectosDelRegistro({ caminos: [camino({ ficheros: { "a.ts": {} }, ...extra })] });
  assert.match(defectos({ decision: "aceptado" })[0], /«decision» debe ser una de/);
  assert.match(defectos({ alcanzableEnProduccion: "quizá" })[0], /«alcanzableEnProduccion» debe ser uno de/);
  assert.match(defectos({ porQue: "es de pruebas" })[0], /tiene que explicar la decisión/);
  assert.match(defectos({ id: "MOCK-1" })[0], /el id debe ser SIM-NN/);
  assert.match(defectos({ ficheros: { "a.ts": { marcas: { inventada: 1 } } } })[0], /marca que no existe: inventada/);
  assert.match(defectos({ ficheros: {} })[0], /no declara ningún fichero ni directorio/);
});

test("lo que sigue alcanzable en producción no puede figurar como retirado ni restringido", () => {
  const defectos = (decision, porQue = PORQUE) =>
    defectosDelRegistro({
      caminos: [camino({ alcanzableEnProduccion: "sí", decision, porQue, ficheros: { "a.ts": {} } })],
    });
  assert.match(defectos("restringido")[0], /sigue alcanzable en producción/);
  assert.match(defectos("retirado")[0], /sigue alcanzable en producción/);
  assert.deepEqual(defectos("justificado"), []);
  // Una decisión pendiente lleva la pregunta que hay que contestar.
  assert.match(defectos(PENDIENTE)[0], /lleva la PREGUNTA concreta/);
  assert.deepEqual(defectos(PENDIENTE, `${PORQUE} ¿Se revierte en producción?`), []);
});

test("dos caminos no pueden declarar el mismo fichero, ni repetir id", () => {
  const defectos = defectosDelRegistro({
    caminos: [camino({ ficheros: { "a.ts": {} } }), camino({ ficheros: { "a.ts": {} } })],
  });
  assert.ok(defectos.some((d) => /id repetido/.test(d)));
  assert.ok(defectos.some((d) => /a\.ts ya está declarado en otro camino/.test(d)));
});

test("un registro mal formado pone el control en rojo, no lo deja pasar", () => {
  const { violaciones } = analizar(mapa(FUENTES_LIMPIAS), {
    caminos: [{ ...REGISTRO_LIMPIO.caminos[0], decision: "ya veremos" }],
  });
  assert.ok(violaciones.some((v) => /registro mal formado — SIM-01: «decision»/.test(v)));
});

// ─────────────────────────────────────────────────────────── el documento

test("la tabla del documento sale del registro, y si difiere se dice cómo regenerarla", () => {
  const tabla = tablaMarkdown(REGISTRO_LIMPIO);
  assert.match(tabla, /\| SIM-01 \| Adaptador simulado \|/);
  assert.match(tabla, /`apps\/api\/src\/modules\/ai\/ai\.registry\.ts` — importa-simulado×1, termino-simulado×2/);

  const plantilla = `# Inventario\n\n${INICIO_DE_TABLA}\n${FIN_DE_TABLA}\n\nfin\n`;
  const alDia = conTabla(plantilla, tabla);
  assert.deepEqual(defectosDelDocumento(alDia, REGISTRO_LIMPIO), []);
  // Los finales de línea de Windows no hacen que difiera.
  assert.deepEqual(defectosDelDocumento(alDia.replace(/\n/g, "\r\n"), REGISTRO_LIMPIO), []);

  assert.match(defectosDelDocumento(plantilla, REGISTRO_LIMPIO)[0], /la tabla no coincide .* --escribir/);
  assert.match(defectosDelDocumento("# sin marcadores", REGISTRO_LIMPIO)[0], /faltan los marcadores/);
  assert.match(defectosDelDocumento(null, REGISTRO_LIMPIO)[0], /no existe/);
});

test("una barra vertical o un salto de línea en el texto no rompen la tabla", () => {
  const tabla = tablaMarkdown({ caminos: [camino({ que: "a | b\nc", ficheros: { "a.ts": {} } })] });
  assert.match(tabla, /\| a \\\| b c \|/);
  assert.equal(tabla.split("\n").length, 3);
});

// ──────────────────────────────────────────────── el repositorio de verdad

test("`pnpm verify` corre el control, y en la parte rápida: antes de las pruebas", () => {
  const verify = readFileSync(join(RAIZ, "scripts", "verify.sh"), "utf8");
  const llamada = verify.indexOf('paso "caminos simulados"      node scripts/check-caminos-simulados.mjs');
  assert.ok(llamada >= 0, "el control no está cableado en scripts/verify.sh");
  assert.ok(llamada < verify.indexOf('paso "pruebas de los guiones"'), "no está en la parte rápida");
});

test("el repositorio de verdad: el control corre, mide algo y no deja nada sin declarar", () => {
  const registro = JSON.parse(readFileSync(join(RAIZ, RUTA_DEL_REGISTRO), "utf8"));
  const ficheros = leerRepositorio(RAIZ, registro.universo);
  const { violaciones, fueraDePruebas, hallazgos } = analizar(ficheros, registro);
  assert.deepEqual(violaciones, []);
  // Un verde que no midió nada no es un verde.
  assert.ok(fueraDePruebas > 300, `sólo ${fueraDePruebas} ficheros fuera de pruebas: ¿se leyó el universo?`);
  assert.ok(hallazgos.length >= 20, `sólo ${hallazgos.length} ficheros con marcas`);
  assert.deepEqual(
    defectosDelDocumento(readFileSync(join(RAIZ, RUTA_DEL_DOCUMENTO), "utf8"), registro),
    [],
  );
  // Todo lo declarado como restringido en el código lleva al menos una guarda vigilada.
  for (const c of registro.caminos.filter((x) => x.decision === "restringido")) {
    const guardas = Object.values(c.ficheros ?? {}).flatMap((f) => f.exige ?? []);
    assert.ok(guardas.length > 0, `${c.id} dice «restringido» y no declara qué lo restringe`);
  }
});
