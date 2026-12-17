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
 * ────────────────────────────────────────────────── CADA OPERACIÓN, EN UN LADO
 *
 * Toda operación del contrato cae en UNO de tres lados, y la suma es el total:
 *
 *   1. VALIDADA. Al menos una respuesta 2xx real se comparó con su esquema
 *      JSON, lo cumplió y traía filas. Un listado sin filas valida cero ítems y
 *      NO cuenta: es «sólo vacía», y pone en rojo el trinquete.
 *   2. SIN ESQUEMA QUE COMPARAR. El contrato no declara JSON para su 2xx: una
 *      descarga (CSV, PDF, imagen) o un 204. Se comprobó lo único que hay —la
 *      cabecera `content-type`, o que no llegó cuerpo— y se cuenta APARTE. Qué
 *      operaciones son lo dice el contrato (`exitoDeclarado`), no una lista.
 *   3. EXCLUIDA, por nombre y con motivo (`SIN_2XX_QUE_VALIDAR`): no tiene un
 *      2xx que ninguna petición pueda recibir.
 *
 * Una operación nueva que no quede en ninguno —la suite no la llama con éxito,
 * o sólo le devuelve un listado vacío— pone la puerta en rojo y la nombra.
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
 * Operaciones con su 2xx JSON validado contra el esquema, con filas. SÓLO SUBE.
 *
 * Historial:
 *
 *    24 · hasta el 01-10-2026: las que el smoke comparaba con su validador a
 *         mano (medido por QA en el concilio, dictamen C-01). Con este
 *         contador y el smoke de entonces, solo: 36.
 *   190 · 01-10-2026 (#312): el `fetch` de todas las suites pasa por el
 *         validador, y el smoke suma nueve lecturas que ninguna otra pedía.
 *         Esa cifra contaba como validadas cinco descargas (CSV, PDF, imagen)
 *         que no se comparan con ningún esquema: con la cuenta de hoy habrían
 *         sido 185.
 *   201 · 05-10-2026 (#312): cada operación con sesión afirma su 2xx con al
 *         menos una fila. De 211: 201 validadas + 6 sin esquema que comparar +
 *         4 excluidas por nombre. Ninguna «sólo vacía», ninguna sin validar,
 *         ningún desajuste conocido. MEDIDO: es la cifra que imprime esta
 *         prueba, no una suma hecha de cabeza.
 *   199 · 08-10-2026 (#346): BAJA, y es la única forma en que puede bajar: el
 *         contrato perdió dos operaciones. `GET /admin/platform` y `POST
 *         /admin/platform/actions/claim` se retiraron del API por orden del
 *         dueño (la administración de la plataforma no se reclama) y las dos
 *         estaban validadas. De 209: 199 + 6 + 4; sigue sin quedar ninguna
 *         fuera. DERIVADO, no medido: 201 − 2, con el informe de la última
 *         corrida completa (08-10, 211 operaciones, las dos entre las
 *         validadas). Este trinquete sólo se exige con la suite entera, que
 *         corre la puerta: si imprime otra cifra, manda la que imprima.
 *   200 · 09-10-2026 (#344 punto 2): SUBE con una operación nueva,
 *         `PATCH /capabilities/{id}` (`updateCapability`), validada con filas
 *         por `capacidades-http.test.ts`. De 210: 200 + 6 + 4, ninguna fuera,
 *         ninguna «sólo vacía». MEDIDO: es la cifra que imprimió la corrida
 *         completa sobre `main` (`9d0bc33`), que salió en rojo por decir 199.
 *   201 · 15-10-2026 (#368): SUBE con una operación nueva,
 *         `POST /challenges/{id}/collaboration-invitations/actions/expire-overdue`
 *         (`expireOverdueChallengeInvitations`), validada con filas por
 *         `m04-la-secretaria-tecnica-vence-lo-que-envia-http.test.ts`. De 211:
 *         201 + 6 + 4. MEDIDO: es la cifra que imprimió la puerta sobre la rama
 *         de #368, que salió en rojo por decir 200.
 */
/*
 *   200 · 15-10-2026 (#314 grupo 2, interina I-30): BAJA en una, sin que el
 *         contrato pierda ninguna operación. `POST
 *         /internships/opportunities/{id}/applications`
 *         (`applyToInternshipOpportunity`) responde 403 SIEMPRE mientras el
 *         dueño no decida quién postula, y pasa a SIN_2XX_QUE_VALIDAR como
 *         «2xx-inalcanzable», igual que act-as. De 211: 200 + 6 + 5. DERIVADO
 *         de la cifra anterior; si la corrida completa imprime otra, manda la
 *         que imprima. Al abrir la ruta vuelve a 201.
 */
/*
 *   202 · 15-10-2026 (#355, interina I-29): SUBE con dos operaciones nuevas,
 *         `POST /admin/organizations/{id}/regional-observation`
 *         (`grantRegionalObservation`, 201) y su `…/actions/revoke`
 *         (`revokeRegionalObservation`, 200), validadas con filas por
 *         `gobierno-regional-observa-http.test.ts`. De 213: 202 + 6 + 5.
 *         DERIVADO de la cifra anterior; si la corrida completa imprime otra,
 *         manda la que imprima.
 */
/*
 *   203 · 15-10-2026 (#355, pieza c): SUBE con una operación nueva,
 *         `GET /admin/organizations/{id}/regional-observation`
 *         (`getRegionalObservation`), que la ficha de administración lee para
 *         ofrecer otorgar o revocar; validada con filas por
 *         `gobierno-regional-observa-http.test.ts`. De 214: 203 + 6 + 5.
 *         DERIVADO de la cifra anterior; si la corrida completa imprime otra,
 *         manda la que imprima.
 */
/*
 *   205 · 15-10-2026 (#331, pieza base + API): SUBE con dos operaciones nuevas,
 *         `GET /regional-observation/challenges` (`listRegionalObservedProcesses`)
 *         y `GET /regional-observation/challenges/{id}`
 *         (`getRegionalObservedProcess`), los procesos que cuenta el gobierno
 *         regional; validadas con filas por
 *         `gobierno-regional-cuenta-sus-procesos-http.test.ts`. De 216: 205 + 6 + 5.
 *         DERIVADO de la cifra anterior; si la corrida completa imprime otra,
 *         manda la que imprima.
 */
/*
 *   206 · 19-10-2026 (#392): SUBE con una operación nueva,
 *         `GET /admin/organizations/{id}` (`getOrganizationAsAdmin`), la ficha
 *         completa de administración sin contexto de inquilino; validada con
 *         filas por `ficha-de-administracion-http.test.ts`. De 217: 206 + 6 + 5.
 *         DERIVADO de la cifra anterior; si la corrida completa imprime otra,
 *         manda la que imprima.
 */
/*
 *   207 · 19-10-2026 (#332 pieza C, 0117): SUBE con una operación nueva,
 *         `GET /regional-observation/indicators` (`getTerritorialIndicators`),
 *         las cifras del territorio en celdas con small-N; validada con filas
 *         por `gobierno-regional-cuenta-las-cifras-http.test.ts`. De 218:
 *         207 + 6 + 5. DERIVADO de la cifra anterior; si la corrida completa
 *         imprime otra, manda la que imprima.
 */
/*
 *   207 · 19-10-2026 (#332, en la rama, antes de mezclar la pieza C): SUBE con
 *         `GET /network/by-region` (`getNetworkByRegion`) y vuelve a validar
 *         `GET /indicators/definitions/{code}/comparison`. De 218: 207 + 6 + 5.
 *         MEDIDO en la corrida completa de `claude/332-cobertura-por-rol`.
 */
/*
 *   208 · 20-10-2026: al mezclar esa rama con main. Las dos habían subido
 *         206→207 por operaciones distintas (`getNetworkByRegion` y
 *         `getTerritorialIndicators`). Juntas: 208 + 6 + 5 = 219.
 */
/*
 *   219 · 15-12-2026 (M07 Oleada B1): se validan las operaciones de oferta
 *         universitaria que el contrato ya declaraba (programs, supply,
 *         areas) más las que pasaron de listado vacío a filas. 219 + 6 + 5 = 230.
 *   224 · 15-12-2026 (M07 Oleada B2): POST applications deja de ser
 *         «2xx-inalcanzable» (D14 A); se validan students (GET/POST/consent/
 *         withdraw) con filas. 224 + 6 + 4 = 234.
 *   229 · 16-12-2026 (M07 Oleada B3–B5): plantillas (GET/PATCH), informes
 *         (GET assignment reports + scores) y propose-collaborative-project
 *         con filas. 229 + 6 + 4 = 239; el contrato declara 248 rutas (9 sin
 *         2xx JSON o aún no ejercidas fuera del trinquete de esquema).
 *   238 · 16-12-2026 post-merge (Oleada A + B5): 238 validadas; 238 + 6 + 4 = 248.
 *   240 · 16-12-2026 (M07 UX): se declaran y validan
 *         `GET /admin/practicas/politicas` y `PATCH /admin/practicas/politicas`
 *         (`practicas-politicas-http.test.ts`). 240 + 6 + 4 = 250.
 *   244 · 16-12-2026: frameworks GET/POST/terminate + register-taken-student
 *         (`practicas-frameworks-http.test.ts`). 244 + 6 + 4 = 254.
 */
const VALIDADAS = 244;

/** Operaciones cuyo 2xx no declara JSON (descargas y 204). Lo dice el contrato; aquí sólo se fija cuántas. */
const SIN_ESQUEMA_QUE_COMPARAR = 6;

/**
 * Operaciones SIN un 2xx que validar. Lista NOMINAL y CERRADA: cada una con su
 * motivo, y cada motivo se comprueba abajo —una entrada que sobrevive a su
 * motivo se pone en rojo, igual que una operación sin 2xx que no esté aquí—.
 *
 *   · `sin-2xx-declarado`: el contrato no declara ningún 2xx para ella. Se
 *     comprueba contra el contrato.
 *   · `2xx-inalcanzable`: el contrato declara un 2xx y el API, a propósito, no
 *     lo da nunca. Se comprueba que ninguna suite lo recibió: el día que
 *     alguna lo reciba, sale de esta lista y se valida como las demás.
 */
const REDIRIGE =
  "responde 302 hacia el proveedor de identidad o hacia la aplicación; el contrato declara 302 y 429, " +
  "ningún 2xx. Su destino y sus cookies se afirman en las suites de acceso (auth-*.test.ts)";
const SIN_2XX_QUE_VALIDAR: Readonly<
  Record<string, { clase: "sin-2xx-declarado" | "2xx-inalcanzable"; motivo: string }>
> = {
  "GET /auth/login": { clase: "sin-2xx-declarado", motivo: REDIRIGE },
  "GET /auth/callback": { clase: "sin-2xx-declarado", motivo: REDIRIGE },
  "GET /auth/logout": { clase: "sin-2xx-declarado", motivo: REDIRIGE },
  "POST /admin/organizations/{id}/actions/act-as": {
    clase: "2xx-inalcanzable",
    motivo:
      "el modo soporte está cerrado a propósito (decisión del dueño, 05-09-2026: VT-US-0017 pide cinco " +
      "condiciones y dos no se pueden entregar): responde 403 SIEMPRE, también con capacidad de plataforma. " +
      "El contrato conserva el 200 para el día que se abra y lo dice: «Hoy NINGUNA petición obtiene el 200». " +
      "El 403 estable se afirma en platform-admin.test.ts (3)",
  },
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

const revisor = contrato();
const operaciones = revisor.operaciones();
const partes = leerPartes();
const enCorrida = new Set(corrida());
const enDisco = ficherosDePrueba(__dirname);
const completa = enDisco.every((f) => enCorrida.has(f));

type Campo = "validadas" | "soloVacias" | "sinCuerpo" | "noJson" | "conocidosVistos" | "noDeclarados" | "fueraDeContrato";
const union = (campo: Campo) => new Set(partes.flatMap((p) => p[campo] ?? []));

// ── Lo que dice el CONTRATO de cada operación ────────────────────────────────
const excluidas = Object.keys(SIN_2XX_QUE_VALIDAR).sort();
/** Declaran al menos un 2xx con esquema JSON: son las que se pueden validar. */
const conEsquema = operaciones.filter((op) => revisor.exitoDeclarado(op).includes("json"));
/** Declaran 2xx, y ninguno con JSON: descargas y 204. */
const sinEsquema = operaciones.filter((op) => {
  const formas = revisor.exitoDeclarado(op);
  return formas.length > 0 && !formas.includes("json");
});
/** No declaran ningún 2xx. */
const sin2xx = operaciones.filter((op) => revisor.exitoDeclarado(op).length === 0);

// ── Lo que las suites VIERON ─────────────────────────────────────────────────
const conocidos = new Set(Object.keys(DESAJUSTES_CONOCIDOS));
const validadas = [...union("validadas")].filter((op) => !conocidos.has(op)).sort();
const soloVacias = [...union("soloVacias")].filter((op) => !validadas.includes(op) && !conocidos.has(op)).sort();
const vistasSinCuerpo = union("sinCuerpo");
const vistasNoJson = union("noJson");
/** Sin esquema que comparar, y con su 2xx comprobado en lo único que tiene. */
const comprobadasSinEsquema = sinEsquema
  .filter((op) => vistasSinCuerpo.has(op) || vistasNoJson.has(op))
  .sort();
const conocidosVistos = union("conocidosVistos");
const noDeclarados = [...union("noDeclarados")].sort();
const deMas = new Map<string, Set<string>>();
for (const parte of partes) {
  for (const [campo, ops] of Object.entries(parte.deMas)) {
    if (!deMas.has(campo)) deMas.set(campo, new Set());
    for (const op of ops) deMas.get(campo)!.add(op);
  }
}
/** En ningún lado: ni validada, ni comprobada sin esquema, ni excluida por nombre. */
const sinValidar = operaciones.filter(
  (op) => !validadas.includes(op) && !comprobadasSinEsquema.includes(op) && !excluidas.includes(op),
);
const lista = (ops: readonly string[]) => (ops.length === 0 ? "  (ninguna)" : ops.map((op) => `  ${op}`).join("\n"));

describe("contrato OpenAPI · cobertura de la FORMA de las respuestas", () => {
  it("informa cuántas operaciones tienen su 2xx validado contra el esquema", () => {
    const informe = {
      corridaCompleta: completa,
      ficherosEnLaCorrida: enCorrida.size,
      ficherosEnDisco: enDisco.length,
      operaciones: operaciones.length,
      cuenta: {
        validadas: validadas.length,
        conEsquemaJson: conEsquema.length,
        sinEsquemaQueComparar: comprobadasSinEsquema.length,
        excluidasPorNombre: excluidas.length,
        sinValidar: sinValidar.length,
      },
      validadas,
      sinEsquemaQueComparar: {
        noJson: comprobadasSinEsquema.filter((op) => vistasNoJson.has(op)),
        sinCuerpo: comprobadasSinEsquema.filter((op) => !vistasNoJson.has(op)),
      },
      excluidasPorNombre: Object.fromEntries(
        excluidas.map((op) => [op, SIN_2XX_QUE_VALIDAR[op]!]),
      ),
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
      `[contrato] de ${operaciones.length} operaciones: ${validadas.length} de las ${conEsquema.length} con esquema JSON ` +
        `validadas con filas · ${comprobadasSinEsquema.length} de ${sinEsquema.length} sin esquema que comparar ` +
        `(descargas y 204), comprobadas · ${excluidas.length} excluidas por nombre · ${sinValidar.length} sin validar ` +
        `(${soloVacias.length} de ellas sólo con listado vacío, ${conocidos.size} con desajuste conocido) ` +
        `· ${noDeclarados.length} estados no declarados · ${deMas.size} campos de más` +
        (completa ? "" : ` · CORRIDA PARCIAL (${enCorrida.size} de ${enDisco.length} ficheros): el trinquete no se exige`),
    );
    expect(operaciones.length, "no se leyó el contrato").toBeGreaterThan(100);
  });

  it(
    `las ${excluidas.length} excluidas por nombre lo están por su motivo, y ninguna operación sin 2xx queda fuera de la lista`,
    () => {
      expect(
        excluidas.filter((op) => !operaciones.includes(op)),
        "SIN_2XX_QUE_VALIDAR nombra operaciones que el contrato no tiene",
      ).toEqual([]);
      // Las que dicen «el contrato no declara 2xx» son EXACTAMENTE las que no lo declaran.
      expect(
        excluidas.filter((op) => SIN_2XX_QUE_VALIDAR[op]!.clase === "sin-2xx-declarado"),
        "la lista de «sin 2xx declarado» y el contrato no dicen lo mismo: si una operación ganó un 2xx, " +
          "sale de la lista y se valida; si una nueva no declara ninguno, entra con su motivo",
      ).toEqual([...sin2xx].sort());
      // Las «inalcanzables» sí declaran un 2xx con esquema: por eso hacen falta por nombre.
      for (const op of excluidas.filter((o) => SIN_2XX_QUE_VALIDAR[o]!.clase === "2xx-inalcanzable")) {
        expect(conEsquema, `${op} figura como «2xx inalcanzable» y el contrato no le declara un 2xx JSON`).toContain(op);
      }
    },
  );

  it.skipIf(!completa)("ninguna excluida por nombre recibió un 2xx: la lista no sobrevive a su motivo", () => {
    const vistas = new Set([...validadas, ...soloVacias, ...vistasSinCuerpo, ...vistasNoJson, ...conocidosVistos]);
    expect(
      excluidas.filter((op) => vistas.has(op)),
      "estas operaciones YA responden 2xx en alguna suite: bórralas de SIN_2XX_QUE_VALIDAR y que se validen",
    ).toEqual([]);
  });

  it.skipIf(!completa)(
    `trinquete: ${VALIDADAS} validadas + ${SIN_ESQUEMA_QUE_COMPARAR} sin esquema que comparar + ` +
      `${excluidas.length} excluidas por nombre = ${operaciones.length} operaciones, y ninguna fuera`,
    () => {
      // Cada operación en un lado, y sólo en uno.
      expect(
        sinValidar,
        `operaciones que no están en ningún lado. O una suite las llama con éxito y con al menos una fila, ` +
          `o entran en SIN_2XX_QUE_VALIDAR con su motivo:\n${lista(sinValidar)}\n` +
          `De ellas, sólo con listado vacío:\n${lista(soloVacias)}`,
      ).toEqual([]);
      expect(
        validadas.length + comprobadasSinEsquema.length + excluidas.length,
        "la suma de los tres lados no da el total: alguna operación cuenta en dos",
      ).toBe(operaciones.length);

      // Toda operación con esquema JSON se validó contra él, salvo las excluidas por nombre.
      expect(validadas, "se cuenta como validada una operación sin esquema JSON en su 2xx").toEqual(
        conEsquema.filter((op) => !excluidas.includes(op)).sort(),
      );
      // Y las que no tienen esquema se comprobaron todas en lo que tienen.
      expect(comprobadasSinEsquema, "descargas o 204 que ninguna suite recibió").toEqual([...sinEsquema].sort());

      // Las cifras, fijadas: sólo suben, y si suben se suben aquí en el mismo commit.
      expect(
        validadas.length,
        `hay ${validadas.length} validadas y VALIDADAS dice ${VALIDADAS}`,
      ).toBe(VALIDADAS);
      expect(
        comprobadasSinEsquema.length,
        `hay ${comprobadasSinEsquema.length} sin esquema que comparar y SIN_ESQUEMA_QUE_COMPARAR dice ${SIN_ESQUEMA_QUE_COMPARAR}`,
      ).toBe(SIN_ESQUEMA_QUE_COMPARAR);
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
