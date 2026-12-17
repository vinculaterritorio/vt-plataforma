/**
 * Tres requisitos de prueba de la línea base viven aquí:
 *   · VT-TST-E2E-002, el recorrido de financiamiento de extremo a extremo;
 *   · VT-TST-AI-FUND-001 (P0), que la IA no presente la pre-evaluación como
 *     decisión oficial —la conclusión no usa palabras de decisión—;
 *   · VT-TST-AI-FUND-002 (P0), fuente y vigencia: la estimación NO ofrece fuente
 *     que comprobar y el resultado oficial sí, que es justo la diferencia.
 *
 * M13 — Financiamiento y fomento, abierto en el navegador. Personas: Rodrigo
 * Pérez, representante_empresarial en Agrícola Las Vegas Ltda., y María Fuentes
 * en su contexto de la Secretaría Técnica de Ñuble, que es `gestor_regional`.
 *
 * Lo primero que este spec establece es POR DÓNDE SE ENTRA. Hasta este ciclo
 * había una sola puerta —Proyectos → ficha → sección «Financiamiento»— y ninguna
 * ruta `/funding`. Ahora hay dos, y hacen cosas distintas:
 *
 *     /funding                       → «qué hay abierto» (RF-004) y, para la
 *                                      Secretaría Técnica, mantener el catálogo
 *                                      (RF-001)
 *     Proyectos → ficha → sección    → «qué pasa con ESTE proyecto»
 *
 * El recorrido por la ficha se sigue haciendo A CLIC y no por URL: un
 * `page.goto('/projects/<id>')` daría verde aunque la pantalla fuera
 * inalcanzable para una persona.
 *
 * Lo segundo es el P0 del módulo —RF-006 y RF-012—: «una pre-evaluación no es
 * una adjudicación». La base lo impone con dos vocabularios disjuntos, y el API
 * devuelve 400 al cruzarlos; eso ya está probado en `db/tests/` y en
 * `apps/api/src/financiamiento-http.test.ts`. Lo que NINGUNA de esas pruebas ve
 * es la pantalla: un servidor impecable y una interfaz que pinte la estimación
 * y el resultado oficial con el mismo aspecto rompe el P0 igual, porque quien
 * mira no sabe cuál de los dos puede citar en una reunión. Eso es lo que se
 * mide aquí, y se mide sobre la fila del DOM, no sobre la página entera: con
 * las dos cosas en la misma pantalla, buscar «Adjudicado» en el `body` daría
 * verde aunque la palabra estuviera en el sitio equivocado.
 *
 * El fixture se prepara contra el API real con la sesión de Rodrigo (nada de
 * `AUTH_DEV_LOGIN`), y es idempotente: reutiliza lo que ya exista. La
 * convocatoria, que antes no se podía crear por ninguna vía del producto, ahora
 * la siembra la sesión de la Secretaría Técnica —el único rol que puede— si el
 * catálogo está vacío. Ese cambio ES el bloqueante que este ciclo cerró.
 */
import { test, expect, type APIRequestContext, type Locator } from '@playwright/test';
import { URL_WEB } from './entorno';
import { entrarComo } from './sesion';

const PREFIJO = 'AGENTE-M13';
const TITULO_PROYECTO = `${PREFIJO} Riego tecnificado Las Vegas`;
const TITULO_ADJUDICADA = `${PREFIJO} Postulacion Voucher`;
const TITULO_EN_PREPARACION = `${PREFIJO} Postulacion en preparacion`;
/** Un proyecto sin nada de financiamiento: el otro lado del bloque. */
const TITULO_PROYECTO_VACIO = `${PREFIJO} Proyecto sin financiamiento`;

/** RF-012: la estimación de una persona y la de la IA no se confunden. */
const FUNDAMENTO_MANUAL =
  'Revisado a mano: falta comprobar el tamano de empresa contra el registro.';

/** Palabras que SÓLO pueden aparecer en un resultado oficial. */
const VOCABULARIO_OFICIAL = /adjudicad|desistid|aprobad|rechazad/i;
/** Palabras que SÓLO pueden aparecer en una pre-evaluación. */
const VOCABULARIO_ESTIMACION = /probable|improbable|requiere revisi/i;

let proyectoId = '';
let proyectoVacioId = '';

const BASE = process.env.VT_E2E_BASE_URL ?? URL_WEB;
/** La verificación de una fuente no puede ser futura: el CHECK de 0023 lo impide. */
const HOY = new Date().toISOString().slice(0, 10);

/** Lee el cuerpo o revienta con el estado y el texto, no con un `undefined`. */
async function json<T>(api: APIRequestContext, url: string): Promise<T> {
  const r = await api.get(url);
  if (!r.ok()) throw new Error(`GET ${url} → ${r.status()} ${await r.text()}`);
  return (await r.json()) as T;
}

async function post<T>(api: APIRequestContext, url: string, data: unknown): Promise<T> {
  const r = await api.post(url, { data });
  if (!r.ok()) throw new Error(`POST ${url} → ${r.status()} ${await r.text()}`);
  return (await r.json()) as T;
}

test.beforeAll(async ({ browser }) => {
  const contexto = await browser.newContext({ baseURL: BASE });
  await entrarComo(contexto, 'rodrigo', { baseURL: BASE });
  const api = contexto.request;

  try {
    // RF-001. Si el catálogo está vacío lo siembra QUIEN PUEDE, que es la
    // Secretaría Técnica: Rodrigo recibiría 403, y ése es justamente el
    // control. Antes de la migración 0023 esto no tenía forma de hacerse y el
    // spec se detenía aquí.
    let convocatorias = await json<{ id: string; name: string }[]>(
      api,
      '/api/v1/funding/calls',
    );
    if (convocatorias.length === 0) {
      const st = await browser.newContext({ baseURL: BASE });
      await entrarComo(st, 'mariaRegional', { baseURL: BASE });
      try {
        const fuente = await post<{ id: string }>(st.request, '/api/v1/funding/sources', {
          name: `${PREFIJO} SERCOTEC`,
          kind: 'estado',
          officialUrl: 'https://www.sercotec.cl/',
          verifiedOn: HOY,
        });
        const instrumento = await post<{ id: string }>(
          st.request,
          `/api/v1/funding/sources/${fuente.id}/instruments`,
          {
            name: 'Capital Semilla',
            officialUrl: 'https://www.sercotec.cl/programas/',
            verifiedOn: HOY,
          },
        );
        await post(st.request, `/api/v1/funding/instruments/${instrumento.id}/calls`, {
          name: `${PREFIJO} Capital Semilla apertura`,
          officialUrl: 'https://www.sercotec.cl/programas/',
          verifiedOn: HOY,
        });
      } finally {
        await st.close();
      }
      convocatorias = await json<{ id: string; name: string }[]>(api, '/api/v1/funding/calls');
    }
    const convocatoria = convocatorias[0]!.id;

    const proyectos = await json<{ id: string; title: string }[]>(api, '/api/v1/projects');
    const oCrear = async (titulo: string) =>
      proyectos.find((p) => p.title === titulo)?.id ??
      (
        await post<{ id: string }>(api, '/api/v1/projects', {
          title: titulo,
          summary: 'Proyecto de prueba para el módulo de financiamiento.',
        })
      ).id;
    proyectoId = await oCrear(TITULO_PROYECTO);
    proyectoVacioId = await oCrear(TITULO_PROYECTO_VACIO);

    const preevaluaciones = await json<{ id: string; origin: string }[]>(
      api,
      `/api/v1/funding/prescreens?subjectType=project&subjectId=${proyectoId}`,
    );
    if (!preevaluaciones.some((p) => p.origin === 'ia')) {
      await post(api, `/api/v1/funding/calls/${convocatoria}/prescreens`, {
        subjectType: 'project',
        subjectId: proyectoId,
        origin: 'ia',
        outcome: 'probable',
        rationale: 'Tiene inicio de actividades y experiencia previa en el instrumento.',
        criteria: [
          { label: 'Inicio de actividades', status: 'cumplido' },
          { label: 'Carta de compromiso', status: 'faltante' },
          { label: 'Tamano de empresa', status: 'dudoso' },
        ],
      });
    }
    // RF-012 se prueba por los dos lados: si sólo hubiera estimaciones de IA,
    // «Sugerido por IA» podría ser un rótulo fijo y se vería igual de bien.
    if (!preevaluaciones.some((p) => p.origin === 'manual')) {
      await post(api, `/api/v1/funding/calls/${convocatoria}/prescreens`, {
        subjectType: 'project',
        subjectId: proyectoId,
        origin: 'manual',
        outcome: 'requiere_revision',
        rationale: FUNDAMENTO_MANUAL,
      });
    }

    const postulaciones = await json<{ id: string; title: string; officialResult: string | null }[]>(
      api,
      `/api/v1/funding/applications?projectId=${proyectoId}`,
    );

    if (!postulaciones.some((p) => p.title === TITULO_ADJUDICADA)) {
      const nueva = await post<{ id: string }>(
        api,
        `/api/v1/funding/calls/${convocatoria}/applications`,
        { title: TITULO_ADJUDICADA, projectId: proyectoId },
      );
      await post(api, `/api/v1/funding/applications/${nueva.id}/actions/submit`, {
        submittedOn: '2026-09-01',
        reference: 'FOLIO-AGENTE-M13-1',
      });
      await post(api, `/api/v1/funding/applications/${nueva.id}/actions/record-result`, {
        result: 'adjudicado',
        sourceUrl: 'https://www.corfo.cl/resultados/2026-2',
        verifiedOn: '2026-09-04',
      });
    }

    if (!postulaciones.some((p) => p.title === TITULO_EN_PREPARACION)) {
      await post(api, `/api/v1/funding/calls/${convocatoria}/applications`, {
        title: TITULO_EN_PREPARACION,
        projectId: proyectoId,
      });
    }
  } finally {
    await contexto.close();
  }
});

test.describe('M13 — cómo se llega y qué se ve', () => {
  test('a la ficha se llega a clic: Proyectos → proyecto → «Financiamiento»', async ({
    page,
    context,
  }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    // «Mi trabajo» es '/mi-trabajo' desde el 07-09-2026; '/' es la landing pública.
    await page.goto('/mi-trabajo', { waitUntil: 'networkidle' });

    // A golpe de clic y no por URL: un `page.goto('/projects/<id>')` daría verde
    // aunque la pantalla fuera inalcanzable para una persona.
    await page.getByRole('link', { name: 'Proyectos', exact: true }).click();
    // Presupuesto de navegación y no de aserción: ver `busqueda.spec.ts`.
    await page.waitForURL(/\/projects$/);
    await page.getByRole('link', { name: TITULO_PROYECTO }).first().click();

    // Presupuesto de navegación y no de aserción: ver `busqueda.spec.ts`.
    // `proyectoId` es el uuid que devolvió el propio API al crear el proyecto de la prueba.
    // eslint-disable-next-line security/detect-non-literal-regexp
    await page.waitForURL(new RegExp(`/projects/${proyectoId}`));
    await expect(page.getByRole('heading', { name: 'Financiamiento', exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId(/^pre-/).first()).toBeVisible();
  });

  test('RF-004: /funding lista convocatorias con su fuente y cuándo se comprobó', async ({
    page,
    context,
  }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });

    const respuesta = await page.goto('/funding', { waitUntil: 'networkidle' });
    expect(respuesta?.status(), '/funding no responde').toBeLessThan(400);
    await expect(page.getByRole('heading', { name: 'Financiamiento' })).toBeVisible({
      timeout: 15_000,
    });

    const fila = page.getByTestId(/^call-/).first();
    await expect(fila).toBeVisible();
    // RF-003 en pantalla: la dirección oficial y la fecha en que se miró.
    await expect(fila.getByRole('link', { name: /Bases oficiales/i })).toHaveCount(1);
    // RF-003: la dirección oficial y la fecha en que se miró.
    expect(await fila.innerText()).toMatch(/comprobadas el \d{2}-\d{2}-\d{4}/);
  });

  test('RF-001: una organización cualquiera NO ve los formularios del catálogo', async ({
    page,
    context,
  }) => {
    // El otro lado se prueba en el API con un 403; aquí sólo se comprueba que
    // la pantalla no OFRECE lo que va a fallar. Esconder un botón no es el
    // control, y por eso este test no sustituye a aquél.
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    await page.goto('/funding', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Financiamiento' })).toBeVisible();

    expect(await page.getByRole('button', { name: /Añadir fuente/i }).count()).toBe(0);
    expect(await page.getByRole('button', { name: /Añadir convocatoria/i }).count()).toBe(0);
    await expect(page.getByText(/lo mantiene la Secretaría Técnica regional/i).first()).toBeVisible();
  });

  test('RF-001: la Secretaría Técnica sí puede mantenerlo, y la fila nueva la ven las demás', async ({
    page,
    context,
    browser,
  }) => {
    await entrarComo(context, 'mariaRegional', { baseURL: BASE });
    await page.goto('/funding', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Mantener el catálogo' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: /Añadir fuente/i })).toBeVisible();

    // El nombre lleva marca de tiempo porque `funding_source.name` es UNIQUE y
    // el catálogo NO tiene borrado, a propósito (0023: una convocatoria de la
    // que cuelga una postulación no puede desaparecer). Consecuencia asumida:
    // cada corrida deja una fila `AGENTE-M13 Fuente …` en la base de pruebas.
    // Se limpia con:
    //   DELETE FROM funding_source WHERE name LIKE 'AGENTE-M13 %';
    const nombre = `${PREFIJO} Fuente ${Date.now()}`;
    await page.getByRole('button', { name: /Añadir fuente/i }).click();
    await page.getByLabel(/Nombre de la fuente/i).fill(nombre);
    const pagina = page.getByLabel(/Página oficial/i);
    await pagina.fill('https://www.sercotec.cl/');
    // Misma carrera que en la pre-evaluación: `fill` y `click` sin esperar a
    // que el valor esté en el campo envía el formulario a medio llenar.
    await expect(pagina).toHaveValue('https://www.sercotec.cl/');
    await page.getByRole('button', { name: /^Añadir fuente$/i }).click();

    await expect(page.getByRole('status')).toContainText(/Fuente dada de alta/i, {
      timeout: 15_000,
    });

    // Y desde otra organización se ve el MISMO catálogo: es común, no una copia.
    const otra = await browser.newContext({ baseURL: BASE });
    await entrarComo(otra, 'rodrigo', { baseURL: BASE });
    const fuentes = await otra.request.get('/api/v1/funding/sources');
    expect(fuentes.status()).toBe(200);
    expect(JSON.stringify(await fuentes.json())).toContain(nombre);
    await otra.close();
  });

  test('la ficha no deja peticiones en rojo ni errores de consola', async ({ page, context }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });

    const fallos: string[] = [];
    const consola: string[] = [];
    page.on('response', (r) => {
      if (r.url().includes('/api/v1') && r.status() >= 400) fallos.push(`${r.status()} ${r.url()}`);
    });
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const origen = m.location()?.url ?? '';
      if (/favicon\.ico|React DevTools|\[HMR\]|Fast Refresh/i.test(`${m.text()} ${origen}`)) return;
      consola.push(`${m.text()} ${origen}`.trim());
    });

    await page.goto(`/projects/${proyectoId}`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Financiamiento', exact: true })).toBeVisible();

    expect(fallos, 'el API respondió con error en la ficha del proyecto').toEqual([]);
    expect(consola, 'errores en consola').toEqual([]);
  });
});

test.describe('M13 P0 — una pre-evaluación no es una adjudicación (RF-006, RF-012)', () => {
  /** La fila de la estimación y la fila del resultado oficial, ya en pantalla. */
  async function filas(page: import('@playwright/test').Page) {
    await page.goto(`/projects/${proyectoId}`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Financiamiento', exact: true })).toBeVisible({
      timeout: 15_000,
    });
    // Por su fundamento, no por posición: hay dos estimaciones y el orden lo
    // decide `created_at DESC`, que cambia según qué se sembró antes.
    const estimacion: Locator = page
      .getByTestId(/^pre-/)
      .filter({ hasText: 'Tiene inicio de actividades' })
      .first();
    const manual: Locator = page.getByTestId(/^pre-/).filter({ hasText: 'Revisado a mano' }).first();
    const oficial: Locator = page
      .getByTestId(/^app-/)
      .filter({ hasText: TITULO_ADJUDICADA })
      .first();
    await expect(estimacion).toBeVisible();
    await expect(manual).toBeVisible();
    await expect(oficial).toBeVisible();
    return { estimacion, manual, oficial };
  }

  test('la estimación se anuncia como no vinculante y no usa palabras de decisión', async ({
    page,
    context,
  }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    const { estimacion } = await filas(page);

    const texto = await estimacion.innerText();
    // El Badge se pinta en versalitas (text-transform), así que se compara sin caso.
    expect(texto).toMatch(/probable/i);
    expect(texto, 'la fila no se declara no vinculante').toMatch(/No vinculante/i);
    expect(texto, 'dice quién la hizo').toMatch(/Sugerido por IA/i);
    expect(
      texto,
      `la estimación usa vocabulario de decisión oficial: ${JSON.stringify(texto)}`,
    ).not.toMatch(VOCABULARIO_OFICIAL);

    // Y el aviso de cabecera, que es lo que lee quien no baja a la fila.
    await expect(page.getByText(/Estimaciones\./)).toBeVisible();
    await expect(page.getByText(/No vinculan a nadie/i)).toBeVisible();
  });

  test('RF-012: se distingue lo que sugirió la IA de lo que estimó una persona', async ({
    page,
    context,
  }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    const { estimacion, manual } = await filas(page);

    const deLaIa = await estimacion.innerText();
    const deUnaPersona = await manual.innerText();

    expect(deLaIa, 'la estimación de la IA no dice que lo es').toMatch(/Sugerido por IA/i);
    expect(deUnaPersona, 'la estimación manual se atribuye a la IA').not.toMatch(/Sugerido por IA/i);
    expect(deUnaPersona, 'la estimación manual no dice quién la hizo').toMatch(
      /Estimado por una persona/i,
    );
    // Las dos son estimaciones: las dos tienen que llevar el rótulo.
    expect(deUnaPersona).toMatch(/No vinculante/i);
    expect(deUnaPersona, 'usa vocabulario de decisión oficial').not.toMatch(VOCABULARIO_OFICIAL);
    expect(deUnaPersona).toMatch(/requiere revisi/i);
  });

  test('la estimación no ofrece fuente que comprobar; el resultado oficial sí', async ({
    page,
    context,
  }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    const { estimacion, oficial } = await filas(page);

    expect(
      await estimacion.getByRole('link').count(),
      'una estimación con enlace se lee como algo comprobable, y no lo es',
    ).toBe(0);

    const fuente = oficial.getByRole('link', { name: /Resultado oficial/i });
    await expect(fuente, 'el resultado oficial no enlaza a dónde se publicó').toHaveCount(1);
    await expect(fuente).toHaveAttribute('href', 'https://www.corfo.cl/resultados/2026-2');
  });

  test('el resultado oficial no usa palabras de estimación', async ({ page, context }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    const { oficial } = await filas(page);

    const texto = await oficial.innerText();
    expect(texto).toMatch(/adjudicado/i);
    expect(texto, 'registra el folio y la fecha de entrega').toMatch(/FOLIO-AGENTE-M13-1/);
    expect(
      texto,
      `el resultado oficial usa vocabulario de estimación: ${JSON.stringify(texto)}`,
    ).not.toMatch(VOCABULARIO_ESTIMACION);
  });
});

test.describe('M13 — criterios y estados (RF-007, RF-010)', () => {
  test('los tres estados de criterio se muestran, incluido «dudoso»', async ({ page, context }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    await page.goto(`/projects/${proyectoId}`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Financiamiento', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    const texto = await page
      .getByTestId(/^pre-/)
      .filter({ hasText: 'Tiene inicio de actividades' })
      .first()
      .innerText();
    expect(texto, 'falta un criterio cumplido').toMatch(/Inicio de actividades: cumplido/);
    expect(texto, 'falta un criterio faltante').toMatch(/Carta de compromiso: faltante/);
    // «Dudoso» es el que hace honesta la lista: sin él todo inseguro sería «cumplido».
    expect(texto, 'falta el criterio dudoso').toMatch(/Tamano de empresa: dudoso/);
  });

  test('una postulación sin entregar no se pinta como entregada', async ({ page, context }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    await page.goto(`/projects/${proyectoId}`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Financiamiento', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    const enPreparacion = page
      .getByTestId(/^app-/)
      .filter({ hasText: TITULO_EN_PREPARACION })
      .first();
    const texto = await enPreparacion.innerText();
    expect(texto).toMatch(/Aún sin entregar/i);
    expect(texto).toMatch(/En preparación/i);
    expect(
      texto,
      'una postulación sin presentar no puede mostrar resultado oficial',
    ).not.toMatch(VOCABULARIO_OFICIAL);
    // Antes se exigía CERO enlaces en la fila. Ya no vale: la fila enseña las
    // bases de la convocatoria (RF-003), que es un hecho comprobable. Lo que no
    // puede tener es enlace a un RESULTADO que no existe, y eso es lo que se
    // mide.
    expect(
      await enPreparacion.getByRole('link', { name: /Resultado oficial/i }).count(),
      'una postulación sin presentar enlaza a un resultado oficial',
    ).toBe(0);
  });

  test('un proyecto sin financiamiento lo dice, y no finge filas', async ({ page, context }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    await page.goto(`/projects/${proyectoVacioId}`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Financiamiento', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    await expect(page.getByText(/Todavía no hay financiamiento asociado/i)).toBeVisible();
    expect(await page.getByTestId(/^pre-/).count()).toBe(0);
    expect(await page.getByTestId(/^app-/).count()).toBe(0);
  });
});

/**
 * DEFECTOS ABIERTOS, escritos al revés a propósito.
 *
 * Estas dos afirman lo que la pantalla hace HOY, que está mal. Se leen raro y
 * esa es la intención: son verdes mientras el defecto siga ahí y se ponen ROJAS
 * el día que alguien lo arregle, que es justo cuando hay que venir a borrarlas.
 *
 * No llevan `test.fail()` a propósito. Con `test.fail()` un timeout del
 * localizador o una pantalla en blanco también cuentan como «falló, era lo
 * esperado», y el defecto quedaría documentado por una razón que no es la suya.
 * Escritas así, sólo hay una forma de que salgan verdes: que el defecto exista.
 */
test.describe('M13 — la sección dejó de ser de sólo lectura (RF-008, RF-010, RF-011)', () => {
  test('hay controles, y registrar una entrega cambia lo que se ve', async ({ page, context }) => {
    // Este test sustituye a uno escrito al revés, que afirmaba que la sección
    // NO tenía ningún control. Era cierto: `services/funding.ts` exportaba
    // createApplication / submitApplication / recordResult y no las llamaba
    // ningún componente.
    await entrarComo(context, 'rodrigo', { baseURL: BASE });

    // Se crea una postulación PROPIA de este test y no se toca
    // TITULO_EN_PREPARACION. Aprendido al ejecutarlo: reutilizarla la dejaba
    // «presentada» en la base y, en la corrida siguiente, el test que comprueba
    // que una postulación sin entregar no se pinta como entregada salía rojo
    // por culpa de éste. Un test que rompe a otro es un test roto.
    const convocatorias = await json<{ id: string }[]>(
      context.request,
      '/api/v1/funding/calls',
    );
    const titulo = `${PREFIJO} Entrega desde el navegador ${Date.now()}`;
    await post(context.request, `/api/v1/funding/calls/${convocatorias[0]!.id}/applications`, {
      title: titulo,
      projectId: proyectoId,
    });

    await page.goto(`/projects/${proyectoId}`, { waitUntil: 'networkidle' });

    const seccion = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Financiamiento', exact: true }) });
    await expect(seccion).toBeVisible({ timeout: 15_000 });
    await expect(seccion.getByTestId(/^pre-/).first()).toBeVisible();

    const enPreparacion = seccion.getByTestId(/^app-/).filter({ hasText: titulo }).first();
    await expect(enPreparacion).toBeVisible();

    await enPreparacion.getByRole('button', { name: /Registrar entrega/i }).click();
    await enPreparacion.getByLabel(/Fecha en que se presentó/i).fill('2026-09-02');
    const folio = enPreparacion.getByLabel(/Folio/i);
    await folio.fill('FOLIO-AGENTE-M13-2');
    await expect(folio).toHaveValue('FOLIO-AGENTE-M13-2');
    await enPreparacion.getByRole('button', { name: /^Registrar entrega$/i }).click();

    // La fecha que se ve es la que se escribió: sin desplazamiento de un día.
    const yaEntregada = seccion.getByTestId(/^app-/).filter({ hasText: titulo }).first();
    await expect(yaEntregada).toContainText(/Entregada el 02-09-2026/, { timeout: 15_000 });
    await expect(yaEntregada).toContainText(/FOLIO-AGENTE-M13-2/);
    // Y ahora ofrece la siguiente acción, no la anterior.
    await expect(
      yaEntregada.getByRole('button', { name: /Registrar resultado oficial/i }),
    ).toBeVisible();
  });

  test('RF-002/RF-003: la postulación enseña el instrumento y las bases que sí se pueden mirar', async ({
    page,
    context,
  }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    await page.goto(`/projects/${proyectoId}`, { waitUntil: 'networkidle' });
    const oficial = page.getByTestId(/^app-/).filter({ hasText: TITULO_ADJUDICADA }).first();
    await expect(oficial).toBeVisible({ timeout: 15_000 });
    await expect(oficial).toContainText(/Instrumento: /);
    await expect(oficial.getByRole('link', { name: /Bases de la convocatoria/i })).toHaveCount(1);
  });
});

test.describe('M13 — lo que estaba abierto y se cerró el mismo día', () => {
  /**
   * Estos dos nacieron escritos AL REVÉS: afirmaban que el defecto seguía ahí,
   * para que el día que alguien lo arreglara el spec se pusiera rojo y nadie
   * pudiera darlo por cerrado sin tocarlos. Los dos vivían en archivos
   * compartidos —SideNav.tsx y services/labels.ts— que el ciclo de módulos no
   * podía tocar. Al aplicarlos se pusieron rojos, como estaba previsto, y aquí
   * están dados la vuelta: la cobertura se queda, la afirmación cambia de signo.
   */
  test('se llega a Financiamiento desde la navegación, no tecleando la URL', async ({
    page,
    context,
  }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    // «Mi trabajo» es '/mi-trabajo' desde el 07-09-2026; '/' es la landing pública.
    await page.goto('/mi-trabajo', { waitUntil: 'networkidle' });

    const enlace = page.getByRole('link', { name: /financiamiento/i }).first();
    await expect(enlace, 'sin entrada en el menú, la pantalla no existe para una persona').toBeVisible();

    await enlace.click();
    // Presupuesto de navegación y no de aserción: ver `busqueda.spec.ts`.
    await page.waitForURL(/\/funding/);
  });

  test('el historial traduce los eventos de M13 en vez de enseñar su identificador', async ({
    page,
    context,
  }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    await page.goto(`/projects/${proyectoId}`, { waitUntil: 'networkidle' });

    const historial = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Historial' }) });
    await expect(historial).toBeVisible({ timeout: 15_000 });
    // Los de M05 ya estaban traducidos: la comparación es lo que hacía ver el hueco.
    await expect(historial.getByText('Proyecto creado')).toBeVisible();

    const texto = await historial.innerText();
    expect(
      texto,
      'se cuela un identificador crudo: falta su entrada en AUDIT_LABEL',
    ).not.toMatch(/Funding[A-Z]/);
    // Y el vocabulario de los dos P0 se respeta también aquí: una
    // pre-evaluación se «registra», nunca se «aprueba».
    expect(texto).toMatch(/Pre-evaluación registrada \(no vinculante\)|Postulación abierta/);
  });
});

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * LOS TRES REQUISITOS QUE ESTE CICLO SACÓ DE «SÓLO CURL»
 *
 * RF-009, RF-013 y RF-005 tenían el API entero y probado por los dos lados, y
 * ninguna pantalla. Un requisito que sólo se puede ejercer con curl no está
 * entregado, así que lo que se mide aquí es el camino completo: formulario →
 * API real → lo que se ve después. Los tests de componente doblan el servicio;
 * éstos son los únicos que comprueban que la ruta, el cuerpo y el 201 existen
 * de verdad.
 *
 * Cada uno se crea SU postulación con marca de tiempo y no toca las del resto
 * del archivo. Aprendido en este mismo spec: reutilizar TITULO_EN_PREPARACION
 * la dejaba «presentada» y rompía al test siguiente. Consecuencia asumida: cada
 * corrida deja filas `AGENTE-M13 …` en la base de pruebas. Se limpian con:
 *   DELETE FROM funding_application WHERE title     LIKE 'AGENTE-M13 %';
 *   DELETE FROM funding_prescreen   WHERE rationale LIKE 'AGENTE-M13 %';
 * ─────────────────────────────────────────────────────────────────────────────
 */

/** Crea una postulación propia del test y devuelve su fila ya en pantalla. */
async function postulacionPropia(
  page: import('@playwright/test').Page,
  context: import('@playwright/test').BrowserContext,
  etiqueta: string,
): Promise<Locator> {
  const convocatorias = await json<{ id: string }[]>(context.request, '/api/v1/funding/calls');
  const titulo = `${PREFIJO} ${etiqueta} ${Date.now()}`;
  await post(context.request, `/api/v1/funding/calls/${convocatorias[0]!.id}/applications`, {
    title: titulo,
    projectId: proyectoId,
  });
  await page.goto(`/projects/${proyectoId}`, { waitUntil: 'networkidle' });
  const fila = page.getByTestId(/^app-/).filter({ hasText: titulo }).first();
  await expect(fila).toBeVisible({ timeout: 15_000 });
  return fila;
}

test.describe('M13 — RF-009: la checklist de una postulación', () => {
  test('se escribe qué falta, se ve que falta, y marcarlo lo dice', async ({ page, context }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    const fila = await postulacionPropia(page, context, 'Checklist en el navegador');

    // Nace sin checklist y lo DICE, en vez de dar por bueno lo que nadie escribió.
    await expect(fila).toContainText(/todavía no tiene checklist/i);

    await fila.getByRole('button', { name: /Añadir ítem/i }).click();
    const queFalta = fila.getByLabel(/Qué hace falta/i);
    await queFalta.fill('Carta de compromiso');
    await expect(queFalta).toHaveValue('Carta de compromiso');
    await fila.getByRole('button', { name: /^Añadir a la checklist$/ }).click();

    const resumen = fila.getByTestId('checklist-resumen');
    await expect(resumen).toContainText(/Falta 1 de 1 obligatorio/i, { timeout: 15_000 });

    // `.check()` NO sirve aquí, y el motivo es una decisión del componente, no
    // un defecto: la casilla NO se marca de forma optimista. Sólo cambia cuando
    // el API ha aceptado y la lista se ha vuelto a pedir, así que Playwright
    // —que comprueba el estado justo después del clic— dice «clicking the
    // checkbox did not change its state». Se hace clic y se espera al efecto,
    // que además es lo que importa: que el servidor lo haya guardado.
    const casilla = fila.getByRole('checkbox', { name: 'Carta de compromiso' });
    await casilla.click();
    await expect(resumen).toContainText(/El obligatorio está listo/i, { timeout: 15_000 });

    // Y el otro lado, contra el API de verdad: desmarcar vuelve a decir que
    // falta. Sin esto, un PATCH que mandase siempre `done: true` se vería igual
    // de bien.
    await casilla.click();
    await expect(resumen).toContainText(/Falta 1 de 1 obligatorio/i, { timeout: 15_000 });
  });

  test('un ítem opcional no cuenta como bloqueo para presentar', async ({ page, context }) => {
    // El defecto que esto descarta: contar todos los ítems en vez de los
    // obligatorios. Tres opcionales taparían el único que impide presentar.
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    const fila = await postulacionPropia(page, context, 'Checklist opcional');

    await fila.getByRole('button', { name: /Añadir ítem/i }).click();
    await fila.getByLabel(/Qué hace falta/i).fill('Foto del predio');
    await fila.getByLabel(/Obligatorio para presentar/i).uncheck();
    await fila.getByRole('button', { name: /^Añadir a la checklist$/ }).click();

    const resumen = fila.getByTestId('checklist-resumen');
    await expect(resumen).toBeVisible({ timeout: 15_000 });
    await expect(resumen).toContainText(/Ningún ítem está marcado como obligatorio/i);
    await expect(
      resumen,
      'sin obligatorios que comprobar no hay visto bueno que dar',
    ).not.toContainText(/listo/i);
    // Y el ítem existe: lo que falta es el bloqueo, no la fila.
    await expect(fila.getByRole('checkbox', { name: 'Foto del predio' })).toBeVisible();
  });
});

test.describe('M13 — RF-013: con quién se postula', () => {
  test('se suma una parte con su papel, y no se repite en el mismo papel', async ({
    page,
    context,
  }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    const fila = await postulacionPropia(page, context, 'Partes en el navegador');

    await expect(fila).toContainText(/todavía no se ha declarado con quién/i);

    await fila.getByRole('button', { name: /Sumar parte/i }).click();
    const organizaciones = fila.getByLabel('Organización');
    // La primera opción es el marcador de posición; la segunda, la primera
    // organización real del directorio.
    const org = await organizaciones.locator('option').nth(1).getAttribute('value');
    await organizaciones.selectOption(org!);
    await fila.getByLabel(/Papel en esta postulación/i).selectOption('asesor');
    await fila.getByRole('button', { name: /^Sumar a la postulación$/ }).click();

    const parte = fila.getByTestId(`parte-${org}-asesor`);
    await expect(parte).toBeVisible({ timeout: 15_000 });
    // El papel se ve: es LO que pide el requisito, no el nombre a secas.
    await expect(parte).toContainText('Asesor');

    // La pareja (organización, papel) ya existe. El API la aceptaría con un 201
    // y `ON CONFLICT DO NOTHING` no escribiría nada: la pantalla no puede
    // ofrecer un botón que anunciaría algo que no ocurre.
    await fila.getByRole('button', { name: /Sumar parte/i }).click();
    await fila.getByLabel('Organización').selectOption(org!);
    await fila.getByLabel(/Papel en esta postulación/i).selectOption('asesor');
    await expect(fila.getByRole('button', { name: /^Sumar a la postulación$/ })).toBeDisabled();
    await expect(fila).toContainText(/ya consta como/i);

    // El otro lado: la MISMA organización con otro papel sí se puede sumar.
    await fila.getByLabel(/Papel en esta postulación/i).selectOption('financiador');
    await expect(fila.getByRole('button', { name: /^Sumar a la postulación$/ })).toBeEnabled();
    await fila.getByRole('button', { name: /^Sumar a la postulación$/ }).click();
    await expect(fila.getByTestId(`parte-${org}-financiador`)).toBeVisible({ timeout: 15_000 });

    // Y quitar una quita SÓLO ésa: la clave de 0018 son los tres campos.
    await fila
      .getByTestId(`parte-${org}-financiador`)
      .getByRole('button', { name: /Quitar/i })
      .click();
    await expect(fila.getByTestId(`parte-${org}-financiador`)).toHaveCount(0, { timeout: 15_000 });
    await expect(fila.getByTestId(`parte-${org}-asesor`)).toBeVisible();
  });
});

test.describe('M13 — RF-005: registrar una pre-evaluación desde la pantalla', () => {
  test('el formulario avisa antes de escribir, y lo que nace es una estimación', async ({
    page,
    context,
  }) => {
    await entrarComo(context, 'rodrigo', { baseURL: BASE });
    await page.goto(`/projects/${proyectoId}`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Financiamiento', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    await page.getByRole('button', { name: /^Registrar pre-evaluación$/ }).click();
    const formulario = page.getByTestId('preevaluacion-formulario');
    await expect(formulario).toBeVisible();

    // RF-006 ANTES de rellenar nada: quien va a escribir tiene que saber ya que
    // esto no decide. Si el aviso llegara con el acuse de recibo, habría
    // rellenado el formulario creyendo otra cosa.
    await expect(formulario).toContainText(/no vincula a nadie/i);
    expect(
      await formulario.innerText(),
      'el formulario ofrece vocabulario de decisión oficial',
    ).not.toMatch(/aprob|adjudic|rechaz/i);

    await formulario.getByLabel('Convocatoria').selectOption({ index: 1 });

    // El fundamento corto no pasa. El control real es el 400 del API
    // (MIN_FUNDAMENTO = 20); esto sólo evita el viaje, y se prueba por los dos
    // lados para que no sea un botón deshabilitado por casualidad.
    const boton = formulario.getByRole('button', { name: /^Registrar pre-evaluación/ });
    await formulario.getByLabel(/Por qué se estima eso/i).fill('Encaja.');
    await expect(boton).toBeDisabled();

    const fundamento = `${PREFIJO} estimacion escrita desde el navegador ${Date.now()}`;
    await formulario.getByLabel(/Por qué se estima eso/i).fill(fundamento);
    await expect(boton).toBeEnabled();

    // Se escribe el criterio y NO se toca su estado: tiene que salir «dudoso».
    // `exact` obligatorio: «Estado del criterio 1» y «Nota del criterio 1»
    // contienen la subcadena «criterio 1», y sin él el localizador resuelve a
    // tres elementos.
    const criterio = formulario.getByLabel('Criterio 1', { exact: true });
    await criterio.fill('Tamano de empresa');
    /*
     * Se espera a que el valor ESTE en el campo antes de enviar: `fill` seguido
     * de `click` es una carrera con el estado de React.
     *
     * OJO CON LA ATRIBUCION. Esta guarda se anadio el 10-09-2026 creyendo que
     * explicaba el fallo de Actions «un criterio que nadie comprobo salio como
     * cumplido». NO era eso: el 11-09 volvio a caer CON la guarda puesta, y la
     * traza del run 34616159337 muestra el criterio viajando intacto dentro del
     * POST. La causa real esta mas abajo, en la espera de los criterios, que
     * llegan en una segunda peticion. Se conserva porque la carrera que describe
     * es real, pero no es la que tumbaba el test.
     */
    await expect(criterio).toHaveValue('Tamano de empresa');
    await boton.click();

    const nueva = page.getByTestId(/^pre-/).filter({ hasText: fundamento }).first();
    await expect(nueva).toBeVisible({ timeout: 15_000 });

    /*
     * Los criterios llegan en una SEGUNDA peticion —GET /prescreens/:id/criteria—
     * POSTERIOR a que la tarjeta ya sea visible. `innerText()` es una foto unica
     * y no reintenta: en un runner lento la foto sale antes de que lleguen.
     *
     * Medido el 11-09-2026 sobre la traza del fallo en Actions (run 34616159337):
     * el POST devolvio 201 a las 15:33:33.220 SIN criterios en el cuerpo, el GET
     * de criterios salio a las 15:33:33.325 y quedo en vuelo (status -1) cuando
     * la asercion ya habia fallado. Reproducido en local retrasando SOLO esa
     * peticion 2,5 s: mismo mensaje y mismo texto recibido que en Actions.
     *
     * Esta espera REINTENTANTE es la que ancla la foto. No es solo estabilidad:
     * sin ella la negativa de VT-TST-AI-FUND-001 —que la estimacion no use
     * vocabulario de decision oficial— se evaluaba sobre un texto al que le
     * faltaban los criterios, y pasaba sin haberlos mirado.
     */
    await expect(nueva, 'un criterio que nadie comprobo salio como cumplido').toContainText(
      'Tamano de empresa: dudoso',
      // El mismo margen que el toBeVisible de arriba. Es SEGURO, no medido:
      // el presupuesto del test (30 s por defecto) se agota antes que estos
      // 15 s, asi que un retraso lo bastante grande para distinguir 5_000 de
      // 15_000 tumba el test igual. Lo medido es el reintento en si.
      { timeout: 15_000 },
    );

    const texto = await nueva.innerText();
    expect(texto, 'la estimación recién creada no se declara no vinculante').toMatch(
      /No vinculante/i,
    );
    // Por omisión: una persona, y la conclusión cauta. Las dos cosas viajaron
    // hasta la base y volvieron.
    expect(texto).toMatch(/Estimado por una persona/i);
    expect(texto).toMatch(/Requiere revisión/i);
    expect(
      texto,
      `la estimación usa vocabulario de decisión oficial: ${JSON.stringify(texto)}`,
    ).not.toMatch(VOCABULARIO_OFICIAL);
    // Y sigue sin enlace: lo que se puede comprobar es un resultado oficial.
    expect(await nueva.getByRole('link').count()).toBe(0);
  });

  /*
   * #229, QA en Chrome. La pre-evaluación es el alta más alta de la ficha
   * (aviso + cuatro campos + criterios). Con el mensaje de error encima de los
   * botones y el foco llevado al primer campo con `focus()`, la vista subía al
   * campo y el mensaje quedaba bajo el borde: top 979 de 900 a 1440, 1199 de
   * 844 a 390. Se fuerza un 4xx para no depender de qué rechace el API hoy, y
   * se mide en los dos anchos.
   */
  for (const ancho of [
    { nombre: '1440', width: 1440, height: 900 },
    { nombre: '390', width: 390, height: 844 },
  ]) {
    test(`un rechazo del API deja el mensaje a la vista y el foco en el primer campo (${ancho.nombre})`, async ({
      page,
      context,
    }) => {
      await page.setViewportSize({ width: ancho.width, height: ancho.height });
      await entrarComo(context, 'rodrigo', { baseURL: BASE });
      await page.route('**/api/v1/funding/calls/*/prescreens', (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({
              status: 400,
              contentType: 'application/json',
              body: JSON.stringify({
                error: {
                  code: 'VT_VALIDATION',
                  message: 'El fundamento necesita más detalle: explica por qué se estima eso.',
                },
              }),
            })
          : route.continue(),
      );
      await page.goto(`/projects/${proyectoId}`, { waitUntil: 'networkidle' });

      await page.getByRole('button', { name: /^Registrar pre-evaluación$/ }).click();
      const formulario = page.getByTestId('preevaluacion-formulario');
      await expect(formulario).toBeVisible();
      await formulario.getByLabel('Convocatoria').selectOption({ index: 1 });
      await formulario
        .getByLabel(/Por qué se estima eso/i)
        .fill(`${PREFIJO} fundamento que el API simulado rechaza ${Date.now()}`);
      await formulario.getByRole('button', { name: /^Registrar pre-evaluación/ }).click();

      const alerta = formulario.getByRole('alert');
      await expect(alerta).toContainText('explica por qué se estima eso');
      await expect(alerta, 'el mensaje de error quedó fuera de la vista').toBeInViewport();
      await expect(formulario.getByLabel('Convocatoria')).toBeFocused();
      await expect(formulario.getByLabel('Convocatoria')).toBeInViewport();
    });
  }
});
