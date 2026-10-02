/**
 * Puertos y base PROPIOS de la suite de navegador (#301). Pura: se prueba sin red.
 *
 * `pnpm e2e` corría sobre el 3000 y el 3001 —los del stack de Docker que el
 * dueño usa— y contra la base que dijera el `.env`. Para correrla había que
 * detener `vt_api` y `vt_web`, y lo que la suite escribía quedaba en la base de
 * uso. Aquí se decide dónde corre ahora, y se NIEGA lo que la devolvería allí.
 *
 * Los puertos por defecto son la mitad de un par: la otra está en
 * `apps/web/e2e/entorno.ts`, que es lo que leen `playwright.config.ts` y los
 * specs. `scripts/pruebas/e2e-entorno.test.mjs` exige que coincidan.
 */
export const POR_DEFECTO = Object.freeze({ web: 3100, api: 3101, oidc: 9190, base: "vt_e2e", pg: 55432 });

/** Los del stack de uso (docker-compose.yml) y el mock OIDC de quien desarrolla en el host. */
export const PUERTOS_DE_USO = Object.freeze([3000, 3001, 9090]);

/** Sólo bases que nazcan para esto: `vt`, `vt_dev` o `vt_ci` no entran por esta puerta. */
const BASE_VALIDA = /^vt_e2e[a-z0-9_]*$/;

function puerto(entorno, nombre, porDefecto) {
  const crudo = entorno[nombre]?.trim();
  if (!crudo) return porDefecto;
  const n = Number(crudo);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) {
    throw new Error(`${nombre}="${crudo}" no es un puerto utilizable (1024 a 65535).`);
  }
  return n;
}

/**
 * De las variables al entorno de la corrida. LANZA con el motivo si lo pedido
 * pisa el stack de uso o su base: mejor no arrancar que medir otra cosa.
 */
export function resolverEntornoE2e(entorno = process.env) {
  const web = puerto(entorno, "VT_E2E_WEB_PORT", POR_DEFECTO.web);
  const api = puerto(entorno, "VT_E2E_API_PORT", POR_DEFECTO.api);
  const oidc = puerto(entorno, "VT_E2E_OIDC_PORT", POR_DEFECTO.oidc);
  const pg = puerto(entorno, "VT_E2E_PG_PORT", POR_DEFECTO.pg);

  const deUso = [web, api, oidc].filter((p) => PUERTOS_DE_USO.includes(p));
  if (deUso.length) {
    throw new Error(
      `el puerto ${deUso.join(", ")} es del stack de uso (${PUERTOS_DE_USO.join(", ")}): la suite de navegador ` +
        "corre en puertos propios para no tener que detenerlo. Cambia VT_E2E_WEB_PORT, VT_E2E_API_PORT o VT_E2E_OIDC_PORT.",
    );
  }
  if (new Set([web, api, oidc]).size !== 3) {
    throw new Error(`los puertos de la suite tienen que ser tres distintos: web ${web}, API ${api}, OIDC ${oidc}.`);
  }

  const base = entorno.VT_E2E_BASE?.trim() || POR_DEFECTO.base;
  if (!BASE_VALIDA.test(base)) {
    throw new Error(
      `VT_E2E_BASE="${base}" no vale: la base de la suite se BORRA y se reconstruye en cada corrida, ` +
        "así que su nombre tiene que empezar por vt_e2e (minúsculas, dígitos y guion bajo). " +
        "Nunca la de uso.",
    );
  }

  const host = entorno.PGHOST_APP?.trim() || "127.0.0.1";
  const clave = entorno.CLAVE_APP ?? "vt_password_dev";
  const url = (rol) => `postgresql://${rol}:${encodeURIComponent(clave)}@${host}:${pg}/${base}`;

  return {
    puertos: { web, api, oidc, pg },
    base,
    urlWeb: `http://localhost:${web}`,
    reutilizar: entorno.VT_E2E_REUTILIZAR === "1",
    /**
     * Lo que la corrida impone a Playwright, al API y al acuñador. Los puertos
     * van escritos aunque sean los de por defecto: así las dos mitades del par
     * no pueden discrepar dentro de una misma corrida.
     */
    variables: {
      VT_E2E_WEB_PORT: String(web),
      VT_E2E_API_PORT: String(api),
      VT_E2E_OIDC_PORT: String(oidc),
      DATABASE_URL: url("vt_app"),
      DATABASE_MIGRATION_URL: url("vt_migrator"),
      DATABASE_RUNTIME_ROLE: "vt_app_runtime",
      PGSSLMODE: "disable",
      AUTH_DEV_LOGIN: "false",
    },
  };
}

/** Las variables de conexión sin la contraseña, para poder imprimirlas. */
export function sinClave(url) {
  return String(url).replace(/:\/\/([^:@/]+):[^@]*@/, "://$1:***@");
}

/**
 * ¿Están libres los puertos de la suite? Devuelve una medición del preflight.
 *
 * Ocupados no es «detén el stack» —eso era antes—: es que quedó un servidor de
 * una corrida anterior, o que alguien más usa ese puerto. Reutilizarlo mediría
 * su código y su base, no los de esta corrida.
 */
export function evaluarPuertosE2e({ puertos, ocupados, reutilizar = false }) {
  const nombre = "puertos-e2e";
  const lista = `${puertos.web} (web), ${puertos.api} (API) y ${puertos.oidc} (OIDC)`;
  if (ocupados.length === 0) {
    return { nombre, estado: "LISTO", detalle: `${lista} libres; el stack de uso (3000/3001) no se toca` };
  }
  if (reutilizar) {
    return {
      nombre,
      estado: "LISTO",
      detalle: `ocupados ${ocupados.join(", ")}: se reutilizan porque lo pide VT_E2E_REUTILIZAR=1 (corren con el entorno de quien los levantó)`,
    };
  }
  return {
    nombre,
    estado: "NO LISTO",
    detalle:
      `ocupados ${ocupados.join(", ")}: son los puertos PROPIOS de la suite, así que es el resto de otra corrida ` +
      "o un proceso ajeno, no el stack de uso. Averigua quién (`netstat -ano | findstr :<puerto>`) y ciérralo " +
      "(`taskkill /PID <pid> /T /F`), o elige otros con VT_E2E_WEB_PORT / VT_E2E_API_PORT / VT_E2E_OIDC_PORT. " +
      "No detengas vt_api ni vt_web: no están en esos puertos",
  };
}
