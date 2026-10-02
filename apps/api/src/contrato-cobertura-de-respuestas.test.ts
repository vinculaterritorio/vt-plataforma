/**
 * Cuántas operaciones del contrato tienen su respuesta 2xx VALIDADA contra el
 * esquema, con denominador y con trinquete (#312).
 *
 * `contrato-openapi.test.ts` mide verbo y ruta. Esto mide la forma: suma lo
 * que cada suite dejó anotado al recibir un 2xx del API real
 * (`pruebas/contrato-en-fetch.ts`) y lo compara con las operaciones del
 * contrato. Corre el ÚLTIMO —lo coloca el secuenciador de `vitest.config.ts`—
 * porque antes no hay nada que sumar.
 *
 * Qué cuenta como validada: al menos una respuesta 2xx real de esa operación
 * cumplió su esquema del contrato Y lo ejercitó. Un listado vacío valida cero
 * ítems y NO cuenta: va aparte, como «sólo vacías». Tampoco cuenta la que
 * figura en `DESAJUSTES_CONOCIDOS`.
 *
 * Y lo que NO está validado está escrito, operación por operación y con su
 * motivo: `NO_VALIDADAS` (no tienen un 2xx que comparar) y, dentro de las
 * validadas, `VALIDADAS_SIN_ESQUEMA` (su 2xx no es JSON: se compara el estado
 * y el tipo, no una forma). Una cifra sin la lista de lo que deja fuera invita
 * a leerla como «todo».
 *
 * Con un fichero suelto (`vitest run src/x.test.ts`) el trinquete no se exige
 * —se informa la cifra de esa corrida y las pruebas salen SALTADAS, que es lo
 * honesto: no se midió la suite—.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { contrato } from "./pruebas/contrato";
import { DIRECTORIO_DE_COBERTURA, type ParteDeCobertura } from "./pruebas/contrato-en-fetch";
import { DESAJUSTES_CONOCIDOS } from "./pruebas/contrato-desajustes";

/**
 * Operaciones del contrato con su 2xx validado contra el esquema. SÓLO SUBE.
 *
 * Historial:
 *
 *    24 · hasta el 01-10-2026: las que el smoke comparaba con su validador a
 *         mano (medido por QA en el concilio, dictamen C-01). Con este
 *         contador y el smoke de entonces, solo: 36.
 *   190 · 01-10-2026 (#312): el `fetch` de todas las suites pasa por el
 *         validador, y el smoke suma nueve lecturas que ninguna otra pedía.
 *         De las 22 que faltan: 7 sólo se validan con un listado vacío, 2
 *         tienen un desajuste conocido (`DESAJUSTES_CONOCIDOS`), 4 son
 *         redirecciones de acceso sin 2xx que validar, una (act-as) responde
 *         siempre 403 y 8 no las llama con éxito ninguna suite. MEDIDO: es la
 *         cifra que imprime esta prueba, no una suma hecha de cabeza.
 *   190 · 02-10-2026: la misma cifra sobre 211 operaciones, no 212. #287
 *         retiró `GET /auth/login/google` del contrato, que era una de las
 *         cuatro redirecciones sin 2xx: quedaron 21 sin validar, no 22.
 *   207 · 02-10-2026 (#312): las 7 que sólo se veían vacías se leen ahora con
 *         al menos una fila y las 8 que nadie llamaba con éxito tienen su 2xx
 *         (`contrato-2xx-*-http.test.ts`); las 2 del desajuste conocido cuentan
 *         desde que `creadaEn` sale en ISO. Las 4 que quedan no tienen 2xx que
 *         validar y están, una por una, en `NO_VALIDADAS`.
 */
const VALIDADAS = 207;

/**
 * Las operaciones del contrato SIN su 2xx validado, una por una y con su
 * motivo. Es una lista cerrada por los dos lados:
 *
 *   · una operación que deja de validarse —o una nueva del contrato que nadie
 *     llama con éxito, o una que sólo se ve con un listado vacío— y NO está
 *     aquí pone la suite en rojo. No se añade aquí para salir del paso: se
 *     escribe la prueba que le falta. Aquí sólo entra lo que NO PUEDE dar un
 *     2xx, o lo que no puede darlo sin un servicio externo (proveedor de IA,
 *     almacenamiento, Google), y dice por qué;
 *   · una de esta lista que pasa a validarse también la pone en rojo: hay que
 *     borrarla. Una excepción que vive más que su motivo es un permiso.
 *
 * Los desajustes entre contrato y respuesta NO van aquí: van, con nombre, en
 * `DESAJUSTES_CONOCIDOS`, que tiene su propia regla.
 */
const REDIRECCION =
  "responde 302 por diseño y el contrato no le declara ningún 2xx: no hay cuerpo ni esquema que validar. " +
  "Su estado y su destino los afirman las suites de acceso (`auth/auth.test.ts`, `modules/auth/*.test.ts`)";
const NO_VALIDADAS: Readonly<Record<string, string>> = {
  "GET /auth/login": `redirección al proveedor OIDC: ${REDIRECCION}`,
  "GET /auth/callback": `redirección a la web con la cookie de sesión: ${REDIRECCION}`,
  "GET /auth/logout": `redirección a la web tras cerrar la sesión: ${REDIRECCION}`,
  "POST /admin/organizations/{id}/actions/act-as":
    "el modo soporte está cerrado A PROPÓSITO (decisión del dueño, 05-09-2026): el handler comprueba que la " +
    "organización existe y responde siempre 403 VT_AUTH_FORBIDDEN, porque el acceso de soporte pide cinco " +
    "condiciones y dos no se pueden entregar (segundo responsable y aviso a la organización; el motivo " +
    "entero está en `platform-admin.controller.ts`). El contrato conserva el 200 " +
    "con `Session` para el día que se abra; hasta entonces no existe un 2xx que comparar. Abrirlo o retirar " +
    "el 200 del contrato es decisión de producto, no de esta prueba",
};

/**
 * Estados que alguna suite recibe y el contrato NO declara para esa operación,
 * cada uno con su motivo. Es una lista cerrada: uno nuevo la pone en rojo —o
 * se declara en el contrato, que es lo normal, o se anota aquí diciendo por
 * qué no—, y uno que deja de verse también.
 */
const ESTADOS_NO_DECLARADOS: Readonly<Record<string, string>> = {
  // «GET /auth/login/google → 404» estuvo aquí hasta el 02-10-2026: la operación
  // se retiró del contrato (#287, interina) y ya ninguna suite la pide.
  "POST /needs → 500":
    "idempotencia-http rompe la base A PROPÓSITO para probar que una avería no se guarda como respuesta; " +
    "un 500 no se contrata en ninguna operación",
};

/**
 * Campos que el API sirve y el esquema del contrato no declara, con su motivo.
 * Lista cerrada, igual que la de arriba: un campo de más NUEVO la pone en rojo.
 *
 * Los que estaban el 01-10-2026 y no son datos personales se declararon en el
 * contrato en el mismo commit. Los que quedan son los que tocan datos de
 * personas: declararlos es decir por escrito que esa respuesta los expone, y
 * eso —como cerrar los esquemas con `additionalProperties: false`, #312
 * punto 6— es una decisión que no se toma desde una prueba.
 */
const FICHA_DE_PERSONA =
  "deshabilitar o habilitar a una persona devuelve su ficha entera del directorio —correo incluido—; " +
  "el contrato promete personId, fullName y deactivated";
const CAMPOS_DE_MAS: Readonly<Record<string, string>> = {
  // `AuditEvent.actorDisplayName` estuvo aquí hasta el 02-10-2026. La decisión
  // de privacidad que faltaba se tomó (#287, interina): el nombre sólo sale
  // para quien administra, y el contrato lo declara así.
  "«POST /admin/persons/{id}/actions/deactivate».email": FICHA_DE_PERSONA,
  "«POST /admin/persons/{id}/actions/deactivate».memberships": FICHA_DE_PERSONA,
  "«POST /admin/persons/{id}/actions/deactivate».vtIdentityId": FICHA_DE_PERSONA,
  "«POST /admin/persons/{id}/actions/reactivate».email": FICHA_DE_PERSONA,
  "«POST /admin/persons/{id}/actions/reactivate».memberships": FICHA_DE_PERSONA,
  "«POST /admin/persons/{id}/actions/reactivate».vtIdentityId": FICHA_DE_PERSONA,
};

/**
 * Validadas, pero SIN esquema que comparar: el contrato no declara un cuerpo
 * JSON en su respuesta de éxito. Cuentan dentro de `VALIDADAS` porque lo que
 * prometen sí se comprueba —el estado, y que el tipo de contenido es el
 * declarado o que no llega JSON donde no se declara cuerpo—, pero «validada»
 * aquí NO significa «se comparó la forma de una fila». Se nombran una por una
 * para que la cifra no diga más de lo que mide, y la lista es cerrada: una
 * operación nueva sin esquema JSON de éxito —o una de éstas que gane uno— la
 * pone en rojo, con un fichero suelto también.
 */
const ARCHIVO =
  "descarga de un archivo: el 2xx son los bytes con su tipo (pdf, texto, markdown o imagen). " +
  "Se compara el estado y el content-type; no hay esquema JSON";
const CSV = "exportación `text/csv`: se compara el estado y el content-type; las columnas no tienen esquema en el contrato";
const VALIDADAS_SIN_ESQUEMA: Readonly<Record<string, string>> = {
  "GET /needs/{id}/documents/{docId}/content": ARCHIVO,
  "GET /agreements/{id}/documents/{docId}/content": ARCHIVO,
  "GET /funding/applications/{id}/items/{itemId}/document": ARCHIVO,
  "GET /exports/needs.csv": CSV,
  "GET /exports/challenges.csv": CSV,
  "DELETE /funding/applications/{id}/parties/{organizationId}/{role}":
    "responde 204 sin cuerpo: cumplir el contrato es no traer JSON, y eso es lo que se compara",
};

const normalizar = (ruta: string) => ruta.replace(/\\/g, "/");

function ficherosDePrueba(dir: string): string[] {
  // Recorre `src/` desde __dirname: sin entrada externa.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = resolve(dir, e.name);
    if (e.isDirectory()) return ficherosDePrueba(ruta);
    return e.name.endsWith(".test.ts") ? [normalizar(ruta)] : [];
  });
}

function leerPartes(): ParteDeCobertura[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  if (!existsSync(DIRECTORIO_DE_COBERTURA)) return [];
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return readdirSync(DIRECTORIO_DE_COBERTURA)
    .filter((n) => n.endsWith(".json") && !n.startsWith("_"))
    .map(
      (n) =>
        // eslint-disable-next-line security/detect-non-literal-fs-filename
        JSON.parse(readFileSync(resolve(DIRECTORIO_DE_COBERTURA, n), "utf8")) as ParteDeCobertura,
    );
}

function corrida(): string[] {
  const manifiesto = resolve(DIRECTORIO_DE_COBERTURA, "_corrida.json");
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  if (!existsSync(manifiesto)) return [];
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return (JSON.parse(readFileSync(manifiesto, "utf8")) as { archivos: string[] }).archivos.map(normalizar);
}

const operaciones = contrato().operaciones();
const partes = leerPartes();
const enCorrida = new Set(corrida());
const enDisco = ficherosDePrueba(__dirname);
const completa = enDisco.every((f) => enCorrida.has(f));

const union = (campo: "validadas" | "soloVacias" | "conocidosVistos" | "noDeclarados" | "fueraDeContrato") =>
  new Set(partes.flatMap((p) => p[campo]));
const conocidos = new Set(Object.keys(DESAJUSTES_CONOCIDOS));
const validadas = [...union("validadas")].filter((op) => !conocidos.has(op)).sort();
const soloVacias = [...union("soloVacias")].filter((op) => !validadas.includes(op) && !conocidos.has(op)).sort();
const conocidosVistos = union("conocidosVistos");
const noDeclarados = [...union("noDeclarados")].sort();
const deMas = new Map<string, Set<string>>();
for (const parte of partes) {
  for (const [campo, ops] of Object.entries(parte.deMas)) {
    if (!deMas.has(campo)) deMas.set(campo, new Set());
    for (const op of ops) deMas.get(campo)!.add(op);
  }
}
const sinValidar = operaciones.filter(
  (op) => !validadas.includes(op) && !soloVacias.includes(op) && !conocidos.has(op),
);
/*
 * Listas que llegaron DENTRO de un cuerpo conforme y que ninguna suite vio
 * nunca con un ítem (`GET /search items`). El contador de arriba no las mira
 * —sólo conoce el listado de raíz y `data`—, así que una operación puede estar
 * «validada» con su listado envuelto siempre vacío. Se informa; no se exige.
 */
const listasConItems = new Set(partes.flatMap((p) => p.listasConItems ?? []));
const listasNuncaConItems = [...new Set(partes.flatMap((p) => p.listasSoloVacias ?? []))]
  .filter((lista) => !listasConItems.has(lista))
  .sort();
const sinEsquemaDeExito = operaciones.filter((op) => {
  const exito = contrato().exitoDeclarado(op);
  return exito === "sin-cuerpo" || exito === "otro-tipo";
});

describe("contrato OpenAPI · cobertura de la FORMA de las respuestas", () => {
  it("informa cuántas operaciones tienen su 2xx validado contra el esquema", () => {
    const informe = {
      corridaCompleta: completa,
      ficherosEnLaCorrida: enCorrida.size,
      ficherosEnDisco: enDisco.length,
      operaciones: operaciones.length,
      validadas,
      soloVacias,
      desajustesConocidos: [...conocidos].sort(),
      sinValidar,
      noValidadasAnotadas: NO_VALIDADAS,
      validadasSinEsquema: VALIDADAS_SIN_ESQUEMA,
      listasNuncaConItems,
      noDeclarados,
      deMas: Object.fromEntries([...deMas].sort().map(([campo, ops]) => [campo, [...ops].sort()])),
      fueraDeContrato: [...union("fueraDeContrato")].sort(),
    };
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (existsSync(DIRECTORIO_DE_COBERTURA)) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      writeFileSync(resolve(DIRECTORIO_DE_COBERTURA, "_informe.json"), JSON.stringify(informe, null, 2));
    }
    console.log(
      `[contrato] ${validadas.length} de ${operaciones.length} operaciones con su 2xx validado contra el esquema ` +
        `· ${soloVacias.length} sólo con listado vacío · ${conocidos.size} con desajuste conocido ` +
        `· ${sinValidar.length} sin validar · ${noDeclarados.length} estados no declarados ` +
        `· ${deMas.size} campos de más ` +
        `· de las validadas, ${validadas.filter((op) => sinEsquemaDeExito.includes(op)).length} sin esquema JSON que comparar ` +
        `· ${listasNuncaConItems.length} listas anidadas que nunca llegaron con un ítem` +
        (completa ? "" : ` · CORRIDA PARCIAL (${enCorrida.size} de ${enDisco.length} ficheros): el trinquete no se exige`),
    );
    expect(operaciones.length, "no se leyó el contrato").toBeGreaterThan(100);
  });

  it.skipIf(!completa)(
    `trinquete: ${VALIDADAS} de ${operaciones.length} operaciones validadas, ni una menos ni una sin anotar`,
    () => {
      expect(
        validadas.length,
        `bajó la cobertura de forma: ${validadas.length} validadas y el trinquete dice ${VALIDADAS}. ` +
          `Alguna suite dejó de recibir un 2xx conforme. Sin validar:\n${sinValidar.map((op) => `  ${op}`).join("\n")}`,
      ).toBeGreaterThanOrEqual(VALIDADAS);
      // Y tampoco sobra: la holgura bajo un trinquete es sitio para perder una
      // operación sin que nadie lo vea. Si subió, se sube el número aquí.
      expect(
        validadas.length,
        `hay ${validadas.length} validadas y VALIDADAS dice ${VALIDADAS}: súbelo en este mismo commit.`,
      ).toBe(VALIDADAS);
    },
  );

  /*
   * Estas dos NO necesitan la suite completa: son aritmética sobre el contrato
   * y las tres listas de este fichero, así que también corren con un fichero
   * suelto. Sin ellas, retirar una operación del contrato —o añadirla— dejaba
   * el trinquete descuadrado hasta la siguiente corrida entera.
   */
  it("la tabla de no validadas sólo nombra operaciones del contrato, cada una con su motivo", () => {
    expect(
      Object.keys(NO_VALIDADAS).filter((op) => !operaciones.includes(op)),
      "NO_VALIDADAS nombra operaciones que el contrato no tiene: bórralas",
    ).toEqual([]);
    expect(
      Object.entries(NO_VALIDADAS)
        .filter(([, motivo]) => motivo.trim().length < 40)
        .map(([op]) => op),
      "cada excepción dice POR QUÉ no tiene un 2xx que validar; «pendiente» no es un motivo",
    ).toEqual([]);
    expect(
      Object.keys(NO_VALIDADAS).filter((op) => conocidos.has(op)),
      "una operación va en NO_VALIDADAS o en DESAJUSTES_CONOCIDOS, no en las dos",
    ).toEqual([]);
  });

  it("las validadas sin esquema JSON de éxito son EXACTAMENTE las anotadas, y ninguna redirección se cuela", () => {
    expect(
      sinEsquemaDeExito.slice().sort(),
      "el contrato tiene operaciones cuyo 2xx no declara un cuerpo JSON y no están en VALIDADAS_SIN_ESQUEMA " +
        "(o al revés: una anotada ya declara su esquema y hay que borrarla)",
    ).toEqual(Object.keys(VALIDADAS_SIN_ESQUEMA).sort());
    // Sin ningún 2xx declarado no hay nada que validar: va en NO_VALIDADAS.
    expect(
      operaciones
        .filter((op) => contrato().exitoDeclarado(op) === "sin-2xx")
        .filter((op) => !(op in NO_VALIDADAS)),
      "operaciones sin ningún 2xx en el contrato que no están en NO_VALIDADAS",
    ).toEqual([]);
  });

  it(`las cuentas cuadran: ${VALIDADAS} validadas + ${Object.keys(NO_VALIDADAS).length} anotadas + ${conocidos.size} con desajuste = ${operaciones.length} del contrato`, () => {
    expect(
      VALIDADAS + Object.keys(NO_VALIDADAS).length + conocidos.size,
      "el contrato ganó o perdió operaciones, o cambió una lista: cada operación tiene que estar " +
        "validada, en NO_VALIDADAS con su motivo o en DESAJUSTES_CONOCIDOS",
    ).toBe(operaciones.length);
  });

  it.skipIf(!completa)(
    "las no validadas son EXACTAMENTE las de la tabla: ni una sin anotar, ni una anotada que ya se valida",
    () => {
      // «Sólo con listado vacío» cuenta como no validada: cero ítems no
      // ejercitan el esquema de una fila.
      const pendientes = [...sinValidar, ...soloVacias].sort();
      const anotadas = Object.keys(NO_VALIDADAS);
      expect(
        pendientes.filter((op) => !anotadas.includes(op)),
        "operaciones sin su 2xx validado y sin anotar. Lo normal es escribirles la prueba " +
          "(`contrato-2xx-*-http.test.ts`): sólo va a NO_VALIDADAS lo que no puede dar un 2xx. " +
          `Sólo con listado vacío: ${soloVacias.join(", ") || "ninguna"}`,
      ).toEqual([]);
      expect(
        anotadas.filter((op) => !pendientes.includes(op)).sort(),
        "estas operaciones ya tienen su 2xx validado: bórralas de NO_VALIDADAS y sube VALIDADAS",
      ).toEqual([]);
    },
  );

  it.skipIf(!completa)("todo estado que una suite recibe está declarado en el contrato, salvo los anotados", () => {
    expect(
      noDeclarados,
      "estados devueltos y no declarados: decláralos en el contrato, o anótalos en ESTADOS_NO_DECLARADOS con su motivo",
    ).toEqual(Object.keys(ESTADOS_NO_DECLARADOS).sort());
  });

  it.skipIf(!completa)("ninguna respuesta trae un campo que su esquema no declara, salvo los anotados", () => {
    expect(
      [...deMas.keys()].sort(),
      "campos de más: decláralos en el contrato si el API es lo correcto, o anótalos en CAMPOS_DE_MAS con su motivo",
    ).toEqual(Object.keys(CAMPOS_DE_MAS).sort());
  });

  it.skipIf(!completa)("cada desajuste conocido sigue ocurriendo: la lista no sobrevive a su motivo", () => {
    const yaNoOcurren = [...conocidos].filter((op) => !conocidosVistos.has(op)).sort();
    expect(
      yaNoOcurren,
      "estas operaciones ya no incumplen (o ya no se llaman): bórralas de DESAJUSTES_CONOCIDOS",
    ).toEqual([]);
    expect(
      [...conocidos].filter((op) => !operaciones.includes(op)),
      "DESAJUSTES_CONOCIDOS nombra operaciones que el contrato no tiene",
    ).toEqual([]);
  });
});
