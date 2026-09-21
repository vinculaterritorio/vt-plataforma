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
 *     Un proceso sin la variable no falla: se va a 55432/vt_dev en silencio. Es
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
 * corre, el par 3000/3001 ya está en pie —sea el de esta corrida o el reutilizado,
 * que es justo el caso peligroso—.
 */
import type { FullConfig } from "@playwright/test";
import { acunarSid } from "./sesion";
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

export default async function arnesListo(config: FullConfig): Promise<void> {
  const base =
    (config.projects[0]?.use?.baseURL as string | undefined) ?? "http://localhost:3000";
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
      "  1. ¿Hay un API tuyo ya escuchando en el 3001? `reuseExistingServer` lo\n" +
      "     reutiliza con el entorno con el que lo arrancaste, no con éste.\n" +
      "     Mátalo y deja que lo levante Playwright, o arráncalo con la MISMA\n" +
      "     DATABASE_URL que ves arriba.\n" +
      "  2. ¿Coincide esa DATABASE_URL con el contenedor que sembraste?\n" +
      "     `docker ps` y el `app→db` que imprime verificacion-autoritativa.sh.\n" +
      "  3. Sin DATABASE_URL en el entorno manda `apps/api/.env`, que apunta a\n" +
      "     127.0.0.1:55432/vt_dev. No falla: se va a otra base.",
  );
}
