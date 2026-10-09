/**
 * Matriz rol × flujo — ADMINISTRACIÓN DE PLATAFORMA (Carla Muñoz). Issue #234.
 *
 * «Platform admin» NO es un rol de membresía: `membership.role` sólo admite
 * tres valores (gestor_institucional, gestor_regional, representante_empresarial;
 * CHECK de la migración 0001, `data/roles.md` §1). Es una CAPACIDAD aparte, la
 * tabla `platform_admin` (C-16, migración 0009), que NO se reclama —la otorga
 * operación (#346)— y no concede acceso a los datos de ningún inquilino. Carla
 * la ejerce encima de su membresía real de gestora institucional en la
 * Universidad del Biobío.
 *
 * ─── QUÉ HABÍA AQUÍ ANTES, Y POR QUÉ SE REESCRIBIÓ ENTERO ──────────────────
 * Llegó con origin/main el 07-09-2026, no corrió nunca, y describía otro
 * producto:
 *
 *   · entraba como `role: "admin"` en una organización `0000…0000` y con
 *     identidad `google-oauth2|admin`: ni el rol, ni la organización, ni la
 *     identidad existen, y el fixture (`mock-session.ts`, sin la cabecera del
 *     secreto) caía a una cookie que el almacén rechaza por forma;
 *   · afirmaba que el administrador VE LOS DATOS DE TODAS LAS ORGANIZACIONES.
 *     Es lo contrario de lo que el producto decide: la capacidad de plataforma
 *     da directorio y métricas, no lectura de necesidades ajenas (RLS, ADR-026;
 *     `policy.guard.ts`, PLATFORM_POLICIES). Aquí se afirma el lado correcto;
 *   · probaba `/admin/memberships/:id/revoke`, `/audit?event_type=` y
 *     `/admin/users` por HTTP contra el 3000 esperando `< 400`: rutas que no
 *     existen o que una página de Next contesta con 200 aunque diga «no».
 *
 * Qué NO se repite aquí porque ya lo mide otro spec que corre: que nadie puede
 * quedarse el puesto por su cuenta, ni con la tabla vacía ni ocupada, el alta
 * de organizaciones y el bloqueo de cuentas (`modulo-a-gd1a.spec.ts`), y la
 * pantalla de Seguridad (`cuenta-y-seguridad.spec.ts`). Lo que sí se mide es
 * lo que esta capacidad añade y lo que NO añade.
 *
 * El puesto se SIEMBRA (`sentarEnPlataforma`, el oráculo como superusuario) y
 * se suelta al terminar SÓLO si lo sentó este archivo, y sólo la fila de Carla:
 * `modulo-a-gd1a` y `cuenta-y-seguridad` hacen lo mismo y dependen de ello.
 * Hasta #346 se RECLAMABA por `POST /admin/platform/actions/claim`, la misma
 * vía que usaba la pantalla; la ruta y el botón se retiraron por orden del
 * dueño y el producto ya no tiene cómo darse la capacidad a uno mismo.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA } from "../sesion";
import { valor, lit, sentarEnPlataforma, soltarDePlataforma } from "../oraculo";

const CARLA = SEMILLA.carla.identityId;
const UBB = SEMILLA.carla.organizationId;
const FRAMBUESA_ID = "00000000-0000-4000-8000-000000000051";
const FRAMBUESA = "Pérdidas post-cosecha en productores de frambuesa";
const MIEL = "Trazabilidad de origen en miel";

/** Las cinco organizaciones del corpus (`db/seed-dev.sql`). */
const ORGS_DEL_CORPUS = [
  "Universidad Adventista de Chile",
  "Secretaría Técnica Ñuble",
  "Consultora Andes SpA",
  "Agrícola Las Vegas Ltda.",
  "Universidad del Biobío",
];

let puestoSentadoAqui = false;

test.beforeAll(() => {
  const dueno = valor(
    "select coalesce(string_agg(vt_identity_id::text, ','), '') from platform_admin",
  );
  if (dueno === CARLA) return;
  if (dueno !== "") {
    throw new Error(
      `el puesto de plataforma lo tiene otra identidad (${dueno}), no Carla (${CARLA}). ` +
        "Este archivo mide la capacidad con Carla; no se la quita a nadie. Suéltalo " +
        "o cambia la persona de este spec.",
    );
  }
  // Siembra explícita (#346): ninguna ruta del producto da ya esta capacidad.
  puestoSentadoAqui = sentarEnPlataforma(CARLA);
});

test.afterAll(() => {
  if (!puestoSentadoAqui) return;
  soltarDePlataforma(CARLA);
});

async function montada(page: Page): Promise<string> {
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
  return (await page.locator("main").innerText()).trim();
}

const menu = (page: Page) => page.getByRole("navigation", { name: "Principal" });

test.describe("Rol · administración de plataforma (Carla, capacidad C-16)", () => {
  test("el servidor la reconoce como administradora y el menú abre las puertas de plataforma", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    await montada(page);

    const sesion = await (await page.request.get("/api/v1/session")).json();
    expect(sesion.platformAdmin).toBe(true);
    // La capacidad no reemplaza su membresía: sigue trabajando como gestora en la UBB.
    expect(sesion.activeContext).toMatchObject({
      organizationId: UBB,
      role: "gestor_institucional",
    });
    // Aquí se leía además `GET /admin/platform` (`claimed`, `youAreAdmin`). La
    // ruta se retiró en #346: lo que decía de ella lo dice `platformAdmin`, que
    // está afirmado arriba, y que no existe lo mide `modulo-a-gd1a.spec.ts`.

    await expect(menu(page).getByRole("link", { name: "Plataforma", exact: true })).toBeVisible();
    await expect(menu(page).getByRole("link", { name: "Panel de plataforma" })).toBeVisible();
    await expect(menu(page).getByRole("link", { name: "Personas" })).toBeVisible();
  });

  test("ve el directorio de TODAS las organizaciones, por el API y en pantalla", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");

    const r = await page.request.get("/api/v1/admin/organizations");
    expect(r.status()).toBe(200);
    const servidas = ((await r.json()) as Array<{ organizationId: string }>)
      .map((o) => o.organizationId)
      .sort();
    const enLaBase = valor(
      "select string_agg(id::text, ',' order by id::text) from organization",
    ).split(",");
    expect(servidas, "el directorio no es la tabla organization entera").toEqual(enLaBase);

    await page.goto("/admin/organizations", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: "Organizaciones" })).toBeVisible();
    const tabla = page.getByRole("table");
    for (const nombre of ORGS_DEL_CORPUS) {
      await expect(tabla.getByText(nombre, { exact: true })).toBeVisible();
    }
  });

  test("el panel de plataforma dice las cifras que tiene la base, no otras", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");

    const r = await page.request.get("/api/v1/admin/metrics");
    expect(r.status()).toBe(200);
    const m = await r.json();
    // El oráculo es `postgres`: ve la verdad entera, RLS incluida. Si el API
    // cuenta bajo RLS sin inquilino, aquí sale un cero que miente.
    const verdad = valor(
      `select (select count(*) from need) || '|' || (select count(*) from challenge)
              || '|' || (select count(distinct vt_identity_id) from membership)
              || '|' || (select count(*) from organization)`,
    );
    expect(
      `${m.totalNeeds}|${m.totalChallenges}|${m.totalUsers}|${m.totalOrganizations}`,
      "las métricas de plataforma no coinciden con la base (necesidades|desafíos|personas|organizaciones)",
    ).toBe(verdad);

    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    // #311: la pantalla se llama como el menú que lleva a ella.
    await expect(page.getByRole("heading", { level: 1, name: "Panel de plataforma" })).toBeVisible();
    const [necesidades] = verdad.split("|");
    // Las cifras tienen su sección, con su <h2>: las tarjetas son <h3> DENTRO
    // de ella, no colgadas del <h1> (#315; era un salto de nivel que axe marca
    // y que este selector, al pedir `level: 3` a secas, daba por bueno).
    const conteos = page.getByRole("region", { name: "Conteos de la plataforma" });
    await expect(conteos.getByRole("heading", { level: 2, name: "Conteos de la plataforma" })).toBeVisible();
    await expect(conteos.getByRole("heading", { level: 3 })).toHaveCount(4);
    // Y en toda la pantalla ningún encabezado se salta un nivel.
    const niveles = await page
      .locator("main :is(h1, h2, h3, h4, h5, h6)")
      .evaluateAll((hs) => hs.map((h) => Number(h.tagName[1])));
    for (let i = 1; i < niveles.length; i++) {
      expect(niveles[i]! - niveles[i - 1]!, `salto de h${niveles[i - 1]} a h${niveles[i]}`).toBeLessThanOrEqual(1);
    }
    // La tarjeta es el abuelo del <h3> (tarjeta > cabecera > h3), y la cifra
    // vive en la tarjeta, no en la cabecera.
    const tarjeta = conteos
      .getByRole("heading", { level: 3, name: "Total Necesidades" })
      .locator("xpath=../..");
    await expect(tarjeta).toBeVisible();
    const lineas = (await tarjeta.innerText()).split("\n").map((l) => l.trim());
    expect(lineas, "la tarjeta de necesidades no enseña la cifra de la base").toContain(
      necesidades!,
    );
  });

  test("la capacidad NO abre los datos de los inquilinos: ni la frambuesa ni la miel", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");
    await page.goto("/needs", { waitUntil: "networkidle" });
    const lista = await montada(page);
    expect(lista, "administrar la plataforma le enseñó una necesidad de la UnACh").not.toContain(
      FRAMBUESA,
    );
    expect(lista, "administrar la plataforma le enseñó una necesidad de Agrícola").not.toContain(
      MIEL,
    );

    const ajena = await page.request.get(`/api/v1/needs/${FRAMBUESA_ID}`);
    expect(ajena.status(), "la capacidad de plataforma leyó una necesidad ajena").toBe(404);

    // Y administrar membresías sigue siendo de SU organización, no de todas.
    const r = await page.request.get("/api/v1/admin/memberships");
    expect(r.status()).toBe(200);
    const servidas = ((await r.json()) as Array<{ membershipId: string }>)
      .map((x) => x.membershipId)
      .sort();
    const deLaUbb = valor(
      `select coalesce(string_agg(id::text, ',' order by id::text), '')
         from membership where organization_id = ${lit(UBB)}`,
    )
      .split(",")
      .filter(Boolean)
      .sort();
    expect(servidas).toEqual(deLaUbb);
  });

  /*
   * #342, opción A del dueño (08-10-2026): la plataforma administra las
   * membresías de una organización sólo si tiene una membresía en ella que es
   * su contexto. Carla la tiene en la UBB: ahí administra. En la UnACh no la
   * tiene: una membresía de la UnACh no existe para ella.
   */
  test("administra las membresías de la organización donde tiene membresía, y de ninguna otra", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: "Administración de membresías" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Agregar membresía" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Acciones" })).toBeVisible();
    await expect(page.locator("main")).toContainText("Universidad del Biobío");
    await expect(menu(page).getByRole("link", { name: "Administrar membresías" })).toBeVisible();

    // Una membresía de la UnACh (la de María, gestora): para Carla no existe.
    const M_UNACH_GESTORA = "00000000-0000-4000-8000-000000000011";
    const ajena = await page.request.post(
      `/api/v1/admin/memberships/${M_UNACH_GESTORA}/actions/revoke`,
    );
    expect([403, 404], `revocar una membresía ajena respondió ${ajena.status()}`).toContain(ajena.status());
    expect(valor(`select status from membership where id = ${lit(M_UNACH_GESTORA)}`)).toBe("active");
  });

  test("quien no la tiene no llega: la pantalla lo dice y el API responde 403", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    // #311: el mismo texto que `/admin` — de quién es la pantalla y qué hacer.
    await expect(
      page.getByText(/Esta pantalla es de quien administra la plataforma/),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Total Necesidades" })).toHaveCount(0);
    await expect(menu(page).getByRole("link", { name: "Panel de plataforma" })).toHaveCount(0);

    for (const ruta of ["/api/v1/admin/metrics", "/api/v1/admin/organizations"]) {
      const r = await page.request.get(ruta);
      expect(r.status(), `${ruta} se sirvió a quien no administra la plataforma`).toBe(403);
      expect((await r.json())?.error?.code).toBe("VT_AUTH_FORBIDDEN");
    }
  });
});
