/**
 * Snapshot operacional del tenant — no es warehouse M10 (VT-INT-BI-001).
 * Métricas: data/metricas.md. Fórmulas PROPUESTA (P-03). Sin comparación
 * interinstitucional (P-16). Sin M-07 (no hay evento de emisión IA).
 */
import type { RequestContext } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);
const n = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

export interface IndicatorWire {
  id: string;
  numerador: number;
  denominador: number | null;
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
}

export interface SnapshotWire {
  kind: "operacional";
  propuesta: true;
  aviso: string;
  ventana: { tipo: "mes"; desde: string; hasta: string };
  indicators: IndicatorWire[];
}

function monthUtc(now = new Date()): { desde: Date; hasta: Date } {
  const desde = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return { desde, hasta: now };
}

const aviso =
  "Lectura de operación del contexto activo. No es warehouse M10 ni resultado atribuible. Fórmulas PROPUESTA (P-03).";

export async function snapshotOperacional(tx: Tx, ctx: RequestContext): Promise<SnapshotWire> {
  return withTenantContext(tx, ctx, async (t) => {
    const { desde, hasta } = monthUtc();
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

    const disp = rows(
      await t.query(
        `SELECT event_type, count(*)::int AS n
           FROM audit_event
          WHERE occurred_at >= $1 AND occurred_at <= $2
            AND event_type IN ('SuggestionApplied', 'SuggestionAppliedWithEdits', 'SuggestionDiscarded')
          GROUP BY event_type`,
        [desde, hasta],
      ),
    );
    const byType = Object.fromEntries(disp.map((r) => [String(r.event_type), n(r.n)]));
    const applied = n(byType.SuggestionApplied);
    const edited = n(byType.SuggestionAppliedWithEdits);
    const discarded = n(byType.SuggestionDiscarded);
    const dispTotal = applied + edited + discarded;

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
      },
      {
        ...base,
        id: "M-06",
        numerador: dias ?? 0,
        denominador: null,
        denominadorExplicito: "conteo",
        exclusiones: "Pares sin need_id. Umbral >90 días no firmado: mediana cruda, sin recorte.",
        fuente: "need+challenge",
        // El merge del 07-09-2026 traía aquí `n(median?.pares)`, que calcula lo
        // mismo pero recalculándolo en el sitio. Se queda `paresMediana`, la
        // constante de arriba, porque es la que también usa el umbral small-N:
        // con dos expresiones separadas, cambiar una y olvidar la otra deja el
        // umbral juzgando una población distinta de la que se publica.
        nCelda: paresMediana,
        predicado: "mediana en días de challenge.created_at − need.created_at (pares del mes)",
      },
      {
        ...base,
        id: "M-08",
        numerador: dispTotal,
        denominador: null,
        denominadorExplicito: "conteo",
        exclusiones: `No es tasa sobre emitidas (ese evento no existe). applied=${applied}; withEdits=${edited}; discarded=${discarded}`,
        fuente: "audit_event event_type SuggestionApplied|SuggestionAppliedWithEdits|SuggestionDiscarded",
        nCelda: dispTotal,
        predicado: "conteos de disposición HITL en el mes; prohibido % sobre emitidas",
      },
    ];

    return { kind: "operacional", propuesta: true, aviso, ventana, indicators };
  });
}
