/**
 * #289 (reparo 1) — la alerta de un envío forzado queda A LA VISTA y con el foco.
 *
 * En «Terminar» un convenio, «Descartar» una postulación y «Proponer» una
 * capacidad, el formulario vive en una fila de la lista y la alerta se pinta
 * arriba del todo. Con la lista larga, quien forzaba el envío por debajo del
 * mínimo no veía nada: el aviso salía fuera de la pantalla. QA lo midió el
 * 29-09-2026 con `toBeInViewport()`.
 *
 * La prueba de componente (`src/__tests__/alerta-a-la-vista.test.tsx`) corre en
 * jsdom, que no maqueta: comprueba CÓMO se pide —`scrollIntoView({ block:
 * 'nearest' })` y `focus()`— y no puede saber si el aviso acabó a la vista. Esto
 * lo mide con un navegador de verdad, en escritorio y a 390 px, y exige además
 * que nada lo tape: la barra superior es `position: sticky`, y un aviso alineado
 * justo bajo ella está «en el viewport» y no se lee.
 *
 * Sólo mide MAQUETACIÓN y foco, así que las respuestas del API se sirven desde
 * aquí con `page.route`, como en `admin-users-ancho.spec.ts`: una sesión con
 * contexto activo y listas LARGAS, que es la condición del defecto y no depende
 * de cuántas filas traiga la semilla. La cookie `vt_sid` es de relleno y NO es
 * autoridad: el middleware sólo mira que exista y aquí ninguna petición llega al
 * API. Que el API rechace de verdad un motivo corto lo miden `m06-convenios`,
 * `m07-practicas` y las pruebas HTTP.
 *
 * «Forzar» es `form.requestSubmit()`: con el botón apagado, Enter no envía, pero
 * un envío por guion —o una extensión, o un lector que active el formulario—
 * llega al `onSubmit` igual, y ahí es donde la pantalla tiene que avisar.
 */
import { test, expect, type Locator, type Page } from "@playwright/test";
import { URL_WEB } from "./entorno";

const ORG = "00000000-0000-4000-8000-0000000000a1";
/** Suficientes para que la última fila quede muy por debajo del primer pliegue. */
const FILAS = 30;
const indices = Array.from({ length: FILAS }, (_, i) => i + 1);

const SESION = {
  identityId: "00000000-0000-4000-8000-000000000911",
  displayName: "Persona de prueba",
  activeContext: {
    membershipId: "m-289",
    organizationId: ORG,
    organizationName: "Institución de ejemplo",
    role: "gestor_institucional",
    ecosystemId: null,
    ecosystemName: null,
  },
  availableContexts: 1,
  contextState: "ACTIVE",
  platformAdmin: false,
  actingOrganization: null,
};

const CONVENIOS = indices.map((i) => ({
  id: `c-${i}`,
  title: `Convenio de prueba ${i}`,
  kind: "marco",
  summary: null,
  signedOn: "2026-01-10",
  validFrom: "2026-02-01",
  validUntil: "2099-12-31",
  status: "vigente",
  effectiveStatus: "vigente",
  terminatedOn: null,
  terminationNote: null,
  createdAt: "2026-01-10T00:00:00.000Z",
}));

const OPORTUNIDADES = indices.map((i) => ({
  id: `o-${i}`,
  organizationId: ORG,
  organizationName: "Institución de ejemplo",
  kind: "practica",
  title: `Oportunidad de prueba ${i}`,
  description: null,
  vacancies: 1,
  startsOn: null,
  endsOn: null,
  applicationsCloseOn: "2099-12-31",
  subjectType: null,
  subjectId: null,
  status: "publicada",
}));

const postulacion = (oportunidad: string) => ({
  id: `p-${oportunidad}`,
  opportunityId: oportunidad,
  applicantName: "Postulante de prueba",
  applicantOrganizationName: "Otra institución de ejemplo",
  motivation: "Motivación de prueba.",
  status: "postulada",
  selectedAt: null,
  rejectedReason: null,
  createdAt: "2026-09-01T00:00:00.000Z",
});

const DESAFIO = {
  id: "d-289",
  needId: null,
  title: "Desafío de prueba",
  objective: "Objetivo de prueba",
  scope: "Alcance de prueba",
  status: "draft",
  visibility: "private",
  priority: null,
  infoRequest: null,
  infoRequestedAt: null,
  reviewedAt: null,
  sentToMatchingAt: null,
  closedAt: null,
  closureReason: null,
  createdAt: "2026-09-01T10:00:00.000Z",
  organizationName: "Institución de ejemplo",
  ownedByActiveOrganization: true,
};

const CAPACIDADES = indices.map((i) => ({
  capabilityId: `cap-${i}`,
  title: `Capacidad de prueba ${i}`,
  organizationName: "Otra institución de ejemplo",
  description: null,
  validationStatus: "validada",
}));

/** Las escrituras que NO deben salir: un envío inválido se queda en la pantalla. */
const ESCRITURAS = /\/actions\/(terminate|discard)$|\/challenges\/[^/]+\/candidates$/;

async function servir(page: Page, baseURL = URL_WEB) {
  const escrituras: string[] = [];
  await page.context().addCookies([{ name: "vt_sid", value: "relleno-de-maquetacion", url: baseURL }]);
  await page.route("**/api/v1/**", async (route) => {
    const peticion = route.request();
    const ruta = new URL(peticion.url()).pathname.replace(/^\/api\/v1/, "");
    const json = (body: unknown) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

    if (peticion.method() !== "GET" && ESCRITURAS.test(ruta)) escrituras.push(`${peticion.method()} ${ruta}`);

    if (ruta === "/session") return json(SESION);
    if (ruta === "/contexts") return json([SESION.activeContext]);
    if (ruta === "/agreements") return json(CONVENIOS);
    if (ruta === "/internships/opportunities") return json(OPORTUNIDADES);
    const postulaciones = /^\/internships\/opportunities\/([^/]+)\/applications$/.exec(ruta);
    if (postulaciones) return json([postulacion(postulaciones[1]!)]);
    if (ruta === `/challenges/${DESAFIO.id}`) return json(DESAFIO);
    if (ruta === `/challenges/${DESAFIO.id}/compatible-capabilities`) return json(CAPACIDADES);
    if (ruta === "/collaboration-invitations/actions/expire-overdue") return json({ expired: 0 });
    // Lo demás (vencimientos, candidatos, taxonomías, bitácora, contadores del
    // menú…) responde una lista vacía: no cambia dónde cae la alerta.
    return json([]);
  });
  return escrituras;
}

interface Pantalla {
  nombre: string;
  ruta: string;
  /** Abre el formulario de la ÚLTIMA fila y devuelve el campo y el botón apagado. */
  abrir: (_page: Page) => Promise<{ campo: Locator; enviar: Locator }>;
  /** Lo que dice la alerta: qué pasó y qué hacer. */
  dice: RegExp;
}

const PANTALLAS: Pantalla[] = [
  {
    nombre: "«Terminar» un convenio",
    ruta: "/agreements",
    abrir: async (page) => {
      const fila = page.getByTestId(`ag-c-${FILAS}`);
      await fila.getByRole("button", { name: "Terminar", exact: true }).click();
      return {
        campo: fila.getByLabel(/Por qué se termina/),
        enviar: fila.getByRole("button", { name: "Terminar este convenio" }),
      };
    },
    dice: /El motivo del término/,
  },
  {
    nombre: "«Descartar» una postulación",
    ruta: "/internships",
    abrir: async (page) => {
      const fila = page.getByTestId(`op-o-${FILAS}`);
      await fila.getByRole("button", { name: "Descartar", exact: true }).click();
      return {
        campo: fila.getByLabel(/Por qué se descarta/),
        enviar: fila.getByRole("button", { name: "Descartar esta postulación" }),
      };
    },
    dice: /El motivo del descarte/,
  },
  {
    nombre: "«Proponer» una capacidad como candidata",
    ruta: `/challenges/${DESAFIO.id}`,
    abrir: async (page) => {
      await page
        .getByRole("form", { name: "Buscar capacidades para este desafío" })
        .getByRole("button", { name: "Buscar", exact: true })
        .click();
      await page.getByRole("button", { name: "Proponer como candidata" }).last().click();
      return {
        campo: page.getByLabel(/Por qué esta capacidad sirve/),
        enviar: page.getByRole("button", { name: "Proponer", exact: true }),
      };
    },
    dice: /El fundamento/,
  },
];

const ANCHOS = [
  { nombre: "escritorio (1440 px)", width: 1440, height: 900 },
  { nombre: "390 px", width: 390, height: 844 },
] as const;

for (const ancho of ANCHOS) {
  for (const pantalla of PANTALLAS) {
    test(`#289 · ${pantalla.nombre}, ${ancho.nombre}: la alerta del envío forzado queda a la vista y con el foco`, async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize({ width: ancho.width, height: ancho.height });
      const escrituras = await servir(page, baseURL);
      await page.goto(pantalla.ruta, { waitUntil: "networkidle" });
      const titulo = page.getByRole("heading", { level: 1 });
      await expect(titulo).toBeVisible({ timeout: 15_000 });

      const { campo, enviar } = await pantalla.abrir(page);
      // Por debajo del mínimo que pide el API (10 ó 20 caracteres).
      await campo.fill("corto");

      // Las dos condiciones del defecto, comprobadas antes de medir: el botón
      // está apagado (por eso hay que FORZAR) y el principio de la pantalla
      // —donde se pinta la alerta— ya no se ve. Sin esto la prueba pasaría
      // también con el arreglo quitado.
      await expect(enviar).toBeDisabled();
      await expect(titulo, "la lista no es lo bastante larga: la prueba no mediría nada").not.toBeInViewport();
      // Por texto: Next mantiene su propio `role="alert"` (el anunciador de rutas).
      const alerta = page.getByRole("alert").filter({ hasText: pantalla.dice });
      await expect(alerta).toHaveCount(0);

      await campo.evaluate((el) => (el.closest("form") as HTMLFormElement).requestSubmit());

      await expect(alerta).toHaveCount(1);
      // Entera, salvo el pelo del borde: medido el 02-10, `block: 'nearest'` la
      // deja a ras del contenedor y el navegador da 0,996 (1440) y 0,998 (390).
      await expect(alerta, "la alerta quedó fuera de la pantalla").toBeInViewport({ ratio: 0.95 });
      await expect(alerta, "la alerta no recibió el foco").toBeFocused();

      // «En el viewport» no basta: que no la tape la barra superior, que es fija.
      const tapadaPor = await alerta.evaluate((el) => {
        const caja = el.getBoundingClientRect();
        const puntos: Array<[number, number]> = [
          [caja.left + caja.width / 2, caja.top + 2],
          [caja.left + caja.width / 2, caja.bottom - 2],
        ];
        for (const [x, y] of puntos) {
          const encima = document.elementFromPoint(x, y);
          if (!encima || !(encima === el || el.contains(encima))) {
            return encima ? `${encima.tagName.toLowerCase()}.${encima.className}` : "fuera de la ventana";
          }
        }
        return null;
      });
      expect(tapadaPor, "la alerta está en el viewport pero tapada").toBeNull();

      // Dice qué pasó y qué hacer, y el envío inválido no llegó al API.
      await expect(alerta).toContainText(/al menos \d+ caracteres/);
      expect(escrituras, "un envío por debajo del mínimo salió hacia el API").toEqual([]);
    });
  }
}
