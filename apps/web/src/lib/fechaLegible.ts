/**
 * Una fecha escrita para leerse —«20 de octubre de 2026»—, y el MISMO día en
 * todas las pantallas que la pinten (H-02 de ui-ux, #343).
 *
 * QUÉ PASABA. El plazo de una invitación salía en tres formatos en tres
 * pantallas: «2026-10-20» en «Mi trabajo» (la fecha de máquina, tal como llega),
 * «20-10-2026» en el listado y «20 de octubre de 2026, 15:00» en la ficha. Y
 * ninguna fijaba la zona: el listado y la ficha usaban la del NAVEGADOR, así
 * que quien abriera la ficha fuera de Chile leía otro día que la bandeja.
 *
 * LA ZONA ES DEL NEGOCIO, NO DEL NAVEGADOR. La institución es chilena y sus
 * plazos vencen en hora de Chile aunque alguien mire desde Madrid. El API ya lo
 * hace así: `plazo` de `/work-queue` es el día de calendario en
 * America/Santiago (`diaEnChileSQL`, `apps/api/src/common/fecha.ts`), y el
 * contrato pide que `expiresAt` se pinte en esa misma zona. Una invitación que
 * vence a las 22:30 de Chile vence, en UTC, a la 01:30 del día siguiente: con
 * la zona del navegador o con UTC, la ficha diría un día y la bandeja otro.
 *
 * DOS ENTRADAS, UN SOLO ESCRITOR. Al API le llegan dos cosas distintas:
 *   · un INSTANTE (`expiresAt`, `sentAt`…: «2026-10-21T01:30:00.000Z»). Su día
 *     es el de Chile en ese instante;
 *   · un DÍA de calendario (`plazo`: «2026-10-20»). Ya es un día: no tiene zona
 *     y no se le aplica ninguna.
 * Las dos acaban en `escribirDia`, que compone la frase a mano con las partes
 * que da `Intl`. A mano y no con `format()`: el patrón de `es-CL` cambia con la
 * versión de la ICU («…de 2026, 22:30» o «…de 2026 a las 22:30»), y lo que se
 * formatea en el navegador no es lo que se probó en Node. Con las partes, la
 * frase es la misma en todas partes y las dos entradas no pueden divergir.
 *
 * SOBRE `new Date` Y EL DÍA DE CALENDARIO. `new Date('2026-10-20')` es
 * medianoche UTC, y pintado en Chile sale «19 de octubre»: por eso
 * `lib/fechaDeCalendario.ts` no pasa por `Date`. Aquí hace falta el nombre del
 * mes, que sólo da `Intl`, así que se construye el MEDIODÍA UTC de ese día y se
 * le piden las partes EN UTC: ni la zona del proceso ni la del negocio
 * intervienen, y a mediodía ningún desfase cambia de día.
 *
 * Úsalo para una fecha que una persona tiene que leer y contra la que tiene
 * que actuar. No lo uses para una columna de tabla con muchas fechas que se
 * comparan a ojo: ahí va el formato corto de `fechaDeCalendario`. El valor de
 * máquina va siempre en `dateTime` de `<time>`, nunca en el texto.
 */

/** La zona en que vencen los plazos. Misma constante que el API. */
export const ZONA_DEL_NEGOCIO = 'America/Santiago';

const DIA = { day: 'numeric', month: 'long', year: 'numeric' } as const;

/** Las partes de un INSTANTE, leídas en la zona del negocio. */
const EN_CHILE = new Intl.DateTimeFormat('es-CL', {
  ...DIA,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: ZONA_DEL_NEGOCIO,
});

/** Las partes de un DÍA de calendario: en UTC, sin zona que lo mueva. */
const SIN_ZONA = new Intl.DateTimeFormat('es-CL', { ...DIA, timeZone: 'UTC' });

type Partes = Partial<Record<Intl.DateTimeFormatPartTypes, string>>;

const partesDe = (formato: Intl.DateTimeFormat, fecha: Date): Partes =>
  Object.fromEntries(formato.formatToParts(fecha).map((p) => [p.type, p.value]));

/** «20 de octubre de 2026». El único sitio donde se decide cómo se escribe un día. */
const escribirDia = (p: Partes): string => `${p.day} de ${p.month} de ${p.year}`;

/** El instante de un ISO, o `null` si no se puede leer. */
function instante(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const fecha = new Date(iso);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

/**
 * El día de Chile en que cae un instante: «20 de octubre de 2026». `null` si
 * el valor no es una fecha: quien lo pinte decide qué enseñar entonces.
 */
export function diaDeInstante(iso: string | null | undefined): string | null {
  const fecha = instante(iso);
  return fecha ? escribirDia(partesDe(EN_CHILE, fecha)) : null;
}

/**
 * El día y la hora de Chile de un instante: «20 de octubre de 2026, 22:30».
 * La hora va en 24 h, que no deja duda entre mañana y noche. Para un plazo
 * contra el que hay que actuar, donde el día solo no basta.
 */
export function diaYHoraDeInstante(iso: string | null | undefined): string | null {
  const fecha = instante(iso);
  if (!fecha) return null;
  const p = partesDe(EN_CHILE, fecha);
  return `${escribirDia(p)}, ${p.hour}:${p.minute}`;
}

/**
 * Un día de calendario del API (`AAAA-MM-DD`), escrito igual que los de
 * arriba. No es un instante y no se le aplica zona. `null` si no es un día que
 * exista («2026-02-31»), para no pintar una fecha inventada.
 */
export function diaDeCalendario(dia: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dia ?? '');
  if (!m) return null;
  const [anio, mes, numero] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const mediodia = new Date(Date.UTC(anio, mes - 1, numero, 12));
  // `Date.UTC` desborda en silencio: el 31 de febrero «es» el 3 de marzo.
  if (mediodia.getUTCMonth() !== mes - 1 || mediodia.getUTCDate() !== numero) return null;
  return escribirDia(partesDe(SIN_ZONA, mediodia));
}
