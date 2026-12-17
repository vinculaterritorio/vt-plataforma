/**
 * #289 (punto 1) — la alerta de una acción queda A LA VISTA y con el foco.
 *
 * Tres pantallas pintan el error arriba del todo, y el formulario que lo
 * provoca vive en una fila de una lista: con la lista larga, quien enviaba no
 * veía nada —la vista seguía abajo, en la fila— y el lector de pantalla lo
 * anunciaba sin que la pantalla se moviera. El arreglo es el gancho
 * `useAlertaALaVista` (`src/lib/`), que usan las tres:
 *
 *   · /agreements      «Terminar» un convenio        (AgreementsList)
 *   · /internships     «Descartar» una postulación    (InternshipsList)
 *   · /challenges/[id] «Proponer» una capacidad       (ChallengeMatching)
 *
 * Hasta hoy sólo estaba probado en jsdom (`alerta-a-la-vista.test.tsx`), que no
 * maqueta ni desplaza: allí «a la vista» es que se LLAMÓ a `scrollIntoView`.
 * Esto lo mide donde hay ventana, con `toBeInViewport()`, que es lo que pide el
 * criterio de la issue. El patrón es el de /funding (`m13-financiamiento.spec.ts`).
 *
 * ─── Cómo se consigue la lista larga, sin sembrar nada ──────────────────────
 * Sólo se mide MAQUETACIÓN y FOCO, así que el API se sirve desde aquí con
 * `page.route`, como en `admin-users-ancho.spec.ts`: una sesión con contexto y
 * treinta filas. La cookie `vt_sid` es de relleno —el middleware sólo mira que
 * exista— y ninguna petición llega al API ni a la base: no hay nada que
 * retirar al terminar. El envío es FORZADO (`requestSubmit`, con el botón
 * apagado por el mínimo de #280): la pantalla avisa sin llamar al API.
 *
 * ─── El lado que debe fallar ────────────────────────────────────────────────
 * Cada caso comprueba ANTES de enviar que el sitio de la alerta está fuera de
 * la vista: sin eso, una lista corta pondría la prueba en verde sin que el
 * gancho hiciera nada. Y se midió por mutación sobre el gancho (05-10-2026):
 *
 *   · sin `focus()`:                    6 de 6 fallan, por el foco;
 *   · sin `focus()` ni `scrollIntoView`: 6 de 6 fallan, por «fuera de la vista»;
 *   · sin `scrollIntoView` SOLO:         6 de 6 PASAN. En Chromium `focus()` ya
 *     trae a la vista lo que enfoca, así que hoy el `scrollIntoView` del gancho
 *     no es lo que sostiene esta prueba. No se quita por eso: es lo que dice
 *     «sin animar y lo mínimo» aunque el navegador cambie cómo desplaza al
 *     enfocar. Pero que conste que esta prueba no lo vigila por separado.
 */
import { test, expect, type Page, type Route } from "@playwright/test";
import { URL_WEB } from "./entorno";

const ORG = "00000000-0000-4000-8000-0000000000a1";
const CUANTAS = 30;
const numeradas = <T>(hacer: (i: number) => T): T[] => Array.from({ length: CUANTAS }, (_, i) => hacer(i + 1));
const dos = (i: number) => String(i).padStart(2, "0");

const SESION = {
  identityId: "00000000-0000-4000-8000-000000000998",
  displayName: "Persona de prueba",
  activeContext: {
    membershipId: "00000000-0000-4000-8000-0000000000b1",
    organizationId: ORG,
    organizationName: "Universidad de prueba",
    role: "gestor_institucional",
  },
  availableContexts: 1,
  contextState: "ACTIVE",
  platformAdmin: false,
  actingOrganization: null,
};

const CONVENIOS = numeradas((i) => ({
  id: `ag-${dos(i)}`,
  title: `Convenio de prueba número ${dos(i)}`,
  kind: "marco",
  summary: null,
  signedOn: "2026-01-10",
  validFrom: "2026-02-01",
  validUntil: "2027-12-31",
  status: "vigente",
  effectiveStatus: "vigente",
  terminatedOn: null,
  terminationNote: null,
  createdAt: "2026-01-10T00:00:00.000Z",
}));

const OPORTUNIDADES = numeradas((i) => ({
  id: `op-${dos(i)}`,
  organizationId: ORG,
  organizationName: "Universidad de prueba",
  kind: "practica",
  title: `Práctica de prueba número ${dos(i)}`,
  description: null,
  vacancies: 1,
  startsOn: null,
  endsOn: null,
  applicationsCloseOn: "2099-12-31",
  subjectType: null,
  subjectId: null,
  status: "publicada",
}));

const postulacionDe = (opportunityId: string) => [
  {
    id: `ap-${opportunityId}`,
    opportunityId,
    applicantName: "Ana Soto",
    applicantOrganizationName: "Otra universidad",
    motivation: "Interés en cadena de frío.",
    status: "postulada",
    selectedAt: null,
    rejectedReason: null,
    createdAt: "2026-09-01T00:00:00.000Z",
  },
];

const DESAFIO = {
  id: "ch-1",
  needId: null,
  title: "Pérdidas de agua en canales de riego",
  objective: "Reducir la pérdida en un 30%",
  scope: "Comuna de San Carlos",
  // Publicado: desde #344 (05b2610) la ficha sólo ofrece proponer candidatas
  // cuando el desafío ya se envió a matching; en `admissible` no hay «Buscar».
  status: "published",
  visibility: "ecosystem",
  // El API lo envía siempre; desde #350 la ficha sólo trata como propio el
  // desafío que lo trae en `true` (falla cerrado con el campo ausente).
  ownedByActiveOrganization: true,
  // #352: la herramienta completa (buscar, proponer) sólo se monta para quien
  // GESTIONA el matching, y eso lo dice el servidor. Sin el campo, la dueña ve
  // la lista corta en lectura y aquí no habría «Buscar» que medir.
  matchingAccess: "manage",
  priority: null,
  infoRequest: null,
  infoRequestedAt: null,
  reviewedAt: null,
  sentToMatchingAt: "2026-09-02T10:00:00.000Z",
  closedAt: null,
  closureReason: null,
  createdAt: "2026-09-01T10:00:00.000Z",
};

const CANDIDATOS = numeradas((i) => ({
  id: `cand-${dos(i)}`,
  challengeId: "ch-1",
  capabilityId: `cap-${dos(i)}`,
  capabilityTitle: `Capacidad candidata número ${dos(i)}`,
  subjectType: "organizacion",
  organizationName: "Agrícola de prueba",
  origin: "manual",
  rationale: "Tiene planta de frío cerca del territorio del desafío.",
  score: null,
  status: "propuesto",
  shortlistedAt: null,
  discardedReason: null,
  invitationId: null,
  invitationStatus: null,
  invitationExpiresAt: null,
  createdAt: "2026-09-05T00:00:00.000Z",
}));

const COMPATIBLES = numeradas((i) => ({
  capabilityId: `comp-${dos(i)}`,
  title: `Capacidad compatible número ${dos(i)}`,
  organizationName: "Cooperativa de prueba",
  description: null,
  validationStatus: "validada",
}));

/** Lo que el API «responde». Lo que no está aquí, una lista vacía. */
function responder(ruta: string): { cuerpo: unknown; total?: number } {
  if (ruta === "/session") return { cuerpo: SESION };
  if (ruta === "/contexts") return { cuerpo: [SESION.activeContext] };
  if (ruta === "/agreements") return { cuerpo: CONVENIOS, total: CUANTAS };
  if (ruta === "/internships/opportunities") return { cuerpo: OPORTUNIDADES, total: CUANTAS };
  const postulaciones = /^\/internships\/opportunities\/([^/]+)\/applications$/.exec(ruta);
  if (postulaciones) return { cuerpo: postulacionDe(postulaciones[1]!) };
  if (ruta === "/challenges/ch-1") return { cuerpo: DESAFIO };
  if (ruta === "/challenges/ch-1/candidates") return { cuerpo: CANDIDATOS };
  if (ruta === "/challenges/ch-1/compatible-capabilities") return { cuerpo: COMPATIBLES };
  // #421: la ficha pide tiempos por estado. `[]` tumba la pantalla
  // (`tiempos.tramos.length` sobre un array). Vacío de verdad = tramos [].
  if (ruta === "/audit/challenge/ch-1/times") {
    return { cuerpo: { cicloHoras: null, tramos: [] } };
  }
  if (ruta === "/audit/challenge/ch-1") return { cuerpo: [] };
  if (ruta === "/funding/prescreens") return { cuerpo: [] };
  if (ruta.startsWith("/funding/calls")) return { cuerpo: [], total: 0 };
  if (ruta === "/capability-taxonomy") return { cuerpo: [] };
  if (ruta.startsWith("/projects")) return { cuerpo: [], total: 0 };
  // Tablero de prácticas: no devolver `[]` (tumba `.embudo.map`).
  if (ruta.startsWith("/analytics/")) {
    return {
      cuerpo: {
        kind: "analitica_practicas",
        aviso: "Maqueta e2e",
        embudo: [],
        tasaTermino: null,
        notas: { p50: null, p90: null, n: 0, histograma: [] },
        horas: { p50: null, p90: null, n: 0, histograma: [] },
      },
    };
  }
  return { cuerpo: [] };
}

/** Las escrituras que llegaron al API: tiene que quedarse vacía. */
async function servir(page: Page, baseURL: string | undefined): Promise<string[]> {
  const escrituras: string[] = [];
  await page.context().addCookies([{ name: "vt_sid", value: "relleno-de-maquetacion", url: baseURL ?? URL_WEB }]);
  await page.route("**/api/v1/**", async (route: Route) => {
    const peticion = route.request();
    const ruta = new URL(peticion.url()).pathname.replace(/^\/api\/v1/, "");
    if (peticion.method() !== "GET") escrituras.push(`${peticion.method()} ${ruta}`);
    const { cuerpo, total } = responder(ruta);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: total === undefined ? {} : { "X-Total-Count": String(total), "Access-Control-Expose-Headers": "X-Total-Count" },
      body: JSON.stringify(cuerpo),
    });
  });
  return escrituras;
}

interface Caso {
  nombre: string;
  ruta: string;
  /** Deja abierto el formulario de la ÚLTIMA fila y devuelve su campo. */
  abrir: (page: Page) => Promise<ReturnType<Page["getByLabel"]>>;
  /** El mínimo que dice la alerta (el número viene de `@vt/contracts`; aquí sólo la frase). */
  alerta: RegExp;
}

const CASOS: Caso[] = [
  {
    nombre: "convenios · «Terminar»",
    ruta: "/agreements",
    abrir: async (page) => {
      const ultima = page.getByTestId(`ag-ag-${CUANTAS}`);
      await ultima.getByRole("button", { name: "Terminar", exact: true }).click();
      return page.getByLabel(/Por qué se termina/);
    },
    alerta: /El motivo del término necesita al menos \d+ caracteres/,
  },
  {
    nombre: "prácticas · «Descartar»",
    ruta: "/internships",
    abrir: async (page) => {
      // M07: Descartar sólo aparece tras expandir la oportunidad (postulaciones lazy).
      await page.getByRole("button", { name: /Ver detalle/i }).last().click();
      const descartar = page.getByRole("button", { name: "Descartar", exact: true }).last();
      await expect(descartar).toBeVisible({ timeout: 15_000 });
      await descartar.click();
      return page.getByLabel(/Por qué se descarta/);
    },
    alerta: /necesita al menos \d+ caracteres/,
  },
  {
    nombre: "matching · «Proponer»",
    ruta: "/challenges/ch-1",
    abrir: async (page) => {
      const buscar = page.getByRole("form", { name: /Buscar capacidades/i }).getByRole("button", {
        name: /^buscar$/i,
      });
      await buscar.click();
      const proponer = page.getByRole("button", { name: /Proponer como candidata/ }).last();
      await expect(proponer).toBeVisible({ timeout: 15_000 });
      await proponer.click();
      return page.getByLabel(/Por qué esta capacidad sirve/);
    },
    alerta: /necesita al menos \d+ caracteres/,
  },
];

for (const ancho of [
  { nombre: "1440", width: 1440, height: 900 },
  { nombre: "390", width: 390, height: 844 },
]) {
  for (const caso of CASOS) {
    test(`#289 · ${caso.nombre}: con la lista larga, la alerta queda a la vista y con el foco (${ancho.nombre})`, async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize({ width: ancho.width, height: ancho.height });
      const escrituras = await servir(page, baseURL);
      await page.goto(caso.ruta, { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });

      const campo = await caso.abrir(page);
      await expect(campo).toBeVisible();
      // Por debajo del mínimo: el botón está apagado (#280) y sólo queda forzar.
      await campo.fill("x");
      await campo.scrollIntoViewIfNeeded();

      // El lado que debe fallar: la lista es larga DE VERDAD. El título de la
      // pantalla, que está arriba como lo estará la alerta, no se ve desde la
      // fila. Con una lista corta esta prueba no mediría nada.
      await expect(
        page.getByRole("heading", { level: 1 }),
        "la fila está junto a la cabecera: la lista no es lo bastante larga para medir",
      ).not.toBeInViewport();

      // Sólo cuentan las escrituras del ENVÍO: al montarse, el matching ya
      // manda la suya (caducar invitaciones vencidas), que no es de esta prueba.
      escrituras.length = 0;
      await campo.evaluate((el) => (el as HTMLTextAreaElement).form!.requestSubmit());

      // Por su texto: Next tiene su propio `role="alert"` (el anunciador de ruta).
      const alerta = page.locator('main [role="alert"]').filter({ hasText: caso.alerta });
      await expect(alerta).toHaveCount(1);
      await expect(alerta, "el mensaje de error quedó fuera de la vista").toBeInViewport();
      await expect(alerta, "el foco no fue a la alerta").toBeFocused();
      // Avisar no es enviar: por debajo del mínimo no sale ninguna escritura.
      expect(escrituras, "el envío forzado llegó al API").toEqual([]);
    });
  }
}
