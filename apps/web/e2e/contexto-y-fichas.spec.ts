/**
 * Cambiar de contexto cambia lo que se VE, y no sólo lo que se puede pulsar.
 *
 * ESTO NACE DE CONDUCIR LA APLICACIÓN, NO DE LEERLA, y las dos mitades se
 * midieron el 09-09-2026 sobre el producto corriendo:
 *
 *   · Con la ficha de una necesidad de la UnACh abierta, al activar el contexto
 *     de la Secretaría Técnica Ñuble el API responde **404** a esa necesidad
 *     —RLS hace su trabajo— y la pantalla seguía enseñándola ENTERA, con el
 *     rótulo «Secretaría Técnica Ñuble» encima y en el campo «Organización».
 *     A una gestora regional se le atribuía una necesidad ajena como propia.
 *
 *   · Y al revés: al volver a un contexto que SÍ la ve, el API respondía **200**
 *     con el título y la pantalla seguía diciendo que no existe.
 *
 * Las dos son la misma causa: la carga de la ficha dependía sólo del
 * identificador, así que no se volvía a pedir nada al cambiar de contexto. Los
 * permisos sí se recalculaban —la sesión cambia— y los DATOS no. Lo que quedaba
 * en pantalla era del contexto anterior, con el nombre del nuevo.
 *
 * Ninguna prueba de API puede cazar esto: por HTTP las dos respuestas eran
 * correctas. Sólo se ve en un navegador que cambia de contexto sin recargar.
 *
 * QUÉ FICHAS ENTRAN AQUÍ, Y POR QUÉ NO LAS CUATRO. Se midió endpoint por
 * endpoint cuáles cambian de respuesta con el contexto:
 *
 *     needs/<de la UnACh>          UnACh 200 · Secretaría Técnica 404   ← miente
 *     projects/<de la UnACh>       UnACh 200 · Secretaría Técnica 404   ← miente
 *     challenges/<de la UnACh>     UnACh 200 · Secretaría Técnica 404   ← miente
 *     organizations/<UnACh>        UnACh 404 · Secretaría Técnica 404
 *
 * La ficha de organización responde 404 a las dos, así que no hay mentira que
 * reproducir y no se toca: parchear a ciegas una pantalla cuyo comportamiento
 * no se ha medido es cómo se cuelan los defectos que este archivo persigue.
 *
 * Se cambia de contexto POR LA INTERFAZ, pulsando, y no acuñando otra sesión:
 * el defecto vive justo en la transición, y una sesión acuñada de nuevo se la
 * salta. Activar rota el `vt_sid`; la cookie nueva la pone el servidor.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar, valor, lit } from "./oraculo";

const MARCA = `ctxe2e-${Date.now().toString(36)}`;
const PROYECTO = `${MARCA} cadena de frio en packing`;
const DESAFIO = `${MARCA} desafio de riego tecnificado`;

/** La necesidad de la UnACh que trae la semilla (`mock-corpus.ts`). */
const NECESIDAD_UNACH = "00000000-0000-4000-8000-000000000051";
const TITULO_NECESIDAD = "Pérdidas post-cosecha en productores de frambuesa";

const UNACH = SEMILLA.maria.organizationId;
const MARIA = SEMILLA.maria.identityId;

let idProyecto = "";
let idDesafio = "";

test.beforeAll(() => {
  // Se siembra como `postgres`, igual que el resto de los frentes: el oráculo
  // mira y escribe la verdad entera, RLS incluida.
  //
  // EL IDENTIFICADOR SE PIDE APARTE, Y NO CON `RETURNING`. `psql -tAc` imprime
  // también la etiqueta del comando, así que un `INSERT ... RETURNING id`
  // devuelve DOS líneas y `valor()` —que se queda con la última— entregaba
  // `INSERT 0 1` en vez del uuid. Medido: la ficha salía «Error interno del
  // servidor» y parecía un defecto del producto siendo un defecto del fixture.
  consultar(
    `INSERT INTO project (organization_id, created_by, title, status)
     VALUES (${lit(UNACH)}::uuid, ${lit(MARIA)}::uuid, ${lit(PROYECTO)}, 'ejecucion')`,
  );
  idProyecto = valor(`SELECT id FROM project WHERE title = ${lit(PROYECTO)}`);
  consultar(
    `INSERT INTO challenge (organization_id, created_by, title)
     VALUES (${lit(UNACH)}::uuid, ${lit(MARIA)}::uuid, ${lit(DESAFIO)})`,
  );
  idDesafio = valor(`SELECT id FROM challenge WHERE title = ${lit(DESAFIO)}`);
});

test.afterAll(() => {
  consultar(`DELETE FROM project WHERE title = ${lit(PROYECTO)}`);
  consultar(`DELETE FROM challenge WHERE title = ${lit(DESAFIO)}`);
});

/**
 * Las tres fichas que cambian de respuesta con el contexto. Una sola
 * definición: tres copias de la misma prueba se desincronizan a la primera.
 */
const FICHAS = [
  {
    nombre: "necesidad",
    ruta: () => `/needs/${NECESIDAD_UNACH}`,
    titulo: () => TITULO_NECESIDAD,
    ausente: /La necesidad no existe o no está disponible/i,
  },
  {
    nombre: "proyecto",
    ruta: () => `/projects/${idProyecto}`,
    titulo: () => PROYECTO,
    ausente: /No encontramos ese proyecto en tu organización activa|no existe|no está disponible/i,
  },
  {
    nombre: "desafío",
    ruta: () => `/challenges/${idDesafio}`,
    titulo: () => DESAFIO,
    ausente: /El desafío no existe o no está disponible/i,
  },
] as const;

/** #469: el nombre accesible lleva el tipo de organización (« · Operador»). */
const OTRO_CONTEXTO = "Secretaría Técnica Ñuble, Gestor regional · Operador";
const CONTEXTO_PROPIO =
  "Universidad Adventista de Chile, Gestor institucional · Universidad";

/**
 * Pulsa el contexto activo de la barra y elige otro por su nombre accesible,
 * que es `${organización}, ${rol · tipo}` (ContextSwitcher + getRoleWithKindLabel).
 */
async function cambiarContextoA(pagina: Page, nombreAccesible: string) {
  await pagina.getByRole("button", { name: /^Contexto activo:/ }).click();
  await expect(pagina.getByRole("heading", { name: "Cambiar contexto" })).toBeVisible();
  await pagina.getByRole("button", { name: nombreAccesible, exact: true }).click();
  // La barra confirma el cambio: hasta que no lo diga, no hay nada que medir.
  // El nombre va como cadena y no como expresión regular construida: Playwright
  // ya busca por subcadena, y una RegExp con texto interpolado es justo lo que
  // `security/detect-non-literal-regexp` señala.
  const organizacion = nombreAccesible.split(",")[0]!;
  await expect(
    pagina.getByRole("button", { name: `Contexto activo: ${organizacion}` }),
  ).toBeVisible();
}

for (const ficha of FICHAS) {
  test(`la ficha de ${ficha.nombre} deja de enseñarla al activar un contexto que no la ve`, async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria"); // gestora institucional en la UnACh
    await page.goto(ficha.ruta());
    await expect(page.getByRole("heading", { name: ficha.titulo() })).toBeVisible();

    await cambiarContextoA(page, OTRO_CONTEXTO);

    // Lo que NO puede pasar: seguir enseñando lo ajeno. Se comprueba por el
    // título, que es lo que una persona lee, y no por una clase CSS.
    await expect(
      page.getByRole("heading", { name: ficha.titulo() }),
      `la ficha de ${ficha.nombre} siguió enseñando lo que este contexto no puede ver`,
    ).toBeHidden();
    await expect(page.getByText(ficha.ausente)).toBeVisible();
  });

  test(`y la ficha de ${ficha.nombre} vuelve a enseñarla al volver al contexto que sí la ve`, async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto(ficha.ruta());
    await expect(page.getByRole("heading", { name: ficha.titulo() })).toBeVisible();

    await cambiarContextoA(page, OTRO_CONTEXTO);
    await expect(page.getByText(ficha.ausente)).toBeVisible();

    // La otra mitad, y no es simetría decorativa: sin ella, «no enseñar nunca
    // nada» pasaría la prueba de arriba con sobresaliente.
    await cambiarContextoA(page, CONTEXTO_PROPIO);

    await expect(
      page.getByRole("heading", { name: ficha.titulo() }),
      `volvió el contexto que sí la ve y la ficha de ${ficha.nombre} seguía diciendo que no`,
    ).toBeVisible();
    await expect(page.getByText(ficha.ausente)).toBeHidden();
  });
}
