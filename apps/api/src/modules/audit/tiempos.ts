/**
 * Tiempo de ciclo y tiempo en estado — VT-BPM-008.
 *
 * «Debe poder medirse el tiempo de ciclo y el tiempo en estado». La declaración
 * de trazabilidad lo tenía medido y era una carencia rara: **el dato ya estaba**
 * —cada transición deja su evento con fecha— y lo que faltaba era quien lo
 * calculara. «Es agregación de lo que ya existe, no modelo nuevo».
 *
 * ──────────────────────────────────── POR QUÉ SE PUEDE CALCULAR DESDE HOY Y NO ANTES
 *
 * Hasta el 06-09-2026 los eventos de transición decían a dónde iban y no de
 * dónde venían: el estado anterior se DEDUCÍA del evento previo. Con eso, el
 * tiempo en estado sólo se podía reconstruir recorriendo el historial entero en
 * orden y confiando en que no faltara ninguno.
 *
 * Al cerrar VT-BPM-002 cada transición pasó a escribir `{from, to}`, y con eso
 * el cálculo deja de ser una reconstrucción: cada evento dice por sí solo qué
 * tramo cierra. Es la diferencia entre medir y suponer.
 *
 * ──────────────────────────────────────────────────── QUÉ SE MIDE, EXACTAMENTE
 *
 * · **Tiempo de ciclo**: desde el primer evento con transición hasta el último.
 *   No desde `created_at`: un desafío puede estar semanas en borrador antes de
 *   que nadie lo mueva, y contar esa espera como «ciclo» convierte la métrica en
 *   una medida de la procrastinación ajena.
 *
 * · **Tiempo en estado**: cuánto duró cada tramo entre dos transiciones. El
 *   estado ACTUAL cuenta hasta ahora y va marcado como abierto, porque un tramo
 *   sin cerrar no es lo mismo que uno cerrado y presentarlos juntos sin decirlo
 *   haría que el estado actual pareciera siempre el más corto.
 *
 * ──────────────────────────────────────────────────────── LO QUE NO SE MIDE
 *
 * Nada de esto entra en un promedio ni en un percentil. Medir dos desafíos y
 * publicar una media es la forma más rápida de que alguien tome una decisión con
 * un número que no significa nada; el umbral de small-N está anotado como
 * decisión pendiente del dueño desde el 05-09 y esto se queda del lado seguro:
 * cifras por objeto, sin agregar.
 */

export interface TramoEnEstado {
  estado: string;
  desde: string;
  /** `null` mientras el objeto siga en ese estado. */
  hasta: string | null;
  horas: number;
  /** Verdadero para el tramo que sigue corriendo. */
  abierto: boolean;
}

export interface Tiempos {
  /** Horas entre la primera y la última transición; `null` si no hubo ninguna. */
  cicloHoras: number | null;
  tramos: TramoEnEstado[];
}

interface EventoConTransicion {
  occurred_at: unknown;
  detail?: Record<string, unknown> | null;
}

const MS_POR_HORA = 60 * 60 * 1000;

const enHoras = (desde: Date, hasta: Date): number =>
  // Dos decimales: más precisión sugiere una exactitud que el reloj de una
  // aplicación web no tiene, y menos convierte en cero todo lo que dure minutos.
  Math.round(((hasta.getTime() - desde.getTime()) / MS_POR_HORA) * 100) / 100;

const fecha = (valor: unknown): Date | null => {
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor;
  if (valor === null || valor === undefined) return null;
  const d = new Date(String(valor));
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Calcula sobre los eventos YA ordenados por fecha que devuelve
 * `needService.listarAuditoria`, que es quien sirve de verdad esta ruta. Decia
 * `listarEventos`, que no la llamaba nadie y se borro el 12-09-2026.
 *
 * ESA CONSULTA NO PUEDE LLEVAR TOPE, y conviene que quede escrito aqui porque no
 * se ve desde alla: lo de abajo mide TRAMOS entre transiciones consecutivas. Si
 * la lista viniera recortada, los tramos se calcularian entre eventos que no son
 * consecutivos y saldrian numeros MAL QUE PARECEN BIEN, que es peor que una
 * lista larga. Medido el 12-09-2026: el sujeto con mas historial acumula 362
 * eventos, asi que el tamano todavia no aprieta.
 *
 * El dia que apriete, la salida NO es poner `LIMIT` aqui: es separar los dos
 * usos —la bitacora que se ENSENA, que si puede paginarse, y la secuencia que se
 * MIDE, que no— y eso es una decision del dueno, no una optimizacion.
 *
 * Sólo mira los que traen `from` y `to` en su detalle: un evento de creación o
 * una clasificación no son transiciones de estado, y contarlas partiría los
 * tramos en trozos que no corresponden a ningún cambio.
 */
export const tiemposDe = (eventos: EventoConTransicion[], ahora: Date = new Date()): Tiempos => {
  const transiciones = eventos
    .map((e) => ({
      cuando: fecha(e.occurred_at),
      desde: e.detail?.from === undefined ? null : String(e.detail.from),
      hacia: e.detail?.to === undefined ? null : String(e.detail.to),
    }))
    .filter((t) => t.cuando !== null && t.desde !== null && t.hacia !== null) as {
    cuando: Date;
    desde: string;
    hacia: string;
  }[];

  if (transiciones.length === 0) return { cicloHoras: null, tramos: [] };

  const tramos: TramoEnEstado[] = [];

  // El primer tramo es el estado del que sale la primera transición. Cuándo
  // empezó no consta —el objeto pudo nacer en él—, así que no se inventa una
  // duración: se dice el estado y se deja el tramo fuera del reloj.
  for (let i = 0; i < transiciones.length; i++) {
    const actual = transiciones[i]!;
    const siguiente = transiciones[i + 1];
    const cierra = siguiente ? siguiente.cuando : ahora;

    tramos.push({
      estado: actual.hacia,
      desde: actual.cuando.toISOString(),
      hasta: siguiente ? siguiente.cuando.toISOString() : null,
      horas: enHoras(actual.cuando, cierra),
      abierto: !siguiente,
    });
  }

  const primera = transiciones[0]!.cuando;
  const ultima = transiciones[transiciones.length - 1]!.cuando;

  return {
    cicloHoras: enHoras(primera, ultima),
    tramos,
  };
};
