#!/usr/bin/env node
/**
 * Vigilancia de producción — a mano, desde tu máquina.
 *
 *   pnpm vigilar
 *
 * ─────────────────────────────────────────────────────────────── DE DÓNDE SALE
 *
 * Esto era `.github/workflows/vigilancia-produccion.yml`, que corría cada media
 * hora. Se retiró el 15-09-2026 con los otros cuatro workflows: un `schedule`
 * consume minutos de Actions 48 veces al día aunque no pase nada, y la cuota se
 * agotó.
 *
 * El guion es el mismo, palabra por palabra, y la razón por la que existe
 * también: el 11-09-2026 producción estuvo NUEVE HORAS sin recibir despliegues
 * y nadie se enteró. Cinco PR entraron a `main` y ninguno llegó al aire.
 *
 * LO QUE SE PIERDE AL TRAERLO AQUÍ, y hay que decirlo: esto ya no se ejecuta
 * solo. Si nadie lo corre, nadie se entera. Córrelo después de cada merge a
 * `main` y cuando algo huela raro; está en la lista de comprobación de
 * `docs/operaciones/CI-LOCAL.md`.
 *
 * No necesita secretos. La segunda pregunta usa `gh`, que ya está autenticado
 * en la máquina de quien mantiene el repositorio; si no está, se salta y lo
 * dice, en vez de fingir que comprobó.
 */

import { execFile, exec } from 'node:child_process';
import { promisify } from 'node:util';

const ejecutar = promisify(execFile);
const ejecutarOrden = promisify(exec);

const PORTADA = 'https://plataforma.vinculaterritorio.cl/';
const SESION = 'https://plataforma.vinculaterritorio.cl/api/v1/session';
const REPO = 'vinculaterritorio/vt-plataforma';

let fallos = 0;

const linea = (icono, texto) => console.log(`${icono} ${texto}`);

async function pedir(url) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), 25_000);
  try {
    const r = await fetch(url, { redirect: 'manual', signal: control.signal });
    return { status: r.status, location: r.headers.get('location') };
  } catch {
    return { status: 0, location: null };
  } finally {
    clearTimeout(reloj);
  }
}

const codigo = async (url) => (await pedir(url)).status;

// ── 1. ¿responde producción? ────────────────────────────────────────────────
/*
 * La raíz se mide por ADÓNDE LLEVA, no por si responde 200 — 21-09-2026.
 *
 * Esto exigía un 200 y pasaba en verde mientras la raíz pintaba «Aquí no hay
 * nada»: desde `6549b24` la portada vive en `apps/landing`, `/` no tiene
 * página en la plataforma, y el 404 de producto salía PRERENDERIZADO con 200.
 * Lo correcto, y lo que se exige ahora, es la redirección del middleware:
 * sin sesión, un 3xx a /login. Un 200 aquí es la firma del defecto viejo.
 */
const raiz = await pedir(PORTADA);
const portada = raiz.status;
const sesion = await codigo(SESION);
console.log(`portada=${portada}  sesion=${sesion}`);

const llevaAEntrar =
  portada >= 300 && portada < 400 && new URL(raiz.location ?? '', PORTADA).pathname === '/login';
if (llevaAEntrar) {
  linea('✓', 'la raíz lleva a entrar (/login)');
} else if (portada === 200) {
  linea('✗', 'la raíz responde 200: es el 404 de producto («Aquí no hay nada») servido como página');
  fallos += 1;
} else {
  linea('✗', `la raíz devuelve ${portada}${raiz.location ? ` hacia ${raiz.location}` : ''}, se esperaba un 3xx a /login`);
  fallos += 1;
}

/*
 * 401 y no 404: el 404 es la firma de que el proxy del front no resuelve el
 * API, que es como se veía el fallo de configuración del 10-09.
 */
if (sesion !== 401) {
  linea('✗', `/api/v1/session devuelve ${sesion}, se esperaba 401`);
  fallos += 1;
} else {
  linea('✓', 'el API responde por el proxy del front');
}

// ── 2. ¿el commit que encabeza main está desplegado? ────────────────────────
try {
  const { stdout: sha } = await ejecutar('gh', ['api', `repos/${REPO}/commits/main`, '--jq', '.sha']);
  const commit = sha.trim();
  const { stdout: estadoCrudo } = await ejecutar('gh', [
    'api',
    `repos/${REPO}/commits/${commit}/status`,
    '--jq',
    '[.statuses[] | select(.context=="Vercel")][0].state // "sin-estado"',
  ]);
  const estado = estadoCrudo.trim();
  console.log(`main=${commit}  vercel=${estado}`);

  if (estado !== 'success') {
    linea('✗', `el HEAD de main (${commit.slice(0, 8)}) tiene Vercel en «${estado}»: producción NO está al día`);
    console.log('  Se arregla dando acceso al proyecto en Vercel a la cuenta que firma los');
    console.log('  commits. Mientras tanto hace falta un despliegue manual desde el panel.');
    fallos += 1;
  } else {
    linea('✓', 'el HEAD de main está desplegado');
  }
} catch (err) {
  linea('~', `no se pudo preguntar por el despliegue: ${err instanceof Error ? err.message.split('\n')[0] : err}`);
  console.log('  Hace falta `gh` autenticado. NO se cuenta como comprobado ni como fallo:');
  console.log('  se cuenta como no medido, que es lo que es.');
}

// ── 3. ¿y el API? Vercel sirve la web; el API va aparte ─────────────────────
/*
 * ESTE BLOQUE FALTABA, Y COSTÓ VEINTE HORAS.
 *
 * Los dos controles de arriba miran Vercel. El API vive en Railway y **no se
 * despliega desde git** (#70): mezclar a `main` actualiza la web y deja el API
 * donde estaba. El 17-09-2026 este vigía dio verde con el API veinte horas por
 * detrás y ocho merges sin desplegar, uno de ellos un arreglo de datos.
 *
 * Se lee de los logs de Railway y no de una ruta pública a propósito: el commit
 * desplegado es información de operación, no de producto, y
 * `health.controller.ts` tiene escrito que no publica versiones.
 *
 * Si `railway` no está o no hay sesión, esto es NO MEDIDO — no un fallo. Un
 * vigía que se pone rojo porque le falta una herramienta enseña a ignorarlo.
 */
try {
  /*
   * `exec` con una orden en texto, y no `execFile` con argumentos.
   *
   * El CLI de Railway se instala en Windows como shim `.cmd`. `execFile` no lo
   * resuelve por nombre —`spawn railway ENOENT`— y nombrarlo `railway.cmd` da
   * `spawn EINVAL`, porque Node 22 se niega a ejecutar un `.cmd` sin shell desde
   * el arreglo de CVE-2024-27980. Con `shell: true` y argumentos separados Node
   * avisa, con razón, de que se concatenan sin escapar.
   *
   * `exec` existe justamente para esto: una orden completa, que aquí es una
   * constante sin nada interpolado. En Linux y macOS funciona igual.
   *
   * Sin esto la comprobación nacía NO MEDIDA en la máquina del dueño, que es
   * justo donde tiene que funcionar.
   */
  const { stdout: logs } = await ejecutarOrden(
    'railway logs --service vinculaterritorio-api --lines 500',
    { maxBuffer: 20 * 1024 * 1024 },
  );

  const marcas = [...logs.matchAll(/\[build\] commit=([0-9a-f]{7,40}|desconocido)/g)];
  const desplegado = marcas.length > 0 ? marcas[marcas.length - 1][1] : null;

  if (!desplegado) {
    linea('~', 'el API no anuncia su commit al arrancar: NO MEDIDO');
    console.log('  La imagen se construyó sin `--build-arg VT_COMMIT`, o es anterior a #173.');
    console.log('  Despliega con `bash scripts/desplegar-api.sh` y esto empezará a medirse.');
  } else if (desplegado === 'desconocido') {
    linea('✗', 'el API corre una imagen SIN identidad de commit');
    console.log('  Se construyó sin `--build-arg VT_COMMIT`. No hay forma de saber qué');
    console.log('  código está sirviendo. Vuelve a desplegar con scripts/desplegar-api.sh.');
    fallos += 1;
  } else {
    const { stdout: shaMain } = await ejecutar('gh', ['api', `repos/${REPO}/commits/main`, '--jq', '.sha']);
    const cabeza = shaMain.trim();
    console.log(`api=${desplegado.slice(0, 8)}  main=${cabeza.slice(0, 8)}`);

    if (cabeza.startsWith(desplegado) || desplegado.startsWith(cabeza.slice(0, desplegado.length))) {
      linea('✓', 'el API corre el HEAD de main');
    } else {
      /*
       * NO BASTA CON QUE LOS COMMITS DIFIERAN.
       *
       * La primera versión comparaba los SHA a secas y se ponía roja en cuanto
       * `main` avanzaba — incluso por un cambio de documentación. Medido a los
       * diez minutos de escribirla: un merge que sólo tocaba `CLAUDE.md` la
       * dejaba en rojo pidiendo un despliegue del API.
       *
       * Un vigía que se pone rojo por un no-problema es un vigía que se deja de
       * leer, y entonces el día que avise de algo real nadie lo mirará. Es el
       * mismo defecto que esta corrida lleva persiguiendo: una puerta que grita
       * por nada enseña a ignorar la puerta.
       *
       * Lo que importa no es que los commits difieran, sino que haya **código
       * del API sin desplegar**. La imagen la construye el `Dockerfile` con
       * estas rutas y nada más; si entre lo desplegado y `main` no cambió
       * ninguna, el API está al día aunque el SHA no coincida.
       */
      const RUTAS_DE_LA_IMAGEN = [
        'apps/api', 'packages', 'Dockerfile',
        'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.base.json',
      ];
      let cambiados = null;
      try {
        const { stdout } = await ejecutar('git', [
          'diff', '--name-only', `${desplegado}..${cabeza}`, '--', ...RUTAS_DE_LA_IMAGEN,
        ]);
        cambiados = stdout.split('\n').map((l) => l.trim()).filter(Boolean);
      } catch {
        // El commit desplegado no está en el historial local (se desplegó desde
        // otra máquina, o la rama se borró). No se puede decidir: se avisa y se
        // trata como divergencia, que es el lado seguro.
        cambiados = null;
      }

      if (cambiados === null) {
        linea('✗', `el API corre ${desplegado.slice(0, 8)}, que no está en el historial local`);
        console.log('  No se puede saber si hay código del API sin desplegar. Haz `git fetch`');
        console.log('  y vuelve a mirar; si sigue, despliega para dejarlo en un punto conocido.');
        fallos += 1;
      } else if (cambiados.length === 0) {
        linea('✓', 'el API está al día: entre lo desplegado y main no cambió código suyo');
        console.log(`  (main avanzó a ${cabeza.slice(0, 8)}, pero sólo fuera de la imagen del API)`);
      } else {
        linea('✗', `hay ${cambiados.length} fichero(s) del API sin desplegar`);
        for (const f of cambiados.slice(0, 5)) console.log(`    ${f}`);
        if (cambiados.length > 5) console.log(`    … y ${cambiados.length - 5} más`);
        console.log('  Mezclar a main NO despliega el API (#70). Corre:');
        console.log('    bash scripts/desplegar-api.sh');
        fallos += 1;
      }
    }
  }
} catch (err) {
  const motivo = err instanceof Error ? err.message.split('\n')[0] : String(err);
  linea('~', `no se pudo leer el commit del API: ${motivo}`);
  console.log('  Hace falta `railway` autenticado. NO MEDIDO, que es lo que es.');
}

// ── 4. ¿sirve producción las rutas que `main` declara? ──────────────────────
/*
 * EL BLOQUE DE ARRIBA TIENE UN AGUJERO, Y ÉSTE LO TAPA.
 *
 * Aquél lee el commit de `railway logs`. Si falta el CLI o la sesión, degrada a
 * NO MEDIDO —a propósito, y está bien— pero **el veredicto sigue verde**. El
 * 21-09-2026 esta misma salida imprimió «Producción responde y está al día» con
 * el API seis días por detrás y `/network`, `/territorio/regiones` y
 * `/territorio/comunas` devolviendo 404. Lo descubrió una persona abriendo
 * `/red`, que es la peor forma de descubrirlo.
 *
 * Esto mide lo mismo por otro camino y sin credenciales: **le pregunta a las
 * rutas**. Sólo las `GET` sin parámetro, y distinguiendo «la ruta no existe» de
 * «la cosa no existe» por la marca que pone `app.module.ts`. El porqué de cada
 * decisión está en `scripts/sonda-de-rutas.mjs`, con sus pruebas.
 *
 * No sustituye al commit: el commit dice QUÉ corre, esto dice QUÉ FALTA. Son
 * dos preguntas distintas y la segunda se puede hacer desde cualquier máquina.
 */
try {
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { rutasDe } = await import('./check-rutas-huerfanas.mjs');
  const { ausentesEnProduccion, rutasSondeables } = await import('./sonda-de-rutas.mjs');

  const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
  const declaradas = [];
  const recorrer = (dir) => {
    for (const entrada of readdirSync(dir)) {
      const ruta = join(dir, entrada);
      if (statSync(ruta).isDirectory()) recorrer(ruta);
      else if (ruta.endsWith('.ts') && !ruta.endsWith('.test.ts')) {
        declaradas.push(...rutasDe(readFileSync(ruta, 'utf8')));
      }
    }
  };
  recorrer(join(raiz, 'apps', 'api', 'src', 'controllers'));

  const caminos = rutasSondeables(declaradas);
  const resultados = [];
  /*
   * De ocho en ocho: cincuenta peticiones seguidas tardan, y las cincuenta a la
   * vez parecen un cliente automático —que es lo que son— ante el límite de
   * peticiones del propio producto.
   */
  for (let i = 0; i < caminos.length; i += 8) {
    const tanda = caminos.slice(i, i + 8);
    resultados.push(
      ...(await Promise.all(
        tanda.map(async (camino) => {
          const control = new AbortController();
          const reloj = setTimeout(() => control.abort(), 25_000);
          try {
            const r = await fetch(`https://plataforma.vinculaterritorio.cl/api/v1${camino}`, {
              signal: control.signal,
            });
            return { camino, estado: r.status, cuerpo: await r.text() };
          } catch {
            /* Sin respuesta no se puede decidir; no se inventa una ausencia. */
            return { camino, estado: 0, cuerpo: '' };
          } finally {
            clearTimeout(reloj);
          }
        }),
      )),
    );
  }

  const mudas = resultados.filter((r) => r.estado === 0).length;
  const ausentes = ausentesEnProduccion(resultados);

  if (ausentes.length === 0) {
    linea('✓', `producción sirve las ${caminos.length} rutas que main declara`);
    if (mudas > 0) console.log(`  (${mudas} no contestaron a tiempo: no cuentan como ausentes)`);
  } else {
    linea('✗', `producción NO sirve ${ausentes.length} de las ${caminos.length} rutas de main`);
    for (const c of ausentes.slice(0, 6)) console.log(`    ${c}`);
    if (ausentes.length > 6) console.log(`    … y ${ausentes.length - 6} más`);
    console.log('  Hay código del API sin desplegar (#70). Corre:');
    console.log('    bash scripts/desplegar-api.sh');
    console.log('  Y comprueba antes si faltan migraciones: una ruta nueva sobre un');
    console.log('  esquema viejo cambia el 404 por un 500, que es peor.');
    fallos += 1;
  }
} catch (err) {
  const motivo = err instanceof Error ? err.message.split('\n')[0] : String(err);
  linea('~', `no se pudieron sondear las rutas: ${motivo}`);
}

console.log('');
if (fallos === 0) {
  console.log('════ Producción responde y está al día ════');
} else {
  console.log(`════ ${fallos} comprobación(es) en rojo ════`);
}
process.exit(fallos === 0 ? 0 : 1);
