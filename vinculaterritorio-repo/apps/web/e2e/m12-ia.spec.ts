/**
 * M12 — Inteligencia artificial. Lo que la IA deja escrito, y lo que no deja tocar.
 *
 * M12 no tiene pantalla propia: se usa desde el detalle de una necesidad, con el
 * botón «Ayúdame a estructurar». Por eso todo lo que se mide aquí se dispara
 * desde el navegador y se comprueba en PostgreSQL, que es donde el registro de
 * consumo vive. Desde VT-M12-RF-005 ya hay endpoint que lo lee
 * (`GET /needs/ai/usage`), pero no pantalla que lo muestre: la comprobación
 * sigue haciéndose contra la base, que es el oráculo externo.
 *
 * OJO: desde la migración 0024 esta suite necesita la tabla `ai_agent` en la
 * base contra la que corre (`vt_dev`). Sin ella, pedir ayuda responde 503.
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
 * Los datos que crea llevan el prefijo `M12-AUD` y se quedan en la base.
 */
import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { entrarComo, SEMILLA } from "./sesion";

const UBB = SEMILLA.carla.organizationId;
const CARLA = SEMILLA.carla.identityId;
const APPS_API = path.join(__dirname, "..", "..", "api");

/** Lo que la aplicación usa en tiempo de ejecución. No es el dueño de la tabla. */
const ROL_APP = "vt_app_runtime";

interface Psql {
  ok: boolean;
  /** Última línea no vacía de la salida; con error, el texto del error. */
  ultima: string;
  todo: string;
}

/**
 * Una consulta contra la base real. Por defecto pregunta como `postgres`, el
 * superusuario, que es lo que debe hacer un oraculo externo: mirar la verdad
 * desde fuera de la aplicacion, RLS incluido. `rol` sirve para preguntar como
 * pregunta la aplicacion —`vt_app_runtime`, sometido a RLS y a los GRANT—.
 *
 * Antes ponia vt_migrator, y funcionaba por accidente: el compose lo hacia
 * superusuario contra lo que dice ADR-043. Arreglado aquello, este oraculo se
 * quedo ciego —cero filas— y el spec lo leia como «el producto no guardo nada».
 * Y ademas `set role vt_app_runtime` ya no le esta permitido.
 */
function psql(sql: string, opciones: { rol?: string; org?: string } = {}): Psql {
  const partes: string[] = [];
  if (opciones.rol) partes.push(`set role ${opciones.rol};`);
  if (opciones.org) partes.push(`select set_config('vt.organization_id', '${opciones.org}', false);`);
  partes.push(sql);

  const argumentos = [
    "exec",
    "vt_postgres",
    "psql",
    "-U",
    "postgres",
    "-d",
    "vt_dev",
    "-v",
    "ON_ERROR_STOP=1",
    "-tAc",
    partes.join(" "),
  ];

  try {
    const salida = execFileSync("docker", argumentos, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const lineas = salida.trim().split("\n").filter((l) => l.trim() !== "");
    return { ok: true, ultima: (lineas.pop() ?? "").trim(), todo: salida };
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? String(error);
    return { ok: false, ultima: stderr.trim(), todo: stderr };
  }
}

/** Valor escalar. Falla con la consulta puesta si la base dijo que no. */
function valor(sql: string, opciones?: { rol?: string; org?: string }): string {
  const r = psql(sql, opciones);
  if (!r.ok) throw new Error(`la consulta falló: ${sql}\n${r.ultima}`);
  return r.ultima;
}

/** Escapa una comilla simple para un literal SQL. Ningún texto de aquí lleva otras. */
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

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
  const id = valor(
    `with nueva as (
       insert into need (organization_id, created_by, title, description, original_text, territory)
       values (${lit(UBB)}, ${lit(CARLA)}, ${lit(marca)}, ${lit(descripcion)}, ${lit(original)}, 'Ninhue')
       returning id)
     select id from nueva;`,
    { org: UBB },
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

/** Ejecuta el registro de asistentes con el entorno que se le pase. */
function registroConEntorno(entorno: Record<string, string | undefined>): string {
  const guion = `
const { pathToFileURL } = require('node:url');
const ruta = pathToFileURL(process.cwd() + '/src/modules/ai/ai.registry.ts').href;
import(ruta).then((mm) => {
  // tsx a veces entrega el espacio de nombres bajo \`default\`.
  const m = mm.killSwitchActivo ? mm : mm.default;
  try { const a = m.obtenerAsistente(); console.log('ENCENDIDA ' + a.provider + '/' + a.model); }
  catch (e) { console.log('CORTADA ' + e.name); }
}).catch((e) => console.log('FALLO ' + e.message));
`;
  // NodeJS.ProcessEnv y no Record<string,string>: el repositorio declara NODE_ENV
  // obligatorio, y sin esto `next build` no compila.
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const [k, v] of Object.entries(entorno)) {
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
    await entrarComo(context, "carla", { baseURL: baseURL ?? "http://localhost:3000" });

    expect(filasDeConsumo(necesidad.id), "la necesidad nace sin consumo").toBe(0);

    await page.goto(`/needs/${necesidad.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("M12-AUD");

    await page.getByRole("button", { name: /ay.dame a estructurar/i }).click();
    // La respuesta llega con las sugerencias; el INSERT del consumo ocurre antes
    // de responder, así que cuando aparece «Aplicar» la fila ya está escrita.
    await expect(page.getByRole("button", { name: "Aplicar" }).first()).toBeVisible();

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
    expect(prompt).toBe("v1");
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
    await entrarComo(context, "carla", { baseURL: baseURL ?? "http://localhost:3000" });

    await page.goto(`/needs/${necesidad.id}`);
    await page.getByRole("button", { name: /ay.dame a estructurar/i }).click();
    await expect(page.getByRole("button", { name: "Aplicar" }).first()).toBeVisible();

    // Lado que debe pasar: hay sugerencias en pantalla y la necesidad NO cambió.
    let [descripcion, original] = necesidadEnBase(necesidad.id);
    expect(descripcion, "la sugerencia se incorporó sin que nadie la aceptara").toBe(
      necesidad.descripcion,
    );
    expect(original).toBe(necesidad.original);

    // Lado que debe cambiar: la acción de la persona.
    const sugerido = await page.locator("textarea#edit-sug-1").inputValue();
    expect(sugerido.length, "no hay sugerencia que aplicar").toBeGreaterThan(0);

    await page.getByRole("button", { name: "Aplicar" }).first().click();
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
    expect(evento).toBe("SuggestionApplied|true");
  });

  test("la fila de consumo no se edita ni se borra por ninguna vía de la aplicación", async ({
    page,
    context,
    baseURL,
  }) => {
    const necesidad = crearNecesidad("inmutable");
    await entrarComo(context, "carla", { baseURL: baseURL ?? "http://localhost:3000" });

    await page.goto(`/needs/${necesidad.id}`);
    await page.getByRole("button", { name: /ay.dame a estructurar/i }).click();
    await expect(page.getByRole("button", { name: "Aplicar" }).first()).toBeVisible();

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
    await page.getByRole("button", { name: "Aplicar" }).first().click();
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
    // Lado que debe cortar.
    expect(registroConEntorno({ AI_KILL_SWITCH: "true" })).toBe("CORTADA AiNoDisponible");
    // Lado que debe pasar: sin la variable, el asistente por defecto es el mock.
    expect(registroConEntorno({ AI_KILL_SWITCH: undefined })).toBe("ENCENDIDA mock/fijo");
    // Y apagarlo explícitamente tampoco corta.
    expect(registroConEntorno({ AI_KILL_SWITCH: "false" })).toBe("ENCENDIDA mock/fijo");
  });

  test("el kill switch entiende lo que su dueño escribe, no sólo la palabra 'true'", () => {
    // Éstas tres dejaban la IA ENCENDIDA y nadie avisaba: quien las escribió se
    // fue creyendo que la había apagado. Un interruptor de seguridad que falla
    // ABIERTO ante un valor que su dueño creía válido no es un interruptor.
    for (const valor of ["1", "TRUE", "yes", "si", "on", " true "]) {
      expect(
        registroConEntorno({ AI_KILL_SWITCH: valor }),
        `AI_KILL_SWITCH="${valor}" dejó la IA encendida`,
      ).toBe("CORTADA AiNoDisponible");
    }
    // Y el otro lado: lo que significa «no» sigue significando «no».
    for (const valor of ["0", "no", "off", ""]) {
      expect(registroConEntorno({ AI_KILL_SWITCH: valor })).toBe("ENCENDIDA mock/fijo");
    }
    // Un valor que nadie sabe leer falla CERRADO: se corta y se dice por qué.
    expect(registroConEntorno({ AI_KILL_SWITCH: "quizás" })).toBe("CORTADA AiNoDisponible");
  });

  test("los permisos llegan a la herramienta: necesidad ajena, 404 y sin consumo", async ({
    context,
    baseURL,
  }) => {
    await entrarComo(context, "carla", { baseURL: baseURL ?? "http://localhost:3000" });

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

    // Y lo que la organización de Carla ve del registro es sólo lo suyo.
    const propias = Number(
      valor("select count(*) from ai_interaction;", { rol: ROL_APP, org: UBB }),
    );
    const total = Number(valor("select count(*) from ai_interaction;"));
    expect(propias, "no hay filas de otras organizaciones con las que comparar").toBeLessThan(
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
