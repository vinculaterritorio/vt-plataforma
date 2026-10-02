/**
 * La guardia del arnés: que el API reconozca una sesión recién acuñada.
 *
 * ESTE ARCHIVO EXISTE POR UNA NOCHE ENTERA PERDIDA, Y ESO ES LO QUE MIDE.
 *
 * El 09-09-2026 la suite dejó 85 fallos. Las capturas de Playwright enseñaban
 * la pantalla de acceso, así que se leyó como una regresión de la interfaz y se
 * anotó un sospechoso en el código del front. Las trazas de red, leídas al día
 * siguiente, decían otra cosa: en 48 de esas pruebas el navegador mandó una
 * cookie RECIÉN ACUÑADA y el API contestó 401 a la PRIMERA petición
 * —`GET /api/v1/session`—, sin que llegara a pedir nada más. Cada prueba con un
 * sid distinto, todos rechazados. Las otras 37 ni siquiera acuñaron.
 *
 * El acuñador y el API no comparten nada salvo la base de datos, y NADA
 * comprobaba que fuera la misma. `acunar-sesion.cli.ts` escribe en la base que
 * ve el proceso de las pruebas; el middleware lee en la que vio el suyo. Tres
 * cosas las separan sin hacer ruido:
 *
 *   · `reuseExistingServer: !CI`, en este mismo directorio, reutiliza el API que
 *     ya esté escuchando en el 3001 —con el entorno de quien lo arrancó, no con
 *     el de esta corrida—. Su propio comentario ya lo avisaba: «un servidor ya
 *     levantado apunta a OTRA base».
 *   · `apps/api/.env` rellena `DATABASE_URL` cuando el entorno real no la trae.
 *     Un proceso sin la variable no falla: se va a 55432/vt en silencio. Es
 *     el mismo defecto que ya midió `scripts/verificacion-autoritativa.sh` con
 *     `turbo run test` —«todo verde, midiendo otra cosa»— y por eso ese guion
 *     comprueba su huella en `audit_event`.
 *   · el middleware trata «no pude leer la sesión» igual que «no hay sesión»
 *     (`request-context.middleware.ts`): un 401 limpio y sin registro. Una base
 *     equivocada se disfraza de sesión caducada, que es la respuesta normal y
 *     esperada del producto.
 *
 * Lo que se mide aquí es la PROPIEDAD, no el cableado: se acuña por la misma
 * puerta que usan las pruebas y se le pregunta al API si la reconoce. Comparar
 * variables de entorno entre procesos sería un sustituto —diría que coinciden
 * cadenas, no que el API lee donde el acuñador escribe—.
 *
 * Playwright ejecuta esto DESPUÉS de levantar los `webServer` y antes de la
 * primera prueba (`createGlobalSetupTasks`: el arranque de los servidores es un
 * plugin, y los plugins van antes que los `globalSetup`). Así que cuando esto
 * corre, el par web/API ya está en pie —sea el de esta corrida o, con
 * `VT_E2E_REUTILIZAR=1`, el reutilizado, que es justo el caso peligroso—. Desde
 * #301 el par escucha en puertos propios (`./entorno.ts`), no en 3000/3001.
 */
import type { FullConfig } from "@playwright/test";
import { acunarSid } from "./sesion";
import { PUERTO_API, URL_WEB } from "./entorno";
import { comoSeConecta, consultar } from "./oraculo";

/** La cadena de conexión sin la contraseña, para poder pegarla en un informe. */
function sinClave(url: string | undefined): string {
  if (!url) return "(sin DATABASE_URL en el entorno: manda el `.env` de la raíz)";
  return url.replace(/:\/\/([^:@/]+):[^@]*@/, "://$1:***@");
}

type Conteo = { ok: true; n: number } | { ok: false; porque: string };

/**
 * Cuántas sesiones ve el ORÁCULO. Suma las dos tablas a propósito: cuál de las
 * dos escribe el acuñador es un detalle interno que puede cambiar, y lo que
 * aquí se mide no es dónde escribe sino SI EL ORÁCULO LO VE.
 *
 * `consultar` devuelve `ok:false` cuando psql contesta que no, pero resolver a
 * qué base mirar puede LANZAR antes de eso —no hay contenedor, no hay
 * `DATABASE_URL`—, así que hace falta el try además del `ok`.
 */
function sesionesSegunElOraculo(): Conteo {
  try {
    const r = consultar(
      "select (select count(*) from vt_session) + (select count(*) from session)",
    );
    if (!r.ok) return { ok: false, porque: r.ultima };
    const n = Number.parseInt(r.ultima, 10);
    return Number.isFinite(n)
      ? { ok: true, n }
      : { ok: false, porque: `respuesta ilegible del oráculo: ${r.ultima}` };
  } catch (error) {
    return { ok: false, porque: (error as Error).message };
  }
}

/**
 * La segunda guardia: que el ORÁCULO mire la base donde acaba de escribir el
 * acuñador.
 *
 * La de arriba comprueba acuñador ↔ API. Ésta comprueba acuñador ↔ oráculo, que
 * es un tercer proceso con su propia forma de elegir base y hasta el 21-09-2026
 * la elegía por su cuenta: dos constantes, `vt_postgres` y `vt_dev`. Con la
 * aplicación en `vt_ci` y aquel contenedor apagado, el fallo salía DENTRO de una
 * prueba de pantalla como «container is not running» —un error de docker en
 * mitad de una aserción sobre el mapa—, y se lee como un fallo del producto.
 *
 * Se mide la PROPIEDAD, no el cableado: se cuenta antes, se acuña, se cuenta
 * después. Si el número no subió, el oráculo no está mirando donde se escribió.
 * Comparar cadenas de conexión diría que coinciden dos variables, no que una ve
 * lo que la otra escribe.
 */
function comprobarQueElOraculoVeLoQueSeEscribe(antes: Conteo, laDelAcunador: string): void {
  const despues = sesionesSegunElOraculo();

  if (!antes.ok || !despues.ok) {
    const porque = antes.ok ? (despues as { porque: string }).porque : antes.porque;
    throw new Error(
      "EL ORÁCULO NO PUEDE PREGUNTARLE A LA BASE.\n\n" +
        `  base del acuñador : ${laDelAcunador}\n` +
        `  ${porque}\n\n` +
        "Varias pruebas de esta suite contrastan contra PostgreSQL en vez de creerle\n" +
        "al API —un oráculo circular sale verde si el API miente—. Sin oráculo esas\n" +
        "pruebas no miden nada, y el fallo aparecería dentro de cada una disfrazado\n" +
        "de error de pantalla.",
    );
  }

  if (despues.n > antes.n) return;

  throw new Error(
    "EL ORÁCULO MIRA UNA BASE DISTINTA DE LA QUE ESCRIBE EL ACUÑADOR.\n\n" +
      `  base del acuñador : ${laDelAcunador}\n` +
      `  oráculo           : ${comoSeConecta()}\n` +
      `  sesiones antes    : ${antes.n}\n` +
      `  sesiones después  : ${despues.n}  (se acuñó una: tenía que subir)\n\n` +
      "Se acuñó una sesión que el API reconoce, y el oráculo no la ve. Todo lo que\n" +
      "contraste contra la base daría «no se guardó» sobre datos que sí están.",
  );
}

/**
 * Error con la causa encadenada A MANO, igual que en `sesion.ts`:
 * `new Error(msg, { cause })` es de ES2022 y el `lib` de este paquete no llega.
 *
 * No es un rodeo para callar a `preserve-caught-error`: perder la causa
 * original justo en el archivo cuyo oficio es explicar por qué falló sería el
 * mismo defecto que este archivo existe para impedir.
 */
function conCausa(mensaje: string, causa: unknown): Error {
  const fallo = new Error(mensaje);
  (fallo as Error & { cause?: unknown }).cause = causa;
  return fallo;
}

/**
 * El tope de peticiones por identidad y minuto que trae el PRODUCTO
 * (`POR_DEFECTO_IDENTIDAD` en `limite-de-peticiones.middleware.ts`). No se
 * importa de allí a propósito: este archivo comprueba el servidor que hay
 * DELANTE, que puede ser otro proceso con otro código.
 */
const TOPE_DE_PRODUCTO = 300;

/**
 * El servidor que vamos a usar, ¿trae los límites de la suite?
 *
 * ───────────────────────────────────────────────── EL FALLO QUE ESTO IMPIDE
 *
 * `playwright.config.ts` levanta el API con `VT_LIMITE_PETICIONES_POR_MINUTO` en
 * un millón, y su comentario dice por qué: 300 por minuto está pensado para
 * personas, y un navegador recorriendo la suite con UNA identidad es un cliente
 * automático. Pero `reuseExistingServer` REUTILIZA un servidor ya levantado
 * «con el entorno de quien lo arrancó y no con el de esta corrida» --lo avisa el
 * propio archivo unas líneas más arriba--. Si ese servidor se levantó a mano,
 * conserva el tope de producto.
 *
 * ─────────────────────── CÓMO SE LLEGÓ AQUÍ, Y LO QUE NO SE PUEDE AFIRMAR
 *
 * El 22-09-2026 la suite completa dio 46 rojos en once archivos, todos con
 * «element(s) not found» sobre tablas y títulos, y los mismos archivos pasaban
 * enteros por separado. Esto se escribió persiguiendo esa pista y creyendo que
 * la causa era el límite.
 *
 * NO LO ERA, y queda dicho porque un comentario que explica un fallo que no
 * explicó es peor que ninguno: se buscó `VT_RATE_LIMITED` y «Demasiadas
 * peticiones» en el registro de esa corrida y de la anterior, y hay CERO en las
 * dos. Además esta misma guardia, corrida después contra el servidor de
 * entonces, no salta: ese API sí traía el tope levantado.
 *
 * Así que esto cierra un agujero REAL --el que el propio `playwright.config.ts`
 * describe y el arnés no comprobaba-- y no el que se estaba buscando. La causa
 * de los 46 sigue sin identificarse.
 *
 * ──────────────────────────────────── POR QUÉ SE MIDE Y NO SE LEE UNA VARIABLE
 *
 * Leer `process.env` aquí diría lo que esta corrida QUERÍA, no lo que el
 * servidor de enfrente HACE, que es justo la diferencia que produjo el fallo.
 * Así que se le piden más peticiones de las que el tope de producto permite: si
 * ninguna sale 429, el tope está levantado. Si alguna sale, el servidor no es el
 * de esta corrida y la suite para ANTES de empezar, en vez de repartir el mismo
 * error por once archivos sin nombrarlo una sola vez.
 *
 * El precio son ~305 peticiones a `/session`, la más barata que hay. Contra un
 * servidor bien configurado eso es un parpadeo; contra uno mal configurado, la
 * suite no debía correr de todos modos.
 */
async function comprobarQueElLimiteEsElDeLaSuite(base: string, sid: string): Promise<void> {
  const cabeceras = { cookie: `vt_sid=${sid}` };
  const porTanda = 25;
  for (let hechas = 0; hechas < TOPE_DE_PRODUCTO + 5; hechas += porTanda) {
    const tanda = await Promise.all(
      Array.from({ length: porTanda }, () =>
        fetch(`${base}/api/v1/session`, { headers: cabeceras }).then((r) => r.status),
      ),
    );
    const cortada = tanda.find((estado) => estado === 429);
    if (cortada === undefined) continue;

    const porQue = [
      "EL API DE ENFRENTE TIENE EL LÍMITE DE PETICIONES DE PRODUCCIÓN.",
      "",
      `  ${base}/api/v1/session → 429 antes de ${TOPE_DE_PRODUCTO + 5} peticiones`,
      "",
      "La suite entera corre con UNA identidad y hace muchas más que eso, así que a",
      "mitad de camino las pantallas se quedan sin datos y los fallos parecen del",
      "producto, sin nombrar el motivo una sola vez.",
      "",
      "Casi seguro: `reuseExistingServer` reutilizó un API levantado A MANO, sin el",
      "entorno de playwright.config.ts (que pone VT_LIMITE_PETICIONES_POR_MINUTO en",
      "un millón). Mata ese proceso y deja que Playwright lo levante él.",
    ];
    throw new Error(porQue.join(String.fromCharCode(10)));
  }
}

/**
 * La suite corre contra SU base, no contra la de uso (#301).
 *
 * Hasta el 02-10-2026 corría contra la que dijera el `.env` de la raíz —la que
 * el dueño usa a mano—, y cada corrida dejaba ahí sesiones, unidades y convenios
 * de prueba; el 01-10 dos corridas más las pruebas del API de otra sesión se
 * mezclaron sobre esa misma base y ninguna midió nada.
 *
 * `pnpm e2e` construye una base propia desde las migraciones y exporta su
 * `DATABASE_URL`. Esto sólo comprueba que quien lance Playwright por otro camino
 * (`pnpm --dir apps/web exec playwright test` a secas) no acabe escribiendo en
 * la base de uso sin enterarse. `vt_ci` vale: es la que construye la puerta.
 */
export function comprobarQueLaBaseEsDeLaSuite(entorno: Record<string, string | undefined>): void {
  if (entorno.VT_E2E_BASE_AJENA === "1") return;
  let nombre = "";
  try {
    nombre = decodeURIComponent(new URL(entorno.DATABASE_URL ?? "").pathname.replace(/^\//, ""));
  } catch {
    // Sin URL, o ilegible: lo dice el error de abajo.
  }
  if (/^vt_(e2e|ci)[a-z0-9_]*$/.test(nombre)) return;
  throw new Error(
    "LA SUITE DE NAVEGADOR NO CORRE CONTRA LA BASE DE USO.\n\n" +
      `  DATABASE_URL del proceso : ${sinClave(entorno.DATABASE_URL)}\n\n` +
      "Las pruebas escriben —sesiones, unidades, convenios— y eso no va en la base\n" +
      "con la que se usa la aplicación. Lánzala con `pnpm e2e`, que construye una\n" +
      "base propia (vt_e2e) desde las migraciones y la exporta. Si de verdad quieres\n" +
      "otra base, VT_E2E_BASE_AJENA=1 lo permite y queda dicho en tu orden.",
  );
}

export default async function arnesListo(config: FullConfig): Promise<void> {
  comprobarQueLaBaseEsDeLaSuite(process.env);
  const base =
    (config.projects[0]?.use?.baseURL as string | undefined) ?? URL_WEB;
  const laDelAcunador = sinClave(process.env.DATABASE_URL);

  /* Antes de escribir nada: el oráculo tiene que ver subir este número. */
  const sesionesAntes = sesionesSegunElOraculo();

  let sid: string;
  try {
    sid = acunarSid("maria");
  } catch (error) {
    throw conCausa(
      "EL ARNÉS NO PUEDE ACUÑAR SESIONES: no se pudo escribir en la base.\n\n" +
        `  base del acuñador : ${laDelAcunador}\n\n` +
        `${(error as Error).message}\n\n` +
        "Levanta PostgreSQL y exporta DATABASE_URL antes de correr la suite. Sin\n" +
        "esto, cada prueba habría fallado por su cuenta con «Command failed» y el\n" +
        "motivo real —no hay base— habría aparecido 37 veces sin decirse una.",
      error,
    );
  }

  let estado: number;
  let cuerpo: string;
  try {
    const respuesta = await fetch(`${base}/api/v1/session`, {
      headers: { cookie: `vt_sid=${sid}` },
    });
    estado = respuesta.status;
    cuerpo = (await respuesta.text()).slice(0, 300);
  } catch (error) {
    throw conCausa(
      `EL ARNÉS NO ALCANZA LA APLICACIÓN en ${base}.\n\n${(error as Error).message}`,
      error,
    );
  }

  if (estado === 200) {
    comprobarQueElOraculoVeLoQueSeEscribe(sesionesAntes, laDelAcunador);
    await comprobarQueElLimiteEsElDeLaSuite(base, sid);
    return;
  }

  throw new Error(
    "EL API NO RECONOCE UNA SESIÓN RECIÉN ACUÑADA.\n\n" +
      `  ${base}/api/v1/session → ${estado}\n` +
      `  ${cuerpo}\n\n` +
      `  base del acuñador : ${laDelAcunador}\n\n` +
      "La sesión se escribió y el API dice que no existe: el acuñador y el API\n" +
      "están mirando bases DISTINTAS. Con un 401 aquí, toda la suite fallaría\n" +
      "enseñando la pantalla de acceso y apuntando al producto —pasó el\n" +
      "09-09-2026, 48 pruebas y una noche—.\n\n" +
      "Qué mirar, en este orden:\n" +
      `  1. ¿Corriste con VT_E2E_REUTILIZAR=1 y hay un API tuyo en el ${PUERTO_API}? Se\n` +
      "     reutiliza con el entorno con el que lo arrancaste, no con éste.\n" +
      "     Mátalo y deja que lo levante Playwright, o arráncalo con la MISMA\n" +
      "     DATABASE_URL que ves arriba.\n" +
      "  2. ¿Coincide esa DATABASE_URL con el contenedor que sembraste?\n" +
      "     `docker ps` y el `app→db` que imprime verificacion-autoritativa.sh.\n" +
      "  3. Sin DATABASE_URL en el entorno manda el `.env` de la raíz, que apunta\n" +
      "     a la base de uso. No falla: se va a otra base. `pnpm e2e` la exporta.",
  );
}
