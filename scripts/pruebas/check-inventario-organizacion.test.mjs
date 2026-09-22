/**
 * El control del inventario de organización, probado POR LOS DOS LADOS.
 *
 * Con inventarios y esquemas SINTÉTICOS: lo que se mide es el juicio del
 * control, no el estado del repositorio. Si estas pruebas leyeran el inventario
 * de verdad dirían «verde» para siempre y no habría forma de saber si el
 * control puede ponerse rojo.
 *
 * Los dos lados en vivo también están medidos, contra la base real el
 * 21-09-2026: con el esquema tal cual, exit 0 (38 tablas, 35 servidas, 3
 * omitidas); añadiendo una tabla inventada al volcado, exit 1 por «sin
 * clasificar»; quitando `need` del volcado, exit 1 por «entrada que el esquema
 * ya no tiene». Eso prueba el descubrimiento; esto prueba el juicio.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { contrastar, entradasDe, tablasDe } from "../check-inventario-organizacion.mjs";

const INVENTARIO_MINIMO = `
export const INVENTARIO_ORGANIZACION = [
  { tabla: "need", sirve: true, orden: "created_at, id" },
  { tabla: "session", sirve: false, motivo: "Credenciales vivas: el sid ES la llave." },
];
`;

test("lee las dos clases del literal", () => {
  const e = entradasDe(INVENTARIO_MINIMO);
  assert.equal(e.length, 2);
  assert.deepEqual(
    e.map((x) => [x.tabla, x.sirve, x.clave]),
    [
      ["need", true, "orden"],
      ["session", false, "motivo"],
    ],
  );
});

test("un motivo partido en varias cadenas sigue contando como motivo", () => {
  // El inventario real concatena con `+` para que las líneas quepan. Si el
  // lector no lo soportara, cada omisión larga saldría como «sin motivo» y el
  // control se pondría rojo sobre un inventario correcto —un rojo permanente
  // enseña a ignorar la puerta, que es peor que no tenerla.
  const ts = `[
    { tabla: "vt_session", sirve: false, motivo:
      "Credenciales vivas, igual que session. Guarda sid_hash, que es la " +
      "prueba de la llave. No sale." },
  ];`;
  const e = entradasDe(ts);
  assert.equal(e.length, 1);
  const r = contrastar(["vt_session"], e);
  assert.deepEqual(r.sinMotivo, []);
});

test("verde: el esquema y el inventario coinciden", () => {
  const r = contrastar(["need", "session"], entradasDe(INVENTARIO_MINIMO));
  assert.deepEqual(r.sinClasificar, []);
  assert.deepEqual(r.muertas, []);
  assert.deepEqual(r.sinMotivo, []);
  assert.deepEqual(r.duplicadas, []);
  assert.deepEqual(r.servidas, ["need"]);
  assert.deepEqual(r.omitidas, ["session"]);
});

test("ROJO: una tabla nueva del esquema que nadie clasificó", () => {
  // Es el caso que este control existe para cazar: alguien escribe una
  // migración con `organization_id` y la portabilidad se queda corta en
  // silencio.
  const r = contrastar(["need", "session", "tabla_recien_migrada"], entradasDe(INVENTARIO_MINIMO));
  assert.deepEqual(r.sinClasificar, ["tabla_recien_migrada"]);
});

test("ROJO: una entrada que el esquema ya no tiene", () => {
  const r = contrastar(["need"], entradasDe(INVENTARIO_MINIMO));
  assert.deepEqual(r.muertas, ["session"]);
});

test("ROJO: una omisión sin motivo", () => {
  // `sirve: false` con `orden` en vez de `motivo`: omitir sin decir por qué es
  // exactamente el silencio que el control prohíbe.
  const ts = `[{ tabla: "session", sirve: false, orden: "id" }];`;
  const r = contrastar(["session"], entradasDe(ts));
  assert.deepEqual(r.sinMotivo, ["session"]);
});

test("ROJO: una omisión con el motivo vacío", () => {
  const ts = `[{ tabla: "session", sirve: false, motivo: "" }];`;
  const r = contrastar(["session"], entradasDe(ts));
  assert.deepEqual(r.sinMotivo, ["session"]);
});

test("ROJO: la misma tabla declarada dos veces", () => {
  // Con dos entradas contradictorias —una sirve y la otra no— el control no
  // puede decir qué pasa con esa tabla, y quedarse con la primera sería elegir
  // en silencio.
  const ts = `[
    { tabla: "need", sirve: true, orden: "id" },
    { tabla: "need", sirve: false, motivo: "no" },
  ];`;
  const r = contrastar(["need"], entradasDe(ts));
  assert.deepEqual(r.duplicadas, ["need"]);
});

test("cero entradas NO se lee como verde: el llamador lo trata como rojo", () => {
  // Si cambia la forma del literal, el lector devuelve [] y contrastar() diría
  // que TODO el esquema está sin clasificar. Es el fallo ruidoso que se quiere:
  // un lector que no encuentra nada no puede afirmar que todo está en orden.
  const e = entradasDe("export const INVENTARIO_ORGANIZACION = cargar();");
  assert.deepEqual(e, []);
  const r = contrastar(["need", "session"], e);
  assert.deepEqual(r.sinClasificar, ["need", "session"]);
});

/*
 * El lector del volcado y todo el segundo nivel se prueban en
 * `check-inventario-organizacion-nivel2.test.mjs`: su volcado tiene otra forma
 * --`nivel|tabla|columnas`-- y mezclar los dos ejemplos aquí haría que ninguno
 * se leyera de un vistazo.
 */
