/**
 * La puerta de credenciales, por los dos lados.
 *
 * El lado que debe pasar es tan importante como el otro: si los marcadores de
 * las guías de despliegue (`<GOCSPX-tu-secreto>`, `TU_SECRETO`) se contaran como
 * hallazgo, la puerta saldría roja en cada corrida, alguien la apagaría en una
 * semana, y una puerta apagada no protege de nada. Ése es el modo de fallo real
 * de un detector de secretos, no el falso negativo.
 *
 * Los valores de prueba se ARMAN EN TIEMPO DE EJECUCIÓN, uniendo prefijo y
 * relleno. Escribirlos enteros metería cadenas con forma de credencial en un
 * archivo versionado, que es exactamente lo que esta puerta busca: la prueba se
 * cazaría a sí misma. Por eso además está en la lista de autoexcluidos —con su
 * motivo escrito allí— y no por comodidad.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buscarSecretos } from "../check-secretos.mjs";

/** Un lector de mentira: el contenido llega de este mapa, no del disco. */
const desde = (mapa) => (archivo) => {
  if (!(archivo in mapa)) throw new Error(`sin contenido para ${archivo}`);
  return mapa[archivo];
};

const PREFIJO_GOOGLE = "GOCSPX" + "-";
const RELLENO = "aB3" + "dEf6" + "gHi9" + "jKl2" + "mNo5" + "pQr8";

test("caza un secreto de Google con la forma completa", () => {
  const contenido = `AUTH0_CLIENT_SECRET="${PREFIJO_GOOGLE}${RELLENO}"`;
  const hallazgos = buscarSecretos(["guia.md"], desde({ "guia.md": contenido }));

  assert.equal(hallazgos.length, 1, "no vio la credencial");
  assert.equal(hallazgos[0].archivo, "guia.md");
  assert.equal(hallazgos[0].linea, 1);
  assert.match(hallazgos[0].nombre, /Google OAuth/);
});

test("NUNCA devuelve el valor: un informe que lo copia lo reenvía al log de CI", () => {
  const secreto = `${PREFIJO_GOOGLE}${RELLENO}`;
  const [hallazgo] = buscarSecretos(["guia.md"], desde({ "guia.md": secreto }));

  const informe = JSON.stringify(hallazgo);
  assert.ok(!informe.includes(RELLENO), "el informe trae el secreto dentro");
  assert.equal(hallazgo.largo, secreto.length, "debería decir el largo, que no lo revela");
});

test("los marcadores de la documentación PASAN", () => {
  // Éste es el lado que decide si la puerta sobrevive a la primera semana.
  const marcadores = [
    `AUTH0_CLIENT_SECRET=<${PREFIJO_GOOGLE}tu-secreto>`,
    "AUTH0_CLIENT_SECRET=TU_SECRETO_AQUI",
    "AUTH0_CLIENT_SECRET=YOUR_CLIENT_SECRET",
    `AUTH0_CLIENT_SECRET=${PREFIJO_GOOGLE}XXXX`,
    "AUTH0_CLIENT_SECRET=",
  ].join("\n");

  assert.deepEqual(
    buscarSecretos(["guia.md"], desde({ "guia.md": marcadores })),
    [],
    "un marcador de documentación se contó como credencial",
  );
});

test("dice la línea correcta cuando el archivo es largo", () => {
  const contenido = ["# guía", "", "paso uno", "", `clave=${PREFIJO_GOOGLE}${RELLENO}`].join("\n");
  const [hallazgo] = buscarSecretos(["guia.md"], desde({ "guia.md": contenido }));
  assert.equal(hallazgo.linea, 5, "la línea no sirve para encontrarlo");
});

test("se salta los binarios en vez de reventar con ellos", () => {
  const binario = "PK\u0003\u0004\u0000" + PREFIJO_GOOGLE + RELLENO;
  assert.deepEqual(
    buscarSecretos(["captura.png"], desde({ "captura.png": binario })),
    [],
    "buscó dentro de un binario",
  );
});

test("un archivo ilegible no tumba la revisión entera", () => {
  const hallazgos = buscarSecretos(["se-borro.md", "guia.md"], (archivo) => {
    if (archivo === "se-borro.md") throw new Error("ENOENT");
    return `${PREFIJO_GOOGLE}${RELLENO}`;
  });
  assert.equal(hallazgos.length, 1, "un archivo ilegible detuvo el barrido");
  assert.equal(hallazgos[0].archivo, "guia.md");
});

test("se autoexcluye: si no, se encontraría a sí misma", () => {
  const contenido = `patron: /${PREFIJO_GOOGLE}${RELLENO}/`;
  assert.deepEqual(
    buscarSecretos(["scripts/check-secretos.mjs"], desde({ "scripts/check-secretos.mjs": contenido })),
    [],
    "el propio detector se cuenta como hallazgo",
  );
  // Y con separadores de Windows, que es donde corre esto.
  assert.deepEqual(
    buscarSecretos(["scripts\\check-secretos.mjs"], desde({ "scripts\\check-secretos.mjs": contenido })),
    [],
    "la autoexclusión no aguanta las barras invertidas de Windows",
  );
});

test("y la autoexclusión NO tapa a los demás", () => {
  // Un `startsWith("scripts/")` habría dejado ciego todo el directorio.
  const contenido = `${PREFIJO_GOOGLE}${RELLENO}`;
  const hallazgos = buscarSecretos(
    ["scripts/otro.mjs"],
    desde({ "scripts/otro.mjs": contenido }),
  );
  assert.equal(hallazgos.length, 1, "la autoexclusión se comió otro archivo de scripts");
});

test("las otras familias también se ven", () => {
  const casos = {
    "a.md": "AKIA" + "ABCDEFGHIJKLMNOP",
    "b.md": "-----BEGIN RSA PRIVATE KEY-----",
    "c.md": "gh" + "p_" + "a".repeat(36),
  };
  for (const [archivo, contenido] of Object.entries(casos)) {
    assert.equal(
      buscarSecretos([archivo], desde({ [archivo]: contenido })).length,
      1,
      `no vio la credencial de ${archivo}`,
    );
  }
});

test("caza la clave de Google con formato AQ. (la que se coló el 23-09-2026)", () => {
  const clave = "AQ" + "." + "Ab8" + RELLENO + RELLENO;
  const hallazgos = buscarSecretos(["leccion.md"], desde({ "leccion.md": `GEMINI_API_KEY=${clave}` }));
  assert.equal(hallazgos.length, 1, "no vio la clave AQ.");
  assert.match(hallazgos[0].nombre, /AQ\./);
});

test("y deja pasar lo que sólo la nombra", () => {
  const texto = [
    "GEMINI_API_KEY=[valor retirado del repositorio el 27-09-2026]",
    "La clave AQ.<REDACTED> se revocó.",
    "Formato AQ.Ab8… (truncado)",
  ].join("\n");
  assert.deepEqual(buscarSecretos(["guia.md"], desde({ "guia.md": texto })), []);
});
