/**
 * Servicio de dominio Indicadores — M10 (VT-M10-RF-001 a RF-008).
 * DDL: db/migrations/0015_indicadores.sql · Catálogo: db/seeds/indicadores-propuestos.sql
 *
 * Este módulo tiene una obligación que los demás no: **negarse a dar un número**
 * cuando el número no significa nada. Un tablero que suma lo que no se puede
 * sumar no da una cifra aproximada, da una cifra que no existe, y quien la lee
 * no tiene forma de saberlo.
 *
 * Las reglas vienen de `data/dimensiones.md` §2 y no se inventan aquí.
 */
import type { RequestContext } from "@vt/contracts";
import {
  DomainError,
  ErrorCodes,
  MIN_FUENTE_MEDICION,
} from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { esFecha } from "../../common/fecha";
import { traducirRestricciones } from "../../common/errores-pg";
import { K_SMALL_N } from "../../common/small-n";
import { puedeVerAgregadosTerritoriales } from "../../common/actor";
import { MENSAJE_NO_OBSERVA } from "../../common/quien-observa";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/**
 * Unidades que admiten agregación. `duracion_dias` NO está, y su ausencia es el
 * punto: las métricas de duración del catálogo son MEDIANAS (M-06, M-12), y la
 * mediana de dos medianas no es la mediana del conjunto. Promediarlas produce
 * una cifra que nadie puede reproducir desde los datos.
 */
export const UNIDADES_AGREGABLES = ["conteo", "tasa", "porcentaje", "minutos"] as const;

const SUMABLES_DIRECTO = new Set(["conteo", "minutos"]);
const CON_DENOMINADOR = new Set(["tasa", "porcentaje"]);

export interface MedicionInput {
  code?: string;
  periodStart?: string;
  periodEnd?: string;
  value?: number;
  denominator?: number | null;
  sampleSize?: number | null;
  source?: string;
}

export interface Agregado {
  ok: boolean;
  reason?: string;
  value?: number;
  denominator?: number | null;
  sampleSize?: number | null;
  parts?: number;
  unit?: string;
}

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

const num = (v: unknown): number => Number(v ?? 0);

/**
 * Una fecha de ventana, como día civil `AAAA-MM-DD`, que es la única forma en
 * que dos de ellas se pueden comparar con `<=`.
 *
 * **Por qué existe.** `period_start` y `period_end` son columnas `date`, y `pg`
 * las entrega como `Date`, no como texto: la primera versión hacía
 * `String(fecha)` y comparaba el resultado. `String(new Date(...))` da
 * «Sat Aug 01 2026 00:00:00 GMT-0400 (…)», cuyo orden lexicográfico lo manda el
 * NOMBRE DEL DÍA DE LA SEMANA —«Fri» < «Mon» < «Sat» < «Sun» < «Thu» < «Tue» <
 * «Wed»— y no la fecha. Los dos errores salían a la vez y en direcciones
 * opuestas:
 *
 *   - marzo y junio de la misma organización, disjuntos, se declaraban
 *     solapados («Mon Jun 01» ≤ «Tue Mar 31») y el tablero se negaba a sumar dos
 *     meses perfectamente sumables;
 *   - agosto y «15-ago → 15-sep», que sí se pisan, se declaraban disjuntos
 *     («Sat Aug 15» > «Mon Aug 31») y quince días se contaban dos veces.
 *
 * Con dobles de `Tx` que devuelven `"2026-08-01"` el control parecía correcto:
 * el defecto sólo aparece contra PostgreSQL.
 *
 * `toISOString()` no sirve: `pg` construye la fecha a medianoche LOCAL, así que
 * al oeste de Greenwich devolvería el día anterior. Se leen los componentes
 * locales, que son los que `pg` puso.
 */
const comoDia = (v: unknown): string => {
  if (v instanceof Date) {
    const mes = String(v.getMonth() + 1).padStart(2, "0");
    const dia = String(v.getDate()).padStart(2, "0");
    return `${v.getFullYear()}-${mes}-${dia}`;
  }
  // Ya es texto `AAAA-MM-DD` (lo que escriben las pruebas de unidad y lo que
  // llega por la API antes de tocar la base).
  return String(v ?? "");
};

/** ¿Se solapan dos ventanas cerradas? */
const ventanasSeSolapan = (a: Row, b: Row): boolean =>
  comoDia(a.period_start) <= comoDia(b.period_end) &&
  comoDia(b.period_start) <= comoDia(a.period_end);

/**
 * El solape sólo cuenta DENTRO DEL MISMO SUJETO. Agosto de una organización y
 * agosto de otra no se pisan: sumarlos es precisamente para lo que sirve
 * agregar. Lo que se contaría dos veces es agosto y «agosto-septiembre» de la
 * MISMA organización.
 *
 * Está escrito así porque la primera versión no distinguía, y rechazaba el caso
 * de uso principal —dos instituciones en el mismo mes— creyendo que protegía de
 * un doble conteo que no existía.
 */
const mismoSujeto = (a: Row, b: Row): boolean =>
  String(a.organization_id ?? "") === String(b.organization_id ?? "");

/**
 * RF-006. Devuelve `{ok:false, reason}` en vez de lanzar, a propósito: no
 * agregar no es un error de quien pregunta, es una propiedad de los datos, y la
 * pantalla tiene que poder explicarlo en vez de mostrar un fallo.
 */
export function agregar(mediciones: Row[]): Agregado {
  if (mediciones.length === 0) {
    // Una lista vacía NO es cero. Devolver 0 haría que un tablero mostrara
    // «0 necesidades» cuando lo cierto es «no se ha medido».
    return { ok: false, reason: "No hay nada que agregar: sin mediciones en ese periodo." };
  }

  const primera = mediciones[0]!;
  const unit = String(primera.unit);

  if (mediciones.some((x) => String(x.definition_id) !== String(primera.definition_id))) {
    return {
      ok: false,
      reason:
        "No se agregan métricas distintas: el resultado sería un número sin nombre.",
    };
  }

  // Regla 1 de dimensiones.md §2.
  if (mediciones.some((x) => String(x.scope_level) !== String(primera.scope_level))) {
    return {
      ok: false,
      reason:
        "No se agregan mediciones de distinto grano: una de ámbito organización " +
        "no se suma con una de plataforma sin declarar la conversión.",
    };
  }

  if (!(UNIDADES_AGREGABLES as readonly string[]).includes(unit)) {
    return {
      ok: false,
      reason:
        `«${unit}» no se agrega. Las métricas de duración del catálogo son ` +
        "medianas, y la mediana de dos medianas no es la mediana del conjunto: " +
        "compáralas punto a punto en vez de sumarlas.",
    };
  }

  for (let i = 0; i < mediciones.length; i++) {
    for (let j = i + 1; j < mediciones.length; j++) {
      const a = mediciones[i]!;
      const b = mediciones[j]!;
      if (mismoSujeto(a, b) && ventanasSeSolapan(a, b)) {
        return {
          ok: false,
          reason:
            "Hay ventanas que se solapan en la misma organización: lo de los días " +
            "comunes se contaría dos veces.",
        };
      }
    }
  }

  const sampleSize = mediciones.every((x) => x.sample_size == null)
    ? null
    : mediciones.reduce((a, x) => a + num(x.sample_size), 0);

  if (SUMABLES_DIRECTO.has(unit)) {
    return {
      ok: true,
      unit,
      value: mediciones.reduce((a, x) => a + num(x.value), 0),
      denominator: null,
      sampleSize,
      parts: mediciones.length,
    };
  }

  // Tasas y porcentajes: se recomponen, NO se promedian. 1 de 2 y 100 de 1000
  // dan 101/1002; la media de 0,5 y 0,1 sería 0,3, que no es ninguna de las dos
  // cosas ni el conjunto.
  if (CON_DENOMINADOR.has(unit)) {
    if (mediciones.some((x) => x.denominator == null)) {
      return {
        ok: false,
        reason:
          "Falta el denominador en alguna medición. Promediar porcentajes de " +
          "poblaciones distintas da un número que no existe.",
      };
    }
    const den = mediciones.reduce((a, x) => a + num(x.denominator), 0);
    if (den === 0) {
      return { ok: false, reason: "El denominador agregado es cero: no hay tasa que calcular." };
    }
    return {
      ok: true,
      unit,
      value: mediciones.reduce((a, x) => a + num(x.value), 0) / den,
      denominator: den,
      sampleSize,
      parts: mediciones.length,
    };
  }

  return { ok: false, reason: `Unidad no soportada: ${unit}.` };
}

/**
 * Umbral small-N: se reexporta desde `common/small-n.ts`, que es la única
 * fuente de `k` del API (P-16, decidida el 28-09-2026: k = 5). Vive allí y no
 * aquí porque `/network.byRegion` aplica el MISMO umbral, y dos copias serían
 * dos umbrales.
 */
export { umbralSmallN } from "../../common/small-n";

const leerDefinicion = async (t: Tx, code: string): Promise<Row> => {
  const fila = rows(
    await t.query(`SELECT * FROM indicator_definition WHERE code = $1`, [code]),
  )[0];
  if (!fila) {
    throw new DomainError(ErrorCodes.NOT_FOUND, `No existe el indicador "${code}".`);
  }
  return fila;
};

export const listarDefiniciones = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT * FROM indicator_definition WHERE status <> 'retirada' ORDER BY code`,
        [],
      ),
    ),
  );

/** RF-002 y RF-003. */
export const registrarMedicion = async (
  tx: Tx,
  ctx: RequestContext,
  input: MedicionInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const source = String(input.source ?? "").trim();
    if (source.length < MIN_FUENTE_MEDICION) {
      validacion(
        `Toda medición necesita decir de dónde sale, en al menos ${MIN_FUENTE_MEDICION} ` +
          "caracteres. Una cifra sin fuente no se puede auditar ni rehacer.",
      );
    }
    if (!input.periodStart || !input.periodEnd) {
      validacion("La medición necesita la ventana que cubre.");
    }
    // Una fecha que no lo es, o una ventana al revés, llegaban al `::date` y al
    // CHECK `ventana_coherente` y salían 500 (#284).
    if (!esFecha(String(input.periodStart)) || !esFecha(String(input.periodEnd))) {
      validacion("Las fechas de la ventana se escriben como aaaa-mm-dd.");
    }
    if (String(input.periodEnd) < String(input.periodStart)) {
      validacion("La ventana termina antes de empezar: revisa las fechas de inicio y de término.");
    }
    if (typeof input.value !== "number" || Number.isNaN(input.value)) {
      validacion("La medición necesita un valor numérico.");
    }

    const def = await leerDefinicion(t, String(input.code ?? ""));
    if (def.status === "retirada") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Ese indicador está retirado: no admite mediciones nuevas.",
      );
    }

    // El nivel se COPIA de la definición. Aceptarlo del input sólo abriría la
    // puerta a un 500 con el nombre de la clave foránea compuesta dentro.
    const nivel = String(def.scope_level);

    // Una cifra de plataforma no se escribe desde una sesión de usuario: la
    // política `indicator_measurement_plataforma_escritura` exige que NO haya
    // tenant fijado, y aquí siempre lo hay. Sin este corte, PostgreSQL rechaza
    // el INSERT con «new row violates row-level security policy» y el filtro lo
    // devuelve como 500 genérico: el control funcionaba, pero al usuario le
    // llegaba un fallo del servidor en vez de una explicación.
    if (nivel === "plataforma") {
      throw new DomainError(
        ErrorCodes.AUTH_FORBIDDEN,
        `"${def.code}" es un indicador de toda la plataforma: su cifra la calcula un ` +
          "proceso por lotes que no actúa a nombre de ninguna organización. Desde una " +
          "sesión con contexto no se publica, o cualquier institución podría publicar " +
          "una cifra a nombre de todas.",
      );
    }

    // Una medición por indicador, organización y ventana: la UNIQUE de 0015
    // existe para que el tablero no sume dos veces el mismo mes. Registrar dos
    // veces desde la pantalla salía 500 (QA de #223; #284).
    return rows(
      await traducirRestricciones(
        () =>
          t.query(
            `INSERT INTO indicator_measurement
               (definition_id, scope_level, organization_id, period_start, period_end,
                value, denominator, sample_size, source, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             RETURNING *`,
            [
              def.id,
              nivel,
              nivel === "organizacion" ? ctx.organizationId : null,
              input.periodStart,
              input.periodEnd,
              input.value,
              input.denominator ?? null,
              input.sampleSize ?? null,
              source,
              ctx.identityId,
            ],
          ),
        {
          indicator_measurement_unica: {
            mensaje:
              "Ese indicador ya tiene una medición registrada para esa misma ventana. " +
              "Si la cifra cambió, registra otra ventana o pide que se retire la anterior; " +
              "no se guardan dos cifras para el mismo periodo.",
          },
          indicator_measurement_muestra_no_negativa: {
            mensaje: "El tamaño de la muestra no puede ser negativo.",
          },
        },
      ),
    )[0]!;
  });

/**
 * Serie propia de un indicador. Lo que RLS deja ver, sin agregar nada.
 *
 * #332 (I-11): las mediciones de ámbito `plataforma` son agregados de TODO el
 * territorio, no de la organización del contexto: la política
 * `indicator_measurement_plataforma_lectura` (0015:204-206) las deja leer a
 * cualquiera con inquilino, y así una empresa veía cifras de toda la
 * plataforma desde su sesión. Se filtran aquí: sólo las ve quien puede ver
 * agregados territoriales —el gobierno regional con relación vigente o quien
 * administra la plataforma— (`common/actor.ts`). Las de `organizacion` siguen
 * saliendo a cualquier membresía: son las cifras de la suya (I-1). Hoy la base
 * local no tiene mediciones de plataforma —la fuga era latente—; el filtro la
 * cierra igual, que es lo que vale la pena fijar por HTTP.
 */
export const serie = async (
  tx: Tx,
  ctx: RequestContext,
  code: string,
  desde?: string,
  hasta?: string,
): Promise<Row[]> => {
  const incluirPlataforma = await puedeVerAgregadosTerritoriales(tx, ctx);
  return withTenantContext(tx, ctx, async (t) => {
    // El periodo aquí es opcional, pero si llega tiene que ser un día: sin
    // mirarlo llegaba al motor y «ayer» era un 500 (22007). Salió al medir #323.
    for (const [nombre, valor] of [
      ["from", desde],
      ["to", hasta],
    ] as const) {
      if (valor && !esFecha(String(valor))) {
        validacion(`«${nombre}» tiene que ser un día que exista, escrito AAAA-MM-DD.`);
      }
    }
    const def = await leerDefinicion(t, code);
    const params: unknown[] = [def.id, incluirPlataforma];
    let ventana = "";
    if (desde) {
      params.push(desde);
      ventana += ` AND m.period_start >= $${params.length}`;
    }
    if (hasta) {
      params.push(hasta);
      ventana += ` AND m.period_end <= $${params.length}`;
    }
    return rows(
      await t.query(
        `SELECT m.*, d.code, d.name, d.unit, d.status AS definition_status
           FROM indicator_measurement m
           JOIN indicator_definition d ON d.id = m.definition_id
          WHERE m.definition_id = $1
            AND ($2 OR m.scope_level <> 'plataforma')${ventana}
          ORDER BY m.period_start`,
        params,
      ),
    );
  });
};

/**
 * RF-001. Firmar es un acto con nombre y fecha.
 *
 * NO va dentro de `withTenantContext`, a diferencia del resto del servicio: es
 * un acto de plataforma (#286, H-71-07). `indicator_definition` no lleva
 * `organization_id` ni RLS, y quien firma puede no tener organización activa.
 * El alcance lo declara quien llama (`enPlataforma`); de `ctx` sólo se toma la
 * identidad.
 */
export const firmarDefinicion = async (
  tx: Tx,
  ctx: RequestContext,
  code: string,
): Promise<Row> => {
  const def = await leerDefinicion(tx, code);
  if (def.status === "firmada") {
    throw new DomainError(ErrorCodes.CONFLICT, "Ese indicador ya está firmado.");
  }
  // El CHECK de la base ya lo impide, pero reventaría con el nombre de la
  // restricción dentro (B3 §32). Aquí se dice qué falta.
  if (!def.formula_numerator) {
    validacion(
      "No se firma una fórmula sin numerador: sin él dos personas calcularían " +
        "números distintos y ambas creerían tener razón.",
    );
  }
  if (!def.window_label) {
    validacion("No se firma una fórmula sin ventana: «12» no significa nada sin «al mes».");
  }

  return rows(
    await tx.query(
      `UPDATE indicator_definition
          SET status = 'firmada', signed_by = $2, signed_at = now(), updated_at = now()
        WHERE code = $1
      RETURNING *`,
      [code, ctx.identityId],
    ),
  )[0]!;
};

export interface FilaComparada {
  organizationId: string;
  organizationName: string;
  value: number;
  sampleSize: number | null;
}

export interface Comparacion {
  code: string;
  periodStart: string;
  periodEnd: string;
  rows: FilaComparada[];
  hiddenBySmallN: number;
  /** Siempre `false`. Ver RF-008 en el cuerpo. */
  ranked: boolean;
  threshold: number;
}

/**
 * RF-007 y RF-008. Comparación entre organizaciones, con dos frenos:
 *
 *  - **Small-N**: se esconden las que estén por debajo del umbral, y se dice
 *    CUÁNTAS se escondieron. Filtrar en silencio es peor que no filtrar: quien
 *    lee una lista que pasó de cinco filas a tres cree que sólo hay tres.
 *
 *  - **Sin ranking**: `data/dimensiones.md` §2 regla 5 y RF-008. El orden es
 *    alfabético y nunca por valor, y no se numeran puestos. Ordenar de mayor a
 *    menor ES el ranking: la lista comunica una jerarquía aunque no lleve
 *    números, y `data/dimensiones.md` §2 regla 6 recuerda que hasta que exista
 *    metodología de atribución (M-15, [VACÍO]) ningún tablero puede rotular un
 *    agregado como «resultado atribuible».
 */
export const compararEntreOrganizaciones = async (
  tx: Tx,
  ctx: RequestContext,
  code: string,
  desde: string | undefined,
  hasta: string | undefined,
  opciones: { umbral?: number | undefined } = {},
): Promise<Comparacion> => {
  /*
   * #332 (I-11, 07-10-2026): la comparación entre organizaciones ES la
   * analítica del territorio que la decisión reserva al gobierno regional y
   * a la administración de la plataforma. El guard ya exigió ser organismo
   * del Estado con el rol de su tipo (o plataforma); aquí se exige además la
   * relación de observación vigente, con la misma frase que `regional.observe`
   * (#331). CORFO, una relación revocada o un organismo sin ella: 403, antes
   * de mirar siquiera los parámetros. La primera llave es el guard; ésta es la
   * segunda, la de la base.
   */
  if (!(await puedeVerAgregadosTerritoriales(tx, ctx))) {
    throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, MENSAJE_NO_OBSERVA);
  }
  /*
   * El periodo es OBLIGATORIO (#323): el contrato lo dice desde el principio
   * —`from` y `to`, `required: true`— y aquí no se exigía. Sin ellos la
   * consulta comparaba contra NULL, no casaba ninguna fila y salía un 200 al
   * que le faltaban `periodStart` y `periodEnd`; con una fecha sin forma, el
   * motor respondía 22007 y era un 500. Se mira antes de abrir nada, y antes
   * que la definición: un 400 por los parámetros no dice qué códigos existen.
   */
  const faltan = [
    ["from", desde],
    ["to", hasta],
  ].filter(([, valor]) => valor === undefined || valor === "");
  if (faltan.length > 0) {
    validacion(
      `Para comparar hace falta el periodo: indica ${faltan.map(([nombre]) => `«${nombre}»`).join(" y ")} ` +
        "como día (AAAA-MM-DD).",
    );
  }
  for (const [nombre, valor] of [
    ["from", desde],
    ["to", hasta],
  ] as const) {
    if (!esFecha(String(valor))) {
      validacion(`«${nombre}» tiene que ser un día que exista, escrito AAAA-MM-DD.`);
    }
  }
  const periodStart = String(desde);
  const periodEnd = String(hasta);

  // VT-PRIV-AGG-001, «diseñar agregación o anonimización para reducir
  // razonablemente el riesgo de identificación»: la comparación entre
  // organizaciones no sale sin un mínimo de casos por celda.
  //
  // Hasta el 29-09-2026, sin umbral se denegaba con 400 nombrando P-16, porque
  // el número estaba [VACÍO]. El dueño lo fijó (k = 5, #245), así que ahora el
  // suelo es ése y el llamante sólo puede ENDURECERLO: un `umbral` menor que 5
  // —de una prueba, de un llamante nuevo que se equivoque— no lo rebaja.
  //
  // Y VT-AI-07-001 (P0), «la narrativa analítica se basa sólo en datos
  // autorizados y disponibles»: autorizados lo garantiza RLS, y disponibles es
  // esto mismo —una celda bajo k no está disponible, y se cuenta como escondida
  // (`hiddenBySmallN`) en vez de aparecer como dato—.
  const umbral = Math.max(K_SMALL_N, opciones.umbral ?? K_SMALL_N);

  return withTenantContext(tx, ctx, async (t) => {
    // #323: un código que no existe es 404, como en `serie` y al firmar. Antes
    // la consulta no casaba nada y respondía 200 con cero filas: lo mismo que
    // un indicador de verdad sin mediciones en el periodo.
    await leerDefinicion(t, code);
    const todas = rows(
      await t.query(
        `SELECT m.organization_id, o.legal_name, m.value, m.sample_size
           FROM indicator_measurement m
           JOIN indicator_definition d ON d.id = m.definition_id
           JOIN organization o         ON o.id = m.organization_id
          WHERE d.code = $1 AND m.period_start >= $2 AND m.period_end <= $3
          ORDER BY o.legal_name`,
        [code, periodStart, periodEnd],
      ),
    );

    const visibles = todas
      .filter((r) => r.sample_size != null && Number(r.sample_size) >= umbral)
      // Se ordena TAMBIÉN aquí, no sólo en la consulta. Es barato y significa
      // que un cambio futuro en el SQL no puede colar un orden por valor sin
      // que este control lo deshaga: RF-008 no depende de que nadie se olvide.
      .sort((a, b) => String(a.legal_name).localeCompare(String(b.legal_name), "es"));

    return {
      code,
      periodStart,
      periodEnd,
      rows: visibles.map((r) => ({
        organizationId: String(r.organization_id),
        organizationName: String(r.legal_name),
        value: Number(r.value),
        sampleSize: r.sample_size == null ? null : Number(r.sample_size),
      })),
      hiddenBySmallN: todas.length - visibles.length,
      ranked: false,
      threshold: umbral,
    };
  });
};
