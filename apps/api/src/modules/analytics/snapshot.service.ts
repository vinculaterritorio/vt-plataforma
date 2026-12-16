/**
 * Snapshot operacional del tenant — no es warehouse M10 (VT-INT-BI-001).
 * Métricas: data/metricas.md. Fórmulas PROPUESTA (P-03). Sin comparación
 * interinstitucional: todo es del contexto activo, así que el umbral small-N
 * (P-16) no suprime ningún indicador aquí —no hay celda de otra organización
 * que proteger—: `bajoUmbral` sólo avisa de que `nCelda` está bajo k. La
 * única vista territorial, `porTerritorio`, sí agrupa bajo k (`common/small-n.ts`).
 *
 * `bajoUmbral` se llamó `suprimidoSmallN` hasta #315: decía «suprimido» de una
 * cifra que se publica. Ningún consumidor lo leía (ni la web ni la skill de
 * verificación), así que se renombró en el contrato sin periodo de convivencia.
 *
 * M-07 se sirve desde #315. Esta cabecera decía «Sin M-07 (no hay evento de
 * emisión IA)» y la base lo desmentía: `AiAssistanceRequested` se escribe en
 * `audit_event` cada vez que la asistencia responde (needs.controller.ts).
 *
 * M-08 y M-12 según las definiciones que el dueño fijó el 28-09-2026 (P-03,
 * #244; aplicadas en #264): M-08 es PORCENTAJE sobre las sugerencias emitidas,
 * y M-12 es la mediana de espera de revisión `ChallengeSubmitted → reviewed_at`
 * con decisión admisible. Desde #283 (decisión del 06-10-2026) las emitidas de
 * M-08 salen del registro duradero de emisiones —`SuggestionEmitted` en
 * `audit_event`—, no de `ai_suggestion`, que sólo guarda el juego vigente.
 */
import type { RequestContext } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { agruparBajoUmbral, umbralSmallN } from "../../common/small-n";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);
const n = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

/** Una disposición de M-08 con su parte sobre las emitidas. */
export interface DesgloseDisposicion {
  disposicion: "applied" | "applied_edited" | "discarded";
  numerador: number;
  /** Porcentaje sobre las emitidas; `null` si no se emitió ninguna. */
  valor: number | null;
}

export interface IndicatorWire {
  id: string;
  numerador: number;
  denominador: number | null;
  /**
   * El valor del indicador tal como lo define el diccionario, cuando no es el
   * numerador a secas: el porcentaje de M-07 y M-08, los días de M-06 y M-12. `null` = SIN
   * VALOR (denominador cero, ningún caso), que no es lo mismo que 0 % ni 0 días.
   */
  valor?: number | null;
  desglose?: DesgloseDisposicion[];
  denominadorExplicito?: string;
  ventana: { tipo: "mes"; desde: string; hasta: string };
  frescura: { corte: string; modo: "live" };
  propuesta: true;
  exclusiones: string;
  fuente: string;
  ambito: { organizationId: string };
  grano: string;
  nCelda: number;
  estado: "CALCULABLE-VS01";
  predicado: string;
  /**
   * `nCelda` está bajo k. Es un AVISO: aquí la cifra se publica igual, porque es
   * del propio contexto y no hay celda ajena que proteger (cabecera del fichero).
   */
  bajoUmbral?: boolean;
}

export interface SnapshotWire {
  kind: "operacional";
  propuesta: true;
  aviso: string;
  ventana: { tipo: "mes"; desde: string; hasta: string };
  indicators: IndicatorWire[];
  /**
   * El k con el que se agrupó `porTerritorio` (P-16), para que la pantalla diga
   * «menos de k» sin llevar una copia del umbral. Igual que `/network`.
   */
  umbralSmallN: number;
  /**
   * Necesidades del mes por territorio. Bajo k se agrupan (P-16); el grupo sale
   * con `total: null` cuando ni agrupado alcanza k.
   *
   * `communeCut` (#296) es el código de la comuna cuando la celda ES una comuna
   * del catálogo, y `null` cuando es texto libre sin conciliar, «Sin
   * territorio» o el grupo. Con él la pantalla distingue una comuna oficial de
   * «lo que alguien escribió», y quien consume la cifra la cruza por código.
   */
  porTerritorio: { territorio: string; communeCut: string | null; total: number | null }[];
}

/**
 * Nombre del grupo que reúne los territorios bajo el umbral. No lleva el «< 5»
 * que traía: k sale de `common/small-n.ts` y puede ser mayor, y el grupo puede
 * incluir un territorio que sí alcanza k (supresión complementaria).
 */
export const OTROS_TERRITORIOS = "Otros territorios (agrupados)";

function monthUtc(now = new Date()): { desde: Date; hasta: Date } {
  const desde = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return { desde, hasta: now };
}

/**
 * Porcentaje con un decimal, o `null` si el denominador es cero. Un 0 % sobre
 * cero emitidas afirmaría que la IA propuso y nadie aceptó nada, cuando lo
 * cierto es que no propuso nada: no hay tasa que calcular.
 */
export const porcentaje = (parte: number, total: number): number | null =>
  total > 0 ? Math.round((parte / total) * 1000) / 10 : null;

const aviso =
  "Lectura de operación del contexto activo. No es warehouse M10 ni resultado atribuible. Fórmulas PROPUESTA (P-03).";

/**
 * Un instante de la base como texto ISO al segundo (UTC), o `null` si no hay.
 * `node-pg` entrega `timestamptz` como `Date`; se admite también texto.
 */
const instanteIso = (v: unknown): string | null => {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString().replace(/\.\d{3}Z$/, "Z");
};

/**
 * Lo que M-08 declara sobre su fuente (#283).
 *
 * El registro de emisiones no existía antes de #283 y NO se rellenó hacia
 * atrás: de lo emitido antes sólo queda el juego vigente de cada necesidad, y
 * reconstruir con eso las emisiones sería inventar las reemplazadas. Así que lo
 * anterior no cuenta, y se dice.
 *
 * La fecha no es una constante del código a propósito. El registro empieza
 * cuando se despliega el API que lo escribe, y eso es distinto en cada entorno
 * —una fecha fija sería falsa en producción desde el primer día—. Lo que sí se
 * puede medir, y es exacto para quien lee la cifra, es la primera emisión
 * REGISTRADA de su organización: antes de ese instante no hay nada suyo en el
 * registro.
 */
export const exclusionesM08 = (primeraEmision: string | null): string =>
  "Cohorte por emisión: sugerencias emitidas en el mes, cada una con su última disposición. " +
  "Sin emitidas no hay porcentaje (valor nulo, no 0 %). Las emitidas salen del registro de " +
  "emisiones (un evento SuggestionEmitted por cada respuesta del asistente, con su número de " +
  "sugerencias): volver a pedir asistencia o borrar la necesidad no las quita. Ese registro se " +
  "escribe desde #283 (decisión del 06-10-2026) y no se reconstruye hacia atrás: lo emitido " +
  "antes no consta y no cuenta, ni tampoco sus disposiciones. " +
  (primeraEmision
    ? `Primera emisión registrada en esta organización: ${primeraEmision}.`
    : "Esta organización todavía no tiene ninguna emisión registrada.");

export async function snapshotOperacional(tx: Tx, ctx: RequestContext): Promise<SnapshotWire> {
  return withTenantContext(tx, ctx, async (t) => {
    const { desde, hasta } = monthUtc();
    const k = umbralSmallN(process.env);
    const desdeIso = desde.toISOString();
    const hastaIso = hasta.toISOString();
    const ventana = { tipo: "mes" as const, desde: desdeIso, hasta: hastaIso };
    const base = {
      ventana,
      frescura: { corte: hastaIso, modo: "live" as const },
      propuesta: true as const,
      ambito: { organizationId: ctx.organizationId },
      grano: "organizacion+tiempo",
      estado: "CALCULABLE-VS01" as const,
    };

    const needRow = rows(
      await t.query(
        `SELECT
           count(*) FILTER (WHERE created_at >= $1 AND created_at <= $2) AS mes,
           count(*) FILTER (WHERE created_at >= $1 AND created_at <= $2 AND status <> 'archived') AS mes_sin_archivadas
         FROM need`,
        [desde, hasta],
      ),
    )[0];

    const challengeRow = rows(
      await t.query(
        `SELECT count(*) FILTER (WHERE created_at >= $1 AND created_at <= $2) AS mes
           FROM challenge`,
        [desde, hasta],
      ),
    )[0];

    const cohort = rows(
      await t.query(
        `SELECT
           count(*) FILTER (WHERE n.created_at >= $1 AND n.created_at <= $2) AS creadas,
           count(*) FILTER (
             WHERE n.created_at >= $1 AND n.created_at <= $2
               AND EXISTS (SELECT 1 FROM challenge c WHERE c.need_id = n.id AND c.created_at >= $1 AND c.created_at <= $2)
           ) AS convertidas
         FROM need n`,
        [desde, hasta],
      ),
    )[0];

    // `pares` sale de la MISMA consulta que la mediana a propósito. Antes M-06
    // declaraba como nCelda la cohorte de M-05 —necesidades creadas en la
    // ventana y convertidas dentro de ella—, que no es la población de esta
    // mediana: aquí entran los desafíos del mes con `need_id`, venga la
    // necesidad de cuando venga. Una necesidad de agosto convertida en
    // septiembre daba mediana 21 días y nCelda 0, y la pantalla escribe «Sin
    // pares en el mes» cuando nCelda es 0: tapaba una cifra real. Y nCelda es lo
    // que gobierna el umbral small-N, así que equivocarlo no es cosmético.
    // El automezclado del 07-09-2026 dejó DOS columnas `pares` en este SELECT: la
    // del remoto —`count(*) AS pares`, pegada al SELECT— y la de HEAD, la de
    // abajo. Se quitó la del remoto y queda la tipada a int, que es la que hace
    // falta: sin `::int`, node-pg entrega un bigint como cadena.
    //
    // Y el motivo por el que se quitó NO es el que se escribió en el plan del
    // merge («PostgreSQL falla por columna ambigua y el endpoint revienta»). Eso
    // es falso, medido contra postgres:18-alpine: los alias repetidos en la lista
    // de salida son legales —`SELECT count(*) AS pares, 9 AS dias, count(*)::int
    // AS pares` devuelve 3|2|3 sin quejarse—, y node-pg construye la fila
    // quedándose con la ÚLTIMA: `{"pares":3,"dias":9}`. O sea que el duplicado no
    // habría reventado nada; habría sido una columna muerta y muda, que es peor de
    // encontrar. Se quita por eso, no por un fallo que no ocurre.
    const median = rows(
      await t.query(
        `SELECT percentile_cont(0.5) WITHIN GROUP (
            ORDER BY EXTRACT(EPOCH FROM (c.created_at - n.created_at)) / 86400.0
          ) AS dias,
          count(*)::int AS pares
           FROM challenge c
           JOIN need n ON n.id = c.need_id
          WHERE c.need_id IS NOT NULL
            AND c.created_at >= $1 AND c.created_at <= $2`,
        [desde, hasta],
      ),
    )[0];

    /*
     * M-07 — uso de la asistencia de IA. PROPUESTA sin firma (P-03): el
     * diccionario dice «Nº de `audit_event` con `event_type` de asistencia IA /
     * Nº de `need` creadas (tasa de uso)», y eso admite más de una lectura.
     * Aquí va la más conservadora, y cada elección está en `exclusiones`:
     *
     * · QUÉ evento: sólo `AiAssistanceRequested`, que se escribe cuando la
     *   asistencia RESPONDIÓ. `AiAssistanceUnavailable` es un intento fallido
     *   —la persona pidió ayuda y no la obtuvo—: no es uso. Los `Suggestion*`
     *   son disposición y ya son M-08.
     * · QUÉ se cuenta: NECESIDADES asistidas, no eventos. Pedir asistencia tres
     *   veces sobre la misma necesidad son tres eventos y una necesidad; con
     *   eventos en el numerador y necesidades en el denominador la «tasa» pasa
     *   del 100 %. Mismo criterio que M-05 y M-08, que el dueño firmó como
     *   cohorte.
     * · COHORTE: necesidades CREADAS en la ventana con al menos una asistencia
     *   en la ventana. Asistir en octubre una necesidad de septiembre no entra:
     *   su necesidad no está en el denominador.
     *
     * La lectura literal —eventos del mes, sobre cualquier necesidad— se calcula
     * también y va en `predicado`, sin ser el valor: es lo que el dueño necesita
     * tener delante para firmar una u otra.
     *
     * La fuente es `audit_event`, que es la que nombra el diccionario, y no
     * `ai_interaction`: esa fila se escribe en una transacción aparte y su
     * fallo se traga a propósito (usage.service.ts), así que puede faltar.
     */
    const m07 = rows(
      await t.query(
        `SELECT count(*)::int AS creadas,
                count(*) FILTER (
                  WHERE EXISTS (
                    SELECT 1 FROM audit_event e
                     WHERE e.subject_type = 'need'
                       AND e.subject_id = n.id
                       AND e.event_type = 'AiAssistanceRequested'
                       AND e.occurred_at >= $1 AND e.occurred_at <= $2)
                )::int AS asistidas,
                (SELECT count(*)::int FROM audit_event e
                  WHERE e.subject_type = 'need'
                    AND e.event_type = 'AiAssistanceRequested'
                    AND e.occurred_at >= $1 AND e.occurred_at <= $2) AS eventos
           FROM need n
          WHERE n.created_at >= $1 AND n.created_at <= $2`,
        [desde, hasta],
      ),
    )[0];
    const creadasM07 = n(m07?.creadas);
    const asistidasM07 = n(m07?.asistidas);
    const eventosM07 = n(m07?.eventos);

    /*
     * M-08 — P-03 del 28-09-2026: «Nº de sugerencias por disposición / total de
     * sugerencias emitidas». Hasta el 29-09 se servía el CONTEO de eventos de
     * disposición del mes, sin denominador, porque no había registro de lo
     * emitido. Desde #264 las emitidas se contaron en `ai_suggestion` (0055),
     * que guarda sólo el juego VIGENTE de cada necesidad: volver a pedir
     * asistencia borra el anterior y borrar la necesidad lo arrastra, así que el
     * denominador perdía lo reemplazado.
     *
     * Desde #283 (decisión del dueño del 06-10-2026) las emitidas salen del
     * REGISTRO DE EMISIONES: un evento `SuggestionEmitted` por cada respuesta
     * del asistente, con `rowCount` = cuántas sugerencias emitió. Lo escribe
     * `modules/ai/sugerencias.repo.ts` en la misma transacción que reemplaza el
     * juego, y es bitácora: ni se edita ni se borra, y no cuelga de la necesidad.
     *
     * La población sigue siendo una COHORTE por emisión, como M-05: las
     * sugerencias emitidas en la ventana, y cada una clasificada por su ÚLTIMA
     * disposición. No se cuentan eventos de disposición del mes contra emitidas
     * del mes, y no por gusto: la misma sugerencia se puede aplicar dos veces
     * (dos eventos) y una disposición del mes puede ser de una sugerencia de
     * otro mes, así que aquel cociente pasa del 100 %.
     *
     * CÓMO SE CUENTAN SUGERENCIAS Y NO EVENTOS, A PARTIR DE UN CONTADOR:
     *
     *  · `emision`: cada emisión registrada, cuántas sugerencias trajo y cuándo
     *    la reemplazó la siguiente emisión de la MISMA necesidad. Un `rowCount`
     *    que no sea un número cuenta 0 en vez de reventar la consulta: la
     *    bitácora no se corrige, y un 500 ahí sería para siempre.
     *  · `dispuesta`: una fila por (emisión, `suggestionId`) con su última
     *    disposición. Una disposición es de la emisión bajo la que ocurrió:
     *    posterior a ella y anterior a la siguiente. `ref` se repite en cada
     *    petición («sug-1», «sug-2»…); sin esa ventana, lo descartado en el
     *    juego de ayer marcaría la «sug-1» de hoy, y al revés.
     *  · `contada`: de cada emisión entran como mucho tantas dispuestas como
     *    sugerencias emitió. Por la API no puede haber más —`apply-suggestion`
     *    sólo acepta un `ref` del juego vigente—, pero el contador no dice
     *    CUÁLES eran, así que la cota la pone la consulta y no una suposición.
     *    Es lo que hace que el cociente no pueda pasar del 100 %.
     *
     * `emision` se acota por `occurred_at >= $1`: la emisión que reemplaza a una
     * de la ventana es posterior a ella, así que también está dentro. Las
     * disposiciones llevan la misma cota, que no cambia el resultado —son
     * posteriores a su emisión— y deja usar el índice por (organización, fecha)
     * en vez de recorrer la bitácora entera de la organización.
     *
     * Lo emitido ANTES de que existiera el registro no está y no se rellena:
     * ver `exclusionesM08`. `primera_emision` es la primera emisión registrada
     * de la organización, de cualquier mes.
     */
    const m08 = rows(
      await t.query(
        `WITH emision AS (
           SELECT e.id,
                  e.subject_id  AS need_id,
                  e.occurred_at AS emitida_en,
                  CASE WHEN jsonb_typeof(e.detail->'rowCount') = 'number'
                       THEN GREATEST(trunc((e.detail->>'rowCount')::numeric), 0)
                       ELSE 0 END AS emitidas,
                  lead(e.occurred_at) OVER (
                    PARTITION BY e.subject_id ORDER BY e.occurred_at, e.id
                  ) AS reemplazada_en
             FROM audit_event e
            WHERE e.event_type = 'SuggestionEmitted'
              AND e.subject_type = 'need'
              AND e.subject_id IS NOT NULL
              AND e.occurred_at >= $1
         ),
         dispuesta AS (
           SELECT DISTINCT ON (em.id, d.detail->>'suggestionId')
                  em.id AS emision_id,
                  em.emitidas,
                  d.detail->>'suggestionId' AS ref,
                  d.event_type
             FROM emision em
             JOIN audit_event d
               ON d.subject_type = 'need'
              AND d.subject_id = em.need_id
              AND d.event_type IN ('SuggestionApplied', 'SuggestionAppliedWithEdits', 'SuggestionDiscarded')
              AND d.detail->>'suggestionId' IS NOT NULL
              AND d.occurred_at >= $1
              AND d.occurred_at >= em.emitida_en
              AND (em.reemplazada_en IS NULL OR d.occurred_at < em.reemplazada_en)
            WHERE em.emitida_en <= $2
            ORDER BY em.id, d.detail->>'suggestionId', d.occurred_at DESC, d.id DESC
         ),
         contada AS (
           SELECT event_type,
                  emitidas,
                  row_number() OVER (PARTITION BY emision_id ORDER BY ref) AS orden
             FROM dispuesta
         )
         SELECT (SELECT COALESCE(sum(em.emitidas), 0) FROM emision em WHERE em.emitida_en <= $2) AS emitidas,
                count(*) FILTER (WHERE c.event_type = 'SuggestionApplied')::int          AS applied,
                count(*) FILTER (WHERE c.event_type = 'SuggestionAppliedWithEdits')::int AS applied_edited,
                count(*) FILTER (WHERE c.event_type = 'SuggestionDiscarded')::int        AS discarded,
                (SELECT min(p.occurred_at) FROM audit_event p
                  WHERE p.event_type = 'SuggestionEmitted' AND p.subject_type = 'need') AS primera_emision
           FROM contada c
          WHERE c.orden <= c.emitidas`,
        [desde, hasta],
      ),
    )[0];
    const emitidas = n(m08?.emitidas);
    const applied = n(m08?.applied);
    const edited = n(m08?.applied_edited);
    const discarded = n(m08?.discarded);
    const dispuestas = applied + edited + discarded;
    const primeraEmision = instanteIso(m08?.primera_emision);

    /*
     * M-12 — P-03 del 28-09-2026: mediana de días entre ENVIAR a revisión y
     * declarar admisible. Mide sólo la espera de revisión; `reviewed_at −
     * created_at` sumaría el tiempo de redacción y no es esta métrica.
     *
     * · El fin es `challenge.reviewed_at` de los desafíos con decisión
     *   ADMISIBLE, que la bitácora acredita con `ChallengeAdmitted`. Pedir
     *   antecedentes también escribe `reviewed_at`, pero sin ese evento; y tras
     *   admitir no hay transición que lo reescriba (0036), así que para un
     *   admitido `reviewed_at` es el momento de la admisión.
     * · El inicio es el ÚLTIMO `ChallengeSubmitted` anterior a esa revisión: si
     *   se devolvió por antecedentes y se reenvió, la espera que cuenta es la
     *   del reenvío, no la de la primera vez.
     * · Ventana: desafíos ADMITIDOS en el mes (`reviewed_at`).
     *
     * Un desafío admitido sin `ChallengeSubmitted` en la bitácora no forma par y
     * no entra: no se inventa su inicio.
     */
    const m12 = rows(
      await t.query(
        `SELECT percentile_cont(0.5) WITHIN GROUP (
                  ORDER BY EXTRACT(EPOCH FROM (c.reviewed_at - s.enviado)) / 86400.0
                ) AS dias,
                count(*)::int AS casos
           FROM challenge c
           JOIN LATERAL (
             SELECT max(e.occurred_at) AS enviado
               FROM audit_event e
              WHERE e.subject_type = 'challenge'
                AND e.subject_id = c.id
                AND e.event_type = 'ChallengeSubmitted'
                AND e.occurred_at <= c.reviewed_at
           ) s ON s.enviado IS NOT NULL
          WHERE c.reviewed_at >= $1 AND c.reviewed_at <= $2
            AND EXISTS (
              SELECT 1 FROM audit_event a
               WHERE a.subject_type = 'challenge'
                 AND a.subject_id = c.id
                 AND a.event_type = 'ChallengeAdmitted'
            )`,
        [desde, hasta],
      ),
    )[0];
    const casosM12 = n(m12?.casos);
    const diasM12 =
      casosM12 === 0 || m12?.dias == null ? null : Math.round(n(m12.dias) * 10) / 10;

    // Prácticas (M07) — conteos del propio tenant. RLS ya filtró filas ajenas.
    // Stock (en curso / borradores) no usa ventana mensual a propósito: el
    // dueño pide ver pendientes operativos, no una tasa mensual firmada.
    const pracRow = rows(
      await t.query(
        `SELECT
           (SELECT count(*)::int FROM internship_opportunity
             WHERE status = 'publicada'
               AND created_at >= $1 AND created_at <= $2) AS publicadas_mes,
           (SELECT count(*)::int FROM internship_assignment
             WHERE status = 'en_curso') AS en_curso,
           (SELECT count(*)::int FROM internship_report
             WHERE status = 'borrador') AS informes_borrador,
           (SELECT count(*)::int FROM internship_opportunity
             WHERE status = 'publicada'
               AND subject_type IN ('challenge', 'project')
               AND subject_id IS NOT NULL) AS ancladas`,
        [desde, hasta],
      ),
    )[0];
    const pracPublicadas = n(pracRow?.publicadas_mes);
    const pracEnCurso = n(pracRow?.en_curso);
    const pracInformesBorrador = n(pracRow?.informes_borrador);
    const pracAncladas = n(pracRow?.ancladas);

    // Agregación territorial con small-N (P-16, data/privacidad.md §3): k y la
    // regla de agrupación salen de common/small-n.ts.
    //
    // La celda es la COMUNA cuando la necesidad la tiene (#296): se agrupa por
    // el nombre oficial que da el catálogo para `commune_cut`, no por lo que
    // alguien escribió en `territory`. «Chillán» y «Chillan» con el mismo CUT
    // son una celda; antes eran dos, y cada una podía quedar bajo k por una
    // tilde. La necesidad sin comuna sigue agrupándose por su texto, como
    // siempre, y si ese texto es letra por letra el nombre oficial cae en la
    // misma celda —dos filas con la misma etiqueta no se podrían leer—. No se
    // normaliza nada más aquí: casar textos con comunas es de la conciliación
    // (`tools/conciliar-territorio`), que lo hace una vez y deja constancia.
    //
    // El desempate por nombre hace el orden determinista: `agruparBajoUmbral`
    // elige por posición cuando hay empate.
    //
    // EL TOTAL DEL MES VIAJA EN ESTA MISMA RESPUESTA: M-03 publica su numerador
    // y es la suma exacta de estas celdas (misma tabla, misma ventana), y el
    // denominador de M-05 también. Con S publicada, la resta contra las celdas
    // visibles da la suma escondida, y el resto publica además su n (`celdas`):
    // con S = n·(k−1) las celdas escondidas salen exactas. No se cambia porque
    // el snapshot es del propio contexto (quien lo lee puede recontar cada celda
    // desde su listado de necesidades, que lleva `communeCut`) y el diseño «las
    // M-xx se publican con `bajoUmbral` como aviso» está ratizado. El análisis
    // completo es el inventario de #395 §3 (docs/architecture/
    // INVENTARIO_SMALL_N_TOTALES_395.md): si este artefacto deja algún día de
    // ser propio contexto, la regla a aplicar es la de la 0116 — el total sólo
    // sale si no hay celdas escondidas.
    const terrRows = rows(
      await t.query(
        `SELECT COALESCE(c.nombre, NULLIF(TRIM(n.territory), ''), 'Sin territorio') AS territorio,
                -- El CUT de la celda. La etiqueta de una comuna es su nombre
                -- oficial y en el catálogo no hay dos con el mismo nombre
                -- (lo vigila T-10 de territorio-de-necesidad-http.test.ts), así
                -- que agrupar por etiqueta ES agrupar por CUT y este min() no
                -- elige entre varios: hay uno, o ninguno si la celda es texto.
                min(c.cut) AS commune_cut,
                count(*)::int AS total
           FROM need n
           LEFT JOIN comuna c ON c.cut = n.commune_cut
          WHERE n.created_at >= $1 AND n.created_at <= $2
          GROUP BY 1
          ORDER BY total DESC, territorio`,
        [desde, hasta],
      ),
    );
    const grupos = agruparBajoUmbral(
      terrRows.map((r) => ({
        territorio: String(r.territorio),
        communeCut: r.commune_cut == null ? null : String(r.commune_cut),
        total: n(r.total),
      })),
      k,
    );
    const porTerritorio: SnapshotWire["porTerritorio"] = [
      ...grupos.visibles,
      // El grupo no es una comuna: su código es null aunque dentro haya comunas.
      ...(grupos.resto
        ? [{ territorio: OTROS_TERRITORIOS, communeCut: null, total: grupos.resto.total }]
        : []),
    ];

    const m03 = n(needRow?.mes);
    const m03Activas = n(needRow?.mes_sin_archivadas);
    const m04 = n(challengeRow?.mes);
    const creadas = n(cohort?.creadas);
    const convertidas = n(cohort?.convertidas);
    const dias = median?.dias == null ? null : n(median.dias);
    const paresMediana = n(median?.pares);

    const indicators: IndicatorWire[] = [
      {
        ...base,
        id: "M-03",
        numerador: m03,
        denominador: null,
        denominadorExplicito: "conteo",
        exclusiones: "Ninguna en el numerador. mes_sin_archivadas se declara aparte (vacío D2).",
        fuente: "need",
        nCelda: m03,
        predicado: `need.created_at en el mes; activas_sin_archivadas=${m03Activas}`,
        bajoUmbral: m03 < k,
      },
      {
        ...base,
        id: "M-04",
        numerador: m04,
        denominador: null,
        denominadorExplicito: "conteo",
        exclusiones: "Ninguna. Los desafíos sin need_id entran aquí y no en M-05.",
        fuente: "challenge",
        nCelda: m04,
        predicado: "challenge.created_at en el mes",
        bajoUmbral: m04 < k,
      },
      {
        ...base,
        id: "M-05",
        numerador: convertidas,
        denominador: creadas,
        exclusiones: "Cohorte: needs CREADAS en la ventana que ya tienen challenge. No es 'challenges del mes / needs del mes'.",
        fuente: "need+challenge.need_id",
        nCelda: creadas,
        predicado: "needs creadas en ventana con EXISTS challenge.need_id / needs creadas en ventana",
        bajoUmbral: creadas < k,
      },
      {
        ...base,
        id: "M-06",
        numerador: dias ?? 0,
        denominador: null,
        denominadorExplicito: "conteo",
        // Sin pares en el mes no hay mediana: `valor` va en null. El numerador
        // sigue en 0 porque el contrato lo exige numérico, pero un «0 días» es
        // una conversión instantánea y aquí no hubo ninguna. Igual que M-12.
        valor: dias,
        exclusiones: "Pares sin need_id. Umbral >90 días no firmado: mediana cruda, sin recorte.",
        fuente: "need+challenge",
        nCelda: paresMediana,
        predicado: "mediana en días de challenge.created_at − need.created_at (pares del mes)",
        bajoUmbral: paresMediana < k,
      },
      {
        ...base,
        id: "M-07",
        numerador: asistidasM07,
        denominador: creadasM07,
        valor: porcentaje(asistidasM07, creadasM07),
        exclusiones:
          "Lectura conservadora de una definición sin firmar (P-03). Cuenta NECESIDADES asistidas, " +
          "no eventos: varias asistencias sobre la misma necesidad cuentan una vez. Sólo " +
          "AiAssistanceRequested (la asistencia respondió); AiAssistanceUnavailable no es uso. " +
          "Cohorte: necesidades creadas en el mes; asistir una necesidad de un mes anterior no entra. " +
          "Sin necesidades creadas no hay tasa (valor nulo, no 0 %).",
        fuente: "need + audit_event AiAssistanceRequested (subject_type need)",
        nCelda: creadasM07,
        bajoUmbral: creadasM07 < k,
        predicado:
          "needs creadas en el mes con EXISTS AiAssistanceRequested en el mes / needs creadas en el mes; " +
          `lectura literal del diccionario, eventos AiAssistanceRequested del mes=${eventosM07}`,
      },
      {
        ...base,
        id: "M-08",
        numerador: dispuestas,
        denominador: emitidas,
        valor: porcentaje(dispuestas, emitidas),
        desglose: [
          { disposicion: "applied", numerador: applied, valor: porcentaje(applied, emitidas) },
          { disposicion: "applied_edited", numerador: edited, valor: porcentaje(edited, emitidas) },
          { disposicion: "discarded", numerador: discarded, valor: porcentaje(discarded, emitidas) },
        ],
        exclusiones: exclusionesM08(primeraEmision),
        fuente:
          "audit_event SuggestionEmitted (emitidas: suma de rowCount) + audit_event " +
          "SuggestionApplied|SuggestionAppliedWithEdits|SuggestionDiscarded (última por sugerencia, dentro de su emisión)",
        nCelda: emitidas,
        bajoUmbral: emitidas < k,
        // Es lo ÚNICO de esta ficha que pinta la pantalla («Qué se contó»): el
        // límite del registro va también aquí, no sólo en `exclusiones`, para
        // que «sin emitidas» no se lea como «el asistente no propuso nada»
        // en una organización que sí tiene sugerencias de antes del registro.
        predicado:
          "sugerencias por disposición / sugerencias emitidas en el mes según el registro de emisiones; " +
          "lo emitido antes de existir ese registro no cuenta (P-03, 28-09-2026; #283)",
      },
      {
        ...base,
        id: "M-12",
        // Igual que M-06: el numerador es la cifra; `valor` dice si EXISTE.
        numerador: diasM12 ?? 0,
        denominador: null,
        denominadorExplicito: "conteo",
        valor: diasM12,
        exclusiones:
          "Sólo desafíos admitidos en el mes con envío en la bitácora. Mide la espera de revisión, " +
          "no la redacción: no es reviewed_at − created_at.",
        fuente:
          "audit_event ChallengeSubmitted (último antes de la revisión) → challenge.reviewed_at con ChallengeAdmitted",
        nCelda: casosM12,
        bajoUmbral: casosM12 < k,
        predicado: "mediana en días de reviewed_at − último ChallengeSubmitted, desafíos admitidos en el mes",
      },
      // Prácticas (M07) — conteos del propio tenant bajo RLS. PROPUESTA: no
      // están en data/metricas.md ni firmados (P-03). Códigos PRAC-* para no
      // chocar con M-07 (uso de IA sobre necesidades). Sin desglose inter-org.
      {
        ...base,
        id: "PRAC-01",
        numerador: pracPublicadas,
        denominador: null,
        denominadorExplicito: "conteo",
        exclusiones:
          "Sólo oportunidades en estado publicada visibles al contexto (RLS). " +
          "No incluye borradores. Ventana: creadas en el mes.",
        fuente: "internship_opportunity",
        nCelda: pracPublicadas,
        bajoUmbral: pracPublicadas < k,
        predicado:
          "internship_opportunity.status=publicada y created_at en el mes (propuesta M07)",
      },
      {
        ...base,
        id: "PRAC-02",
        numerador: pracEnCurso,
        denominador: null,
        denominadorExplicito: "conteo",
        exclusiones: "Asignaciones en_curso visibles al contexto. Sin ventana mensual: stock actual.",
        fuente: "internship_assignment",
        nCelda: pracEnCurso,
        bajoUmbral: pracEnCurso < k,
        predicado: "internship_assignment.status=en_curso (stock; propuesta M07)",
      },
      {
        ...base,
        id: "PRAC-03",
        numerador: pracInformesBorrador,
        denominador: null,
        denominadorExplicito: "conteo",
        exclusiones:
          "Informes en borrador del propio tenant (author_organization_id vía RLS). " +
          "Un borrador ajeno firmado no cuenta aquí.",
        fuente: "internship_report",
        nCelda: pracInformesBorrador,
        bajoUmbral: pracInformesBorrador < k,
        predicado: "internship_report.status=borrador (stock; propuesta M07)",
      },
      {
        ...base,
        id: "PRAC-04",
        numerador: pracAncladas,
        denominador: null,
        denominadorExplicito: "conteo",
        exclusiones:
          "Oportunidades publicadas con subject_type challenge|project. " +
          "No cuenta proyectos nacidos de una práctica (eso pide esquema analytics / decisión).",
        fuente: "internship_opportunity.subject_type",
        nCelda: pracAncladas,
        bajoUmbral: pracAncladas < k,
        predicado:
          "oportunidades publicadas ancladas a desafío o proyecto (puente VS-01; propuesta M07)",
      },
    ];

    return {
      kind: "operacional",
      propuesta: true,
      aviso,
      ventana,
      indicators,
      umbralSmallN: k,
      porTerritorio,
    };
  });
}
