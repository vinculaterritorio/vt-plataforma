/**
 * Cálculos de ciencia de datos aplicados a los tableros internos.
 *
 * Vistas internas (GORE, Secretaría, admin, org propia): sin blankear por k=5.
 * k=5 queda reservado a vistas públicas o comparativas de terceros (`small-n.ts`).
 */

/** Percentil lineal (p en [0,100]). Vacío → null. */
export function percentil(valores: readonly number[], p: number): number | null {
  if (valores.length === 0) return null;
  if (!Number.isFinite(p) || p < 0 || p > 100) return null;
  const ordenados = [...valores].filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (ordenados.length === 0) return null;
  if (ordenados.length === 1) return ordenados[0]!;
  const pos = (p / 100) * (ordenados.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return ordenados[lo]!;
  const w = pos - lo;
  return ordenados[lo]! * (1 - w) + ordenados[hi]! * w;
}

export function p50(valores: readonly number[]): number | null {
  return percentil(valores, 50);
}
export function p75(valores: readonly number[]): number | null {
  return percentil(valores, 75);
}
export function p90(valores: readonly number[]): number | null {
  return percentil(valores, 90);
}

export interface BinHistograma {
  desde: number;
  hasta: number;
  etiqueta: string;
  cantidad: number;
}

function fmtNum(n: number, decimales: number): string {
  const f = new Intl.NumberFormat("es-CL", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  });
  return f.format(n);
}

/**
 * Histograma equiespaciado con bordes enteros (tiempos en días).
 * Evita etiquetas colapsadas del tipo «2–4, 4–5, 5–7».
 */
export function histograma(valores: readonly number[], bins = 8): BinHistograma[] {
  const limpios = valores.filter((v) => Number.isFinite(v));
  const nBins = Math.max(1, Math.min(24, Math.floor(bins)));
  if (limpios.length === 0) {
    return Array.from({ length: nBins }, (_, i) => ({
      desde: i,
      hasta: i + 1,
      etiqueta: `${i}–${i + 1}`,
      cantidad: 0,
    }));
  }
  const minRaw = Math.min(...limpios);
  const maxRaw = Math.max(...limpios);
  const min = Math.floor(minRaw);
  const max = Math.ceil(maxRaw);
  const span = Math.max(1, max - min);
  const ancho = Math.max(1, Math.ceil(span / nBins));
  const binsReales = Math.max(1, Math.ceil(span / ancho));
  const out: BinHistograma[] = [];
  for (let i = 0; i < binsReales; i += 1) {
    const desde = min + i * ancho;
    const hasta = min + (i + 1) * ancho;
    out.push({
      desde,
      hasta,
      etiqueta: `${desde}–${hasta}`,
      cantidad: 0,
    });
  }
  for (const v of limpios) {
    let idx = Math.floor((v - min) / ancho);
    if (idx >= out.length) idx = out.length - 1;
    if (idx < 0) idx = 0;
    out[idx]!.cantidad += 1;
  }
  return out;
}

/**
 * Tramos fijos de notas chilenas (1,0–7,0). Evita bins redondeados a «6–6».
 */
export function histogramaNotas(valores: readonly number[]): BinHistograma[] {
  const tramos: [number, number, string][] = [
    [1.0, 3.9, "1,0–3,9"],
    [4.0, 4.9, "4,0–4,9"],
    [5.0, 5.9, "5,0–5,9"],
    [6.0, 7.0, "6,0–7,0"],
  ];
  const out: BinHistograma[] = tramos.map(([desde, hasta, etiqueta]) => ({
    desde,
    hasta,
    etiqueta,
    cantidad: 0,
  }));
  for (const v of valores) {
    if (!Number.isFinite(v)) continue;
    let elegido = out.length - 1;
    for (let i = 0; i < out.length; i += 1) {
      const b = out[i]!;
      if (v >= b.desde && v <= b.hasta) {
        elegido = i;
        break;
      }
      if (v < b.desde) {
        elegido = i === 0 ? 0 : i - 1;
        break;
      }
    }
    if (v < 1) elegido = 0;
    if (v > 7) elegido = out.length - 1;
    out[elegido]!.cantidad += 1;
  }
  return out;
}

/** Etiqueta de histograma con 1 decimal (fallback genérico). */
export function etiquetaBinDecimal(desde: number, hasta: number): string {
  return `${fmtNum(desde, 1)}–${fmtNum(hasta, 1)}`;
}

/**
 * Índice de brecha territorial (0–100, más alto = más tensión).
 * Factores visibles: demanda abierta, oferta local y mediana de espera.
 */
export function indiceBrecha(
  necesidadesAbiertas: number,
  capacidadesLocales: number,
  medianaEsperaDias: number | null,
): number {
  const demanda = Math.max(0, necesidadesAbiertas);
  const oferta = Math.max(0, capacidadesLocales);
  const ratio = demanda === 0 && oferta === 0 ? 0 : demanda / Math.max(1, oferta);
  const espera = medianaEsperaDias == null || !Number.isFinite(medianaEsperaDias) ? 0 : Math.max(0, medianaEsperaDias);
  // ratio 0→0, 1→40, 2+→70; espera 0→0, 30d→20, 90d+→30
  const parteRatio = Math.min(70, ratio * 35);
  const parteEspera = Math.min(30, (espera / 90) * 30);
  return Math.round(Math.min(100, parteRatio + parteEspera) * 10) / 10;
}

export type Urgencia = "baja" | "media" | "alta" | null | undefined;

export interface FactoresPriorizacion {
  urgencia: Urgencia;
  antiguedadDias: number;
  beneficiarios: number | null;
  afinidadMatching: number | null; // 0..1
}

export interface PriorizacionExplicable {
  puntaje: number; // 0..100
  factores: { nombre: string; aporte: number; detalle: string }[];
}

/** Priorización explicable de desafíos (transparencia de factores). */
export function priorizarDesafio(f: FactoresPriorizacion): PriorizacionExplicable {
  const factores: PriorizacionExplicable["factores"] = [];
  const urgenciaPts =
    f.urgencia === "alta" ? 35 : f.urgencia === "media" ? 20 : f.urgencia === "baja" ? 8 : 12;
  factores.push({
    nombre: "Urgencia",
    aporte: urgenciaPts,
    detalle:
      f.urgencia == null
        ? "Sin urgencia declarada (aporte neutro)"
        : `Urgencia ${f.urgencia}`,
  });

  const ant = Math.max(0, f.antiguedadDias);
  const antPts = Math.min(30, (ant / 90) * 30);
  factores.push({
    nombre: "Antigüedad",
    aporte: Math.round(antPts * 10) / 10,
    detalle: `${Math.round(ant)} días desde el registro`,
  });

  const ben = f.beneficiarios == null || !Number.isFinite(f.beneficiarios) ? 0 : Math.max(0, f.beneficiarios);
  const benPts = Math.min(20, Math.log10(ben + 1) * 8);
  factores.push({
    nombre: "Beneficiarios estimados",
    aporte: Math.round(benPts * 10) / 10,
    detalle: ben === 0 ? "Sin estimación" : `${ben} personas estimadas`,
  });

  const af =
    f.afinidadMatching == null || !Number.isFinite(f.afinidadMatching)
      ? 0
      : Math.min(1, Math.max(0, f.afinidadMatching));
  const afPts = af * 15;
  factores.push({
    nombre: "Afinidad de matching",
    aporte: Math.round(afPts * 10) / 10,
    detalle: f.afinidadMatching == null ? "Sin puntuación de matching" : `${Math.round(af * 100)} %`,
  });

  const puntaje = Math.round(Math.min(100, factores.reduce((a, x) => a + x.aporte, 0)) * 10) / 10;
  return { puntaje, factores };
}

export interface PuntoSerie {
  periodo: string;
  valor: number;
}

export interface AlertaSerie {
  tipo: "pico" | "caida" | "calidad";
  periodo: string;
  mensaje: string;
  valor: number;
  referencia: number;
}

/** Anomalías básicas: fuera de media ± 2σ (mínimo 4 puntos). */
export function detectarAnomalias(serie: readonly PuntoSerie[]): AlertaSerie[] {
  const vals = serie.map((s) => s.valor).filter((v) => Number.isFinite(v));
  if (vals.length < 4) return [];
  const media = vals.reduce((a, b) => a + b, 0) / vals.length;
  const var_ = vals.reduce((a, b) => a + (b - media) ** 2, 0) / vals.length;
  const sigma = Math.sqrt(var_);
  if (sigma < 1e-9) return [];
  const alertas: AlertaSerie[] = [];
  for (const p of serie) {
    if (!Number.isFinite(p.valor)) continue;
    const z = (p.valor - media) / sigma;
    if (z >= 2) {
      alertas.push({
        tipo: "pico",
        periodo: p.periodo,
        mensaje: `Subida inusual en ${p.periodo} respecto al ritmo reciente`,
        valor: p.valor,
        referencia: Math.round(media * 10) / 10,
      });
    } else if (z <= -2) {
      alertas.push({
        tipo: "caida",
        periodo: p.periodo,
        mensaje: `Caída inusual en ${p.periodo} respecto al ritmo reciente`,
        valor: p.valor,
        referencia: Math.round(media * 10) / 10,
      });
    }
  }
  return alertas;
}

/** Variación porcentual respecto al período anterior. null si no hay base. */
export function variacionPorcentual(actual: number, anterior: number): number | null {
  if (!Number.isFinite(actual) || !Number.isFinite(anterior)) return null;
  if (anterior === 0) return actual === 0 ? 0 : null;
  return Math.round(((actual - anterior) / Math.abs(anterior)) * 1000) / 10;
}

export function mesesDeVentana(ventana: "3m" | "6m" | "12m" | "todo"): number {
  switch (ventana) {
    case "3m":
      return 3;
    case "6m":
      return 6;
    case "12m":
      return 12;
    case "todo":
      return 120;
    default:
      return 12;
  }
}
