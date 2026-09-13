/**
 * Ningún spec de navegador se queda fuera de la suite en silencio.
 *
 * `apps/web/e2e/` tiene treinta y un archivos en su RAÍZ y `playwright.config.ts`
 * corre diecinueve. Los otros doce no corren, y hasta que existió este test nadie
 * lo sabía: parecen cobertura desde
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
  // ── Llegan con el merge de origin/main del 08-09-2026 ──────────────────────
  "auto-activate-last-context.spec.ts":
    "B-04 de origin/main: reabrir la aplicación y reactivar el último contexto. " +
    "No corre por DOS motivos, y el segundo es el que manda. (1) Manda la cookie " +
    "inventada `vt_sid=mock-session-user-1`, que el almacén rechaza por forma " +
    "antes de mirar la tabla: respondería 401 creyendo medir la pantalla. (2) La " +
    "mitad SERVIDOR de B-04 no está cableada aquí: `0048` crea las columnas " +
    "`last_organization_id` y `last_used_at`, pero se conservó NUESTRO " +
    "session.service.ts —que guarda el sid hasheado— en lugar del de main, que " +
    "lo guarda en crudo y era quien leía ese campo. Nadie lo escribe ni lo lee " +
    "todavía. Y el propio spec no serviría de aviso: cuando el campo falta hace " +
    "`console.warn('Backend did not persist lastOrganizationId')` y PASA. " +
    "Para rescatarlo hay que cablear el servidor primero y luego reescribirlo " +
    "sobre `e2e/sesion.ts`, con una aserción que falle de verdad.",
  "admin-memberships.spec.ts":
    "R-2 de origin/main: administración de membresías. Misma razón que el resto " +
    "del grupo: acuña la sesión con cookies inventadas —`test-user-no-permissions` " +
    "y compañía— que el almacén rechaza por forma. Lo que comprueba de verdad, la " +
    "matriz de permisos de /admin/memberships, ya lo mide `admin-memberships.test.ts` " +
    "en la API contra HTTP y PostgreSQL reales.",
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
  "build-validation.spec.ts":
    "Que la aplicación cargue, sin errores de red y con TTI bajo 5 s. Lo primero lo " +
    "cubre pantallas.spec.ts en las dieciséis pantallas; el tiempo de carga no lo mide " +
    "nadie.",
  /*
   * Los dos de abajo llegaron con origin/main el 07-09-2026. No se descartan por
   * gusto: los dos están medidos y los dos miden CERO hoy.
   */
  "admin-dashboard.spec.ts":
    "Catorce casos del panel de plataforma, y ninguno mide nada por dos motivos " +
    "distintos. Entran con la cookie `vt_sid=test-user-session`, que SessionService " +
    "rechaza por FORMA antes de mirar la tabla —espera uuid o 64 hex, " +
    "packages/auth/src/session.service.ts:39—, así que la respuesta es 401. Y sus " +
    "`page.route` interceptan `http://localhost:3001/api/v1/...` mientras el front " +
    "pide a su propio origen (`services/api.ts:6`, API_BASE = '/api/v1'): ni un solo " +
    "mock coincide. De propina carga axe desde cdnjs.cloudflare.com, red externa " +
    "dentro de una prueba. Revivirlo es reescribir la entrada sobre `e2e/sesion.ts` " +
    "y las rutas sobre un patrón relativo. La pantalla que dice cubrir, " +
    "/admin/dashboard, entra en este merge sin ninguna prueba.",
  "release-real.spec.ts":
    "Tres casos escritos contra un esquema que no es el de esta rama: acuñan sesión " +
    "con `INSERT INTO session (sid, ...)` en texto plano, y la sesión que el " +
    "middleware lee es `vt_session` por `sid_hash` —el hash del sid, no el sid— " +
    "(packages/auth/src/session.service.ts:117-121). La cookie que dejan no resuelve " +
    "a nadie, así que los tres terminan en 401 creyendo medir la interfaz. Encima " +
    "abren la base con `docker exec vt_postgres psql`, con el nombre del contenedor " +
    "escrito a mano. Revivirlo es reescribirlo sobre `e2e/sesion.ts`, que ya acuña " +
    "en vt_session y no necesita docker.",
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
  /**
   * AGUJERO CONOCIDO, y por eso escrito aquí: `readdirSync` NO es recursivo.
   *
   * Sólo ve la raíz de `e2e/`. Los tres de `e2e/roles/` —gestor-institucional,
   * platform-admin y representante-empresarial, que llegaron con origin/main el
   * 07-09-2026— no están en `testMatch` ni en NO_CORREN, y aun así este test
   * pasa: entran como cobertura fantasma, exactamente la forma de teatro que el
   * archivo existe para impedir, un nivel más abajo. Los tres usan además
   * `fixtures/mock-session.ts` (POST /test/session), así que hoy no medirían.
   *
   * No se arregla en el mismo pase porque hacerlo recursivo obliga a decidir si
   * la clave de NO_CORREN pasa a ser la ruta relativa —y entonces hay que tocar
   * las doce entradas de abajo y el `nombreDelPatron` de los patrones— y eso es
   * un cambio de forma, no una línea. Mientras tanto queda dicho: un spec nuevo
   * dentro de una subcarpeta de `e2e/` NO pone esto en rojo.
   */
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
