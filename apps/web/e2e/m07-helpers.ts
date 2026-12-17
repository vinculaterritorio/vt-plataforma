/**
 * Ayudantes del recorrido M07 (UI + siembra vía API con cookie acuñada).
 */
import { expect, type Page } from "@playwright/test";
import { acunarSid, SEMILLA } from "./sesion";
import { URL_API } from "./entorno";
import { consultar, lit, valor } from "./oraculo";

/**
 * Nombre legible para pantallas + sufijo único (antes era VTQA-…).
 * El e2e sigue pudiendo localizar por el texto completo.
 */
const ETIQUETAS: Record<string, string> = {
  carrera: "Ingeniería en Alimentos",
  est: "Camila Soto",
  opp: "Práctica en control de calidad",
  "tesis-b5": "Tesis anclada a desafío",
  "proy-b5": "Proyecto colaborativo territorial",
  "tpl-b3": "Informe final de práctica",
  "opp-contra-b5": "Práctica de contraparte",
  "opp-b2": "Práctica en gestión de inventario",
  "est-b2": "Diego Núñez",
  "carrera-b2": "Agronomía",
};

/** Contador por proceso: evita colisión cuando dos specs llaman en el mismo segundo. */
let _marcaSeq = 0;

export const marca = (que: string) => {
  const clave = que.replace(/-b\d+$/, (m) => m); // conserva -b2 etc. si está en mapa
  const base =
    ETIQUETAS[que] ??
    ETIQUETAS[clave] ??
    (que.startsWith("carrera")
      ? "Carrera de prueba"
      : que.startsWith("est")
        ? "Estudiante de prueba"
        : que.startsWith("opp")
          ? "Oportunidad de práctica"
          : que.startsWith("tpl")
            ? "Plantilla de informe"
            : que.replace(/-/g, " "));
  // Sufijo único: ms + secuencia (hora sola colisionaba entre specs en paralelo).
  _marcaSeq += 1;
  const uniq = `${Date.now().toString(36)}-${_marcaSeq.toString(36)}`;
  return `${base} (${uniq})`;
};

export async function abrirPracticas(page: Page) {
  await page.goto("/internships", { waitUntil: "networkidle" });
  await expect(
    page.getByRole("heading", { name: /pr[áa]cticas y tesis/i }),
  ).toBeVisible({ timeout: 20_000 });
}

/** Abre el BloqueAlta plegado de nueva oportunidad (mismo patrón que Estudiantes). */
export async function abrirAltaOportunidad(page: Page) {
  const btn = page.getByRole("button", {
    name: /\+?\s*nueva oportunidad de pr[áa]ctica o tesis/i,
  });
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
  }
  await expect(page.getByLabel(/nombre de la oportunidad/i)).toBeVisible({
    timeout: 10_000,
  });
}

export async function pestana(page: Page, nombre: RegExp | string) {
  // Mismo control que Necesidades: SegmentedFilter (role=group + aria-pressed).
  await page
    .getByRole("group", { name: /secciones de pr[áa]cticas/i })
    .getByRole("button", { name: nombre })
    .click();
}

/**
 * Fila de oportunidad/asignación/plantilla.
 * Las asignaciones usan <tbody data-testid="asig-…"> que envuelve la fila y el
 * detalle expandido, así getByLabel/getByRole ven seguimiento y Cerrar.
 */
export function filaPorTexto(page: Page, texto: string | RegExp) {
  // hasText con string hace coincidencia de subcadena (case-sensitive en
  // Playwright); con RegExp, la que pase el llamador. Sin new RegExp(var).
  return page
    .locator('[data-testid^="op-"], [data-testid^="asig-"], [data-testid^="tpl-"]')
    .filter({ hasText: texto });
}

export async function elegirOpcion(page: Page, selector: string, texto: string) {
  const valorOpt = await page.locator(`${selector} option`).evaluateAll(
    (opts, nombre) => {
      const hit = opts.find((o) => (o.textContent ?? "").includes(nombre));
      return hit ? (hit as HTMLOptionElement).value : "";
    },
    texto,
  );
  expect(valorOpt, `opción no hallada en ${selector}: ${texto}`).toBeTruthy();
  await page.locator(selector).selectOption(valorOpt);
}

/** POST/PATCH/… al API de la suite con cookie acuñada. */
export async function api(
  persona: "maria" | "rodrigo" | "mariaRegional",
  ruta: string,
  init: RequestInit = {},
): Promise<Response> {
  const sid = acunarSid(persona);
  return fetch(`${URL_API}/api/v1${ruta}`, {
    ...init,
    headers: {
      cookie: `vt_sid=${sid}`,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

export async function jsonOrThrow<T>(res: Response, que: string): Promise<T> {
  const texto = await res.text();
  expect(res.ok, `${que} → ${res.status}: ${texto}`).toBeTruthy();
  return JSON.parse(texto) as T;
}

/**
 * Semilla B5: desafío de Agrícola + UnACh invitada y aceptada (mismo molde que
 * m04-invitada.spec.ts + respond por API).
 */
export function sembrarInvitacionAceptada(marcaTxt: string): {
  desafioId: string;
  invitacionId: string;
  limpiar: () => void;
} {
  const AGRICOLA = SEMILLA.rodrigo.organizationId;
  const RODRIGO = SEMILLA.rodrigo.identityId;
  const UNACH = SEMILLA.maria.organizationId;
  const MARIA = SEMILLA.maria.identityId;

  const insertar = (sql: string, queEs: string): string => {
    const r = consultar(`WITH nueva AS (${sql}) SELECT id FROM nueva`);
    expect(r.ok, `no se pudo crear ${queEs}: ${r.ultima}`).toBe(true);
    expect(r.ultima, `${queEs} no devolvió id`).toMatch(/^[0-9a-f-]{36}$/i);
    return r.ultima.trim();
  };
  const ejecutar = (sql: string, queEs: string): void => {
    const r = consultar(sql);
    expect(r.ok, `falló ${queEs}: ${r.ultima}`).toBe(true);
  };

  const capacidadId = insertar(
    `INSERT INTO capability (organization_id, subject_type, title, visibility, created_by)
     VALUES (${lit(UNACH)}::uuid, 'organizacion', ${lit(`${marcaTxt} lab`)}, 'ecosistema', ${lit(MARIA)}::uuid)
     RETURNING id`,
    "capacidad B5",
  );

  const desafioId = insertar(
    `INSERT INTO challenge (organization_id, created_by, title, objective, scope)
     VALUES (${lit(AGRICOLA)}::uuid, ${lit(RODRIGO)}::uuid, ${lit(`${marcaTxt} desafío puente`)},
             'objetivo suficiente para ancla e2e B5', 'packing de Chillán')
     RETURNING id`,
    "desafío B5",
  );
  ejecutar(
    `UPDATE challenge SET status='submitted', updated_at=now() WHERE id=${lit(desafioId)}`,
    "envío",
  );
  ejecutar(
    `UPDATE challenge SET status='admissible', reviewed_by=${lit(MARIA)}::uuid, reviewed_at=now(), updated_at=now()
      WHERE id=${lit(desafioId)}`,
    "admisibilidad",
  );
  ejecutar(
    `UPDATE challenge SET status='published', visibility='ecosystem', sent_to_matching_at=now(), updated_at=now()
      WHERE id=${lit(desafioId)}`,
    "publicación",
  );

  const candidato = insertar(
    `INSERT INTO match_candidate (
       organization_id, challenge_id, capability_id, origin, rationale, status,
       shortlisted_by, shortlisted_at, desafio_en_matching, created_by)
     VALUES (
       ${lit(AGRICOLA)}::uuid, ${lit(desafioId)}::uuid, ${lit(capacidadId)}::uuid, 'manual',
       'Fundamento suficiente shortlist e2e B5.', 'en_shortlist',
       ${lit(RODRIGO)}::uuid, now(), true, ${lit(RODRIGO)}::uuid)
     RETURNING id`,
    "candidato B5",
  );

  const invitacionId = insertar(
    `INSERT INTO collaboration_invitation (organization_id, candidate_id, message, sent_by, expires_at)
     VALUES (${lit(AGRICOLA)}::uuid, ${lit(candidato)}::uuid, ${lit(`${marcaTxt} invita`)},
             ${lit(RODRIGO)}::uuid, now() + interval '30 days')
     RETURNING id`,
    "invitación B5",
  );
  expect(
    valor(
      `SELECT invited_organization_id FROM collaboration_invitation WHERE id=${lit(invitacionId)}`,
    ),
  ).toBe(UNACH);

  return {
    desafioId,
    invitacionId,
    limpiar: () => {
      const marcaSql = lit(`${marcaTxt}%`);
      consultar(
        `delete from internship_opportunity where subject_id = ${lit(desafioId)}::uuid or title like ${marcaSql};
         delete from project_organization where project_id in (
           select id from project where title like ${marcaSql});
         delete from project where title like ${marcaSql};
         delete from collaboration_invitation where id = ${lit(invitacionId)}::uuid or message like ${marcaSql};
         delete from match_candidate where challenge_id = ${lit(desafioId)}::uuid;
         delete from challenge where id = ${lit(desafioId)}::uuid or title like ${marcaSql};
         delete from capability where title like ${marcaSql};
         select 'retirado';`,
      );
    },
  };
}

/** Acepta la invitación por API (misma ruta que la UI de m04). */
export async function aceptarInvitacion(invitacionId: string): Promise<void> {
  const res = await api("maria", `/collaboration-invitations/${invitacionId}/actions/respond`, {
    method: "POST",
    body: JSON.stringify({ response: "aceptada", note: "Aceptada en e2e M07 B5." }),
  });
  expect(res.status, await res.text()).toBe(200);
}

/**
 * Segunda asignación en curso (para B4 si B3 ya firmó el informe de la primera).
 */
export async function sembrarAsignacionEnCurso(sufijo: string): Promise<{
  tituloOpp: string;
  assignmentId: string;
}> {
  const nombreCarrera = marca(`carrera-${sufijo}`);
  const nombreEst = marca(`est-${sufijo}`);
  const tituloOpp = marca(`opp-${sufijo}`);

  const carrera = await jsonOrThrow<{ id: string }>(
    await api("maria", "/internships/programs", {
      method: "POST",
      body: JSON.stringify({ name: nombreCarrera, level: "profesional" }),
    }),
    "crear carrera",
  );
  const est = await jsonOrThrow<{ id: string }>(
    await api("maria", "/internships/students", {
      method: "POST",
      body: JSON.stringify({
        fullName: nombreEst,
        programId: carrera.id,
        period: "2027-1",
        consentConfirmed: true,
      }),
    }),
    "inscribir estudiante",
  );
  const opp = await jsonOrThrow<{ id: string }>(
    await api("rodrigo", "/internships/opportunities", {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: tituloOpp,
        vacancies: 1,
        hostArea: "Lab e2e",
      }),
    }),
    "crear oportunidad",
  );
  const pub = await api("rodrigo", `/internships/opportunities/${opp.id}/actions/publish`, {
    method: "POST",
    body: JSON.stringify({ applicationsCloseOn: "2030-12-31" }),
  });
  expect(pub.status, await pub.text()).toBe(200);

  const postula = await jsonOrThrow<{ id: string }[]>(
    await api("maria", `/internships/opportunities/${opp.id}/applications`, {
      method: "POST",
      body: JSON.stringify({
        enrollmentId: est.id,
        motivation: "Motivación suficiente para siembra e2e M07 B4.",
      }),
    }),
    "postular",
  );
  const applicationId = postula[0]!.id;
  const sel = await api("rodrigo", `/internships/applications/${applicationId}/actions/select`, {
    method: "POST",
    body: "{}",
  });
  expect(sel.status, await sel.text()).toBe(200);

  const asg = await jsonOrThrow<{ id: string }>(
    await api("rodrigo", `/internships/applications/${applicationId}/assignment`, {
      method: "POST",
      body: JSON.stringify({
        startsOn: "2027-03-01",
        tutorMembershipId: "00000000-0000-4000-8000-000000000014",
      }),
    }),
    "asignar",
  );

  await api("maria", `/internships/assignments/${asg.id}/checkpoints`, {
    method: "POST",
    body: JSON.stringify({
      occurredOn: "2027-03-10",
      kind: "seguimiento",
      summary: "Se observó avance en el plan de trabajo del laboratorio e2e.",
    }),
  });

  return { tituloOpp, assignmentId: asg.id };
}
