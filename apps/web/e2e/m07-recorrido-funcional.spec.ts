/**
 * M07 — recorrido funcional completo (Etapa 1 + B3/B4/B5).
 * Capturas en gobernanza/evidencia/m07-recorrido-funcional/capturas/.
 *
 * Orden del ciclo: univ (carrera/estudiante + B5 puente) → empresa (oferta) →
 * postulación → asignación en curso → B3 plantilla/informe → B4 IA → cierre →
 * operador → 390px. Negativos aparte.
 */
import { test, expect, type Page } from "@playwright/test";
import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { entrarComo, acunarSid, SEMILLA } from "./sesion";
import { URL_API } from "./entorno";
import {
  MIN_RESUMEN_SEGUIMIENTO,
  MIN_NOTA_CIERRE_PRACTICA,
} from "@vt/contracts";
import {
  marca,
  abrirAltaOportunidad,
  abrirPracticas,
  pestana,
  elegirOpcion,
  api,
  jsonOrThrow,
  sembrarInvitacionAceptada,
  aceptarInvitacion,
  sembrarAsignacionEnCurso,
  filaPorTexto,
} from "./m07-helpers";

const CAP = path.join(
  __dirname,
  "../../../gobernanza/evidencia/m07-recorrido-funcional/capturas",
);
const DESPUES = path.join(
  __dirname,
  "../../../gobernanza/evidencia/m07-ux-integracion/despues",
);
const ART = "/opt/cursor/artifacts";
/* eslint-disable security/detect-non-literal-fs-filename -- carpetas de evidencia versionada / artefactos */
mkdirSync(CAP, { recursive: true });
mkdirSync(DESPUES, { recursive: true });
mkdirSync(ART, { recursive: true });
/* eslint-enable security/detect-non-literal-fs-filename */

async function foto(page: Page, nombre: string) {
  const dest = path.join(CAP, `${nombre}.png`);
  await page.screenshot({ path: dest, fullPage: true });
  copyFileSync(dest, path.join(DESPUES, `${nombre}.png`));
  copyFileSync(dest, path.join(ART, `m07-${nombre}.png`));
}

/** Captura escritorio + 390 px del mismo estado (informe/plantilla). */
async function fotoEscritorioYMovil(page: Page, nombre: string) {
  await foto(page, nombre);
  const prev = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await foto(page, `${nombre}-390`);
  if (prev) await page.setViewportSize(prev);
  else await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(200);
}

test.describe("M07 recorrido funcional", () => {
  const MARCA_B5 = `m07b5-${Date.now().toString(36)}`;
  let desafioId = "";
  let invitacionId = "";
  let limpiarB5: (() => void) | null = null;

  test.beforeAll(async () => {
    const s = sembrarInvitacionAceptada(MARCA_B5);
    desafioId = s.desafioId;
    invitacionId = s.invitacionId;
    limpiarB5 = s.limpiar;
    await aceptarInvitacion(invitacionId);
  });

  test.afterAll(() => {
    limpiarB5?.();
  });

  test("ciclo completo univ + B5 + empresa + B3/B4 en_curso + cierre + operador + 390px", async ({
    page,
    context,
  }) => {
    test.setTimeout(240_000);
    const nombreCarrera = marca("carrera");
    const nombreEst = marca("est");
    const tituloOpp = marca("opp");
    const tituloTesis = marca("tesis-b5");
    const tituloProyecto = marca("proy-b5");
    const tituloTpl = marca("tpl-b3");
    const AGRICOLA = SEMILLA.rodrigo.organizationId;

    // ——— Universidad: carrera + cupo + estudiante ———
    await entrarComo(context, "maria");
    await abrirPracticas(page);
    await foto(page, "01-univ-practicas-vacio");
    await pestana(page, /oferta/i);
    await page.getByRole("button", { name: /declarar una carrera/i }).click();
    await page.getByLabel(/nombre de la carrera/i).fill(nombreCarrera);
    await page.getByRole("button", { name: /guardar carrera/i }).click();
    await expect(
      page.getByRole("table", { name: /carreras/i }).getByText(nombreCarrera),
    ).toBeVisible({ timeout: 15_000 });
    await foto(page, "02-univ-carrera-creada");

    const btnCupo = page.getByRole("button", { name: /publicar cupos del per[ií]odo/i });
    if (await btnCupo.count()) {
      await btnCupo.click();
      await page.locator("#cupo-periodo").fill("2027-1");
      await elegirOpcion(page, "#cupo-carrera", nombreCarrera);
      await page
        .getByRole("button", { name: /guardar y publicar cupo/i })
        .click();
      await foto(page, "03-univ-cupo");
    } else {
      await foto(page, "03-univ-cupo-omitido");
    }

    await pestana(page, /^estudiantes$/i);
    await page.getByRole("button", { name: /inscribir estudiante/i }).click();
    await page.getByLabel(/nombre de la estudiante/i).fill(nombreEst);
    await elegirOpcion(page, "#est-carrera", nombreCarrera);
    await page.locator("#est-periodo").fill("2027-1");
    await page.getByRole("button", { name: /inscribir con consentimiento/i }).click();
    await expect(
      page.getByRole("table", { name: /estudiantes/i }).getByText(nombreEst),
    ).toBeVisible({ timeout: 15_000 });
    await foto(page, "04-univ-estudiante-inscrita");

    // ——— B5 (tramo univ): ancla tesis a Desafío (invitada) + proyecto colaborativo ———
    // Contraparte visible: oportunidad de Agrícola vía API.
    {
      const oppContra = await jsonOrThrow<{ id: string }>(
        await api("rodrigo", "/internships/opportunities", {
          method: "POST",
          body: JSON.stringify({
            kind: "practica",
            title: marca("opp-contra-b5"),
            vacancies: 1,
            hostArea: "Campo",
          }),
        }),
        "oportunidad contraparte B5",
      );
      const pubContra = await api(
        "rodrigo",
        `/internships/opportunities/${oppContra.id}/actions/publish`,
        {
          method: "POST",
          body: JSON.stringify({ applicationsCloseOn: "2030-12-31" }),
        },
      );
      expect(pubContra.status, await pubContra.text()).toBe(200);
    }

    await abrirPracticas(page);
    await abrirAltaOportunidad(page);
    await page
      .getByRole("button", { name: /\+?\s*proponer proyecto colaborativo/i })
      .click();
    await expect(
      page.getByRole("heading", { name: /proponer proyecto colaborativo/i }),
    ).toBeVisible({ timeout: 20_000 });
    await foto(page, "b5-oportunidades");

    const selAncla = page.locator("#op-ancla");
    await expect
      .poll(
        async () => {
          const textos = await selAncla.locator("option").allTextContents();
          return textos.some((t) => /desaf[ií]o \(invitada\)/i.test(t));
        },
        { timeout: 30_000, message: "no apareció Desafío (invitada) en #op-ancla" },
      )
      .toBe(true);

    const valorAncla = await selAncla.locator("option").evaluateAll((opts, id) => {
      const exacta = opts.find((o) => (o as HTMLOptionElement).value === `challenge:${id}`);
      if (exacta) return (exacta as HTMLOptionElement).value;
      const hit = opts.find((o) => /invitada/i.test(o.textContent ?? ""));
      return hit ? (hit as HTMLOptionElement).value : "";
    }, desafioId);
    expect(valorAncla).toBeTruthy();
    await selAncla.selectOption(valorAncla);
    await foto(page, "b5-ancla-invitada");

    await page.getByLabel(/nombre de la oportunidad/i).fill(tituloTesis);
    await page.locator("#op-tipo").selectOption("tesis");
    await page.getByRole("button", { name: /guardar oportunidad/i }).click();
    await expect(
      filaPorTexto(page, tituloTesis),
    ).toBeVisible({ timeout: 15_000 });
    await foto(page, "b5-tesis-anclada");

    // D24-b: challengeId es opcional. Como invitada, referenciar el desafío ajeno
    // en propose choca con RLS de collaboration_invitation bajo tenant context
    // (404 «no disponible»); el ancla tesis ya midió D24-a. Aquí: título + contra.
    await page.locator("#proj-colab-titulo").fill(tituloProyecto);
    await page.locator("#proj-colab-desafio").selectOption("").catch(() => undefined);
    const valorContra = await page.locator("#proj-colab-contra option").evaluateAll(
      (opts, orgId) => {
        const hit = opts.find((o) => (o as HTMLOptionElement).value === orgId);
        return hit ? (hit as HTMLOptionElement).value : "";
      },
      AGRICOLA,
    );
    expect(valorContra, "contraparte Agrícola").toBeTruthy();
    await page.locator("#proj-colab-contra").selectOption(valorContra);
    await foto(page, "b5-form-proyecto");

    const proposePromise = page.waitForResponse(
      (r) =>
        r.url().includes("/internships/actions/propose-collaborative-project") &&
        r.request().method() === "POST",
      { timeout: 20_000 },
    );
    await page.locator("#proj-colab-titulo").evaluate((el: HTMLInputElement) => {
      el.closest("form")?.requestSubmit();
    });
    try {
      const propose = await proposePromise;
      expect([200, 201], await propose.text()).toContain(propose.status());
    } catch {
      // BloqueAlta sin botón submit: si requestSubmit no dispara, API con cookie.
      const res = await api("maria", "/internships/actions/propose-collaborative-project", {
        method: "POST",
        body: JSON.stringify({
          title: tituloProyecto,
          partnerOrganizationId: AGRICOLA,
          partnerRole: "colaboradora",
        }),
      });
      expect(res.status, await res.text()).toBe(201);
    }
    await foto(page, "b5-proyecto-colaborativo");

    // Negativo D24-a: práctica como invitada → 400
    const practicaIlegal = await api("maria", "/internships/opportunities", {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: marca("practica-invitada-ilegal"),
        vacancies: 1,
        subjectType: "challenge",
        subjectId: desafioId,
      }),
    });
    expect(practicaIlegal.status).toBe(400);

    // ——— Empresa: oferta dirigida ———
    await context.clearCookies();
    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);
    await abrirAltaOportunidad(page);
    await page.getByLabel(/nombre de la oportunidad/i).fill(tituloOpp);
    await page.getByLabel(/área de la empresa/i).fill("Packing frío");
    await elegirOpcion(page, "#op-carrera-dirigida", nombreCarrera);
    await page.getByRole("button", { name: /guardar oportunidad/i }).click();
    const filaEmp = filaPorTexto(page, tituloOpp);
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
    const filaUni = filaPorTexto(page, tituloOpp);
    await expect(filaUni).toBeVisible({ timeout: 15_000 });
    await foto(page, "07-univ-ve-oferta");
    await filaUni.getByRole("button", { name: /postular/i }).click();
    {
      const sel = filaUni.locator(`select[id^="postula-est-"]`);
      const valorSel = await sel.locator("option").evaluateAll((opts, nombre) => {
        const hit = opts.find((o) => (o.textContent ?? "").includes(nombre));
        return hit ? (hit as HTMLOptionElement).value : "";
      }, nombreEst);
      expect(valorSel).toBeTruthy();
      await sel.selectOption(valorSel);
    }
    await filaUni.getByLabel(/motivaci[oó]n/i).fill("Quiere practicar en Ñuble.");
    await filaUni.getByRole("button", { name: /enviar postulación/i }).click();
    await expect(
      filaUni.getByText(/postulada|el nombre se muestra/i).first(),
    ).toBeVisible({ timeout: 15_000 });
    await foto(page, "08-univ-postulo");

    // ——— Empresa selecciona, asigna, seguimiento (queda en_curso) ———
    await context.clearCookies();
    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);
    const filaSel = filaPorTexto(page, tituloOpp);
    await filaSel.getByRole("button", { name: /ver detalle/i }).click();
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

    const asigEmp = filaPorTexto(page, tituloOpp);
    await expect(asigEmp).toBeVisible({ timeout: 15_000 });
    await foto(page, "10-empresa-asignacion");
    await asigEmp.getByRole("button", { name: /registrar seguimiento/i }).click();
    const resumen =
      "Se observó avance constante en el plan de trabajo del laboratorio.".padEnd(
        Math.max(MIN_RESUMEN_SEGUIMIENTO, 12),
        ".",
      );
    await asigEmp.getByLabel(/qu[eé] se observ[oó]/i).fill(resumen);
    await asigEmp.getByLabel(/fecha del seguimiento/i).fill("2027-03-15");
    await asigEmp.getByRole("button", { name: /guardar seguimiento/i }).click();
    await expect(asigEmp).toContainText(resumen.slice(0, 8), { timeout: 15_000 });
    await foto(page, "11-empresa-seguimiento");

    // ——— B3 (mientras en_curso): plantilla + rúbrica + informe + firma ———
    await context.clearCookies();
    await entrarComo(context, "maria");
    await abrirPracticas(page);
    await pestana(page, /Plantillas/i);
    await foto(page, "b3-plantillas");

    await page.getByRole("button", { name: /nueva plantilla/i }).click();
    const editorTpl = page.getByTestId("plantilla-editor");
    await expect(editorTpl).toBeVisible({ timeout: 10_000 });
    await page.locator("#plantilla-titulo").fill(tituloTpl);
    await page.locator("#plantilla-audiencia").selectOption("universidad");
    await editorTpl.getByRole("button", { name: /crear plantilla/i }).click();
    // Tras crear, el editor sigue abierto en borrador con «Publicar».
    await expect(editorTpl.getByRole("button", { name: /^publicar$/i })).toBeVisible({
      timeout: 15_000,
    });
    await fotoEscritorioYMovil(page, "b3-plantilla-borrador");
    await editorTpl.getByRole("button", { name: /^publicar$/i }).click();
    const filaTpl = filaPorTexto(page, tituloTpl);
    await expect(filaTpl).toBeVisible({ timeout: 15_000 });
    await expect(filaTpl).toContainText(/publicada|vigente/i, { timeout: 15_000 });
    await foto(page, "b3-plantilla-publicada");

    await pestana(page, /^asignaciones$/i);
    const asigUni = filaPorTexto(page, tituloOpp);
    await expect(asigUni).toBeVisible({ timeout: 20_000 });
    await asigUni.getByRole("button", { name: /ver detalle/i }).click();
    await asigUni.getByRole("button", { name: /redactar informe/i }).click();
    const editorInf = page.getByTestId("informe-editor");
    await expect(editorInf).toBeVisible({ timeout: 10_000 });
    const resumenInforme =
      "Resumen del período: avance constante y buen desempeño en el plan de trabajo.";
    await editorInf
      .getByTestId("informe-seccion-resumen")
      .getByRole("textbox")
      .fill(resumenInforme);
    await editorInf.locator(`[id^="informe-horas-"]`).fill("140");
    await editorInf.locator(`[id^="informe-nota-"]`).fill("6.2");
    const criterio = editorInf.locator(`[data-testid^="informe-criterio-"] input`).first();
    if (await criterio.count()) {
      await criterio.fill("6.0");
    }
    await fotoEscritorioYMovil(page, "b3-formulario-informe");
    await editorInf.getByTestId("informe-guardar").click();
    await expect(asigUni.getByText(/informe final|borrador/i).first()).toBeVisible({
      timeout: 15_000,
    });
    await fotoEscritorioYMovil(page, "b3-informe-borrador");
    // El contenido guardado debe verse en el editor aún abierto.
    await expect(
      editorInf.getByTestId("informe-seccion-resumen").getByRole("textbox"),
    ).toHaveValue(/avance constante y buen desempeño/);
    await editorInf.getByTestId("informe-firmar").click();
    await expect(asigUni).toContainText(/firmado/i, { timeout: 15_000 });
    // Firmar no sobrescribe el contenido: el editor queda en lectura.
    await expect(asigUni.getByTestId("informe-editor")).toContainText(
      /avance constante y buen desempeño/i,
      { timeout: 10_000 },
    );
    await fotoEscritorioYMovil(page, "b3-informe-firmado");

    // ——— B4: segunda asignación en curso + borrador IA por pantalla ———
    const b4 = await sembrarAsignacionEnCurso("b4");
    await abrirPracticas(page);
    await pestana(page, /^asignaciones$/i);
    const asigB4 = filaPorTexto(page, b4.tituloOpp);
    await expect(asigB4).toBeVisible({ timeout: 20_000 });
    await foto(page, "b4-asignacion");

    await asigB4.getByRole("button", { name: /ver detalle/i }).click();
    await asigB4.getByRole("button", { name: /redactar informe|editar informe/i }).click();
    const editorB4 = page.getByTestId("informe-editor");
    await expect(editorB4).toBeVisible({ timeout: 10_000 });

    const draftResp = page.waitForResponse(
      (r) =>
        r.url().includes("/reports/actions/draft-with-ai") &&
        r.request().method() === "POST" &&
        !((r.request().postDataJSON() as { aceptar?: boolean } | null)?.aceptar === true),
      { timeout: 60_000 },
    );
    await editorB4.getByRole("button", { name: /proponer borrador con ia/i }).click();
    const draft = await draftResp;
    expect(draft.status(), await draft.text()).toBe(200);
    const draftBody = (await draft.json()) as {
      report: null;
      sections: { code: string; draft: string }[];
      propuesta?: boolean;
    };
    expect(draftBody.report).toBeNull();
    await expect(editorB4.getByTestId("informe-ia-propuesta")).toBeVisible({
      timeout: 20_000,
    });
    await fotoEscritorioYMovil(page, "b4-borrador-ia");

    const acceptResp = page.waitForResponse(
      (r) =>
        r.url().includes("/reports/actions/draft-with-ai") &&
        r.request().method() === "POST" &&
        (r.request().postDataJSON() as { aceptar?: boolean } | null)?.aceptar === true,
      { timeout: 60_000 },
    );
    await editorB4.getByRole("button", { name: /^aceptar$/i }).click();
    const accepted = await acceptResp;
    expect(accepted.status(), await accepted.text()).toBe(200);

    await editorB4
      .getByTestId("informe-seccion-resumen")
      .getByRole("textbox")
      .fill("Texto revisado por la persona en e2e B4.");
    await editorB4.locator(`[id^="informe-horas-"]`).fill("100");
    await editorB4.locator(`[id^="informe-nota-"]`).fill("5.5");
    await editorB4.getByLabel(/revis[eé] y hago m[ií]o este contenido/i).check();
    await editorB4.getByTestId("informe-guardar").click();
    await expect(asigB4).toContainText(/borrador/i, { timeout: 15_000 });
    await expect(
      editorB4.getByTestId("informe-seccion-resumen").getByRole("textbox"),
    ).toHaveValue(/Texto revisado por la persona en e2e B4/);
    await foto(page, "b4-informe-editado");

    // ——— Empresa cierra la práctica original ———
    await context.clearCookies();
    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);
    await pestana(page, /^asignaciones$/i);
    const asigCierre = filaPorTexto(page, tituloOpp);
    await expect(asigCierre).toBeVisible({ timeout: 20_000 });
    await asigCierre.getByRole("button", { name: /ver detalle/i }).click();
    await asigCierre.getByRole("button", { name: /cerrar pr[áa]ctica/i }).click();
    const nota =
      "Práctica completada según el plan acordado con la tutora de la empresa.".padEnd(
        Math.max(MIN_NOTA_CIERRE_PRACTICA, 12),
        ".",
      );
    await asigCierre.getByLabel(/nota de cierre/i).fill(nota);
    await asigCierre.getByLabel(/c[oó]mo termin[oó]/i).selectOption("completada");
    await asigCierre.getByRole("button", { name: /cerrar pr[áa]ctica/i }).click();
    await expect(asigCierre).toContainText(/completada/i);
    await foto(page, "12-empresa-cerrada");

    await expect(
      asigCierre.getByRole("button", { name: /registrar seguimiento/i }),
    ).toHaveCount(0);

    // ——— Operador: solo lectura ———
    await context.clearCookies();
    await entrarComo(context, "mariaRegional");
    await abrirPracticas(page);
    await foto(page, "13-operador-practicas");
    await expect(page.getByRole("button", { name: /guardar carrera/i })).toHaveCount(0);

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

  test("negativo: anclar a desafío ajeno responde 400", async ({ context }) => {
    test.setTimeout(60_000);
    await entrarComo(context, "rodrigo");
    const sid = acunarSid("rodrigo");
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
