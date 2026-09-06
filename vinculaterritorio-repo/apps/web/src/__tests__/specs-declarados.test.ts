/**
 * Ningún spec de navegador se queda fuera de la suite en silencio.
 *
 * `apps/web/e2e/` tiene dieciocho archivos y `playwright.config.ts` corre once.
 * Los otros siete no corren, y hasta hoy nadie lo sabía: parecen cobertura desde
 * el listado del directorio y no ejecutan una sola aserción. Es la misma forma
 * de teatro que este repositorio ya se encontró con ocho archivos de prueba
 * excluidos de `vitest.config.ts` —entre ellos los que ejercen el aislamiento
 * multi-tenant—, y con un `vs01-aceptacion.spec.ts` que era la puerta T-QA
 * entera y hacía `test.skip(true)` en su segunda línea.
 *
 * Este test no los resucita. Los obliga a estar DECLARADOS: o entran en
 * `testMatch`, o entran en la lista de abajo con el motivo escrito. Un archivo
 * nuevo que no esté en ninguna de las dos partes pone esto en rojo.
 *
 * Y al revés también: si alguien resucita uno y olvida quitarlo de la lista, o
 * lo borra sin quitarlo, también se pone en rojo. Una lista de excepciones que
 * sobrevive a su motivo se convierte en permiso permanente.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const E2E = resolve(__dirname, "../../e2e");
const CONFIG = resolve(__dirname, "../../playwright.config.ts");

/**
 * Los que NO corren, cada uno con por qué y con qué haría falta para revivirlo.
 *
 * El motivo compartido por casi todos: mandan `Cookie: vt_sid=mock-session-user-1`,
 * un valor que el almacén de sesiones rechaza POR FORMA antes de mirar la tabla
 * —espera un uuid o 64 hex—, así que la respuesta era 401 y el spec creía estar
 * midiendo la pantalla. Revivirlos es reescribir su entrada sobre
 * `e2e/sesion.ts`, que acuña una sesión real sin encender `AUTH_DEV_LOGIN`.
 */
const NO_CORREN: Record<string, string> = {
  "oauth-flow.spec.ts":
    "Cinco variantes del mismo recorrido de OAuth, escritas mientras se depuraba el " +
    "login. Ésta es la que más valor tiene y la única que merece rescate: lleva " +
    "navegación por teclado y contraste WCAG de la pantalla de acceso, que no cubre " +
    "nada más. Lo demás lo cubre hoy vs01-aceptacion.spec.ts.",
  "oauth-complete-flow.spec.ts": "Variante de oauth-flow; no añade ninguna aserción propia.",
  "oauth-complete-simple.spec.ts": "Variante de oauth-flow; no añade ninguna aserción propia.",
  "oauth-final-test.spec.ts": "Variante de oauth-flow; no añade ninguna aserción propia.",
  "oauth-full-flow.spec.ts": "Variante de oauth-flow; no añade ninguna aserción propia.",
  "needs-list.spec.ts":
    "Comprueba por HTTP el aislamiento de la lista de necesidades con la cookie " +
    "inventada. Lo mismo, y de verdad, lo hace ahora vs01-aceptacion.spec.ts con las " +
    "cuatro personas del corpus.",
  "context-switch.spec.ts":
    "S-003 por HTTP con la cookie inventada. La mitad que importaba —que la lista " +
    "depende del CONTEXTO y no de la persona— la cubre vs01-aceptacion.spec.ts con " +
    "María en sus dos contextos. Queda sin cubrir la revalidación de permisos al " +
    "cambiar, que sí merece un spec propio.",
  "ui-ux-visual.spec.ts":
    "Era el de más valor sin cubrir, y ya casi no lo es. Desde el 06-09-2026, " +
    "e2e/accesibilidad.spec.ts pasa axe con las etiquetas WCAG 2.2 AA por las " +
    "diecisiete pantallas —contraste, etiquetas ARIA, texto alternativo— y añade lo " +
    "que axe no trae: un solo h1, salto al contenido, anillo de foco visible, y a " +
    "390 px el desbordamiento horizontal y el tamaño de destino de 24x24. Lo que " +
    "sigue sin medir nadie de este archivo es el TIEMPO DE CARGA (TTI bajo 5 s), y " +
    "medirlo contra un servidor de desarrollo no diría nada: haría falta `next start` " +
    "sobre el build de producción.",
  "tanda-1-atoms.spec.ts":
    "23 pruebas de los átomos de @vt/ui. Comprobado el 06-09-2026, no supuesto: los " +
    "OCHO átomos tienen ya prueba de componente en packages/ui —input 32, select 19, " +
    "radio 18, checkbox 16— y las ocho incluyen jest-axe. Lo que aquí quedaba sin " +
    "cubrir era lo que jsdom no puede medir: anillo de foco y orden de tabulación " +
    "reales. Eso lo mide ahora e2e/accesibilidad.spec.ts sobre las páginas montadas, " +
    "que es donde le pasa a una persona. Este archivo se puede borrar; no lo borro yo " +
    "porque no es mío y su ausencia no cuesta nada mientras esté declarado.",
  "modulo-a-gd1a.spec.ts":
    "Recorridos de administración: reclamar la plataforma, deshabilitar a una persona, " +
    "crear organización, act-as y documentos. Vale la pena revivirlo, pero el act-as " +
    "está cerrado a propósito hasta que se firme CR-VT-0001.",
  "build-validation.spec.ts":
    "Que la aplicación cargue, sin errores de red y con TTI bajo 5 s. Lo primero lo " +
    "cubre pantallas.spec.ts en las dieciséis pantallas; el tiempo de carga no lo mide " +
    "nadie.",
};

function patronesDelConfig(): string[] {
  const texto = readFileSync(CONFIG, "utf8");
  const bloque = /testMatch:\s*\[([\s\S]*?)\]/.exec(texto);
  if (!bloque) return [];
  return [...bloque[1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
}

/** Quita el prefijo de glob del patron: deja solo el nombre del archivo. */
const nombreDelPatron = (p: string) => p.replace(/^\*\*\//, "");

describe("los specs de navegador están todos declarados", () => {
  const archivos = readdirSync(E2E).filter((f) => f.endsWith(".spec.ts"));
  const corren = new Set(patronesDelConfig().map(nombreDelPatron));

  it("se leyeron los dos lados: si no, lo de abajo no mide nada", () => {
    // Sin esto, un cambio en la forma del config dejaría `corren` vacío y todos
    // los archivos parecerían no declarados, o al revés.
    expect(archivos.length, "no se leyeron specs del directorio e2e").toBeGreaterThan(10);
    expect(corren.size, "no se leyó testMatch de playwright.config.ts").toBeGreaterThan(5);
  });

  it("ninguno se queda fuera sin decir por qué", () => {
    const huerfanos = archivos.filter((f) => !corren.has(f) && !(f in NO_CORREN)).sort();

    expect(
      huerfanos,
      "añádelo al testMatch de playwright.config.ts, o a NO_CORREN con el motivo",
    ).toEqual([]);
  });

  it("la lista de los que no corren no sobrevive a su motivo", () => {
    const yaNoAplican = Object.keys(NO_CORREN)
      .filter((f) => !archivos.includes(f) || corren.has(f))
      .sort();

    expect(
      yaNoAplican,
      "ese spec ya corre o ya no existe: quítalo de NO_CORREN",
    ).toEqual([]);
  });

  it("cada motivo dice algo, no es un hueco relleno", () => {
    const flojos = Object.entries(NO_CORREN)
      .filter(([, motivo]) => motivo.trim().length < 40)
      .map(([f]) => f);

    expect(flojos, "un motivo de una línea no es un motivo").toEqual([]);
  });
});
