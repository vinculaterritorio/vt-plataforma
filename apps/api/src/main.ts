/**
 * Bootstrap NestJS para VS-01 API.
 * Registra middleware de RequestContext (cls-hooked) y guards de policy.
 * ADR-068: NestJS 10+ reemplaza Node.js nativo de demo (L-033).
 * CODE-05: Inicia mock OIDC server en desarrollo.
 */
// Primero de todo: hay módulos que leen process.env al evaluarse.
import "./env";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import helmet from "helmet";
import { construirOrigenesPermitidos, decidirOrigen } from "./cors";
import { getPool } from "@vt/auth";
import { AppModule, GlobalExceptionFilter } from "./app.module";
import { startOIDCMockServer } from "./modules/auth/oidc-mock.server";
import { commitDeBuild } from "./identidad-de-build";

// Carga .env manualmente
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
/*
 * `__dirname` Y NO `process.cwd()`, Y LA DIFERENCIA ERA EL REPOSITORIO ENTERO.
 *
 * Esta línea decía `resolve(process.cwd(), '../../..', '.env')`. Arrancando la
 * API desde `apps/api` —que es como la arranca todo el mundo y como la arranca
 * `playwright.config.ts`— eso resuelve a `E:\Prueba\.env`: un nivel POR ENCIMA
 * del repositorio. Medido, no deducido:
 *
 *     cwd      E:\Prueba\requerimientos\apps\api
 *     buscaba  E:\Prueba\.env            (existe: false)
 *     raíz     E:\Prueba\requerimientos\.env
 *
 * Dos cosas se seguían de ahí. La primera: toda la precedencia que documenta el
 * bloque de abajo —«el .env de la raíz rellena lo ausente y lo presente-pero-
 * vacío»— NO OCURRÍA NUNCA, porque el archivo que leía no era el de la raíz. La
 * segunda es peor: cualquier `.env` colocado fuera del repositorio configuraba
 * esta API en silencio, y ahí no llegan ni el control de versiones ni
 * `scripts/check-secretos.mjs`.
 *
 * Es la quinta víctima de la mudanza del monorepo a la raíz (08-09-2026), del
 * mismo tipo que las cuatro ya anotadas —el oráculo ANX-01, el contrato en
 * `verify.sh` y `ci.yml`, y el `../../../../specs/` de las dos pruebas de
 * contrato—: antes de mover el árbol, `apps/api` colgaba de
 * `vinculaterritorio-repo/`, y entonces `../../..` desde el directorio actual SÍ
 * daba la raíz. La mudanza le quitó un nivel y nadie lo notó porque el modo de
 * fallar es no hacer nada.
 *
 * Con `__dirname` deja de depender de desde dónde se arranca, que es el defecto
 * de fondo —el mismo del que ya avisa `src/env.ts`—: desde `apps/api/src`,
 * `../../..` es la raíz del repositorio y lo es siempre. `oidc-mock.server.ts:85`
 * ya lo hacía así.
 *
 * ACTUALIZADO EL 16-09-2026 (#122). Este párrafo decía «hoy, nada — no hay
 * `.env` en la raíz, sólo `.env.example`, así que `existsSync` era falso antes y
 * sigue siéndolo». Dejó de ser cierto con #72: la raíz tiene `.env` desde
 * entonces, y esta rama de precedencia lleva viva desde ese día sin que el
 * comentario se enterara.
 *
 * Lo que este bloque hace hoy es rellenar lo ausente **y lo presente-pero-vacío**
 * después de que `src/env.ts` haya cargado ya ese mismo fichero. `env.ts` usa
 * `process.loadEnvFile`, que no pisa nada; este bucle sí rellena los vacíos. Son
 * complementarios, no redundantes: quitar uno cambia el comportamiento.
 *
 * `env.ts` ya no resuelve la raíz con `../../..` sino subiendo hasta
 * `pnpm-workspace.yaml`, porque `../../..` se queda un nivel corto desde `dist/`.
 * Aquí se mantiene el camino relativo porque este fichero sólo se evalúa en
 * `src/` y en `dist/apps/api/src/`, donde sí coincide — pero si esto se mueve,
 * cópiale la resolución a `env.ts` en vez de contar niveles.
 */
const envPath = resolve(__dirname, '../../..', '.env');
if (existsSync(envPath)) {
  try {
    const envContent = readFileSync(envPath, 'utf-8');
    envContent.split('\n').forEach(line => {
      if (line.startsWith('#') || !line.trim()) return;
      const [key, ...valueParts] = line.split('=');
      // T02-F1, CORREGIDO EL 07-09-2026: el entorno del proceso gana SI TRAE
      // VALOR. El .env de la raíz rellena lo ausente **y lo presente-pero-vacío**.
      //
      // Antes la condición era `!(key.trim() in process.env)`, o sea «la clave no
      // existe». Con `apps/api/.env` de plantilla —`AUTH0_DOMAIN=`— la clave SÍ
      // existe, con cadena vacía, y el valor real de la raíz no entraba nunca:
      //   'AUTH0_DOMAIN' in process.env  → true   (no rellenaba)
      //   !process.env['AUTH0_DOMAIN']   → true   (rellena)
      // Un valor vacío no es una decisión de nadie: es una plantilla sin llenar.
      //
      // LO QUE ESTO CUESTA SI ESTUVO MAL. Quien quiera apagar una variable a
      // propósito poniéndola vacía ya no puede: el .env raíz se la vuelve a
      // encender. Para apagar hay que quitarla del .env raíz, no vaciarla en el
      // entorno. Y ninguna prueba cubre `bootstrap()`, así que este cambio de
      // precedencia entra SIN medición.
      if (key && key.trim() && !process.env[key.trim()]) {
        process.env[key.trim()] = valueParts.join('=').trim();
      }
    });
  } catch {
    // Silencio si falla
  }
}

async function bootstrap() {
  // LEARN-011: Audit production configuration at bootstrap
  const nodeEnv = process.env.NODE_ENV || 'development';
  const dbUrl = process.env.DATABASE_URL || '(not set)';
  const dbUrlSanitized = dbUrl.replace(/:[^@]*@/, ':***@'); // Hide password
  const pgsslMode = process.env.PGSSLMODE || 'not set';

  console.log(`[build] bootstrap initiated`);
  console.log(`[build] environment=${nodeEnv}`);
  console.log(`[build] database_url=${dbUrlSanitized}`);
  console.log(`[build] pgsslmode=${pgsslMode}`);

  // Security check: warn if production-like but insecure
  if ((nodeEnv === 'production' || nodeEnv === 'staging') && pgsslMode === 'disable') {
    console.error(`[ERROR] PGSSLMODE=disable in ${nodeEnv} environment — SSL verification disabled!`);
  }

  // El mock OIDC NO se levanta en el producto. Solo tests (aceptacion.qa) o
  // VT_OIDC_MOCK=1 lo arrancan. El dueño pidió Google real, no un picker.
  if (process.env.VT_OIDC_MOCK === "1") {
    try {
      startOIDCMockServer(9090);
    } catch (err) {
      console.warn("Mock OIDC no pudo iniciarse:", (err as Error).message);
    }
  }

  // Precondición obligatoria: sin PostgreSQL no hay login (S-001/S-002).
  // Fallar aquí evita diagnósticos engañosos durante el callback OAuth.
  try {
    await getPool().query("SELECT 1");
  } catch (err) {
    console.error(
      "PostgreSQL no disponible. Revisa DATABASE_URL y que el puerto de la base esté activo.",
      err instanceof Error ? err.message : "unknown",
    );
    process.exit(1);
  }

  const app = await NestFactory.create(AppModule);

  // Security headers (helmet) PRIMERO
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        /*
         * `'none'`, para que CSP diga lo mismo que `X-Frame-Options`.
         *
         * `frameguard: {action:'deny'}` de abajo manda `X-Frame-Options: DENY`,
         * pero al no declarar esta directiva salía el valor por defecto de
         * helmet, `frame-ancestors 'self'`. Los navegadores modernos prefieren
         * CSP, así que el efecto neto era `'self'` — **más laxo que el DENY que
         * la otra cabecera declara** (#178). En un API que sólo devuelve JSON el
         * impacto es bajo; dos cabeceras de la misma respuesta diciendo cosas
         * distintas, no.
         */
        frameAncestors: ["'none'"],
      },
    },
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    noSniff: true,
    xssFilter: true,
  }));

  /*
   * CORS. La decisión vive en `./cors`, no aquí: `main.ts` no lo ejecuta ninguna
   * prueba —`AppModule` se compila sin pasar por este bootstrap—, y por ese
   * hueco llegó a producción un rechazo que devolvía 500 (#174). Lo que es
   * lógica se prueba; aquí se queda el cableado.
   */
  const origenesCors = construirOrigenesPermitidos();

  app.enableCors({
    origin: (origin, callback) => {
      const decision = decidirOrigen(origin, origenesCors);
      if (!decision.permitido) {
        // `callback(null, false)` y NO `callback(new Error(...), false)`: con el
        // Error, el rechazo salía por el filtro global como excepción no
        // controlada y el cliente recibía 500 — incluso en `/health`, que es
        // público (#174). Sin `Access-Control-Allow-Origin` el navegador bloquea
        // igual: la protección es idéntica y el 500 desaparece.
        console.warn(`[cors] origen no permitido: ${origin}`);
        callback(null, false);
        return;
      }
      callback(null, true);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    // `X-Correlation-Id` entra también en los permitidos: el proxy del front lo
    // reenvía cuando el cliente lo manda, y sin esto el preflight lo rechazaría.
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-Id'],
    // Sin `exposedHeaders` el navegador NO deja a JavaScript leer estas
    // cabeceras en una respuesta de otro origen: existen, viajan, y `fetch` las
    // devuelve vacías. Es el segundo sitio donde se traga el aviso de lista
    // cortada —el primero era el proxy del front, que las filtraba—, y el
    // resultado era el mismo: cien filas de ciento tres se leen como todas.
    // `X-Correlation-Id` se expone por lo mismo: si el navegador no puede
    // leerla, el identificador viaja y `fetch` lo devuelve vacío — que es
    // exactamente el defecto que ya costó las tres de paginación.
    exposedHeaders: ['X-Total-Count', 'X-Limit', 'X-Offset', 'X-Correlation-Id'],
  });

  // Prefix global para todos los endpoints
  app.setGlobalPrefix("api/v1");

  /**
   * El filtro estaba escrito y NUNCA registrado: cualquier DomainError salía como
   * `{"statusCode":500,"message":"Internal server error"}`, de modo que pedir una
   * necesidad de otra organización devolvía 500 en vez del 404 que exige B3 §33.
   * Los envelopes VT_* que sí aparecían venían del cuerpo de cada HttpException,
   * no del filtro, y eso escondía el agujero.
   */
  app.useGlobalFilters(new GlobalExceptionFilter());

  // AQUI NO SE MONTA NINGUNA RUTA DE PRUEBA A NIVEL DE EXPRESS.
  //
  // El merge del 07-09-2026 traia `app.use(createTestRoutes())` bajo
  // `NODE_ENV === "development"`. Se descarta con su archivo
  // (`src/routes/test-routes.ts`, borrado) por dos motivos medidos:
  //
  //   · no compilaba: importaba `VT_SESSION_CONFIG`, que no existe en esta
  //     rama —`git grep -c VT_SESSION_CONFIG HEAD` da 0—, asi que el
  //     `typecheck` de la puerta salia rojo;
  //   · era una puerta trasera mas ancha que la que se conserva: su
  //     `POST /test/session/register` aceptaba `identityId` Y `role` del
  //     cuerpo, o sea acunar una sesion con el rol que uno pida, sin OAuth y
  //     sin identidad previa en la base.
  //
  // La acunacion de sesiones para E2E entra por UN solo sitio: el
  // `TestSessionController` registrado en `app.module.ts`, que resuelve la
  // identidad contra `authentication_identity` (o sea, no la inventa) y esta
  // cerrado por secreto compartido en cabecera.
  //
  // Ojo con lo que este bloque NO estaba protegiendo: `bootstrap()` no lo
  // ejerce ninguna prueba. Lo que se escriba aqui no lo mide la puerta.

  /*
   * EL API CIERRA SUS SOCKETS DESPUÉS QUE QUIEN LE HABLA — 21-09-2026.
   *
   * Node cierra una conexión keep-alive ociosa a los 5 s (`keepAliveTimeout`).
   * Quien llama --el proxy de `rewrites()` de Next, y en producción el borde de
   * Railway-- guarda esos sockets para reusarlos, y si reusa uno JUSTO cuando
   * el servidor lo está cerrando, la petición muere con «socket hang up»
   * (ECONNRESET) y el proxy responde 500.
   *
   * Medido en local, `GET /api/v1/session` por el proxy con pausas de 5 s: 2
   * de 12 en 500. Y ese 500 no es inocuo: `SessionContext` lo recibe al montar
   * y manda a `/login?reason=expirada`, así que la persona leía «tu sesión
   * caducó» con una sesión perfectamente viva. Era el «a veces me echa» que no
   * aparecía en el log del API, porque la petición nunca llegaba a él.
   *
   * La regla es la de cualquier servidor detrás de un proxy: el lado que cierra
   * tiene que ser el que llama, así que el servidor espera MÁS. 65 s supera los
   * 60 s habituales de los balanceadores; `headersTimeout` va por encima de
   * `keepAliveTimeout`, como pide Node, para no cortar una petición que ya
   * empezó a llegar por un socket reusado.
   */
  const servidorHttp = app.getHttpServer();
  servidorHttp.keepAliveTimeout = 65_000;
  servidorHttp.headersTimeout = 66_000;

  await app.listen(process.env.PORT || 3000);
  console.log(`✓ VS-01 API running on http://localhost:${process.env.PORT || 3000}/api/v1`);

  /*
   * QUÉ CÓDIGO ES ÉSTE — #173.
   *
   * El despliegue de Railway no declara commit: se sube por CLI y lo único que
   * queda es el digest de la imagen. El 17-09-2026 eso significó que producción
   * corrió **veinte horas** un código que nadie podía nombrar, con ocho merges
   * sin desplegar detrás —uno de ellos un arreglo de datos—, y sólo se descubrió
   * sondeando el servicio desde fuera y reconociendo por su forma una respuesta
   * que ya se había corregido en `main`.
   *
   * El commit entra en la imagen como argumento de construcción y se anuncia
   * aquí. A partir de ahora la pregunta «¿qué está desplegado?» se contesta
   * leyendo una línea de log, no adivinando por huellas.
   *
   * Desde #237 el mismo commit sale también en `/health` (campo `commit`),
   * para que el vigía no dependa del CLI de Railway ni de que esta línea siga
   * en el log. Los dos lo leen de `commitDeBuild()`: el fichero horneado en la
   * imagen primero, `VT_COMMIT` después, y sólo si es un SHA.
   *
   * `desconocido` cuando falta, en vez de un valor plausible: una imagen sin
   * identidad tiene que decirlo. Un `VT_COMMIT` que no es un SHA también cuenta
   * como desconocido: antes se escribía tal cual.
   */
  const commit = commitDeBuild() ?? "desconocido";
  console.log(
    `[build] commit=${commit} entorno=${process.env.NODE_ENV ?? "sin-declarar"} ` +
      `arrancado=${new Date().toISOString()}`,
  );
  if (commit === "desconocido") {
    console.warn(
      "[build] esta imagen NO declara de qué commit salió. Se construyó sin " +
        "`--build-arg VT_COMMIT`, así que no hay forma de saber qué código corre. " +
        "Ver scripts/desplegar-api.sh.",
    );
  }
}

bootstrap().catch((err) => {
  console.error("Bootstrap error:", err);
  process.exit(1);
});
