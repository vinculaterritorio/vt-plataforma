import { apiClient } from "./api";

/** Una disposición de M-08 con su parte sobre las emitidas (P-03, #264). */
export interface DesgloseDisposicion {
  disposicion: "applied" | "applied_edited" | "discarded";
  numerador: number;
  /** Porcentaje sobre las emitidas; `null` si no se emitió ninguna. */
  valor: number | null;
}

export interface Indicator {
  id: string;
  numerador: number;
  denominador: number | null;
  denominadorExplicito?: string;
  /**
   * El valor tal como lo define el diccionario cuando no es el numerador: el
   * porcentaje de M-07 y M-08, los días de M-06 y M-12. `null` = SIN VALOR
   * (nada creado, nada emitido, nada admitido), que no es 0 % ni 0 días.
   * Ausente en API anteriores a #264.
   */
  valor?: number | null;
  desglose?: DesgloseDisposicion[];
  ventana: { tipo: string; desde: string; hasta: string };
  frescura: { corte: string; modo: string };
  propuesta: boolean;
  exclusiones: string;
  fuente: string;
  ambito: { organizationId: string };
  grano: string;
  nCelda: number;
  estado: string;
  predicado: string;
}

export interface IndicatorSnapshot {
  kind: string;
  propuesta: boolean;
  aviso: string;
  ventana: { tipo: string; desde: string; hasta: string };
  indicators: Indicator[];
  /** El k con el que el API agrupó `porTerritorio` (P-16). Ausente antes de #315. */
  umbralSmallN?: number;
  /**
   * Necesidades del mes por territorio (desglose de M-03). `total: null` = el
   * grupo de territorios bajo k no alcanza k ni agrupado: el API no publica
   * cuántas. Opcional porque un API anterior puede no mandarlo.
   */
  porTerritorio?: TerritorioDelSnapshot[];
}

export interface TerritorioDelSnapshot {
  territorio: string;
  /**
   * CUT de la comuna cuando la celda es una comuna del catálogo (#296); `null`
   * si es texto sin conciliar, «Sin territorio» o el grupo. Ausente en un API
   * anterior a #296: entonces no se afirma nada sobre el código.
   */
  communeCut?: string | null;
  total: number | null;
}

export function getIndicatorSnapshot(): Promise<IndicatorSnapshot> {
  return apiClient.get<IndicatorSnapshot>("/indicators/snapshot");
}

const TITLES: Record<string, string> = {
  "M-03": "Necesidades registradas",
  "M-04": "Desafíos creados",
  "M-05": "Conversión necesidad → desafío (cohorte)",
  "M-06": "Días (mediana) hasta convertir",
  "M-07": "Uso de la asistencia de IA (% de las necesidades creadas)",
  "M-08": "Disposición de sugerencias de IA (% de las emitidas)",
  "M-12": "Días (mediana) de espera de revisión de admisibilidad",
  "PRAC-01": "Oportunidades de práctica publicadas (mes)",
  "PRAC-02": "Prácticas en curso",
  "PRAC-03": "Informes de práctica en borrador",
  "PRAC-04": "Prácticas ancladas a un desafío o proyecto",
};

export function indicatorTitle(id: string): string {
  return TITLES[id] ?? id;
}

/** Presentación del snapshot, no del catálogo de fórmulas firmables. */
export function indicatorExplanation(id: string): string {
  const textos: Record<string, string> = {
    'M-03': 'Necesidades creadas en el mes, incluidas las archivadas.',
    'M-04': 'Desafíos creados en el mes, tengan o no una necesidad vinculada.',
    'M-05': 'De las necesidades creadas este mes, cuántas tienen un desafío creado también este mes.',
    'M-06': 'Mediana del tiempo entre crear una necesidad y crear su desafío. Se consideran los desafíos creados este mes con una necesidad vinculada, aunque la necesidad sea anterior.',
    'M-07': 'Porcentaje de necesidades creadas este mes que recibieron asistencia de IA este mismo mes. Cada necesidad cuenta una vez; los intentos sin respuesta no cuentan.',
    'M-08': 'Porcentaje de sugerencias emitidas este mes con una decisión registrada: aplicada, aplicada con cambios o descartada. Cada sugerencia cuenta según su última decisión. Las emisiones anteriores al inicio del registro no se incluyen.',
    'M-12': 'Mediana de la espera desde el último envío a revisión hasta la admisión, para los desafíos admitidos este mes. Se excluyen los casos sin un envío registrado.',
    'PRAC-01': 'Oportunidades de práctica o tesis publicadas este mes, visibles para tu organización. Propuesta (M07); no está firmada en el diccionario.',
    'PRAC-02': 'Asignaciones de práctica en curso ahora. Es un stock, no una tasa del mes. Propuesta (M07).',
    'PRAC-03': 'Informes de práctica aún en borrador (pendientes de firma). Stock del propio tenant. Propuesta (M07).',
    'PRAC-04': 'Oportunidades publicadas ancladas a un desafío o a un proyecto (puente con VS-01). Propuesta (M07).',
  };
  return textos[id] ?? 'No hay una descripción de este cálculo. Consulta su definición antes de interpretar la cifra.';
}

const decimal = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });

const NOMBRE_DISPOSICION: Record<DesgloseDisposicion["disposicion"], string> = {
  applied: "aplicadas",
  applied_edited: "aplicadas con edición",
  discarded: "descartadas",
};

/**
 * El valor de una fila del snapshot, en texto. Cada «sin valor» se dice con
 * palabras: un 0 % o «0 días» afirmaría algo que no se midió.
 */
export function formatIndicatorValue(row: Indicator): string {
  if (row.id === "M-05" && row.denominador != null) {
    // Sin necesidades creadas en la ventana no hay tasa: «0 de 0» afirmaría
    // una medición (#332, inventario §5.4, S-01 M-05).
    if (row.denominador === 0) return "Sin necesidades creadas en el mes";
    return `${row.numerador} de ${row.denominador}`;
  }
  if (row.id === "M-06") {
    // `valor: null` es «sin pares»; `nCelda` cubre a un API anterior a ese campo.
    if (row.valor === null || row.nCelda === 0) return "Sin pares en el mes";
    const dias = row.valor ?? row.numerador;
    if (dias > 0 && dias < 0.05) return 'Menos de 0,1 días';
    return `${decimal.format(dias)} días`;
  }
  if (row.id === "M-07") {
    // Sin necesidades creadas no hay tasa. «0 %» diría que se crearon y nadie
    // usó la asistencia, que es otra cosa.
    if (row.valor === null || row.valor === undefined || !row.denominador) {
      return "Sin necesidades creadas en el mes";
    }
    return `${decimal.format(row.valor)} % (${row.numerador} de ${row.denominador} necesidades creadas)`;
  }
  if (row.id === "M-08") {
    if (row.valor === undefined) return String(row.numerador);
    // «registradas» y no «emitidas»: el registro de emisiones existe desde #283; una
    // organización con sugerencias anteriores no tiene valor y sí tuvo sugerencias.
    if (row.valor === null) return "Sin emisiones registradas en el mes";
    const partes = (row.desglose ?? []).map(
      (d) =>
        `${NOMBRE_DISPOSICION[d.disposicion] ?? d.disposicion} ${
          d.valor === null ? "—" : `${decimal.format(d.valor)} %`
        }`,
    );
    const total = `${decimal.format(row.valor)} % (${row.numerador} de ${row.denominador} emitidas)`;
    return partes.length > 0 ? `${total}: ${partes.join(", ")}` : total;
  }
  if (row.id === "M-12") {
    if (row.valor === null || row.valor === undefined) {
      return "Sin desafíos admitidos en el mes";
    }
    return `${decimal.format(row.valor)} días`;
  }
  return String(row.numerador);
}
