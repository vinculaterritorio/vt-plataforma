/**
 * VT-TST-RES-AI-001: «validar operación esencial con IA indisponible». El API
 * trae una caída SIMULADA a petición (`iaCaidaSimulada` en needs.controller.ts)
 * justo para poder probarlo sin apagar nada, y lo que se comprueba es que quien
 * está escribiendo su necesidad puede seguir guardándola.
 *
 * M12 — Inteligencia artificial. Lo que la IA deja escrito, y lo que no deja tocar.
 *
 * M12 no tiene pantalla propia: se usa desde el detalle de una necesidad, con el
 * botón «Pedir revisión al asistente» (paso 2 de la ficha). Por eso todo lo que se mide aquí se dispara
 * desde el navegador y se comprueba en PostgreSQL, que es donde el registro de
 * consumo vive. Desde VT-M12-RF-005 ya hay endpoint que lo lee
 * (`GET /needs/ai/usage`), pero no pantalla que lo muestre: la comprobación
 * sigue haciéndose contra la base, que es el oráculo externo.
 *
 * OJO: desde la migración 0024 esta suite necesita la tabla `ai_agent` en la
 * base contra la que corre (`vt`). Sin ella, pedir ayuda responde 503.
 *
 * Qué se comprueba, y por los dos lados en cada caso:
 *
 *  1. Pedir ayuda desde la pantalla deja UNA fila en `ai_interaction` con
 *     proveedor, modelo, desenlace y latencia. El lado que debe fallar: si no se
 *     pulsa el botón, no aparece fila (la cuenta es por `subject_id`, no global,
 *     así que no la salva una fila ajena).
 *  2. HITL. La IA no escribe sola: tras pedir sugerencias la necesidad sigue
 *     igual byte a byte. Sólo la acción de la persona —pulsar «Aplicar»— cambia
 *     la descripción, y ni así se toca `original_text`.
 *  3. El gasto se registra y no se edita. Tres vías: los privilegios del rol de
 *     la aplicación son exactamente SELECT+INSERT; UPDATE y DELETE ejecutados
 *     con ese rol dan «permission denied»; y la fila queda idéntica —md5 de la
 *     fila entera— después de aplicar y descartar sugerencias en la pantalla.
 *  4. El kill switch corta de verdad: con `AI_KILL_SWITCH=true` el registro de
 *     asistentes lanza `AiNoDisponible`; sin la variable devuelve el mock.
 *  5. Los permisos llegan a la herramienta (RF-002): una necesidad de otra
 *     organización responde 404 y NO deja fila de consumo. La IA ni se llama.
 *
 * La sesión se acuña por fuera (`sesion.ts`). AUTH_DEV_LOGIN sigue apagado.
 *
 * Los datos que crea llevan el prefijo `M12-AUD` y se BORRAN al terminar.
 * Hasta el 06-09-2026 se quedaban, y eso no era una molestia estética: la
 * matriz de aceptación del API (`aceptacion.qa.test.ts`) exige que Carla no vea
 * ninguna necesidad en la Universidad del Biobío, y cada corrida de este spec
 * le dejaba tres. La suite del API salía roja según quién hubiera corrido
 * antes, con un mensaje que parecía una fuga de RLS y no lo era.
 */
import { test, expect } from "@playwright/test";
import { URL_WEB } from "./entorno";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar, plantarNecesidadAnteriorALaRegla } from "./oraculo";

const UBB = SEMILLA.carla.organizationId;
const CARLA = SEMILLA.carla.identityId;
const APPS_API = path.join(__dirname, "..", "..", "api");

/** Lo que la aplicación usa en tiempo de ejecución. No es el dueño de la tabla. */
const ROL_APP = "vt_app_runtime";

/*
 * El ayudante vivía aquí, con `docker exec vt_postgres` escrito a mano. Se fue
 * a `oraculo.ts` el 06-09-2026 por dos razones medidas: era la tercera copia de
 * la misma función, y en CI el motor es un `services:` del job —no hay ningún
 * contenedor al que entrar por ese nombre—, así que este spec habría fallado la
 * primera vez que se empujara la rama.
 */
const psql = consultar;

/** Valor escalar. Falla con la consulta puesta si la base dijo que no. */
function valor(sql: string, opciones?: { rol?: string; org?: string }): string {
  const r = psql(sql, opciones);
  if (!r.ok) throw new Error(`la consulta falló: ${sql}\n${r.ultima}`);
  return r.ultima;
}

/** Escapa una comilla simple para un literal SQL. Ningún texto de aquí lleva otras. */
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * Lo que este spec siembra, se lo lleva. En este orden: el consumo primero, que
 * referencia a la necesidad. Va por prefijo y no por lista de ids para que
 * también recoja lo que dejó una corrida anterior que se murió a medias.
 */
test.afterAll(() => {
  psql(`delete from ai_interaction
         where subject_id in (select id from need where title like 'M12-AUD %')`);
  // La fila ajena que siembra la última prueba para poder comprobar que RLS la
  // esconde. Va aparte porque NO cuelga de una necesidad `M12-AUD `: cuelga de
  // una necesidad de otra organización, que no es nuestra y no se toca. Se
  // reconoce por su `model`, y se borra por ahí y no por id para que también
  // recoja lo que dejara una corrida que se murió a medias.
  psql(`delete from ai_interaction where model = 'M12-AUD-AJENA'`);
  psql(`delete from need where title like 'M12-AUD %'`);
});

interface NecesidadDePrueba {
  id: string;
  descripcion: string;
  original: string;
}

/**
 * Una necesidad recién hecha para cada caso, en la organización de Carla.
 *
 * Se inserta por SQL y no por la aplicación a propósito: `need.create` exige
 * `representante_empresarial` («la industria registra», C1 Brief L35) y en la
 * Universidad del Biobío no hay ninguno. Carla puede estructurar lo ingresado,
 * no originarlo, así que la pantalla no ofrece ninguna forma de crearla.
 */
function crearNecesidad(sufijo: string): NecesidadDePrueba {
  const marca = `M12-AUD ${sufijo} ${Date.now()}`;
  const descripcion = `Descripcion inicial de ${marca}. Sin tocar por la IA.`;
  const original = `Texto original de ${marca}. Inmutable.`;
  // El INSERT va dentro de un CTE porque psql imprime el rótulo «INSERT 0 1»
  // DESPUÉS de la fila devuelta, y la última línea sería el rótulo, no el id.
  // #333 (0085): la necesidad es de la UBB, una universidad. Una NUEVA ya no
  // entra ahí; se planta como una anterior a la regla (ver `oraculo.ts`).
  const id = plantarNecesidadAnteriorALaRegla(
    `insert into need (organization_id, created_by, title, description, original_text, territory)
       values (${lit(UBB)}, ${lit(CARLA)}, ${lit(marca)}, ${lit(descripcion)}, ${lit(original)}, 'Ninhue')`,
    UBB,
  );
  expect(id, "la necesidad de prueba no se creó").toMatch(/^[0-9a-f-]{36}$/);
  return { id, descripcion, original };
}

const filasDeConsumo = (needId: string): number =>
  Number(valor(`select count(*) from ai_interaction where subject_id = ${lit(needId)};`));

/** Descripcion y texto original, cada uno por su cuenta: sin separadores inventados. */
const necesidadEnBase = (needId: string): [string, string] => [
  valor(`select coalesce(description,'') from need where id = ${lit(needId)};`),
  valor(`select coalesce(original_text,'') from need where id = ${lit(needId)};`),
];

/**
 * El entorno del subproceso, FIJADO aquí (#322).
 *
 * El subproceso hereda el entorno de Playwright, y ése NO lleva `AI_PROVIDER`
 * ni `VT_ARNES_DE_PRUEBAS`: `playwright.config.ts` se las da al API que levanta,
 * no a sí mismo. Desde #292 el registro corta sin proveedor y niega el mock
 * fuera del arnés, así que con el entorno heredado TODO valor del interruptor
 * daba «CORTADA»: el lado «corta» pasaba sin medir el interruptor y el lado
 * «responde» fallaba. Con estas puestas, lo ÚNICO que cambia de un caso a otro
 * es `AI_KILL_SWITCH`.
 */
const ENTORNO_CON_ASISTENTE: Record<string, string | undefined> = {
  AI_PROVIDER: "mock",
  VT_ARNES_DE_PRUEBAS: "true",
  // Que no decida un valor que traiga la máquina.
  NODE_ENV: "development",
};

/** Por qué se cortó, tal como lo dice el registro. */
const POR_INTERRUPTOR = "CORTADA AiNoDisponible: asistencia deshabilitada por kill switch";
const SIN_PROVEEDOR = /^CORTADA AiNoDisponible: AI_PROVIDER no está configurado/;

/**
 * Ejecuta el registro de asistentes con el entorno que se le pase, sobre
 * `ENTORNO_CON_ASISTENTE`. La salida lleva el MOTIVO del corte: «cortó el
 * interruptor» y «no hay proveedor» son dos cosas, y sin el motivo una se
 * hacía pasar por la otra.
 */
function registroConEntorno(entorno: Record<string, string | undefined>): string {
  const guion = `
const { pathToFileURL } = require('node:url');
const ruta = pathToFileURL(process.cwd() + '/src/modules/ai/ai.registry.ts').href;
import(ruta).then((mm) => {
  // tsx a veces entrega el espacio de nombres bajo \`default\`.
  const m = mm.killSwitchActivo ? mm : mm.default;
  try { const a = m.obtenerAsistente(); console.log('ENCENDIDA ' + a.provider + '/' + a.model); }
  catch (e) { console.log('CORTADA ' + e.name + ': ' + e.message); }
}).catch((e) => console.log('FALLO ' + e.message));
`;
  // NodeJS.ProcessEnv y no Record<string,string>: el repositorio declara NODE_ENV
  // obligatorio, y sin esto `next build` no compila.
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const [k, v] of Object.entries({ ...ENTORNO_CON_ASISTENTE, ...entorno })) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }

  const salida = execFileSync(process.execPath, ["--import", "tsx", "-e", guion], {
    cwd: APPS_API,
    encoding: "utf8",
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return salida.trim().split("\n").pop()?.trim() ?? "";
}

test.describe("M12 · la IA deja rastro y el rastro no se toca", () => {
  test("pedir ayuda desde la pantalla deja una fila de consumo", async ({
    page,
    context,
    baseURL,
  }) => {
    const necesidad = crearNecesidad("consumo");
    await entrarComo(context, "carla", { baseURL: baseURL ?? URL_WEB });

    expect(filasDeConsumo(necesidad.id), "la necesidad nace sin consumo").toBe(0);

    await page.goto(`/needs/${necesidad.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("M12-AUD");

    await page.getByRole("button", { name: "Pedir revisión al asistente" }).click();
    // La respuesta llega con las sugerencias; el INSERT del consumo ocurre antes
    // de responder, así que cuando aparece «Aplicar» la fila ya está escrita.
    await expect(page.getByRole("button", { name: "Aplicar", exact: true })).toBeVisible();

    expect(filasDeConsumo(necesidad.id), "usar la IA no dejó fila de consumo").toBe(1);

    const fila = valor(
      `select purpose || '|' || provider || '|' || model || '|' || outcome
              || '|' || coalesce(latency_ms::text,'SIN LATENCIA')
              || '|' || organization_id::text || '|' || coalesce(requested_by::text,'SIN QUIEN')
              || '|' || coalesce(total_tokens::text,'NULL')
              || '|' || coalesce(agent_code,'SIN AGENTE')
              || '|' || coalesce(prompt_version,'SIN VERSION')
         from ai_interaction where subject_id = ${lit(necesidad.id)};`,
    );
    const [proposito, proveedor, modelo, desenlace, latencia, org, quien, tokens, agente, prompt] =
      fila.split("|");

    // RF-003 (migración 0024): el código del agente de ANX-09, no un literal
    // inventado aquí. `agent_code` lleva clave foránea a `ai_agent`.
    expect(proposito).toBe("AI-01");
    expect(agente).toBe("AI-01");
    expect(prompt).toBe("v2");
    expect(proveedor).toBe("mock");
    expect(modelo).toBe("fijo");
    expect(desenlace).toBe("ok");
    expect(org).toBe(UBB);
    expect(quien).toBe(CARLA);
    expect(Number(latencia), "la latencia es parte del coste y se guarda").toBeGreaterThanOrEqual(0);
    // El mock no gasta tokens y no los inventa: NULL es «no lo sabemos», que no
    // es cero. Un cero aquí sería una laguna disfrazada de dato.
    expect(tokens).toBe("NULL");
  });

  test("la IA no escribe sola: sólo la persona aplica (HITL)", async ({
    page,
    context,
    baseURL,
  }) => {
    const necesidad = crearNecesidad("hitl");
    await entrarComo(context, "carla", { baseURL: baseURL ?? URL_WEB });

    await page.goto(`/needs/${necesidad.id}`);
    await page.getByRole("button", { name: "Pedir revisión al asistente" }).click();
    await expect(page.getByRole("button", { name: "Aplicar", exact: true })).toBeVisible();

    // Lado que debe pasar: hay sugerencias en pantalla y la necesidad NO cambió.
    let [descripcion, original] = necesidadEnBase(necesidad.id);
    expect(descripcion, "la sugerencia se incorporó sin que nadie la aceptara").toBe(
      necesidad.descripcion,
    );
    expect(original).toBe(necesidad.original);

    // Lado que debe cambiar: la acción de la persona.
    // La redacción propuesta se LEE (no hay textarea hasta que se pide editar).
    const sugerido = (await page.locator('[id^="propuesta-"]').first().textContent()) ?? "";
    expect(sugerido.length, "no hay sugerencia que aplicar").toBeGreaterThan(0);

    await page.getByRole("button", { name: "Aplicar", exact: true }).click();
    // El aviso de la pantalla, no la línea del historial: ambos dicen lo mismo y
    // `getByText` en modo estricto se niega a elegir por su cuenta.
    await expect(page.getByRole("status").filter({ hasText: /sugerencia aplicada/i })).toBeVisible();

    [descripcion, original] = necesidadEnBase(necesidad.id);
    expect(descripcion, "aplicar no guardó el texto de la sugerencia").toBe(sugerido);
    // RF-010: la sugerencia no borra el dato validado. El original sigue igual.
    expect(original, "aplicar tocó el texto original").toBe(necesidad.original);

    // Y queda dicho quién lo hizo y sobre qué.
    const evento = valor(
      `select event_type || '|' || performed_by_ai::text
         from audit_event
        where subject_id = ${lit(necesidad.id)} and event_type like 'Suggestion%'
        order by occurred_at desc limit 1;`,
    );
    // #299: «aplicar» es una decisión de la PERSONA —ella pulsó—, así que el
    // evento no se marca como hecho por la IA. Hasta 2db678a decía `true`.
    expect(evento).toBe("SuggestionApplied|false");
    // Lo que SÍ hizo la IA sigue marcado como de la IA: la petición de ayuda,
    // que es donde el modelo produjo el texto. Si esto pasara a `false`, la
    // bitácora dejaría de distinguir lo que decidió una persona de lo que
    // propuso un modelo.
    expect(
      valor(
        `select event_type || '|' || performed_by_ai::text
           from audit_event
          where subject_id = ${lit(necesidad.id)} and event_type = 'AiAssistanceRequested'
          order by occurred_at desc limit 1;`,
      ),
      "la petición de ayuda al asistente no quedó marcada como hecha por la IA",
    ).toBe("AiAssistanceRequested|true");
  });

  test("la fila de consumo no se edita ni se borra por ninguna vía de la aplicación", async ({
    page,
    context,
    baseURL,
  }) => {
    const necesidad = crearNecesidad("inmutable");
    await entrarComo(context, "carla", { baseURL: baseURL ?? URL_WEB });

    await page.goto(`/needs/${necesidad.id}`);
    await page.getByRole("button", { name: "Pedir revisión al asistente" }).click();
    await expect(page.getByRole("button", { name: "Aplicar", exact: true })).toBeVisible();

    const filaId = valor(
      `select id from ai_interaction where subject_id = ${lit(necesidad.id)};`,
    );
    const huellaAntes = valor(
      `select md5(t::text) from ai_interaction t where id = ${lit(filaId)};`,
    );

    // 1. Los privilegios del rol de la aplicación, por los dos lados: lo que
    //    puede hacer y lo que no. Un GRANT de más aquí no se ve de otra forma.
    const privilegios = valor(
      `select has_table_privilege('${ROL_APP}','ai_interaction','SELECT')::text
              || '|' || has_table_privilege('${ROL_APP}','ai_interaction','INSERT')::text
              || '|' || has_table_privilege('${ROL_APP}','ai_interaction','UPDATE')::text
              || '|' || has_table_privilege('${ROL_APP}','ai_interaction','DELETE')::text;`,
    );
    expect(privilegios, "el rol de la aplicación puede algo más que leer y anotar").toBe(
      "true|true|false|false",
    );

    // 2. Ejecutado, no consultado: UPDATE y DELETE con el rol de la aplicación.
    const intentoUpdate = psql(
      `update ai_interaction set total_tokens = 999999 where id = ${lit(filaId)};`,
      { rol: ROL_APP, org: UBB },
    );
    expect(intentoUpdate.ok, "el UPDATE pasó").toBe(false);
    expect(intentoUpdate.ultima).toMatch(/permission denied for table ai_interaction/);

    const intentoDelete = psql(`delete from ai_interaction where id = ${lit(filaId)};`, {
      rol: ROL_APP,
      org: UBB,
    });
    expect(intentoDelete.ok, "el DELETE pasó").toBe(false);
    expect(intentoDelete.ultima).toMatch(/permission denied for table ai_interaction/);

    // 3. Por HTTP no hay puerta. Se prueban las rutas que tendría si existieran.
    const rutas: [string, string][] = [
      ["delete", `/api/v1/ai/interactions/${filaId}`],
      ["patch", `/api/v1/ai/interactions/${filaId}`],
      ["put", `/api/v1/ai/interactions/${filaId}`],
      ["delete", `/api/v1/needs/${necesidad.id}/ai-interactions/${filaId}`],
      ["delete", `/api/v1/ai/usage/${filaId}`],
    ];
    for (const [metodo, ruta] of rutas) {
      const r = await context.request.fetch(ruta, { method: metodo.toUpperCase() });
      expect(r.status(), `${metodo.toUpperCase()} ${ruta} respondió ${r.status()}`).toBeGreaterThanOrEqual(400);
    }

    // 4. Y después de usar la pantalla entera —aplicar y descartar— la fila sigue
    //    siendo la misma fila, campo por campo.
    await page.getByRole("button", { name: "Aplicar", exact: true }).click();
    // El aviso de la pantalla, no la línea del historial: ambos dicen lo mismo y
    // `getByText` en modo estricto se niega a elegir por su cuenta.
    await expect(page.getByRole("status").filter({ hasText: /sugerencia aplicada/i })).toBeVisible();
    const descartar = page.getByRole("button", { name: "Descartar" }).first();
    if (await descartar.isVisible()) {
      await descartar.click();
      await page.waitForTimeout(500);
    }

    expect(
      valor(`select md5(t::text) from ai_interaction t where id = ${lit(filaId)};`),
      "la fila de consumo cambió al usar la pantalla",
    ).toBe(huellaAntes);
    expect(filasDeConsumo(necesidad.id), "desapareció o se duplicó la fila").toBe(1);
  });

  test("el kill switch corta, y sin él la IA responde", async () => {
    // Lado que debe cortar, y por el INTERRUPTOR: el proveedor está puesto.
    expect(registroConEntorno({ AI_KILL_SWITCH: "true" })).toBe(POR_INTERRUPTOR);
    // Lado que debe pasar: sin la variable, responde el proveedor configurado.
    expect(registroConEntorno({ AI_KILL_SWITCH: undefined })).toBe("ENCENDIDA mock/fijo");
    // Y apagarlo explícitamente tampoco corta.
    expect(registroConEntorno({ AI_KILL_SWITCH: "false" })).toBe("ENCENDIDA mock/fijo");
  });

  test("#292 · sin proveedor no hay asistencia, y no es el interruptor quien corta", () => {
    // Sin interruptor y sin `AI_PROVIDER`: cortada por CONFIGURACIÓN. No se
    // sustituye por un asistente simulado.
    const sinProveedor = registroConEntorno({ AI_KILL_SWITCH: undefined, AI_PROVIDER: undefined });
    expect(sinProveedor).toMatch(SIN_PROVEEDOR);
    expect(sinProveedor, "el motivo culpa al interruptor, que no está puesto").not.toMatch(/kill switch/);
    // Declarada sin valor es un olvido, no un proveedor llamado «».
    expect(registroConEntorno({ AI_KILL_SWITCH: undefined, AI_PROVIDER: "" })).toMatch(SIN_PROVEEDOR);
    // El adaptador de pruebas sólo existe dentro del arnés: pedido fuera de él,
    // no se presenta texto fijo como asistencia.
    expect(
      registroConEntorno({ AI_KILL_SWITCH: undefined, VT_ARNES_DE_PRUEBAS: undefined }),
    ).toMatch(/^CORTADA AiNoDisponible: El adaptador de pruebas/);
    // Y con los dos motivos a la vez manda el interruptor: un incidente apaga todo.
    expect(registroConEntorno({ AI_KILL_SWITCH: "true", AI_PROVIDER: undefined })).toBe(POR_INTERRUPTOR);
  });

  test("el kill switch entiende lo que su dueño escribe, no sólo la palabra 'true'", () => {
    // Éstas tres dejaban la IA ENCENDIDA y nadie avisaba: quien las escribió se
    // fue creyendo que la había apagado. Un interruptor de seguridad que falla
    // ABIERTO ante un valor que su dueño creía válido no es un interruptor.
    for (const valor of ["1", "TRUE", "yes", "si", "on", " true "]) {
      expect(
        registroConEntorno({ AI_KILL_SWITCH: valor }),
        `AI_KILL_SWITCH="${valor}" dejó la IA encendida`,
      ).toBe(POR_INTERRUPTOR);
    }
    // Y el otro lado: lo que significa «no» sigue significando «no».
    for (const valor of ["0", "no", "off", ""]) {
      expect(registroConEntorno({ AI_KILL_SWITCH: valor })).toBe("ENCENDIDA mock/fijo");
    }
    // Un valor que nadie sabe leer falla CERRADO: se corta y se dice por qué.
    expect(registroConEntorno({ AI_KILL_SWITCH: "quizás" })).toBe(POR_INTERRUPTOR);
  });

  test("los permisos llegan a la herramienta: necesidad ajena, 404 y sin consumo", async ({
    context,
    baseURL,
  }) => {
    await entrarComo(context, "carla", { baseURL: baseURL ?? URL_WEB });

    const ajena = valor(
      `select id from need where organization_id <> ${lit(UBB)} order by created_at limit 1;`,
    );
    expect(ajena, "no hay ninguna necesidad de otra organización con la que probar").toMatch(
      /^[0-9a-f-]{36}$/,
    );

    const totalAntes = Number(valor("select count(*) from ai_interaction;"));
    // El DELTA de esa necesidad, no su total.
    //
    // Estaba escrito como «filasDeConsumo(ajena) === 0», y eso da por hecho que
    // la necesidad ajena que elige la consulta no ha sido tocada nunca. Dejó de
    // ser cierto en cuanto alguien pidió una sugerencia real desde el navegador
    // sobre esa misma fila: el test se puso rojo diciendo «se gastó IA sobre una
    // necesidad ajena» y lo que había gastado la IA era otra persona, con
    // permiso, tres horas antes. Lo que este test afirma es que ESTA llamada no
    // gastó nada, y eso es una resta.
    const consumoAntes = filasDeConsumo(ajena);

    const respuesta = await context.request.post(
      `/api/v1/needs/${ajena}/actions/structure-with-ai`,
    );
    expect(respuesta.status(), "Carla estructuró una necesidad de otra organización").toBe(404);
    expect(
      filasDeConsumo(ajena) - consumoAntes,
      "se gastó IA sobre una necesidad ajena",
    ).toBe(0);

    // Un id que no existe se comporta igual: 404 y sin llamada.
    const inventada = "00000000-0000-4000-8000-0000000abcde";
    const respuesta2 = await context.request.post(
      `/api/v1/needs/${inventada}/actions/structure-with-ai`,
    );
    expect(respuesta2.status()).toBe(404);

    expect(
      Number(valor("select count(*) from ai_interaction;")),
      "quedó registrada una llamada que nunca ocurrió",
    ).toBe(totalAntes);

    /*
     * Y lo que la organización de Carla ve del registro es sólo lo suyo.
     *
     * La fila ajena SE SIEMBRA AQUÍ, y esa es la corrección del 08-09-2026.
     * Antes esta comprobación daba por hecho que ya existía gasto de otra
     * organización, y no lo sembraba nadie: ni `db/seed-dev.sql` ni
     * `db/seeds/indicadores-propuestos.sql` insertan en `ai_interaction`, y las
     * CUATRO pruebas de este archivo entran como «carla», que es UBB. O sea que
     * todas las filas del registro eran de UBB.
     *
     * Sobre una base recién creada eso da `propias === total` y la comprobación
     * se cae con su propio mensaje —«no hay filas de otras organizaciones con
     * las que comparar»—, que es exactamente lo que pasó al correr la suite
     * contra `vt_ci` limpia: 3 y 3. Pasaba sólo sobre una base sucia, con restos
     * de corridas anteriores. Una prueba que necesita que la base esté sucia
     * mide la suciedad, no la propiedad.
     *
     * Se inserta como superusuario y a propósito: lo que se afirma es que el ROL
     * DE LA APLICACIÓN no la ve. Sembrarla por la aplicación sería imposible
     * —tendría que entrar como alguien de esa otra organización— y además
     * probaría otra cosa.
     */
    const orgAjena = valor(`select organization_id from need where id = ${lit(ajena)};`);
    expect(orgAjena, "la necesidad ajena no tiene organización").toMatch(/^[0-9a-f-]{36}$/);
    expect(orgAjena, "la 'ajena' resultó ser de UBB").not.toBe(UBB);
    /*
     * La marca va en `model` y no en `agent_code`. `agent_code` tiene clave
     * foránea contra `ai_agent(code)` —`ai_interaction_agente_del_catalogo`—,
     * así que un valor inventado ahí no entra: lo dijo el motor al intentarlo.
     * `model` es texto libre, con la única condición de no estar vacío.
     */
    valor(
      `insert into ai_interaction
         (organization_id, purpose, subject_type, subject_id, provider, model, outcome, agent_code)
       values (${lit(orgAjena)}, 'AI-01', 'need', ${lit(ajena)}, 'mock', 'M12-AUD-AJENA', 'ok', 'AI-01')
       returning id;`,
    );

    const propias = Number(
      valor("select count(*) from ai_interaction;", { rol: ROL_APP, org: UBB }),
    );
    const total = Number(valor("select count(*) from ai_interaction;"));
    expect(propias, "la fila ajena recién sembrada no aparece en el total").toBeLessThan(
      total,
    );
    expect(
      Number(
        valor(
          `select count(*) from ai_interaction where organization_id <> ${lit(UBB)};`,
          { rol: ROL_APP, org: UBB },
        ),
      ),
      "el rol de la aplicación ve gasto ajeno",
    ).toBe(0);
  });
});
