import { defineConfig, devices } from "@playwright/test";
import path from "node:path";
import { PUERTO_API, PUERTO_OIDC, PUERTO_WEB, URL_API, URL_OIDC, URL_WEB } from "./e2e/entorno";

/**
 * Los servidores los levanta ESTA corrida, en puertos propios (#301).
 *
 * Hasta el 02-10-2026 esto era `reuseExistingServer: !CI` sobre el 3000 y el
 * 3001: si el stack de Docker estaba arriba, Playwright lo «reutilizaba» y la
 * suite medía la aplicación de uso —otro código, otra base—, así que el
 * preflight obligaba a detener `vt_api` y `vt_web` antes de cada corrida. Con
 * puertos propios (`e2e/entorno.ts`) ya no hay nada que detener, y un servidor
 * encontrado en ellos sólo puede ser el resto de una corrida anterior: se falla
 * diciéndolo, no se reutiliza. `VT_E2E_REUTILIZAR=1` lo permite, para quien
 * depura con los servidores levantados a mano y sabe con qué entorno los lanzó.
 */
const REUTILIZAR = process.env.VT_E2E_REUTILIZAR === "1";

/**
 * T-QA: aceptación de VS-01 más el recorrido de todas las pantallas (Chromium).
 *
 * Los specs que no aparecen en `testMatch` no corren, y no es un descuido que
 * haya que arreglar deprisa: mandan `Cookie: vt_sid=mock-session-user-1`, un
 * valor que el almacén de sesiones rechaza por forma antes de mirar la tabla.
 * Respondían 401 y creían estar midiendo la pantalla. Se quedan fuera hasta que
 * se reescriban sobre `e2e/sesion.ts` —que acuña una sesión real— o se borren.
 *
 * Esta lista es la mitad de un par: la otra es NO_CORREN en
 * `src/__tests__/specs-declarados.test.ts`, que se ejecuta en `pnpm test` y exige
 * que TODO `*.spec.ts` bajo `e2e/` —a cualquier profundidad desde #234— esté en
 * una de las dos. Hoy (13-10): 49 archivos = 35 aquí + 14 allí. Un spec nuevo que no
 * entre en ninguna pone eso en rojo, también dentro de una subcarpeta.
 *
 * Del merge con origin/main (07-09-2026) NO entra ni un patrón nuevo. Los del
 * remoto llegan con dos formas distintas de no medir nada —la cookie inventada de
 * arriba, y `INSERT INTO session` contra un esquema que ya no es el nuestro—, y
 * el motivo de cada uno está escrito en NO_CORREN. `ui-ux-visual.spec.ts` se
 * queda fuera por un tercer motivo: sus nueve capturas están selladas como
 * `-chromium-win32`, así que en un runner de Ubuntu fallarían por el sistema
 * operativo y no por la pantalla.
 */
export default defineConfig({
  testDir: "./e2e",
  /**
   * Antes de la primera prueba: que el API reconozca una sesión recién acuñada.
   *
   * Playwright levanta los `webServer` ANTES de los `globalSetup` —el arranque
   * de los servidores es un plugin, y los plugins van primero—, así que cuando
   * esto corre el par web/API ya está en pie, incluido el caso peligroso: el
   * servidor REUTILIZADO (`VT_E2E_REUTILIZAR=1`), con el entorno de quien lo
   * arrancó y no con el de esta corrida.
   *
   * El motivo entero, con las trazas que lo probaron, está en el archivo.
   */
  globalSetup: "./e2e/arnes-listo.ts",
  testMatch: [
    "**/accesibilidad.spec.ts",
    "**/vs01-aceptacion.spec.ts",
    "**/pantallas.spec.ts",
    "**/error-y-404.spec.ts",
    "**/m02-capacidades.spec.ts",
    "**/m03-necesidades.spec.ts",
    "**/m06-convenios.spec.ts",
    "**/m07-practicas.spec.ts",
    // M07 Oleada A: ciclo asignación/seguimiento/cierre.
    "**/m07-ciclo-dos-partes.spec.ts",
    // M07 Oleada B: carrera+cupo+oferta dirigida (B1) y postulación institucional (B2).
    "**/m07-oleada-b.spec.ts",
    "**/m07-recorrido-funcional.spec.ts",
    "**/m08-formacion.spec.ts",
    "**/m10-indicadores.spec.ts",
    // Tableros ECharts: cifras del territorio, indicadores por rol, admin e internships.
    "**/analitica-dashboards.spec.ts",
    "**/m11-conocimiento.spec.ts",
    "**/m12-ia.spec.ts",
    "**/m13-financiamiento.spec.ts",
    "**/dialogo.spec.ts",
    "**/modulo-a-gd1a.spec.ts",
    "**/m03-ciclo.spec.ts",
    "**/m01-unidades.spec.ts",
    "**/m01-sustitucion.spec.ts",
    "**/bandeja.spec.ts",
    "**/busqueda.spec.ts",
    "**/red.spec.ts",
    "**/contexto-y-fichas.spec.ts",
    "**/cuenta-y-seguridad.spec.ts",
    "**/apariencia-sin-fogonazo.spec.ts",
    "**/logout-vs-expiracion.spec.ts",
    "**/logout-metricas.spec.ts",
    "**/admin-users-ancho.spec.ts",
    // #289: la alerta de una acción, a la vista y con el foco (toBeInViewport).
    "**/alerta-a-la-vista.spec.ts",
    // #352: la Secretaría Técnica gestiona el matching; la empresa lo sigue en
    // lectura; la universidad invitada responde. 1440 y 390.
    "**/m04-secretaria-tecnica.spec.ts",
    // La matriz rol × flujo de #234. Van con su carpeta en el patrón: la guardia
    // de specs declarados recorre ya las subcarpetas de `e2e/`.
    "**/roles/gestor-institucional.spec.ts",
    "**/roles/platform-admin.spec.ts",
    "**/roles/representante-empresarial.spec.ts",
    // #321: respuestas tardías al cambiar de contexto, ida y vuelta rápida y
    // el arranque con auto-activación, con la red retenida por `page.route`.
    "**/contexto-respuestas-tardias.spec.ts",
    // #337: al volver se abre la última MEMBRESÍA, y si ya no está vigente
    // no se abre ninguna. Estaba en NO_CORREN (cookie inventada y un motivo
    // que dejó de ser cierto) y se reescribió sobre `sesion.ts`.
    "**/auto-activate-last-context.spec.ts",
    // #342: quien administra una organizacion es la plataforma con membresia
    // en ella; la gestora ve en solo lectura. `admin-memberships` estaba en
    // NO_CORREN (cookies inventadas) y se reescribio sobre `sesion.ts`.
    "**/admin-memberships.spec.ts",
    "**/quien-administra.spec.ts",
    // #343: la organización invitada lee el desafío y responde; la que no fue
    // invitada recibe el 404 de siempre; la dueña lee quién lo ve. Se escribió
    // el 09-10 y estuvo cuatro días SIN COLECCIONARSE: no estaba aquí ni en
    // NO_CORREN, así que la guardia de specs declarados estaba en rojo y nadie
    // la había corrido (C-1 del CONTRA, 13-10-2026).
    "**/m04-invitada.spec.ts",
    // #329: una universidad lee la necesidad convertida de una empresa de su
    // región (la web de #327). Siembra sus dos organizaciones con la misma
    // región —la semilla no declara ninguna— y las retira. Escrito el 13-10 y
    // NO EJECUTADO: quien lo escribió tenía prohibido correr la suite.
    "**/needs-ajena-en-su-region.spec.ts",
    // Cobertura de funciones: procesos, cifras territoriales, canal, admin.
    "**/plataforma-funciones.spec.ts",
  ],
  /**
   * Specs presentes en e2e/ y fuera de testMatch (no se incorporan):
   * - oauth-*: requieren Google real; la suite entra con sesion.ts (orden dueño).
   * - release-real / build-validation: humo de despliegue, no del producto local.
   * - needs-list / needs-flow / context-switch: supersedidos por m03-*,
   *   contexto-y-fichas y pantallas (mismos flujos con acuñarSid).
   * - tanda-1-atoms / ui-ux-visual: previews de design system, no flujos de rol.
   * - admin-dashboard: cubierto en parte por roles/platform-admin y modulo-a.
   */
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  /**
   * Cero reintentos, también en CI. Estaba en 2, y reintentar es exactamente
   * cómo una prueba inestable se ve verde: el propio juez de las suites SQL de
   * este repositorio se creyó tres resultados distintos de la misma suite antes
   * de que alguien contara. Si una prueba de navegador es inestable, eso es lo
   * que hay que arreglar, no repetirla hasta que salga.
   */
  retries: 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: URL_WEB,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Edge en la máquina del dueño (Windows); Chrome/Chromium en Linux/CI.
        // Sin canal usable, Playwright arranca Chromium embebido (CI=1 o sin Edge).
        ...(process.env.CI
          ? {}
          : process.env.VT_E2E_CHANNEL
            ? { channel: process.env.VT_E2E_CHANNEL }
            : {}),
      },
    },
  ],
  webServer: [
    {
      command: "pnpm exec tsx src/main.ts",
      cwd: path.join(__dirname, "../api"),
      port: PUERTO_API,
      // No se reutiliza: un servidor ya levantado apunta a OTRA base, y la
      // verificacion mediria la equivocada. Ver REUTILIZAR, arriba.
      reuseExistingServer: REUTILIZAR,
      timeout: 120_000,
      env: {
        ...process.env,
        PORT: String(PUERTO_API),
        NODE_ENV: "development",
        AUTH0_DOMAIN: URL_OIDC,
        // Antes llegaba del `.env` de la raíz; escrito aquí no depende de él.
        VT_OIDC_MOCK: "1",
        // El proveedor simulado también va en puerto propio: el 9090 es el de
        // quien desarrolla con `VT_OIDC_MOCK=1` fuera de Docker.
        VT_OIDC_MOCK_PORT: String(PUERTO_OIDC),
        // El origen público de ESTA corrida: de aquí salen el redirect de OIDC
        // y el origen que CORS admite. Sin esto mandaría el del `.env`, que es
        // el del stack de uso (3000).
        APP_BASE_URL: URL_WEB,
        AUTH0_CLIENT_ID: "vt-local-dev",
        AUTH0_CLIENT_SECRET: "vt-local-dev-secret",
        OIDC_REDIRECT_URI: `${URL_API}/api/v1/auth/callback`,
        AI_PROVIDER: "mock",
        // El adaptador de pruebas sólo responde si el proceso se declara arnés
        // (#292): fuera de las suites, pedir «mock» es asistencia no disponible.
        VT_ARNES_DE_PRUEBAS: "true",
        /*
         * El límite de peticiones, subido para la suite — VT-INT-API-002.
         *
         * Por el mismo motivo que en `apps/api/vitest.config.ts`: el valor de
         * producto son 300 por minuto y por identidad, pensado para personas, y
         * un navegador automatizado recorriendo 156 casos con UNA identidad es
         * un cliente automático, no una persona. Sin esto la suite empieza a
         * recibir 429 a mitad de camino y el fallo parece del producto.
         *
         * El control se prueba con sus valores de producto, y por los dos
         * lados, en `apps/api/src/limite-de-peticiones-http.test.ts`.
         */
        VT_LIMITE_PETICIONES_POR_MINUTO: "1000000",
        VT_LIMITE_AUTH_POR_MINUTO: "1000000",
      },
    },
    {
      // Next 16 + detect-agent: bajo Cursor el `next dev` aborta con el aviso
      // de «security upgrade» la primera vez. El wrapper anula CURSOR_AGENT*
      // en el hijo (borrarlas sólo en `env` de Playwright no bastó: el
      // proceso hijo seguía viéndolas). Medido 2026-12-15.
      command: `bash e2e/arrancar-next-e2e.sh ${PUERTO_WEB}`,
      cwd: __dirname,
      port: PUERTO_WEB,
      reuseExistingServer: REUTILIZAR,
      timeout: 120_000,
      /**
       * Sin `API_ORIGIN` no hay reescritura de `/api/v1` y el front pide a su
       * propio origen, donde no hay nadie: cada pantalla sale vacía y parece un
       * problema de datos. La cookie es `SameSite=Lax`, así que llamar al API
       * desde el origen de la web tampoco vale —no viajaría—.
       */
      env: { ...process.env, API_ORIGIN: URL_API, CI: "1" },
    },
  ],
});
