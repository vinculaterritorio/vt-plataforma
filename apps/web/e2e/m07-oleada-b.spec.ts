/**
 * M07 Oleada B — ciclo en navegador (B1 oferta + B2 postulación institucional).
 *
 * Sin siembra SQL de postulación: todo pasa por la UI. El caso negativo (empresa
 * intenta postular) va por el API con la cookie acuñada. Sesiones fuera
 * (`sesion.ts`); no se enciende AUTH_DEV_LOGIN.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, acunarSid } from "./sesion";
import { URL_API } from "./entorno";
import { MIN_RESUMEN_SEGUIMIENTO, MIN_NOTA_CIERRE_PRACTICA } from "@vt/contracts";

const marca = (que: string) => `VTQA-M07B-${que}-${Date.now().toString(36)}`;

async function abrirPracticas(page: Page) {
  await page.goto("/internships", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: /pr[áa]cticas y tesis/i })).toBeVisible({
    timeout: 20_000,
  });
}

async function pestana(page: Page, nombre: RegExp | string) {
  await page
    .getByRole("tablist", { name: /secciones de pr[áa]cticas/i })
    .getByRole("tab", { name: nombre })
    .click();
}

/** El Select de @vt/ui no siempre acepta label: RegExp; se resuelve el value. */
async function elegirCarrera(page: Page, selector: string, nombreCarrera: string) {
  const valor = await page.locator(`${selector} option`).evaluateAll(
    (opts, nombre) => {
      const hit = opts.find((o) => (o.textContent ?? "").includes(nombre));
      return hit ? (hit as HTMLOptionElement).value : "";
    },
    nombreCarrera,
  );
  expect(valor, `la carrera no apareció en ${selector}`).toBeTruthy();
  await page.locator(selector).selectOption(valor);
}

test.describe("M07 Oleada B · B1 oferta universitaria", () => {
  test("universidad crea carrera y cupo; empresa dirige oportunidad con área a esa carrera", async ({
    page,
    context,
  }) => {
    const nombreCarrera = marca("carrera");
    const tituloOpp = marca("opp");

    await entrarComo(context, "maria");
    await abrirPracticas(page);
    await pestana(page, /oferta universitaria/i);

    await page.getByLabel(/nombre de la carrera/i).fill(nombreCarrera);
    await page.getByRole("button", { name: /guardar carrera/i }).click();
    await expect(page.getByRole("list", { name: /carreras/i }).getByText(nombreCarrera)).toBeVisible({
      timeout: 15_000,
    });

    await page.locator("#cupo-carrera").selectOption({ label: nombreCarrera });
    await page.getByLabel(/per[ií]odo \(a[nñ]o o semestre\)/i).fill("2027-1");
    await page.getByLabel(/cupos m[ií]nimos/i).fill("2");
    await page.getByLabel(/cupos m[aá]ximos/i).fill("5");
    await page.getByRole("button", { name: /guardar y publicar cupo/i }).click();
    await expect(page.getByRole("list", { name: /cupos/i })).toContainText(/2027-1/);
    await expect(page.getByRole("list", { name: /cupos/i })).toContainText(/2–5|2-5/);

    await context.clearCookies();
    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);

    await page.getByLabel(/nombre de la oportunidad/i).fill(tituloOpp);
    await page.getByLabel(/área de la empresa/i).fill("Packing frío");
    await elegirCarrera(page, "#op-carrera-dirigida", nombreCarrera);
    await page.getByRole("button", { name: /guardar oportunidad/i }).click();
    const fila = page.getByRole("listitem").filter({ hasText: tituloOpp });
    await expect(fila).toBeVisible({ timeout: 15_000 });

    await fila.getByRole("button", { name: "Publicar" }).click();
    await fila.getByLabel(/hasta cu[áa]ndo/i).fill("2030-12-31");
    await fila.getByRole("button", { name: /publicar con ese plazo/i }).click();
    await expect(fila).toContainText(/publicada/i);

    await context.clearCookies();
    await entrarComo(context, "maria");
    await abrirPracticas(page);
    await page.locator("#filtro-dirigidas").selectOption({ label: nombreCarrera });
    await expect(page.getByRole("listitem").filter({ hasText: tituloOpp })).toBeVisible({
      timeout: 15_000,
    });
  });
});

test.describe("M07 Oleada B · B2 postulación institucional", () => {
  test("ciclo: inscribe → postula → selecciona → asigna → seguimiento → cierra; empresa 403", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    const nombreCarrera = marca("c-b2");
    const nombreEst = marca("est");
    const tituloOpp = marca("opp-b2");

    await entrarComo(context, "maria");
    await abrirPracticas(page);
    await pestana(page, /oferta universitaria/i);
    await page.getByLabel(/nombre de la carrera/i).fill(nombreCarrera);
    await page.getByRole("button", { name: /guardar carrera/i }).click();
    await expect(page.getByRole("list", { name: /carreras/i }).getByText(nombreCarrera)).toBeVisible({
      timeout: 15_000,
    });

    await pestana(page, /^estudiantes$/i);
    await page.getByLabel(/nombre de la estudiante/i).fill(nombreEst);
    await page.locator("#est-carrera").selectOption({ label: nombreCarrera });
    await page.getByLabel(/^per[ií]odo$/i).fill("2027-1");
    await page.getByRole("button", { name: /inscribir con consentimiento/i }).click();
    await expect(page.getByRole("list", { name: /estudiantes/i }).getByText(nombreEst)).toBeVisible({
      timeout: 15_000,
    });

    await context.clearCookies();
    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);
    await page.getByLabel(/nombre de la oportunidad/i).fill(tituloOpp);
    await page.getByLabel(/área de la empresa/i).fill("Laboratorio");
    await elegirCarrera(page, "#op-carrera-dirigida", nombreCarrera);
    await page.getByRole("button", { name: /guardar oportunidad/i }).click();
    const filaEmp = page.getByRole("listitem").filter({ hasText: tituloOpp });
    await expect(filaEmp).toBeVisible({ timeout: 15_000 });
    await filaEmp.getByRole("button", { name: "Publicar" }).click();
    await filaEmp.getByLabel(/hasta cu[áa]ndo/i).fill("2030-12-31");
    await filaEmp.getByRole("button", { name: /publicar con ese plazo/i }).click();
    await expect(filaEmp).toContainText(/publicada/i);

    // Negativo: empresa intenta postular por API → 403 (D14).
    const sidEmpresa = acunarSid("rodrigo");
    const oppId = await page.evaluate(async (titulo) => {
      const r = await fetch("/api/v1/internships/opportunities?limit=50");
      const lista = (await r.json()) as { id: string; title: string }[];
      return lista.find((o) => o.title === titulo)?.id ?? null;
    }, tituloOpp);
    expect(oppId, "no se resolvió el id de la oportunidad").toBeTruthy();
    const rechazo = await fetch(`${URL_API}/api/v1/internships/opportunities/${oppId}/applications`, {
      method: "POST",
      headers: {
        cookie: `vt_sid=${sidEmpresa}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        enrollmentId: "00000000-0000-4000-8000-000000000099",
        motivation: "No debería.",
      }),
    });
    expect(rechazo.status, await rechazo.text()).toBe(403);

    await context.clearCookies();
    await entrarComo(context, "maria");
    await abrirPracticas(page);
    const filaUni = page.getByRole("listitem").filter({ hasText: tituloOpp });
    await expect(filaUni).toBeVisible({ timeout: 15_000 });
    await filaUni.getByRole("button", { name: /postular estudiante/i }).click();
    {
      const sel = filaUni.locator(`select[id^="postula-est-"]`);
      const valor = await sel.locator("option").evaluateAll((opts, nombre) => {
        const hit = opts.find((o) => (o.textContent ?? "").includes(nombre));
        return hit ? (hit as HTMLOptionElement).value : "";
      }, nombreEst);
      expect(valor, "la estudiante no apareció en el select de postulación").toBeTruthy();
      await sel.selectOption(valor);
    }
    await filaUni.getByLabel(/motivaci[oó]n/i).fill("Quiere practicar en packing frío de Ñuble.");
    await filaUni.getByRole("button", { name: /enviar postulación/i }).click();
    await expect(filaUni.getByText(/postulada|el nombre se muestra/i).first()).toBeVisible({
      timeout: 15_000,
    });

    await context.clearCookies();
    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);
    const filaSel = page.getByRole("listitem").filter({ hasText: tituloOpp });
    await filaSel.getByRole("button", { name: /ver postulaciones/i }).click();
    await filaSel.getByRole("button", { name: /seleccionar/i }).click();
    await expect(filaSel.getByText(/seleccionada/i).first()).toBeVisible({ timeout: 15_000 });
    await filaSel.getByRole("button", { name: /registrar inicio de pr[áa]ctica/i }).click();
    await filaSel.getByLabel(/fecha de inicio/i).fill("2027-03-01");
    await filaSel.getByRole("button", { name: "Registrar inicio", exact: true }).click();

    // createAssignment cambia a la pestaña de asignaciones.
    const asig = page.getByRole("listitem").filter({ hasText: tituloOpp });
    await expect(asig).toBeVisible({ timeout: 15_000 });

    await asig.getByRole("button", { name: /registrar seguimiento/i }).click();
    const resumen = "x".repeat(Math.max(MIN_RESUMEN_SEGUIMIENTO, 12));
    await asig.getByLabel(/qu[eé] se observ[oó]|resumen/i).fill(resumen);
    await asig.getByLabel(/fecha del seguimiento/i).fill("2027-03-15");
    await asig.getByRole("button", { name: /guardar seguimiento/i }).click();
    await asig.getByRole("button", { name: /ver seguimiento/i }).click();
    await expect(asig).toContainText(resumen.slice(0, 8), { timeout: 15_000 });

    await asig.getByRole("button", { name: /^cerrar$/i }).click();
    const nota = "y".repeat(Math.max(MIN_NOTA_CIERRE_PRACTICA, 12));
    await asig.getByLabel(/nota de cierre/i).fill(nota);
    await asig.getByLabel(/c[oó]mo termin[oó]/i).selectOption("completada");
    await asig.getByRole("button", { name: /cerrar pr[áa]ctica/i }).click();
    await expect(asig).toContainText(/completada/i);
  });
});
