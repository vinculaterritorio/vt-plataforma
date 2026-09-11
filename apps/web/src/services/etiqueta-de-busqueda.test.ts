/**
 * El buscador global no puede enseñar el valor crudo de la base.
 *
 * MEDIDO CONDUCIENDO EL PRODUCTO el 09-09-2026: buscando «frambuesa», el
 * desplegable decía `draft` mientras la tabla de la misma pantalla, dos
 * centímetros más abajo, decía `BORRADOR`. El servicio de búsqueda del API
 * proyecta el valor de una columna —`status` en siete ramas, `kind` en
 * organizaciones y `visibility` en capacidades— y ese valor viaja tal cual
 * hasta el `<li>` del desplegable.
 *
 * Se traduce en el CLIENTE y no en el servidor a propósito: el contrato de
 * VS-01 está congelado, esto es presentación, y aquí ya viven `needStatusLabel`
 * y las demás. Las etiquetas NO se escriben otra vez: se reutilizan los mismos
 * mapas de `labels.ts`, para que el buscador y la ficha no puedan discrepar.
 *
 * LO QUE ESTE ARCHIVO IMPIDE DE VERDAD no es el `draft` de hoy —ese se arregla
 * una vez—: es el décimo tipo que alguien añada al buscador mañana sin
 * traducirlo. Por eso la lista de tipos NO está escrita a mano aquí: se lee del
 * propio servicio del API.
 *
 * ─────────────────────────────── LO QUE NO QUEDA VIGILADO, Y CONVIENE SABERLO
 *
 * Los VALORES posibles de cada tipo sí están escritos a mano, en
 * `etiqueta-de-busqueda.ts`, espejando los CHECK de la base. Se intentó leerlos
 * de las migraciones y no salió: conviven dos sintaxis —`CHECK (status IN
 * (...))` sin nombre y `CONSTRAINT x_status_check CHECK (... = ANY (ARRAY[...]))`—
 * repartidas por 43 archivos, y un lector por expresión regular devolvía el
 * vocabulario de OTRA tabla sin avisar, que es peor que no tenerlo.
 *
 * Así que el día que alguien añada un estado nuevo a una de esas tablas, el
 * buscador volverá a enseñarlo crudo y nada aquí se pondrá rojo. Lo que sí lo
 * cazaría es un paso de la puerta autoritativa que compare esta declaración con
 * `pg_constraint` de la base viva —ahí sí hay psql y hay verdad—. No está hecho.
 *
 * Las dos excepciones son `need` y `challenge`, que son justamente las que se
 * vieron en inglés: su vocabulario SÍ tiene oráculo externo, porque
 * `packages/contracts/src/api-types.ts` las declara como uniones de TypeScript.
 */
import { describe, it, expect } from "vitest";
import { needStatusLabel } from "./labels";
import {
  etiquetaDeBusqueda,
  TIPOS_DEL_BUSCADOR,
  VOCABULARIO_DECLARADO,
} from "./etiqueta-de-busqueda";

/**
 * Desde `process.cwd()` y no desde `import.meta.url`: bajo jsdom la url del
 * módulo no es de esquema file y `readFileSync` la rechaza. Vitest corre
 * siempre con `apps/web` como directorio de trabajo. Mismo motivo que en
 * `labels-projects.test.ts`.
 */
const RAIZ = process.cwd();

/**
 * Los tipos del buscador, leídos del servicio del API.
 *
 * `node:fs` entra por import DINÁMICO, igual que en `labels-projects.test.ts`:
 * un import estático de fs en este paquete lo señala la regla de seguridad de
 * eslint, y el tope de avisos de `pnpm lint` es un trinquete que no se sube por
 * comodidad.
 */
async function tiposDelApi(): Promise<string[]> {
  const { readFileSync, readdirSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const dir = resolve(RAIZ, "../api/src/modules/search");
  const archivo = readdirSync(dir).find((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
  expect(archivo, "no se encontró el servicio de búsqueda del API").toBeDefined();
  const fuente = readFileSync(resolve(dir, archivo!), "utf8");
  const tipos = [...fuente.matchAll(/\{\s*tipo:\s*"([a-z_]+)"/g)].map((m) => m[1]!);
  expect(tipos.length, "no se leyó ningún tipo: revisa la ruta o la forma de RAMAS").toBeGreaterThan(5);
  return [...new Set(tipos)];
}

/**
 * Una unión de TypeScript de `packages/contracts`, como lista de valores.
 *
 * El patrón llega LITERAL desde quien llama, en vez de construirse interpolando
 * el nombre: una expresión regular hecha con texto de fuera es lo que señala
 * `security/detect-non-literal-regexp`, y aquí no hacía falta —son dos, y
 * escritas se leen mejor—.
 */
async function unionDeContracts(patron: RegExp, nombre: string): Promise<string[]> {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const fuente = readFileSync(resolve(RAIZ, "../../packages/contracts/src/api-types.ts"), "utf8");
  const linea = patron.exec(fuente);
  expect(linea, `no se encontró la unión ${nombre} en packages/contracts`).not.toBeNull();
  return [...linea![1]!.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]!);
}

const UNION_NEED_STATUS = /type\s+NeedStatus\s*=([^;]+);/;
const UNION_CHALLENGE_STATUS = /type\s+ChallengeStatus\s*=([^;]+);/;

describe("el buscador global traduce lo que enseña", () => {
  it("hay etiqueta para TODOS los tipos que el buscador puede devolver", async () => {
    for (const tipo of await tiposDelApi()) {
      expect(
        TIPOS_DEL_BUSCADOR.includes(tipo),
        `el tipo «${tipo}» no está traducido: enseñaría el valor crudo de la base`,
      ).toBe(true);
    }
  });

  it("y ninguno traduce de más: un tipo que el API ya no devuelve sobra aquí", async () => {
    // El otro lado del mismo control. Sin esto, la lista se llena de tipos
    // muertos y deja de decir nada.
    const delApi = await tiposDelApi();
    expect(TIPOS_DEL_BUSCADOR.filter((t) => !delApi.includes(t))).toEqual([]);
  });

  it("cada valor declarado tiene etiqueta, y no es el valor crudo", () => {
    for (const [tipo, valores] of Object.entries(VOCABULARIO_DECLARADO)) {
      for (const valor of valores) {
        const etiqueta = etiquetaDeBusqueda(tipo, valor);
        expect(etiqueta, `${tipo}.${valor} se quedó sin etiqueta`).not.toBeNull();
        expect(etiqueta, `${tipo}.${valor} devuelve el valor crudo`).not.toBe(valor);
      }
    }
  });

  it("los estados de necesidad son los que declara el contrato, y están todos", async () => {
    const delContrato = await unionDeContracts(UNION_NEED_STATUS, "NeedStatus");
    expect(delContrato.sort()).toEqual([...VOCABULARIO_DECLARADO.need!].sort());
    for (const estado of delContrato) {
      expect(etiquetaDeBusqueda("need", estado), estado).not.toBeNull();
    }
  });

  it("y los de desafío también", async () => {
    const delContrato = await unionDeContracts(UNION_CHALLENGE_STATUS, "ChallengeStatus");
    expect(delContrato.sort()).toEqual([...VOCABULARIO_DECLARADO.challenge!].sort());
    for (const estado of delContrato) {
      expect(etiquetaDeBusqueda("challenge", estado), estado).not.toBeNull();
    }
  });

  it("los dos que estaban en inglés, dichos en castellano", () => {
    // Son los que se vieron en pantalla y los que más chirrían.
    expect(etiquetaDeBusqueda("need", "draft")).toBe("Borrador");
    expect(etiquetaDeBusqueda("challenge", "published")).toBe("Publicado");
  });

  it("dice lo mismo que la ficha, no algo parecido", () => {
    // Si el buscador y la ficha divergen, quien busca cree que son dos cosas.
    // Se comprueba contra la función que usa la pantalla, no contra un literal.
    for (const estado of VOCABULARIO_DECLARADO.need!) {
      expect(etiquetaDeBusqueda("need", estado), estado).toBe(needStatusLabel(estado));
    }
  });

  it("un tipo que no existe devuelve null, no una cadena inventada", () => {
    // Fallar en silencio devolviendo el valor crudo es lo que se está
    // arreglando: si mañana entra un tipo nuevo, tiene que poder verse.
    expect(etiquetaDeBusqueda("unicornio", "draft")).toBeNull();
  });

  it("un valor desconocido, vacío o ausente no pinta nada", () => {
    expect(etiquetaDeBusqueda("need", "inventado")).toBeNull();
    expect(etiquetaDeBusqueda("need", null)).toBeNull();
    expect(etiquetaDeBusqueda("need", "")).toBeNull();
  });
});
