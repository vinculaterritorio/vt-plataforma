/**
 * Qué es un pendiente — VT-CORE-RF-001, VT-UX-WQ-001, VT-UX-NEXT-001, VT-UX-STATE-001.
 *
 * Los cuatro requisitos son la misma carencia contada desde cuatro sitios:
 * «bandeja de trabajo con pendientes, decisiones, plazos y atrasos»,
 * «bandeja con pendientes y próxima acción», «mostrar estado actual y siguiente
 * acción», «estados comprensibles, motivo y siguiente paso».
 *
 * Medido antes de escribir esto: la pantalla de inicio se llama «Mi trabajo» y no
 * traía **ninguna** de las cuatro cosas. Ni la palabra «pendiente», ni «plazo»,
 * ni «atraso» aparecían en ella. Y la siguiente acción existía sólo de forma
 * IMPLÍCITA —qué botones quedaban habilitados—, que es la peor forma de existir:
 * obliga a cada persona a deducir de la interfaz lo que el sistema ya sabe.
 *
 * ──────────────────────────────────────────── POR QUÉ ESTE ARCHIVO NO CONSULTA NADA
 *
 * Aquí sólo está la FORMA de un pendiente. Quién tiene pendientes lo dice cada
 * módulo sobre sus propios objetos, porque «qué falta hacer con esto» es una
 * pregunta de dominio y la respuesta cambia con las reglas de ese dominio. Un
 * servicio central que consultara cinco tablas ajenas sería una copia de las
 * reglas de cinco módulos, y se quedaría vieja el día que uno cambie.
 *
 * El ensamblado vive en el controlador, que es la capa que ya compone módulos.
 *
 * ─────────────────────────────────────── Y POR QUÉ ESTE ARCHIVO NO ESTÁ EN modules/
 *
 * Porque si estuviera, cada módulo tendría que importarlo desde el interior de
 * otro y `check-boundaries.mjs` pondría la puerta roja —con razón: ADR-001 dice
 * que los módulos se hablan por contratos publicados, no por rutas relativas—.
 *
 * Los módulos no importan de aquí ni el tipo ni una regla: devuelven objetos con
 * esta forma y TypeScript la comprueba en el controlador, que es quien sí
 * importa el tipo. Lo único que sí toman prestado es `comoDia`, un formateador
 * de fecha de tres líneas —no una regla de negocio— y copiarlo cuatro veces sería
 * peor que compartirlo.
 */
// Qué día es «hoy» en la zona del negocio. No es de ningún módulo: vive en
// `common/`, y por eso este archivo puede usarlo sin cruzar una frontera.
import { diaEnChile } from "../common/fecha";

/** De más urgente a menos. El orden es el de la lista, y por eso está escrito. */
export const URGENCIAS = ["atrasado", "por_vencer", "sin_plazo"] as const;
export type Urgencia = (typeof URGENCIAS)[number];

export interface Pendiente {
  /**
   * Qué es: 'challenge' | 'project' | 'meeting_agreement' | 'agreement' |
   * 'collaboration_invitation' (0089: una invitación recibida y sin responder).
   */
  tipo: string;
  id: string;
  titulo: string;

  /** El estado, en el vocabulario del dominio. La pantalla lo traduce. */
  estado: string;

  /**
   * VT-UX-NEXT-001 y VT-UX-STATE-001: la siguiente acción, ESCRITA.
   *
   * No es el texto de un botón: es lo que falta que ocurra, dicho para que se
   * entienda sin conocer el modelo. Se decide junto a la regla que lo hace
   * cierto —en el módulo dueño del objeto— y no en la pantalla, que es donde
   * hasta hoy estaba implícita.
   */
  siguienteAccion: string;

  /** Fecha límite, si el objeto tiene una. `null` es «no hay», no «hoy». */
  plazo: string | null;

  /**
   * Quién lo presenta, cuando el pendiente NO es de la organización del
   * contexto: un desafío que otra organización envió a la revisión de
   * admisibilidad de ésta (0081), o una invitación a colaborar que otra
   * organización le envió (0089). `null` o ausente: es de la propia.
   */
  organizacion?: string | null;

  /**
   * Sólo en una invitación recibida (0089): el desafío al que invitan. El
   * pendiente es la invitación —`id` es el suyo, y con él se responde—, pero la
   * ficha a la que lleva es la del desafío. Ausente en los demás tipos.
   */
  desafioId?: string;

  urgencia: Urgencia;
}

const MS_POR_DIA = 24 * 60 * 60 * 1000;

/**
 * Una columna `date` de PostgreSQL llega como `Date` de JavaScript puesto a
 * MEDIANOCHE LOCAL. Las dos formas fáciles de convertirla están mal:
 *
 *   · `String(fecha).slice(0, 10)` da «Wed Sep 09», que no es una fecha ISO y
 *     que `new Date` reinterpreta como el año 2001. Medido al escribir esto: un
 *     proyecto que vencía en tres días salía ATRASADO.
 *   · `toISOString().slice(0, 10)` convierte a UTC, y en UTC-3 la medianoche
 *     local del día 9 es el día 8. Un plazo entero de diferencia.
 *
 * Se leen las partes locales, que es lo que la fecha significa.
 *
 * SÓLO PARA COLUMNAS `date`. Un INSTANTE (`timestamptz`) no es un día: sus
 * partes locales son las del huso del proceso, y el día que salga dependerá de
 * dónde corra el API. Le pasó al plazo de una invitación (#343): vencía a las
 * 22:30 de Chile y, con el servidor en UTC, la bandeja decía el día siguiente.
 * Para un instante, el día lo da `diaEnChileSQL` o `diaEnChile`
 * (`common/fecha.ts`), en la zona del negocio.
 */
export const comoDia = (valor: unknown): string | null => {
  if (valor === null || valor === undefined || valor === "") return null;
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return null;
    const mes = String(valor.getMonth() + 1).padStart(2, "0");
    const dia = String(valor.getDate()).padStart(2, "0");
    return `${valor.getFullYear()}-${mes}-${dia}`;
  }
  return String(valor).slice(0, 10);
};

/**
 * Cuántos días faltan para el plazo, o `null` si no hay plazo.
 *
 * SON DOS DÍAS DE CALENDARIO, Y «HOY» ES EL DE CHILE (N-3 de #343, 13-10-2026).
 *
 * El plazo es un día: lo escribió una persona («vence el 20») o lo calculó la
 * base en la zona del negocio. «Hoy» tiene que ser un día del MISMO calendario.
 * Hasta ese día se tomaba el día UTC del reloj, y de 21:00 a medianoche de
 * Chile (de 20:00 en invierno) el día UTC ya es el siguiente: un plazo de
 * MAÑANA daba cero días, salía «atrasado» y sumaba en «N atrasados». En todos
 * los tipos de pendiente, porque la urgencia se calcula en un solo sitio —el
 * controlador de la bandeja— y con esta función. Medido: a las 21:30 del 19 de
 * octubre, `diasHastaElPlazo("2026-10-20")` daba 0.
 *
 * La zona es la del negocio (`common/fecha.ts`), no la del proceso ni un
 * desfase escrito a mano: Chile alterna UTC-3 y UTC-4.
 *
 * La resta se sigue haciendo entre dos medianoches UTC, y eso NO es «contar en
 * UTC»: son las medianoches de dos DÍAS ya decididos, usadas como números para
 * que la diferencia sea exacta. Mezclar aritmética local con fechas formateadas
 * en UTC ya rompió una prueba de este repositorio en una franja horaria
 * concreta, y un «atrasado» que depende de la hora del día no es un dato: es un
 * susto.
 *
 * Con un reloj que no es una fecha no hay «hoy»: devuelve `null` —sin urgencia—
 * en vez de dejar que `Intl` lance y tumbe la bandeja entera.
 */
export const diasHastaElPlazo = (plazo: string | Date | null | undefined, ahora = new Date()): number | null => {
  if (plazo === null || plazo === undefined || plazo === "") return null;
  const fecha = plazo instanceof Date ? plazo : new Date(String(plazo));
  if (Number.isNaN(fecha.getTime()) || Number.isNaN(ahora.getTime())) return null;
  const diaDelPlazo = Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate());
  const [anio, mes, dia] = diaEnChile(ahora).split("-").map(Number) as [number, number, number];
  const hoy = Date.UTC(anio, mes - 1, dia);
  return Math.floor((diaDelPlazo - hoy) / MS_POR_DIA);
};

/**
 * Catorce días. Es un número puesto a mano: dos semanas es el horizonte en el
 * que una persona todavía puede hacer algo con un plazo —pedir una prórroga,
 * repartir el trabajo— y no tan largo como para que la mitad de la bandeja esté
 * siempre en amarillo. Cambiarlo se escribe aquí.
 */
export const DIAS_DE_AVISO = 14;

export const urgenciaDe = (dias: number | null): Urgencia => {
  if (dias === null) return "sin_plazo";
  // Hoy cuenta como atrasado: un plazo que vence hoy ya no da margen para nada,
  // y llamarlo «por vencer» lo esconde entre los que sí lo dan.
  if (dias <= 0) return "atrasado";
  return dias <= DIAS_DE_AVISO ? "por_vencer" : "sin_plazo";
};

/**
 * El orden de la bandeja: primero lo atrasado, luego lo que vence pronto, y
 * dentro de cada grupo lo más viejo arriba. Un pendiente sin plazo NO se
 * mezcla con los que sí lo tienen aunque no urja: va al final, porque lo que
 * tiene fecha manda sobre lo que no.
 */
export const ordenarPendientes = (items: Pendiente[]): Pendiente[] =>
  [...items].sort((a, b) => {
    const ua = URGENCIAS.indexOf(a.urgencia);
    const ub = URGENCIAS.indexOf(b.urgencia);
    if (ua !== ub) return ua - ub;
    if (a.plazo && b.plazo) return a.plazo.localeCompare(b.plazo);
    if (a.plazo) return -1;
    if (b.plazo) return 1;
    return a.titulo.localeCompare(b.titulo);
  });
