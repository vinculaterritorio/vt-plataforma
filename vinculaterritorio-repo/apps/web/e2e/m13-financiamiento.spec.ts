/**
 * M13 — Financiamiento y fomento, abierto en el navegador. Persona: Rodrigo
 * Pérez, representante_empresarial en Agrícola Las Vegas Ltda.
 *
 * Lo primero que este spec establece es POR DÓNDE SE ENTRA, porque no era
 * evidente: **no hay ninguna ruta `/funding`** ni ningún ítem de navegación que
 * diga «Financiamiento». La única puerta es
 *
 *     Proyectos → ficha de un proyecto → sección «Financiamiento»
 *
 * y por eso el primer test la recorre haciendo clic, en vez de saltar por URL:
 * un `page.goto('/projects/<id>')` habría dado verde aunque la pantalla fuera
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
 * `AUTH_DEV_LOGIN`), y es idempotente: reutiliza lo que ya exista. La única
 * pieza que no puede crear es la CONVOCATORIA —el catálogo de M13 no tiene
 * ninguna ruta de escritura, ni de plataforma ni de organización—, así que si
 * falta, el spec se detiene diciendo exactamente eso.
 */
import { test, expect, type APIRequestContext, type Locator } from '@playwright/test';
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
  const contexto = await browser.newContext({ baseURL: 'http://localhost:3000' });
  await entrarComo(contexto, 'rodrigo');
  const api = contexto.request;

  try {
    // La convocatoria no se puede crear por ninguna ruta del producto.
    const convocatorias = await json<{ id: string; name: string }[]>(
      api,
      '/api/v1/funding/calls',
    );
    if (convocatorias.length === 0) {
      throw new Error(
        'No hay ninguna convocatoria en el catálogo y M13 no expone forma de crearla: ' +
          'funding_source/instrument/call sólo tienen GRANT SELECT para vt_app_runtime y ' +
          'no hay endpoint de alta. Siembra una como vt_migrator antes de correr esto.',
      );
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
  test('la única puerta es Proyectos → ficha → «Financiamiento»', async ({ page, context }) => {
    await entrarComo(context, 'rodrigo');

    // No hay pantalla propia: se comprueba, no se supone.
    const suelta = await page.goto('/funding');
    expect(suelta?.status(), '/funding existe: este spec habría que reescribirlo').toBe(404);

    await page.goto('/', { waitUntil: 'networkidle' });
    const enlaceFinanciamiento = page.getByRole('link', { name: /financiamiento|fomento/i });
    expect(
      await enlaceFinanciamiento.count(),
      'apareció un acceso directo a financiamiento en la navegación',
    ).toBe(0);

    // El recorrido que sí existe, a golpe de clic.
    await page.getByRole('link', { name: 'Proyectos', exact: true }).click();
    await expect(page).toHaveURL(/\/projects$/);
    await page.getByRole('link', { name: TITULO_PROYECTO }).first().click();

    await expect(page).toHaveURL(new RegExp(`/projects/${proyectoId}`));
    await expect(page.getByRole('heading', { name: 'Financiamiento', exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId(/^pre-/).first()).toBeVisible();
  });

  test('la ficha no deja peticiones en rojo ni errores de consola', async ({ page, context }) => {
    await entrarComo(context, 'rodrigo');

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
    await entrarComo(context, 'rodrigo');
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
    await entrarComo(context, 'rodrigo');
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
    await entrarComo(context, 'rodrigo');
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
    await entrarComo(context, 'rodrigo');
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
    await entrarComo(context, 'rodrigo');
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
    await entrarComo(context, 'rodrigo');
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
    expect(await enPreparacion.getByRole('link').count()).toBe(0);
  });

  test('un proyecto sin financiamiento lo dice, y no finge filas', async ({ page, context }) => {
    await entrarComo(context, 'rodrigo');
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
test.describe('M13 — defectos abiertos (esta sección debería quedarse vacía)', () => {
  test('DEFECTO: la sección de financiamiento es de sólo lectura', async ({ page, context }) => {
    await entrarComo(context, 'rodrigo');
    await page.goto(`/projects/${proyectoId}`, { waitUntil: 'networkidle' });

    const seccion = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Financiamiento', exact: true }) });
    await expect(seccion).toBeVisible({ timeout: 15_000 });
    // Que la sección esté pintada de verdad, y no vacía por otro motivo.
    await expect(seccion.getByTestId(/^pre-/).first()).toBeVisible();

    // RF-005/008/009/010/011/013: pre-evaluar, abrir la postulación, la
    // checklist, registrar la presentación, el resultado y las partes.
    // `services/funding.ts` exporta esas llamadas y NO las usa ningún componente.
    const controles =
      (await seccion.getByRole('button').count()) + (await seccion.locator('form').count());
    expect(
      controles,
      'ya hay controles en la sección: si M13 ganó interfaz, borra este test',
    ).toBe(0);
  });

  test('DEFECTO: el historial muestra los eventos de M13 sin traducir', async ({
    page,
    context,
  }) => {
    await entrarComo(context, 'rodrigo');
    await page.goto(`/projects/${proyectoId}`, { waitUntil: 'networkidle' });

    const historial = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Historial' }) });
    await expect(historial).toBeVisible({ timeout: 15_000 });
    // Los de M05 sí están traducidos: la comparación es lo que hace ver el hueco.
    await expect(historial.getByText('Proyecto creado')).toBeVisible();

    // `auditEventLabel` devuelve el eventType crudo cuando no hay traducción, y
    // AUDIT_LABEL no tiene ninguna entrada Funding*.
    const texto = await historial.innerText();
    expect(
      texto,
      'ya no se cuelan identificadores Funding* en el historial: borra este test',
    ).toMatch(/FundingPrescreenRecorded|FundingApplicationOpened/);
  });
});
