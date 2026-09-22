/**
 * El control del autor de los commits, probado POR LOS DOS LADOS.
 *
 * Con salidas de git SINTÉTICAS: lo que se mide es el juicio del control, no el
 * estado del repositorio. Si estas pruebas leyeran el historial real dirían
 * «verde» mientras el historial esté bien y nadie sabría si pueden ponerse rojas.
 *
 * El lado en vivo también está medido, el 22-09-2026: con la rama al día de
 * `origin/main` el control dice «0 commits nuevos» y sale 0; con un commit de
 * prueba firmado por otra cuenta encima, sale 1 y lo nombra.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AUTORES_QUE_DESPLIEGAN,
  commitsDe,
  sinPermisoParaDesplegar,
} from "../check-autor-de-commits.mjs";

const BUENO = "vinculaterritorio@gmail.com";
const OTRO = "herrera.jara.cristobal@gmail.com";

test("lee sha, correo y asunto de la salida de git", () => {
  const c = commitsDe(`b1d59c4|${BUENO}|La suite medía la página de Google`);
  assert.deepEqual(c, [
    { sha: "b1d59c4", correo: BUENO, asunto: "La suite medía la página de Google" },
  ]);
});

test("un asunto con barras verticales no se corta", () => {
  // `|` es el separador y también aparece en asuntos («a | b»). Si el lector
  // partiera por todas, el asunto saldría truncado y el mensaje de error diría
  // media frase justo cuando más falta hace entenderlo.
  const c = commitsDe(`abc1234|${BUENO}|tabla | columna | motivo`);
  assert.equal(c[0].asunto, "tabla | columna | motivo");
});

test("el correo se compara en minúsculas", () => {
  // Un correo con mayúsculas es el mismo correo. Ponerse rojo por eso sería un
  // rojo que nadie entiende, y los rojos que no se entienden se ignoran.
  const c = commitsDe(`abc1234|VinculaTerritorio@Gmail.COM|lo que sea`);
  assert.deepEqual(sinPermisoParaDesplegar(c), []);
});

test("VERDE: todos los commits nuevos los firma quien despliega", () => {
  const c = commitsDe([`aaa1111|${BUENO}|uno`, `bbb2222|${BUENO}|dos`].join("\n"));
  assert.deepEqual(sinPermisoParaDesplegar(c), []);
});

test("ROJO: un commit firmado por otra cuenta", () => {
  /*
   * Es el caso real del 22-09-2026. El repositorio no tenía `user.email` local
   * y heredaba el global de la máquina, así que cinco commits salieron con el
   * autor equivocado. Vercel los bloqueó, el API sí se desplegó, y el arreglo
   * del mapa --que vive entero en `apps/web`-- se quedó fuera de producción sin
   * que nada lo dijera.
   */
  const c = commitsDe([`aaa1111|${BUENO}|uno`, `bbb2222|${OTRO}|dos`].join("\n"));
  const malos = sinPermisoParaDesplegar(c);
  assert.equal(malos.length, 1);
  assert.equal(malos[0].sha, "bbb2222");
  assert.equal(malos[0].correo, OTRO);
});

test("ROJO: TODOS con el autor equivocado, que es el caso peor", () => {
  // Con todos mal no hay ninguno bueno al lado que sirva de contraste, y es
  // justo cuando el control tiene que hablar más claro.
  const c = commitsDe([`aaa1111|${OTRO}|uno`, `bbb2222|${OTRO}|dos`].join("\n"));
  assert.equal(sinPermisoParaDesplegar(c).length, 2);
});

test("sin commits nuevos no hay nada que rechazar", () => {
  assert.deepEqual(sinPermisoParaDesplegar(commitsDe("")), []);
});

test("la lista de autorizados es una LISTA, no una constante suelta", () => {
  /*
   * Importa la forma: el día que el proyecto autorice a otra persona en Vercel,
   * esto tiene que poder decir que sí sin dejar de decir que no a los demás.
   * Y al revés: añadir aquí a alguien sin autorizarlo en Vercel no arregla nada
   * --lo que manda es el proyecto de Vercel; esta lista sólo lo refleja--.
   */
  assert.ok(Array.isArray(AUTORES_QUE_DESPLIEGAN));
  assert.ok(AUTORES_QUE_DESPLIEGAN.includes(BUENO));

  const conDos = [BUENO, "otra@ejemplo.cl"];
  const c = commitsDe(`ccc3333|otra@ejemplo.cl|de la segunda cuenta`);
  assert.deepEqual(sinPermisoParaDesplegar(c, conDos), []);
  assert.equal(sinPermisoParaDesplegar(c).length, 1);
});
