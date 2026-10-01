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
 */
const VALIDADAS = 190;

/**
 * Estados que alguna suite recibe y el contrato NO declara para esa operación,
 * cada uno con su motivo. Es una lista cerrada: uno nuevo la pone en rojo —o
 * se declara en el contrato, que es lo normal, o se anota aquí diciendo por
 * qué no—, y uno que deja de verse también.
 */
const ESTADOS_NO_DECLARADOS: Readonly<Record<string, string>> = {
  "GET /auth/login/google → 404":
    "declarada y no servida (#287, ROTURAS_CONOCIDAS en contrato-openapi.test.ts): declarar el 404 sería contratar la rotura",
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
  "AuditEvent.actorDisplayName":
    "el historial trae el NOMBRE de quien actuó (audit.controller.ts: `actorDisplayName: evento.actor_name`) y la web lo pinta, " +
    "mientras el contrato dice de AuditEvent «NO transporta identidad del actor en el wire (actorDisplayName retirado)», CB2-7/G-T-03. " +
    "Uno de los dos está mal y es una decisión de privacidad, no de esta prueba",
  "«POST /admin/persons/{id}/actions/deactivate».email": FICHA_DE_PERSONA,
  "«POST /admin/persons/{id}/actions/deactivate».memberships": FICHA_DE_PERSONA,
  "«POST /admin/persons/{id}/actions/deactivate».vtIdentityId": FICHA_DE_PERSONA,
  "«POST /admin/persons/{id}/actions/reactivate».email": FICHA_DE_PERSONA,
  "«POST /admin/persons/{id}/actions/reactivate».memberships": FICHA_DE_PERSONA,
  "«POST /admin/persons/{id}/actions/reactivate».vtIdentityId": FICHA_DE_PERSONA,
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
        `· ${deMas.size} campos de más` +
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
