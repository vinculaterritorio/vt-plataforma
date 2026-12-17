/**
 * Analítica operativa para tableros internos (GORE, admin, org).
 * Sin blankear por k=5; sin jerga P-03 / warehouse.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { esGobiernoRegional } from "../../common/actor";
import { MENSAJE_NO_OBSERVA } from "../../common/quien-observa";
import { conLecturaDeLaRegion } from "../needs/lectura-de-la-region";
import {
  detectarAnomalias,
  histograma,
  histogramaNotas,
  indiceBrecha,
  mesesDeVentana,
  p50,
  p75,
  p90,
  priorizarDesafio,
  variacionPorcentual,
  type Urgencia,
} from "./estadistica";

export type VentanaAnalitica = "3m" | "6m" | "12m" | "todo";

export interface FiltrosAnalitica {
  ventana?: VentanaAnalitica;
  comuna?: string | null;
  sector?: string | null;
}

type Fila = Record<string, unknown>;
const filasDe = (r: unknown): Fila[] =>
  Array.isArray(r) ? (r as Fila[]) : (((r as { rows?: Fila[] } | null)?.rows ?? []) as Fila[]);

const num = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const str = (v: unknown): string | null => (v == null ? null : String(v));

interface RawNeed {
  id: string;
  status: string;
  commune_cut: string | null;
  sector_code: string | null;
  urgency: string | null;
  created_at: string;
  beneficiaries: number | null;
  region_codigo: string | null;
  comuna: string;
}

interface RawChallenge {
  id: string;
  title?: string | null;
  status: string;
  need_id: string | null;
  created_at: string;
  commune_cut: string | null;
  sector_code: string | null;
  urgency: string | null;
  beneficiaries: number | null;
  region_codigo: string | null;
  comuna: string;
  dias_need_a_desafio: number | null;
}

/** Catálogo need_sector → nombre legible. Códigos desconocidos quedan tal cual. */
const ETIQUETA_SECTOR: Record<string, string> = {
  salud: "Salud",
  educacion: "Educación",
  vivienda: "Vivienda",
  medioambiente: "Medioambiente",
  personas_mayores: "Personas mayores",
  juventud: "Juventud",
};

function etiquetaSector(code: string | null | undefined): string {
  if (!code || code === "Sin sector") return "Sin sector";
  return ETIQUETA_SECTOR[code] ?? code;
}

interface RawInvite {
  id: string;
  status: string;
  sent_at: string;
  responded_at: string | null;
  dias_respuesta: number | null;
}

interface RawProject {
  id: string;
  status: string;
  started_on: string | null;
  closed_at: string | null;
  created_at: string;
  dias_ciclo: number | null;
}

interface RawAgreement {
  id: string;
  status: string;
  created_at: string;
}

interface RawCap {
  id: string;
  taxonomy_id: string | null;
  organization_id: string;
}

interface RawBundle {
  needs: RawNeed[];
  challenges: RawChallenge[];
  invites: RawInvite[];
  projects: RawProject[];
  agreements: RawAgreement[];
  caps: RawCap[];
}

function parseRaw(payload: unknown): { ok: boolean; ventana?: Fila; raw: RawBundle } {
  const o = (payload ?? {}) as Fila;
  const raw = (o.raw ?? {}) as Fila;
  const arr = <T>(k: string): T[] => (Array.isArray(raw[k]) ? (raw[k] as T[]) : []);
  return {
    ok: o.ok === true,
    ventana: (o.ventana as Fila) ?? undefined,
    raw: {
      needs: arr("needs"),
      challenges: arr("challenges"),
      invites: arr("invites"),
      projects: arr("projects"),
      agreements: arr("agreements"),
      caps: arr("caps"),
    },
  };
}

function filtraBundle(b: RawBundle, f: FiltrosAnalitica): RawBundle {
  const comuna = f.comuna?.trim() || null;
  const sector = f.sector?.trim() || null;
  const match = (commune: string | null, sec: string | null) => {
    if (comuna && commune !== comuna) return false;
    if (sector && sec !== sector) return false;
    return true;
  };
  return {
    needs: b.needs.filter((n) => match(n.commune_cut, n.sector_code)),
    challenges: b.challenges.filter((c) => match(c.commune_cut, c.sector_code)),
    invites: b.invites,
    projects: b.projects,
    agreements: b.agreements,
    caps: b.caps,
  };
}

const ETIQUETA_ESTADO_DESAFIO: Record<string, string> = {
  draft: "Borrador",
  submitted: "Enviado",
  admissible: "Admitido",
  published: "Publicado",
  closed: "Cerrado",
  rejected: "Rechazado",
  withdrawn: "Retirado",
};

function etiquetaEstadoDesafio(codigo: string): string {
  return ETIQUETA_ESTADO_DESAFIO[codigo] ?? codigo;
}

function mesDe(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 7);
  // America/Santiago aproximado con toLocale
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "0000";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${y}-${m}`;
}

function armaTablero(b: RawBundle, ventanaMeta: Fila | undefined) {
  const needs = b.needs;
  const challenges = b.challenges;
  const invites = b.invites;
  const projects = b.projects;
  const agreements = b.agreements;
  const caps = b.caps;

  const estructuradas = needs.filter((n) => n.status === "structured" || n.status === "converted").length;
  const convertidas = needs.filter((n) => n.status === "converted").length;
  const enviados = challenges.filter((c) =>
    ["submitted", "admissible", "published", "closed"].includes(c.status),
  ).length;
  const admitidos = challenges.filter((c) =>
    ["admissible", "published", "closed"].includes(c.status),
  ).length;

  const embudo = [
    { etapa: "Necesidades", valor: needs.length },
    { etapa: "Estructuradas", valor: estructuradas },
    { etapa: "Convertidas a desafío", valor: convertidas },
    { etapa: "Desafíos enviados", valor: enviados },
    { etapa: "Admitidos", valor: admitidos },
    { etapa: "Invitaciones", valor: invites.length },
    { etapa: "Proyectos", valor: projects.length },
    { etapa: "Convenios", valor: agreements.length },
  ];

  const porMes = new Map<string, { necesidades: number; desafios: number }>();
  for (const n of needs) {
    const m = mesDe(n.created_at);
    const cur = porMes.get(m) ?? { necesidades: 0, desafios: 0 };
    cur.necesidades += 1;
    porMes.set(m, cur);
  }
  for (const c of challenges) {
    const m = mesDe(c.created_at);
    const cur = porMes.get(m) ?? { necesidades: 0, desafios: 0 };
    cur.desafios += 1;
    porMes.set(m, cur);
  }
  const serie = [...porMes.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([periodo, v]) => ({ periodo, ...v }));

  const diasNeedDesafio = challenges
    .map((c) => num(c.dias_need_a_desafio))
    .filter((x): x is number => x != null && x >= 0);
  const diasInv = invites
    .map((i) => num(i.dias_respuesta))
    .filter((x): x is number => x != null && x >= 0);
  const diasProj = projects
    .map((p) => num(p.dias_ciclo))
    .filter((x): x is number => x != null && x >= 0);

  const tiempos = [
    {
      etapa: "Necesidad → desafío",
      dias: diasNeedDesafio,
      p50: p50(diasNeedDesafio),
      p75: p75(diasNeedDesafio),
      p90: p90(diasNeedDesafio),
      histograma: histograma(diasNeedDesafio, 8),
    },
    {
      etapa: "Invitación → respuesta",
      dias: diasInv,
      p50: p50(diasInv),
      p75: p75(diasInv),
      p90: p90(diasInv),
      histograma: histograma(diasInv, 8),
    },
    {
      etapa: "Proyecto inicio → cierre",
      dias: diasProj,
      p50: p50(diasProj),
      p75: p75(diasProj),
      p90: p90(diasProj),
      histograma: histograma(diasProj, 8),
    },
  ];

  const cuellosDeBotella = tiempos
    .filter((t) => t.p90 != null)
    .map((t) => ({
      etapa: t.etapa,
      p90: t.p90 as number,
      superaHistorico: (t.p90 as number) > (t.p50 ?? 0) * 2,
    }))
    .sort((a, b) => b.p90 - a.p90);

  const pctONull = (ok: number, total: number): number | null =>
    total === 0 ? null : Math.round((ok / total) * 1000) / 10;
  const conComuna = needs.filter((n) => n.commune_cut).length;
  const conSector = needs.filter((n) => n.sector_code).length;
  const conUrgencia = needs.filter((n) => n.urgency).length;
  const desafiosConNeed = challenges.filter((c) => c.need_id).length;
  const capsConTax = caps.filter((c) => c.taxonomy_id).length;
  const calidad = [
    {
      indicador: "Necesidades con comuna del catálogo",
      porcentaje: pctONull(conComuna, needs.length),
      incompletos: needs.length - conComuna,
      sinRegistros: needs.length === 0,
    },
    {
      indicador: "Necesidades con sector",
      porcentaje: pctONull(conSector, needs.length),
      incompletos: needs.length - conSector,
      sinRegistros: needs.length === 0,
    },
    {
      indicador: "Necesidades con urgencia",
      porcentaje: pctONull(conUrgencia, needs.length),
      incompletos: needs.length - conUrgencia,
      sinRegistros: needs.length === 0,
    },
    {
      indicador: "Desafíos vinculados a una necesidad",
      porcentaje: pctONull(desafiosConNeed, challenges.length),
      incompletos: challenges.length - desafiosConNeed,
      sinRegistros: challenges.length === 0,
    },
    {
      indicador: "Capacidades con taxonomía",
      porcentaje: pctONull(capsConTax, caps.length),
      incompletos: caps.length - capsConTax,
      sinRegistros: caps.length === 0,
    },
  ];

  const alertasCalidad = calidad
    .filter(
      (c) =>
        !c.sinRegistros &&
        c.porcentaje != null &&
        c.incompletos > 0 &&
        c.porcentaje < 80,
    )
    .map((c) => ({
      tipo: "calidad" as const,
      mensaje: `${c.indicador}: ${c.porcentaje} % completo (${c.incompletos} registros por mejorar)`,
    }));

  const alertasSerie = detectarAnomalias(serie.map((s) => ({ periodo: s.periodo, valor: s.necesidades })));

  // Heatmap comuna × sector
  const heatMap = new Map<
    string,
    { comuna: string; sector: string; necesidades: number; desafios: number; capacidades: number }
  >();
  for (const n of needs) {
    const sector = etiquetaSector(n.sector_code);
    const key = `${n.comuna}||${sector}`;
    const cur = heatMap.get(key) ?? {
      comuna: n.comuna,
      sector,
      necesidades: 0,
      desafios: 0,
      capacidades: 0,
    };
    cur.necesidades += 1;
    heatMap.set(key, cur);
  }
  for (const c of challenges) {
    const sector = etiquetaSector(c.sector_code);
    const key = `${c.comuna}||${sector}`;
    const cur = heatMap.get(key) ?? {
      comuna: c.comuna,
      sector,
      necesidades: 0,
      desafios: 0,
      capacidades: 0,
    };
    cur.desafios += 1;
    heatMap.set(key, cur);
  }
  // Capacidades se cuentan globalmente (sin comuna): se reparte como oferta regional
  const oferta = caps.length;
  const calor = [...heatMap.values()].map((h) => {
    const abiertas = h.necesidades; // proxy
    const brecha = indiceBrecha(abiertas, Math.max(1, Math.round(oferta / Math.max(1, heatMap.size))), p50(diasNeedDesafio));
    return { ...h, capacidades: Math.round(oferta / Math.max(1, heatMap.size)), brecha };
  });

  const rankingBrecha = [...calor]
    .sort((a, b) => b.brecha - a.brecha)
    .slice(0, 15)
    .map((c) => ({ comuna: c.comuna, sector: c.sector, indice: c.brecha }));

  const mitad = Math.floor(serie.length / 2);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const needsActual = sum(serie.slice(mitad).map((s) => s.necesidades));
  const needsPrev = sum(serie.slice(0, mitad).map((s) => s.necesidades));
  const desActual = sum(serie.slice(mitad).map((s) => s.desafios));
  const desPrev = sum(serie.slice(0, mitad).map((s) => s.desafios));

  const kpis = [
    {
      id: "necesidades",
      nombre: "Necesidades registradas",
      valor: needs.length,
      variacionPct: variacionPorcentual(needsActual, needsPrev),
      unidad: "necesidades",
    },
    {
      id: "desafios",
      nombre: "Desafíos creados",
      valor: challenges.length,
      variacionPct: variacionPorcentual(desActual, desPrev),
      unidad: "desafíos",
    },
    {
      id: "conversion",
      nombre: "Conversión a desafío",
      valor: needs.length === 0 ? 0 : Math.round((convertidas / needs.length) * 1000) / 10,
      variacionPct: null,
      unidad: "%",
    },
    {
      id: "proyectos",
      nombre: "Proyectos",
      valor: projects.length,
      variacionPct: null,
      unidad: "proyectos",
    },
    {
      id: "calidad_comuna",
      nombre: "Completitud de comuna",
      valor: calidad[0]!.porcentaje ?? 0,
      variacionPct: null,
      unidad: "%",
    },
  ];

  const priorizacion = challenges
    .map((c) => {
      const antiguedad = Math.max(
        0,
        (Date.now() - new Date(c.created_at).getTime()) / 86400000,
      );
      const p = priorizarDesafio({
        urgencia: (c.urgency as Urgencia) ?? null,
        antiguedadDias: antiguedad,
        beneficiarios: c.beneficiaries,
        afinidadMatching: null,
      });
      const titulo = (c.title ?? "").trim() || "Desafío sin título";
      return {
        desafioId: c.id,
        titulo,
        comuna: c.comuna,
        estado: etiquetaEstadoDesafio(c.status),
        estadoCodigo: c.status,
        puntaje: p.puntaje,
        factores: p.factores,
      };
    })
    .sort((a, b) => b.puntaje - a.puntaje)
    .slice(0, 20);

  return {
    kind: "analitica_territorio" as const,
    aviso:
      "Cifras agregadas del territorio para la toma de decisiones. No se muestran nombres de empresas.",
    ventana: {
      tipo: "meses" as const,
      desde: str(ventanaMeta?.desde) ?? serie[0]?.periodo ?? "",
      hasta: str(ventanaMeta?.hasta) ?? serie[serie.length - 1]?.periodo ?? "",
      meses: num(ventanaMeta?.meses) ?? mesesDeVentana("12m"),
      zona: "America/Santiago",
    },
    kpis,
    serie,
    embudo,
    tiempos,
    cuellosDeBotella,
    calor,
    rankingBrecha,
    calidad,
    alertas: [
      ...alertasCalidad,
      ...alertasSerie.map((a) => ({ tipo: a.tipo, mensaje: a.mensaje })),
    ],
    priorizacion,
  };
}

async function cargarRawTerritorio(
  tx: Tx,
  meses: number,
): Promise<{ ok: boolean; ventana?: Fila; raw: RawBundle }> {
  const rows = filasDe(await tx.query(`SELECT vt_analitica_territorio($1) AS payload`, [meses]));
  const payload = rows[0]?.payload;
  return parseRaw(payload);
}

export async function analiticaTerritorio(
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosAnalitica = {},
  opts: { plataforma?: boolean } = {},
) {
  const meses = mesesDeVentana(filtros.ventana ?? "12m");
  if (opts.plataforma) {
    const parsed = await cargarRawTerritorio(tx, meses);
    if (!parsed.ok) {
      return { kind: "analitica_territorio", aviso: "Sin datos de plataforma.", kpis: [], serie: [], embudo: [], tiempos: [], cuellosDeBotella: [], calor: [], rankingBrecha: [], calidad: [], alertas: [], priorizacion: [], ventana: { tipo: "meses", desde: "", hasta: "", meses, zona: "America/Santiago" } };
    }
    return armaTablero(filtraBundle(parsed.raw, filtros), parsed.ventana);
  }
  if (!(await esGobiernoRegional(tx, ctx))) {
    throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, MENSAJE_NO_OBSERVA);
  }
  return conLecturaDeLaRegion(tx, ctx, async (t) => {
    const parsed = await cargarRawTerritorio(t, meses);
    if (!parsed.ok) {
      return { kind: "analitica_territorio", aviso: "Sin relación de observación vigente.", kpis: [], serie: [], embudo: [], tiempos: [], cuellosDeBotella: [], calor: [], rankingBrecha: [], calidad: [], alertas: [], priorizacion: [], ventana: { tipo: "meses", desde: "", hasta: "", meses, zona: "America/Santiago" } };
    }
    return armaTablero(filtraBundle(parsed.raw, filtros), parsed.ventana);
  });
}

export async function analiticaEmbudo(tx: Tx, ctx: RequestContext, filtros: FiltrosAnalitica, opts?: { plataforma?: boolean }) {
  const t = await analiticaTerritorio(tx, ctx, filtros, opts);
  return { kind: "embudo" as const, embudo: t.embudo, ventana: t.ventana };
}

export async function analiticaTiempos(tx: Tx, ctx: RequestContext, filtros: FiltrosAnalitica, opts?: { plataforma?: boolean }) {
  const t = await analiticaTerritorio(tx, ctx, filtros, opts);
  return { kind: "tiempos" as const, tiempos: t.tiempos, cuellosDeBotella: t.cuellosDeBotella, ventana: t.ventana };
}

export async function analiticaCalidad(tx: Tx, ctx: RequestContext, filtros: FiltrosAnalitica, opts?: { plataforma?: boolean }) {
  const t = await analiticaTerritorio(tx, ctx, filtros, opts);
  return { kind: "calidad" as const, calidad: t.calidad, alertas: t.alertas, ventana: t.ventana };
}

/** Analítica de la organización activa (universidad o empresa). */
export async function analiticaRol(tx: Tx, ctx: RequestContext, filtros: FiltrosAnalitica = {}) {
  const meses = mesesDeVentana(filtros.ventana ?? "12m");
  return withTenantContext(tx, ctx, async (t) => {
    const desde = filasDe(
      await t.query(
        `SELECT (date_trunc('month', now() AT TIME ZONE 'America/Santiago')
                 - make_interval(months => $1 - 1))::timestamptz AS desde`,
        [meses],
      ),
    )[0]?.desde;

    const needs = filasDe(
      await t.query(
        `SELECT n.id, n.status, n.commune_cut, n.sector_code, n.urgency, n.created_at,
                n.estimated_beneficiaries AS beneficiaries,
                cm.region_codigo, COALESCE(cm.nombre, 'Sin ubicar') AS comuna
           FROM need n
           LEFT JOIN comuna cm ON cm.cut = n.commune_cut
          WHERE n.organization_id = vt_current_org()
            AND n.created_at >= $1::timestamptz`,
        [desde],
      ),
    ) as unknown as RawNeed[];

    const challenges = filasDe(
      await t.query(
        `SELECT c.id, c.title, c.status, c.need_id, c.created_at,
                n.commune_cut, n.sector_code, n.urgency, n.estimated_beneficiaries AS beneficiaries,
                cm.region_codigo, COALESCE(cm.nombre, 'Sin ubicar') AS comuna,
                CASE WHEN n.id IS NULL THEN NULL
                     ELSE EXTRACT(EPOCH FROM (c.created_at - n.created_at)) / 86400.0 END AS dias_need_a_desafio
           FROM challenge c
           LEFT JOIN need n ON n.id = c.need_id AND n.organization_id = c.organization_id
           LEFT JOIN comuna cm ON cm.cut = n.commune_cut
          WHERE c.organization_id = vt_current_org()
            AND c.created_at >= $1::timestamptz`,
        [desde],
      ),
    ) as unknown as RawChallenge[];

    const invitesRecibidas = filasDe(
      await t.query(
        `SELECT i.id, i.status, i.sent_at, i.responded_at,
                CASE WHEN i.responded_at IS NOT NULL
                     THEN EXTRACT(EPOCH FROM (i.responded_at - i.sent_at)) / 86400.0 END AS dias_respuesta
           FROM collaboration_invitation i
          WHERE i.sent_at >= $1::timestamptz
            AND (
              i.organization_id = vt_current_org()
              OR EXISTS (
                SELECT 1 FROM match_candidate mc
                JOIN capability cap ON cap.id = mc.capability_id
                WHERE mc.id = i.candidate_id AND cap.organization_id = vt_current_org()
              )
            )`,
        [desde],
      ),
    ) as unknown as RawInvite[];

    const projects = filasDe(
      await t.query(
        `SELECT p.id, p.status, p.started_on, p.closed_at, p.created_at,
                CASE WHEN p.closed_at IS NOT NULL AND p.started_on IS NOT NULL
                     THEN EXTRACT(EPOCH FROM (p.closed_at - p.started_on::timestamptz)) / 86400.0 END AS dias_ciclo
           FROM project p
          WHERE p.organization_id = vt_current_org()
            AND p.created_at >= $1::timestamptz`,
        [desde],
      ),
    ) as unknown as RawProject[];

    const agreements = filasDe(
      await t.query(
        `SELECT a.id, a.status, a.created_at
           FROM agreement a
          WHERE a.organization_id = vt_current_org()
            AND a.created_at >= $1::timestamptz`,
        [desde],
      ),
    ) as unknown as RawAgreement[];

    const caps = filasDe(
      await t.query(
        `SELECT c.id, c.taxonomy_id, c.organization_id
           FROM capability c
          WHERE c.organization_id = vt_current_org()`,
      ),
    ) as unknown as RawCap[];

    const bundle = filtraBundle(
      { needs, challenges, invites: invitesRecibidas, projects, agreements, caps },
      filtros,
    );
    const base = armaTablero(bundle, { meses, desde: "", hasta: "", zona: "America/Santiago" });

    const practicas = await analiticaPracticasDeOrg(t, desde);

    const kind = ctx.organizationKind;
    return {
      ...base,
      kind: "analitica_rol" as const,
      rol: kind,
      aviso:
        kind === "universidad"
          ? "Tablero de tu universidad: capacidades, invitaciones, proyectos y prácticas."
          : kind === "empresa"
            ? "Tablero de tu empresa: estado de necesidades, tiempos de respuesta y convenios."
            : "Tablero de tu organización.",
      practicas,
      capacidadesVsDemanda: {
        capacidades: caps.length,
        necesidadesCompatibles: needs.length,
        invitacionesRecibidas: invitesRecibidas.length,
        invitacionesAceptadas: invitesRecibidas.filter((i) => i.status === "aceptada").length,
        tiempoRespuestaP50: p50(
          invitesRecibidas.map((i) => num(i.dias_respuesta)).filter((x): x is number => x != null),
        ),
      },
    };
  });
}

const ETIQUETA_ESTADO_PRACTICA: Record<string, string> = {
  borrador: "Borrador",
  publicada: "Publicada",
  cerrada: "Cerrada",
  postulada: "Postulada",
  seleccionada: "Seleccionada",
  descartada: "Descartada",
  retirada: "Retirada",
  en_curso: "En curso",
  completada: "Completada",
  interrumpida: "Interrumpida",
};

/** Embudo y notas/horas de prácticas de la organización activa. */
export async function analiticaPracticasDeOrg(tx: Tx, desde: unknown) {
  const vacio = {
    embudo: [
      { etapa: "Ofertas", valor: 0 },
      { etapa: "Postulaciones", valor: 0 },
      { etapa: "Asignaciones", valor: 0 },
      { etapa: "Cerradas", valor: 0 },
    ],
    tasaTermino: null as number | null,
    notas: { p50: null as number | null, p90: null as number | null, histograma: [] as ReturnType<typeof histograma>, n: 0 },
    horas: { p50: null as number | null, p90: null as number | null, histograma: [] as ReturnType<typeof histograma>, n: 0 },
  };
  try {
    const ofertas = Number(
      filasDe(
        await tx.query(
          `SELECT count(*)::int AS n
             FROM internship_opportunity o
            WHERE o.organization_id = vt_current_org()
              AND o.created_at >= $1::timestamptz`,
          [desde],
        ),
      )[0]?.n,
    ) || 0;

    const postulaciones = Number(
      filasDe(
        await tx.query(
          `SELECT count(*)::int AS n
             FROM internship_application a
             JOIN internship_opportunity o ON o.id = a.opportunity_id
            WHERE (o.organization_id = vt_current_org()
                   OR a.applicant_organization_id = vt_current_org())
              AND a.created_at >= $1::timestamptz`,
          [desde],
        ),
      )[0]?.n,
    ) || 0;

    const asignaciones = Number(
      filasDe(
        await tx.query(
          `SELECT count(*)::int AS n
             FROM internship_assignment asg
             JOIN internship_application a ON a.id = asg.application_id
             JOIN internship_opportunity o ON o.id = a.opportunity_id
            WHERE (o.organization_id = vt_current_org()
                   OR a.applicant_organization_id = vt_current_org())
              AND asg.created_at >= $1::timestamptz`,
          [desde],
        ),
      )[0]?.n,
    ) || 0;

    const cerradas = Number(
      filasDe(
        await tx.query(
          `SELECT count(*)::int AS n
             FROM internship_assignment asg
             JOIN internship_application a ON a.id = asg.application_id
             JOIN internship_opportunity o ON o.id = a.opportunity_id
            WHERE (o.organization_id = vt_current_org()
                   OR a.applicant_organization_id = vt_current_org())
              AND asg.status IN ('completada', 'interrumpida')
              AND asg.created_at >= $1::timestamptz`,
          [desde],
        ),
      )[0]?.n,
    ) || 0;

    const completadas = Number(
      filasDe(
        await tx.query(
          `SELECT count(*)::int AS n
             FROM internship_assignment asg
             JOIN internship_application a ON a.id = asg.application_id
             JOIN internship_opportunity o ON o.id = a.opportunity_id
            WHERE (o.organization_id = vt_current_org()
                   OR a.applicant_organization_id = vt_current_org())
              AND asg.status = 'completada'
              AND asg.created_at >= $1::timestamptz`,
          [desde],
        ),
      )[0]?.n,
    ) || 0;

    const notas = filasDe(
      await tx.query(
        `SELECT r.final_grade::float AS nota
           FROM internship_report r
           JOIN internship_assignment asg ON asg.id = r.assignment_id
           JOIN internship_application a ON a.id = asg.application_id
           JOIN internship_opportunity o ON o.id = a.opportunity_id
          WHERE (o.organization_id = vt_current_org()
                 OR a.applicant_organization_id = vt_current_org()
                 OR r.author_organization_id = vt_current_org())
            AND r.final_grade IS NOT NULL
            AND r.created_at >= $1::timestamptz`,
        [desde],
      ),
    )
      .map((r) => num(r.nota))
      .filter((x): x is number => x != null);

    const horas = filasDe(
      await tx.query(
        `SELECT r.attended_hours::float AS horas
           FROM internship_report r
           JOIN internship_assignment asg ON asg.id = r.assignment_id
           JOIN internship_application a ON a.id = asg.application_id
           JOIN internship_opportunity o ON o.id = a.opportunity_id
          WHERE (o.organization_id = vt_current_org()
                 OR a.applicant_organization_id = vt_current_org()
                 OR r.author_organization_id = vt_current_org())
            AND r.attended_hours IS NOT NULL
            AND r.created_at >= $1::timestamptz`,
        [desde],
      ),
    )
      .map((r) => num(r.horas))
      .filter((x): x is number => x != null);

    return {
      embudo: [
        { etapa: "Ofertas", valor: ofertas },
        { etapa: "Postulaciones", valor: postulaciones },
        { etapa: "Asignaciones", valor: asignaciones },
        { etapa: "Cerradas", valor: cerradas },
      ],
      tasaTermino:
        asignaciones === 0 ? null : Math.round((completadas / asignaciones) * 1000) / 10,
      notas: {
        p50: p50(notas),
        p90: p90(notas),
        histograma: histogramaNotas(notas),
        n: notas.length,
      },
      horas: {
        p50: p50(horas),
        p90: p90(horas),
        histograma: histograma(horas, 6),
        n: horas.length,
      },
      detalleEstados: filasDe(
        await tx.query(
          `SELECT a.status, count(*)::int AS n
             FROM internship_application a
             JOIN internship_opportunity o ON o.id = a.opportunity_id
            WHERE (o.organization_id = vt_current_org()
                   OR a.applicant_organization_id = vt_current_org())
              AND a.created_at >= $1::timestamptz
            GROUP BY a.status`,
          [desde],
        ),
      ).map((r) => ({
        etapa: ETIQUETA_ESTADO_PRACTICA[String(r.status)] ?? String(r.status),
        valor: Number(r.n) || 0,
      })),
    };
  } catch {
    return vacio;
  }
}

/** Solo prácticas: endpoint /analytics/practicas y tablero de /internships. */
export async function analiticaPracticas(tx: Tx, ctx: RequestContext, filtros: FiltrosAnalitica = {}) {
  const meses = mesesDeVentana(filtros.ventana ?? "12m");
  return withTenantContext(tx, ctx, async (t) => {
    const desde = filasDe(
      await t.query(
        `SELECT (date_trunc('month', now() AT TIME ZONE 'America/Santiago')
                 - make_interval(months => $1 - 1))::timestamptz AS desde`,
        [meses],
      ),
    )[0]?.desde;
    const practicas = await analiticaPracticasDeOrg(t, desde);
    return {
      kind: "analitica_practicas" as const,
      aviso: "Embudo de prácticas y tesis de tu organización: ofertas, postulaciones, asignaciones y cierres.",
      ventana: {
        tipo: "meses" as const,
        desde: "",
        hasta: "",
        meses,
        zona: "America/Santiago",
      },
      ...practicas,
    };
  });
}
