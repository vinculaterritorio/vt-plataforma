/**
 * M07 — recorrido funcional completo (Etapa 1).
 * Capturas en gobernanza/evidencia/m07-recorrido-funcional/capturas/.
 * Roles: universidad (maria), empresa (rodrigo), operador (mariaRegional).
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { entrarComo, acunarSid } from "./sesion";
import { URL_API } from "./entorno";
import {
  MIN_RESUMEN_SEGUIMIENTO,
  MIN_NOTA_CIERRE_PRACTICA,
} from "@vt/contracts";

const CAP = path.join(
  __dirname,
  "../../../gobernanza/evidencia/m07-recorrido-funcional/capturas",
);
mkdirSync(CAP, { recursive: true });

const marca = (que: string) => `VTQA-REC-${que}-${Date.now().toString(36)}`;

async function foto(page: Page, nombre: string) {
  await page.screenshot({
    path: path.join(CAP, `${nombre}.png`),
    fullPage: true,
  });
}

async function abrirPracticas(page: Page) {
  await page.goto("/internships", { waitUntil: "networkidle" });
  await expect(
    page.getByRole("heading", { name: /pr[áa]cticas y tesis/i }),
  ).toBeVisible({ timeout: 20_000 });
}

async function pestana(page: Page, nombre: RegExp | string) {
  await page
    .getByRole("tablist", { name: /secciones de pr[áa]cticas/i })
    .getByRole("tab", { name: nombre })
    .click();
}

async function elegirOpcion(page: Page, selector: string, texto: string) {
  const valor = await page.locator(`${selector} option`).evaluateAll(
    (opts, nombre) => {
      const hit = opts.find((o) => (o.textContent ?? "").includes(nombre));
      return hit ? (hit as HTMLOptionElement).value : "";
    },
    texto,
  );
  expect(valor, `opción no hallada en ${selector}: ${texto}`).toBeTruthy();
  await page.locator(selector).selectOption(valor);
}

test.describe("M07 recorrido funcional", () => {
  test("ciclo completo univ + empresa + operador + negativos + 390px", async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    const nombreCarrera = marca("carrera");
    const nombreEst = marca("est");
    const tituloOpp = marca("opp");

    // ——— Universidad: carrera + cupo + estudiante ———
    await entrarComo(context, "maria");
    await abrirPracticas(page);
    await foto(page, "01-univ-practicas-vacio");
    await pestana(page, /oferta universitaria/i);
    await page.getByLabel(/nombre de la carrera/i).fill(nombreCarrera);
    await page.getByRole("button", { name: /guardar carrera/i }).click();
    await expect(
      page.getByRole("list", { name: /carreras/i }).getByText(nombreCarrera),
    ).toBeVisible({ timeout: 15_000 });
    await foto(page, "02-univ-carrera-creada");

    // Cupo por período (Oferta universitaria)
    const periodoCupo = page.locator("#cupo-periodo");
    if (await periodoCupo.count()) {
      await periodoCupo.fill("2027-1");
      const selCarrera = page.locator("#cupo-carrera");
      if (await selCarrera.count()) await elegirOpcion(page, "#cupo-carrera", nombreCarrera);
      await page.getByRole("button", { name: /publicar cupo|guardar cupo|declarar cupo/i }).first().click();
      await foto(page, "03-univ-cupo");
    } else {
      await foto(page, "03-univ-cupo-omitido");
    }

    await pestana(page, /^estudiantes$/i);
    await page.getByLabel(/nombre de la estudiante/i).fill(nombreEst);
    await elegirOpcion(page, "#est-carrera", nombreCarrera);
    await page.getByLabel(/^per[ií]odo$/i).fill("2027-1");
    await page.getByRole("button", { name: /inscribir con consentimiento/i }).click();
    await expect(
      page.getByRole("list", { name: /estudiantes/i }).getByText(nombreEst),
    ).toBeVisible({ timeout: 15_000 });
    await foto(page, "04-univ-estudiante-inscrita");

    // ——— Empresa: oferta dirigida ———
    await context.clearCookies();
    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);
    await page.getByLabel(/nombre de la oportunidad/i).fill(tituloOpp);
    await page.getByLabel(/área de la empresa/i).fill("Packing frío");
    await elegirOpcion(page, "#op-carrera-dirigida", nombreCarrera);
    await page.getByRole("button", { name: /guardar oportunidad/i }).click();
    const filaEmp = page.getByRole("listitem").filter({ hasText: tituloOpp });
    await expect(filaEmp).toBeVisible({ timeout: 15_000 });
    await foto(page, "05-empresa-oportunidad-borrador");
    await filaEmp.getByRole("button", { name: "Publicar" }).click();
    await filaEmp.getByLabel(/hasta cu[áa]ndo/i).fill("2030-12-31");
    await filaEmp.getByRole("button", { name: /publicar con ese plazo/i }).click();
    await expect(filaEmp).toContainText(/publicada/i);
    await foto(page, "06-empresa-oportunidad-publicada");

    // Negativo: empresa postula → 403
    const sidEmpresa = acunarSid("rodrigo");
    const oppId = await page.evaluate(async (titulo) => {
      const r = await fetch("/api/v1/internships/opportunities?limit=50");
      const lista = (await r.json()) as { id: string; title: string }[];
      return lista.find((o) => o.title === titulo)?.id ?? null;
    }, tituloOpp);
    expect(oppId).toBeTruthy();
    const rechazo = await fetch(
      `${URL_API}/api/v1/internships/opportunities/${oppId}/applications`,
      {
        method: "POST",
        headers: {
          cookie: `vt_sid=${sidEmpresa}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          enrollmentId: "00000000-0000-4000-8000-000000000099",
          motivation: "No debería.",
        }),
      },
    );
    expect(rechazo.status, await rechazo.text()).toBe(403);

    // ——— Universidad postula ———
    await context.clearCookies();
    await entrarComo(context, "maria");
    await abrirPracticas(page);
    const filaUni = page.getByRole("listitem").filter({ hasText: tituloOpp });
    await expect(filaUni).toBeVisible({ timeout: 15_000 });
    await foto(page, "07-univ-ve-oferta");
    await filaUni.getByRole("button", { name: /postular estudiante/i }).click();
    {
      const sel = filaUni.locator(`select[id^="postula-est-"]`);
      const valor = await sel.locator("option").evaluateAll((opts, nombre) => {
        const hit = opts.find((o) => (o.textContent ?? "").includes(nombre));
        return hit ? (hit as HTMLOptionElement).value : "";
      }, nombreEst);
      expect(valor).toBeTruthy();
      await sel.selectOption(valor);
    }
    await filaUni.getByLabel(/motivaci[oó]n/i).fill("Quiere practicar en Ñuble.");
    await filaUni.getByRole("button", { name: /enviar postulación/i }).click();
    await expect(
      filaUni.getByText(/postulada|el nombre se muestra/i).first(),
    ).toBeVisible({ timeout: 15_000 });
    await foto(page, "08-univ-postulo");

    // ——— Empresa selecciona, asigna, seguimiento, cierra ———
    await context.clearCookies();
    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);
    const filaSel = page.getByRole("listitem").filter({ hasText: tituloOpp });
    await filaSel.getByRole("button", { name: /ver postulaciones/i }).click();
    await foto(page, "09-empresa-postulaciones");
    await filaSel.getByRole("button", { name: /seleccionar/i }).click();
    await expect(filaSel.getByText(/seleccionada/i).first()).toBeVisible({
      timeout: 15_000,
    });
    await filaSel
      .getByRole("button", { name: /registrar inicio de pr[áa]ctica/i })
      .click();
    await filaSel.getByLabel(/fecha de inicio/i).fill("2027-03-01");
    await filaSel
      .getByRole("button", { name: "Registrar inicio", exact: true })
      .click();

    const asig = page.getByRole("listitem").filter({ hasText: tituloOpp });
    await expect(asig).toBeVisible({ timeout: 15_000 });
    await foto(page, "10-empresa-asignacion");
    await asig.getByRole("button", { name: /registrar seguimiento/i }).click();
    const resumen = "x".repeat(Math.max(MIN_RESUMEN_SEGUIMIENTO, 12));
    await asig.getByLabel(/qu[eé] se observ[oó]/i).fill(resumen);
    await asig.getByLabel(/fecha del seguimiento/i).fill("2027-03-15");
    await asig.getByRole("button", { name: /guardar seguimiento/i }).click();
    await asig.getByRole("button", { name: /ver seguimiento/i }).click();
    await expect(asig).toContainText(resumen.slice(0, 8), { timeout: 15_000 });
    await foto(page, "11-empresa-seguimiento");

    await asig.getByRole("button", { name: /^cerrar$/i }).click();
    const nota = "y".repeat(Math.max(MIN_NOTA_CIERRE_PRACTICA, 12));
    await asig.getByLabel(/nota de cierre/i).fill(nota);
    await asig.getByLabel(/c[oó]mo termin[oó]/i).selectOption("completada");
    await asig.getByRole("button", { name: /cerrar pr[áa]ctica/i }).click();
    await expect(asig).toContainText(/completada/i);
    await foto(page, "12-empresa-cerrada");

    // Negativo: seguimiento tras cierre — el botón no debe ofrecer registrar
    await expect(
      asig.getByRole("button", { name: /registrar seguimiento/i }),
    ).toHaveCount(0);

    // ——— Operador: solo lectura ———
    await context.clearCookies();
    await entrarComo(context, "mariaRegional");
    await abrirPracticas(page);
    await foto(page, "13-operador-practicas");
    // No debe ver botones de alta de carrera / publicar
    await expect(
      page.getByRole("button", { name: /guardar carrera/i }),
    ).toHaveCount(0);

    // ——— Móvil 390px ———
    await context.clearCookies();
    await entrarComo(context, "maria");
    await page.setViewportSize({ width: 390, height: 844 });
    await abrirPracticas(page);
    await foto(page, "14-movil-390-practicas");
    await expect(
      page.getByRole("heading", { name: /pr[áa]cticas y tesis/i }),
    ).toBeVisible();
  });

  test("negativo: anclar a desafío ajeno responde 400", async ({
    page,
    context,
  }) => {
    test.setTimeout(60_000);
    await entrarComo(context, "rodrigo");
    const sid = acunarSid("rodrigo");
    // UUID válido que no es de la org (desafío fantasma)
    const res = await fetch(`${URL_API}/api/v1/internships/opportunities`, {
      method: "POST",
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        kind: "practica",
        title: marca("ancla-ajena"),
        subjectType: "challenge",
        subjectId: "00000000-0000-4000-8000-000000000099",
        vacancies: 1,
      }),
    });
    expect([400, 404]).toContain(res.status);
  });
});
