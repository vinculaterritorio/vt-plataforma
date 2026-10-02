/**
 * #311 — los estados de carga, medidos en el navegador a 1440 y a 390 px.
 *
 * `Cargando.test.tsx` fija el contrato del componente y `cargas-por-cargando`
 * que las pantallas lo usen; las dos corren en jsdom, que no maqueta ni calcula
 * contraste. El criterio de la issue pide además «axe sin violaciones y medición
 * en navegador a 1440 y 390», y eso es esto: con la consulta TODAVÍA en vuelo,
 * la pantalla tiene una región de estado con texto, visible y dentro de la
 * ventana, y axe (WCAG 2.2 AA, sobre la página armada con su shell) no
 * encuentra nada.
 *
 * Son las cargas que el 02-10-2026 no pasaban por `<Cargando>`. La consulta se
 * RETIENE desde aquí con `page.route` —una carga de verdad dura lo que tarde el
 * API y no se puede medir a tiempo—, y el resto de respuestas también se sirve
 * desde aquí, como en `admin-users-ancho.spec.ts`: la cookie `vt_sid` es de
 * relleno y NO es autoridad, ninguna petición llega al API.
 */
import { test, expect, type Page, type Route } from "@playwright/test";
import { URL_WEB } from "./entorno";
import { analizar, comoTexto } from "./axe";

const ORG = "00000000-0000-4000-8000-0000000000b1";

const SESION = {
  identityId: "00000000-0000-4000-8000-000000000912",
  displayName: "Persona de prueba",
  activeContext: {
    membershipId: "m-311",
    organizationId: ORG,
    organizationName: "Institución de ejemplo",
    role: "gestor_institucional",
    ecosystemId: null,
    ecosystemName: null,
  },
  availableContexts: 1,
  contextState: "ACTIVE",
  platformAdmin: true,
  actingOrganization: null,
};

const FICHA = {
  id: ORG,
  legalName: "Institución de ejemplo",
  kind: "universidad",
  abbreviation: null,
  region: null,
  comuna: null,
  comunaCut: null,
  email: null,
  website: null,
  description: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const CONVENIO = {
  id: "c-311",
  title: "Convenio de prueba",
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
};

const CIFRAS = {
  kind: "operacional",
  propuesta: true,
  aviso: "Lectura de operación.",
  ventana: { tipo: "mes", desde: "2026-09-01", hasta: "2026-09-30" },
  indicators: [],
};

interface Carga {
  nombre: string;
  ruta: string;
  /** La consulta que se deja sin responder (ruta del API, sin `/api/v1`). */
  retenida: string;
  /** Lo que hay que hacer para que esa consulta salga. */
  antes?: (_page: Page) => Promise<void>;
  /** El texto exacto de la región de estado. */
  dice: string;
}

const CARGAS: Carga[] = [
  { nombre: "/admin/users", ruta: "/admin/users", retenida: "/admin/persons/directory", dice: "Cargando personas…" },
  { nombre: "/admin · consumo de IA", ruta: "/admin", retenida: "/needs/ai/usage", dice: "Cargando consumo…" },
  {
    nombre: "/indicators · catálogo",
    ruta: "/indicators",
    retenida: "/indicators/definitions",
    dice: "Cargando indicadores…",
  },
  { nombre: "/red", ruta: "/red", retenida: "/network", dice: "Cargando la red de vínculos…" },
  {
    nombre: "/organizations/[id] · catálogo de comunas",
    ruta: `/organizations/${ORG}`,
    retenida: "/territorio/comunas",
    dice: "Cargando el catálogo de comunas…",
  },
  {
    nombre: "/agreements · detalle de un convenio",
    ruta: "/agreements",
    retenida: `/agreements/${CONVENIO.id}/organizations`,
    antes: async (page) => {
      await page.getByRole("button", { name: "Ver detalle" }).click();
    },
    dice: "Cargando el detalle de este convenio…",
  },
  {
    nombre: "/admin/seguridad",
    ruta: "/admin/seguridad",
    retenida: "/admin/security",
    dice: "Consultando la postura de seguridad…",
  },
  { nombre: "/cuenta · cómo entras", ruta: "/cuenta", retenida: "/auth/providers", dice: "Consultando cómo entras…" },
];

/** Sirve el API desde aquí y deja sin responder la consulta `retenida`. */
async function servir(page: Page, retenida: string, baseURL = URL_WEB) {
  const enEspera: Route[] = [];
  await page.context().addCookies([{ name: "vt_sid", value: "relleno-de-maquetacion", url: baseURL }]);
  await page.route("**/api/v1/**", async (route) => {
    const ruta = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "");
    const json = (body: unknown) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

    if (ruta === retenida) {
      // Ni se responde ni se aborta: es una consulta en vuelo.
      enEspera.push(route);
      return;
    }
    if (ruta === "/session") return json(SESION);
    if (ruta === "/contexts") return json([SESION.activeContext]);
    if (ruta === "/agreements") return json([CONVENIO]);
    if (ruta === `/organizations/${ORG}`) return json(FICHA);
    if (ruta === "/indicators/snapshot") return json(CIFRAS);
    // Lo demás (contadores del menú, listas de apoyo…) responde vacío.
    return json([]);
  });
  return {
    /** Cuántas veces salió la consulta retenida: si es 0, no se midió una carga. */
    retenidas: () => enEspera.length,
    soltar: async () => {
      for (const r of enEspera) await r.abort().catch(() => undefined);
    },
  };
}

const ANCHOS = [
  { nombre: "1440 px", width: 1440, height: 900 },
  { nombre: "390 px", width: 390, height: 844 },
] as const;

for (const ancho of ANCHOS) {
  for (const carga of CARGAS) {
    test(`#311 · ${carga.nombre}, ${ancho.nombre}: mientras carga hay una región de estado visible y axe no encuentra nada`, async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize({ width: ancho.width, height: ancho.height });
      const api = await servir(page, carga.retenida, baseURL);
      // Sin `networkidle`: la consulta retenida no termina nunca, a propósito.
      await page.goto(carga.ruta, { waitUntil: "domcontentloaded" });
      await carga.antes?.(page);

      const estado = page.getByRole("status").filter({ hasText: carga.dice });
      await expect(estado, "no hay región de estado con el texto de la espera").toHaveCount(1, {
        timeout: 15_000,
      });
      await expect(estado).toHaveText(carga.dice);
      await expect(estado).toBeVisible();
      await estado.scrollIntoViewIfNeeded();
      await expect(estado).toBeInViewport();
      expect(api.retenidas(), "la consulta no salió: lo que se ve no es su carga").toBeGreaterThan(0);

      // Legible de verdad: con caja y sin recorte horizontal.
      const caja = (await estado.boundingBox())!;
      expect(caja.width).toBeGreaterThan(0);
      expect(caja.height).toBeGreaterThan(0);
      expect(caja.x).toBeGreaterThanOrEqual(0);
      expect(caja.x + caja.width).toBeLessThanOrEqual(ancho.width);

      const infracciones = await analizar(page);
      expect(infracciones.length, comoTexto(carga.ruta, infracciones)).toBe(0);

      await api.soltar();
    });
  }
}
