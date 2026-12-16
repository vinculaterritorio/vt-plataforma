/**
 * VT-TST-E2E-005: el recorrido de convenio y activación de extremo a extremo.
 *
 * M06 — Convenios y alianzas. «Vencido se calcula, no se guarda».
 *
 * La regla del módulo no es una preferencia de diseño: es la diferencia entre
 * una pantalla que dice la verdad sola y una que la dice sólo si alguien
 * ejecutó algo anoche. `agreement.status` admite TRES valores —`borrador`,
 * `vigente`, `terminado`— y un CHECK impide el cuarto. «Vencido» se deriva al
 * responder, comparando `valid_until` con hoy.
 *
 * Una regla así se puede afirmar en tres capas y estar rota en cualquiera de
 * ellas, así que aquí se mide en las tres, y cada control por los dos lados:
 *
 *  1. **La base.** El CHECK rechaza `vencido` (`docker exec … psql`) y acepta
 *     los tres que sí existen. Sin el lado que pasa, un CHECK que rechazara
 *     TODO se vería igual de verde.
 *  2. **El API.** No hay puerta que acepte un `status` del cliente: ni al
 *     crear, ni al activar, ni con PATCH/PUT —que no existen—.
 *  3. **La pantalla.** Dos convenios con el MISMO valor guardado (`vigente`)
 *     se pintan distinto —«Vencido» y «Vigente»— porque lo único que los
 *     separa es la fecha. Ése es el experimento que demuestra que se deriva:
 *     si la pantalla pintase el estado almacenado, los dos dirían lo mismo.
 *
 * Las fechas se calculan relativas a hoy EN CHILE, que es el reloj con el que
 * el servidor deriva el estado desde el 05-09-2026. Antes decía «en UTC» y era
 * cierto; al arreglar el defecto del huso dejó de serlo, y con el helper viejo
 * este spec se habría puesto rojo todas las noches entre las 20:00 y las 24:00
 * —exactamente la franja del defecto, con el signo cambiado—. Fijar las fechas
 * a mano tampoco vale: haría que el spec caducara solo.
 *
 * La sesión se acuña por fuera (`sesion.ts`). No se enciende AUTH_DEV_LOGIN.
 */
import { test, expect, type APIRequestContext, type Locator } from "@playwright/test";
import { URL_WEB } from "./entorno";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar } from "./oraculo";

/** Mismo origen que usa el navegador: Next reescribe /api/v1 hacia el 3001. */
const API = "/api/v1";
const ORG_CARLA = SEMILLA.carla.organizationId;

/** Prefijo reconocible y distinto en cada corrida: los datos quedan en la base. */
const MARCA = `VTQA-M06-${Date.now().toString(36)}`;

interface Convenio {
  id: string;
  title: string;
  status: string;
  effectiveStatus: string;
  validFrom: string | null;
  validUntil: string | null;
}

/**
 * Día ISO desplazado, en el calendario de Chile: el reloj con el que el
 * servidor compara (`ZONA_HORARIA` en agreement.service.ts). No se copia el
 * desfase a mano porque Chile alterna UTC-3 y UTC-4.
 */
const PARTES_DEL_DIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Santiago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dia = (desplazamiento: number): string => {
  const p = Object.fromEntries(
    PARTES_DEL_DIA.formatToParts(new Date(Date.now() + desplazamiento * 86_400_000)).map(
      (x) => [x.type, x.value],
    ),
  );
  return `${p.year}-${p.month}-${p.day}`;
};

/**
 * La base como oráculo externo. El API también devuelve `status`, pero creerle
 * al API para comprobar lo que el API guarda es un oráculo circular: si
 * mintiera, mentiría en las dos respuestas.
 *
 * La copia local de este ayudante —con `docker exec vt_postgres` escrito a
 * mano— se fue a `oraculo.ts` el 06-09-2026: era una de tres copias iguales, y
 * en CI el motor es un `services:` del job, sin ningún contenedor al que entrar
 * por ese nombre. `salida` se conserva como nombre del campo para no tocar las
 * veinte llamadas de abajo.
 */
function sql(consulta: string): { ok: boolean; salida: string } {
  const r = consultar(consulta);
  return { ok: r.ok, salida: r.ok ? r.lineas.join("\n") : r.ultima };
}

const estadoGuardado = (id: string): string =>
  sql(`SELECT status FROM agreement WHERE id = '${id}'`).salida;

async function crear(api: APIRequestContext, titulo: string, extra: object = {}) {
  const r = await api.post(`${API}/agreements`, { data: { title: titulo, ...extra } });
  expect(r.status(), `crear «${titulo}»`).toBe(201);
  return (await r.json()) as Convenio;
}

async function activar(api: APIRequestContext, id: string, desde: string, hasta: string) {
  const r = await api.post(`${API}/agreements/${id}/actions/activate`, {
    data: { validFrom: desde, validUntil: hasta },
  });
  expect(r.status(), `activar ${id}`).toBe(200);
  return (await r.json()) as Convenio;
}

/** El convenio, tal y como lo pinta la lista. */
const fila = (page: import("@playwright/test").Page, id: string): Locator =>
  page.getByTestId(`ag-${id}`);

test.beforeEach(async ({ context, baseURL }) => {
  await entrarComo(context, "carla", { baseURL: baseURL ?? URL_WEB });
});

// ---------------------------------------------------------------- (1) la base

test("el CHECK de la base admite tres estados y «vencido» no es uno", () => {
  const inserta = (columnas: string, valores: string) =>
    sql(
      `BEGIN; INSERT INTO agreement (organization_id, title, ${columnas}) ` +
        `VALUES ('${ORG_CARLA}', '${MARCA} check', ${valores}) RETURNING status; ROLLBACK;`,
    );

  // El lado que DEBE fallar.
  const vencido = inserta("status", "'vencido'");
  expect(vencido.ok, `guardar «vencido» tendría que ser imposible: ${vencido.salida}`)
    .toBe(false);
  expect(vencido.salida).toContain("agreement_status_check");

  // El lado que DEBE pasar, los tres. Sin él, un CHECK que rechazara todo se
  // vería exactamente igual de verde que uno correcto.
  expect(inserta("status", "'borrador'").ok).toBe(true);
  expect(
    inserta("status, valid_from, valid_until", `'vigente', '${dia(-1)}', '${dia(30)}'`).ok,
  ).toBe(true);
  expect(
    inserta(
      "status, terminated_on, termination_note",
      `'terminado', CURRENT_DATE, 'Termino por acuerdo de las partes.'`,
    ).ok,
  ).toBe(true);
});

// ----------------------------------------------------------------- (2) el API

test("ninguna puerta del API deja que el cliente escriba el estado", async ({ context }) => {
  // `context.request` y no la fixture `request`: la segunda es un contexto de
  // red aparte, sin las cookies del navegador, y respondía 401 a todo.
  const request = context.request;
  // Al crear: el campo colado se ignora, no se copia.
  const colado = await crear(request, `${MARCA} colado`, {
    status: "vencido",
    effectiveStatus: "vencido",
  });
  expect(colado.status).toBe("borrador");
  expect(estadoGuardado(colado.id)).toBe("borrador");

  // Al activar: el estado lo pone el servidor, y el cliente sólo trae fechas.
  const activado = await activar(request, colado.id, dia(-90), dia(-1));
  expect(activado.status).toBe("vigente");
  expect(activado.effectiveStatus).toBe("vencido");
  expect(estadoGuardado(colado.id)).toBe("vigente");

  // Y no hay una tercera puerta: el recurso no admite edición directa.
  for (const metodo of ["patch", "put"] as const) {
    const r = await request[metodo](`${API}/agreements/${colado.id}`, {
      data: { status: "vencido" },
    });
    expect(r.status(), `${metodo.toUpperCase()} /agreements/:id`).toBe(404);
  }
});

// ------------------------------------------------------------ (3) la pantalla

test("dos convenios con el mismo estado guardado se pintan distinto", async ({
  page,
  context,
}) => {
  const request = context.request;
  // Idénticos salvo en la fecha de término. Los dos quedan «vigente» en la base.
  const caducado = await crear(request, `${MARCA} caducado`);
  await activar(request, caducado.id, dia(-90), dia(-1));
  const corriente = await crear(request, `${MARCA} corriente`);
  await activar(request, corriente.id, dia(-90), dia(90));

  expect(estadoGuardado(caducado.id)).toBe("vigente");
  expect(estadoGuardado(corriente.id)).toBe("vigente");

  await page.goto("/agreements");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/convenios/i);

  await expect(fila(page, caducado.id)).toContainText("Vencido");
  await expect(fila(page, caducado.id)).not.toContainText("Vigente");
  await expect(fila(page, corriente.id)).toContainText("Vigente");
  await expect(fila(page, corriente.id)).not.toContainText("Vencido");
});

test("el corte es el día de término, no el anterior", async ({ page, context }) => {
  const request = context.request;
  // Cuatro convenios que sólo se diferencian en un día de fecha.
  const casos = [
    { nombre: "vence-hoy", desde: dia(-30), hasta: dia(0), etiqueta: "Vigente" },
    { nombre: "vencio-ayer", desde: dia(-30), hasta: dia(-1), etiqueta: "Vencido" },
    { nombre: "empieza-hoy", desde: dia(0), hasta: dia(30), etiqueta: "Vigente" },
    { nombre: "empieza-manana", desde: dia(1), hasta: dia(30), etiqueta: "Aún no empieza" },
  ];
  const creados: Array<{ id: string; etiqueta: string; nombre: string }> = [];
  for (const caso of casos) {
    const c = await crear(request, `${MARCA} ${caso.nombre}`);
    await activar(request, c.id, caso.desde, caso.hasta);
    creados.push({ id: c.id, etiqueta: caso.etiqueta, nombre: caso.nombre });
    // Los cuatro guardan lo mismo: la diferencia no está en la base.
    expect(estadoGuardado(c.id), caso.nombre).toBe("vigente");
  }

  await page.goto("/agreements");
  for (const c of creados) {
    await expect(fila(page, c.id), c.nombre).toContainText(c.etiqueta);
  }
});

test("el aviso separa el que ya venció del que vence pronto", async ({ page, context }) => {
  const request = context.request;
  const caducado = await crear(request, `${MARCA} aviso-caducado`);
  await activar(request, caducado.id, dia(-90), dia(-2));
  const proximo = await crear(request, `${MARCA} aviso-proximo`);
  await activar(request, proximo.id, dia(-90), dia(10));
  // El lado que NO debe salir: fuera de la ventana de 60 días.
  const lejano = await crear(request, `${MARCA} aviso-lejano`);
  await activar(request, lejano.id, dia(-90), dia(400));

  await page.goto("/agreements");
  const avisos = page.getByTestId("avisos");
  await expect(avisos).toContainText(`${MARCA} aviso-caducado — venció el`);
  await expect(avisos).toContainText(`${MARCA} aviso-proximo — vence el`);
  await expect(avisos).not.toContainText(`${MARCA} aviso-lejano`);
});

test("el ciclo de la pantalla: registrar, poner en vigencia y terminar", async ({
  page,
  context,
}) => {
  const request = context.request;
  const titulo = `${MARCA} ciclo`;
  await page.goto("/agreements");

  // --- registrar (alta plegada: mismo patrón que Prácticas) ---------------
  await page.getByRole("button", { name: /\+?\s*Nuevo convenio/i }).click();
  await page.locator("#conv-titulo").fill(titulo);
  await page.getByRole("button", { name: "Registrar convenio" }).click();

  const li = page.locator('li[data-testid^="ag-"]').filter({ hasText: titulo });
  await expect(li).toHaveCount(1);
  await expect(li).toContainText("Borrador");
  await expect(li).toContainText("Sin vigencia definida");

  const id = (await li.getAttribute("data-testid"))!.replace("ag-", "");
  expect(estadoGuardado(id)).toBe("borrador");

  // --- poner en vigencia ---------------------------------------------------
  await li.getByRole("button", { name: "Poner en vigencia" }).click();
  await li.getByLabel("Vigente desde").fill(dia(-1));
  await li.getByLabel("Hasta").fill(dia(60));
  await li.getByRole("button", { name: "Confirmar vigencia" }).click();

  // NO se comprueba con toContainText("Vigente"), y el motivo importa: el
  // formulario de vigencia se dibuja DENTRO de este mismo `li` y su primer
  // campo se llama «Vigente desde». Esa aserción casaba con la etiqueta del
  // formulario ABIERTO y pasaba en el primer intento, sin esperar a nada.
  // Medía el formulario, no el estado.
  //
  // En esta máquina el API contestaba antes de que corriera la línea siguiente
  // y salía verde; en el runner de Actions no, y `estadoGuardado` leía la base
  // con la petición aún en vuelo: esperaba «vigente» y encontraba «borrador».
  // Verde aquí y rojo allá, con el mismo código y la misma prueba.
  //
  // «Terminar» sólo se dibuja cuando `c.status === 'vigente'`, y ese estado
  // llega de releer la lista DESPUÉS de que la activación resolviera. Si el
  // botón está, el servidor ya lo guardó.
  await expect(li.getByRole("button", { name: "Terminar", exact: true })).toBeVisible();
  expect(estadoGuardado(id)).toBe("vigente");

  // --- terminar: el lado que DEBE fallar -----------------------------------
  // Un motivo de cinco letras no explica nada, y el API lo rechaza con la
  // razón dentro. La pantalla tiene que enseñarla, no tragársela.
  // El motivo se escribe en la propia fila desde el 15-09-2026: `window.prompt`
  // era un cuadro del sistema operativo dentro de una pantalla con tokens.
  await li.getByRole("button", { name: "Terminar", exact: true }).click();
  await li.getByRole("textbox", { name: /por qu[ée] se termina/i }).fill("corto");
  // Desde #280 la pantalla no deja enviar lo que el API va a rechazar: el botón
  // se apaga por debajo del mínimo del API (MIN_MOTIVO, 10) y la nota lo dice.
  await expect(li.getByRole("button", { name: "Terminar este convenio" })).toBeDisabled();
  await expect(li.getByText(/al menos 10 caracteres/i).first()).toBeVisible();
  await expect(li).toContainText("Vigente");
  expect(estadoGuardado(id)).toBe("vigente");

  // --- terminar: el lado que DEBE pasar ------------------------------------
  await li
    .getByRole("textbox", { name: /por qu[ée] se termina/i })
    .fill("Termino anticipado por acuerdo de las partes.");
  await li.getByRole("button", { name: "Terminar este convenio" }).click();
  await expect(li).toContainText("Terminado");
  expect(estadoGuardado(id)).toBe("terminado");

  // Terminado manda sobre el calendario: la ventana llegaba hasta dentro de 60
  // días y aun así no vuelve a decir «Vigente». Lo decidió una persona.
  await expect(li).not.toContainText("Vencido");
  const json = (await (await request.get(`${API}/agreements`)).json()) as Convenio[];
  const cerrado = json.find((c) => c.id === id)!;
  expect(cerrado.effectiveStatus).toBe("terminado");
});

// ------------------------------------------------------ el defecto, cerrado

test("reactivar un convenio terminado responde con una regla, no con un 500", async ({
  context,
}) => {
  // Arreglado el 05-09-2026. `activarConvenio` era la unica de las tres
  // transiciones que no miraba el estado actual: el UPDATE salia, el CHECK
  // agreement_terminacion_coherente lo rechazaba y la ruta devolvia 500
  // VT_INTERNAL_ERROR. Ahora responde 409, igual que `terminarConvenio` al
  // terminar dos veces.
  //
  // El `test.fail(true, ...)` que documentaba el defecto se ha quitado: con el
  // puesto, Playwright marcaria este test como «unexpectedly passed» y el
  // arreglo se veria como una regresion.
  const request = context.request;

  const c = await crear(request, `${MARCA} resurreccion`);
  await activar(request, c.id, dia(-30), dia(30));
  const fin = await request.post(`${API}/agreements/${c.id}/actions/terminate`, {
    data: { reason: "Termino anticipado por acuerdo de las partes." },
  });
  expect(fin.status()).toBe(200);

  const revivir = await request.post(`${API}/agreements/${c.id}/actions/activate`, {
    data: { validFrom: dia(-30), validUntil: dia(30) },
  });
  // 409 y no 400: no es que el cuerpo este mal, es que el convenio esta en otro
  // estado. Y no un 500 sin explicacion, que era lo que habia.
  expect(revivir.status(), await revivir.text()).toBe(409);
  // La base como oraculo externo: no quedo a medias.
  expect(estadoGuardado(c.id)).toBe("terminado");
});
