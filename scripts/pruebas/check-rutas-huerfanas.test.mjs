/**
 * El control de rutas sin pantalla, probado POR LOS DOS LADOS.
 *
 * Con fuentes SINTÉTICAS: lo que se mide es el juicio, no el estado del
 * repositorio. Si estas pruebas leyeran los controladores de verdad dirían
 * «verde» para siempre y no habría forma de saber si puede ponerse rojo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  rutasDe,
  mencionada,
  huerfanas,
  declaracionesMuertas,
} from "../check-rutas-huerfanas.mjs";

const CONTROLADOR = `
@Controller("needs")
export class NeedsController {
  @Get()
  async listar() {}

  @Get(":id")
  async ficha() {}

  @Post(":id/actions/convert")
  async convertir() {}
}
`;

test("lee el prefijo del controlador y lo junta con cada método", () => {
  assert.deepEqual(rutasDe(CONTROLADOR), [
    "GET /needs",
    "GET /needs/:id",
    "POST /needs/:id/actions/convert",
  ]);
});

test("un controlador SIN prefijo da rutas en la raíz", () => {
  // Es el caso de `mis-datos-personales`, que cuelga de la raíz a propósito.
  assert.deepEqual(rutasDe('@Controller()\n  @Get("mis-datos")\n'), ["GET /mis-datos"]);
});

test("una fuente sin decoradores no inventa rutas", () => {
  assert.deepEqual(rutasDe("export const X = 1;"), []);
});

test("PATCH y DELETE también cuentan: no sólo GET y POST", () => {
  const r = rutasDe('@Controller("x")\n@Patch(":id")\n@Delete(":id")\n');
  assert.deepEqual(r, ["PATCH /x/:id", "DELETE /x/:id"]);
});

// ───────────────────────────────────────────────── ¿La menciona el front?

test("una ruta mencionada literalmente está alcanzada", () => {
  assert.equal(mencionada("GET /needs", "apiClient.get('/needs')"), true);
});

test("y una con parámetro se reconoce por su trozo ESTABLE", () => {
  /*
   * El front compone `/needs/${id}` con una plantilla, así que `:id` no está
   * escrito en ninguna parte. Comparar el camino entero no encontraría NINGUNA
   * ruta con parámetro y el control diría que casi todo está huérfano.
   */
  assert.equal(mencionada("GET /needs/:id", "apiClient.get(`/needs/${id}`)"), true);
});

test("lo que el front no nombra, no está alcanzado", () => {
  assert.equal(mencionada("GET /exports/needs.csv", "apiClient.get('/needs')"), false);
});

test("una ruta en la raíz no se da por alcanzada con cualquier barra suelta", () => {
  // El trozo estable de `/` mide uno, y compararlo daría SIEMPRE verdadero: el
  // front está lleno de barras. Por eso se exige más de un carácter.
  assert.equal(mencionada("GET /", "cualquier cosa con / dentro"), false);
});

// ───────────────────────────────────────────────── El juicio

const RUTAS = ["GET /needs", "GET /exports/needs.csv", "GET /health", "POST /test/session"];
const DECLARADAS = new Map([
  ["GET /health", "sonda"],
  ["POST /test/session", "arnés"],
]);

test("el lado que pasa: lo alcanzado y lo declarado no cuentan", () => {
  const front = "apiClient.get('/needs'); href='/exports/needs.csv'";
  assert.deepEqual(huerfanas(RUTAS, front, DECLARADAS), []);
});

test("rojo: una ruta que nadie menciona y nadie declaró", () => {
  const front = "apiClient.get('/needs')";
  assert.deepEqual(huerfanas(RUTAS, front, DECLARADAS), ["GET /exports/needs.csv"]);
});

test("lo DECLARADO no cuenta aunque el front no lo mencione: ésa es la diferencia", () => {
  // Declarar es una decisión; olvidarse no lo es.
  const front = "";
  const sueltas = huerfanas(RUTAS, front, DECLARADAS);
  assert.ok(!sueltas.includes("GET /health"));
  assert.ok(!sueltas.includes("POST /test/session"));
  assert.deepEqual(sueltas, ["GET /exports/needs.csv", "GET /needs"]);
});

test("las huérfanas salen ordenadas, para que el diff de un commit sea legible", () => {
  const sueltas = huerfanas(["GET /z", "GET /a", "GET /m"], "", new Map());
  assert.deepEqual(sueltas, ["GET /a", "GET /m", "GET /z"]);
});

// ───────────────────────────────────────────────── Declaraciones muertas

test("rojo: una declaración de una ruta que ya no existe", () => {
  /*
   * Una entrada que sobrevive a su ruta se lee como cobertura: alguien mirará la
   * lista y creerá que esa funcionalidad está decidida cuando ya no está ni en el
   * API. Es el mismo defecto que las entradas muertas del inventario de datos
   * personales.
   */
  const conFantasma = new Map([...DECLARADAS, ["GET /borrada-hace-meses", "motivo viejo"]]);
  assert.deepEqual(declaracionesMuertas(RUTAS, conFantasma), ["GET /borrada-hace-meses"]);
});

test("y sin fantasmas, no dice nada", () => {
  assert.deepEqual(declaracionesMuertas(RUTAS, DECLARADAS), []);
});
