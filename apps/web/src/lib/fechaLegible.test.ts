/**
 * `fechaLegible` — H-02 de ui-ux (#343).
 *
 * Lo que se mide es que el día NO depende de dónde corra esto. La máquina en
 * que se escribió está en `America/Santiago`: ahí, quitar `timeZone` del
 * formato daría el mismo resultado y una prueba ingenua no lo vería. Por eso
 * cada caso se repite con el proceso movido a otras zonas (`process.env.TZ`,
 * que Node relee en caliente): Tokio, donde el día va por delante, y Los
 * Ángeles, donde va por detrás.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { ZONA_DEL_NEGOCIO, diaDeCalendario, diaDeInstante, diaYHoraDeInstante } from './fechaLegible';

const TZ_ORIGINAL = process.env.TZ;
afterEach(() => {
  if (TZ_ORIGINAL === undefined) delete process.env.TZ;
  else process.env.TZ = TZ_ORIGINAL;
});

/** Zonas del proceso con las que se repite cada caso. `undefined` = la de la máquina. */
const ZONAS = [undefined, 'Asia/Tokyo', 'America/Los_Angeles', 'UTC'] as const;
const nombre = (z: string | undefined) => z ?? 'la de la máquina';
const moverA = (z: string | undefined) => {
  if (z !== undefined) process.env.TZ = z;
};

/*
 * El caso del hallazgo: una invitación que vence a las 22:30 de Chile. En
 * octubre Chile va en UTC-3, así que el instante es la 01:30 UTC del día
 * SIGUIENTE. El API manda las dos cosas: `expiresAt` (el instante) a la ficha y
 * al listado, y `plazo` (el día de Chile, «2026-10-20») a la bandeja.
 */
const EXPIRA = '2026-10-21T01:30:00.000Z';
const PLAZO = '2026-10-20';

describe('fechaLegible · la zona es la del negocio', () => {
  it('es la misma constante que usa el API', () => {
    expect(ZONA_DEL_NEGOCIO).toBe('America/Santiago');
  });

  it('CONTROL: el cambio de zona del proceso surte efecto; si no, lo de abajo no mide nada', () => {
    moverA('Asia/Tokyo');
    // Sin zona fijada —lo que hacía la web—, en Tokio ese instante es ya el 21.
    expect(new Date(EXPIRA).toLocaleDateString('es-CL', { day: 'numeric' })).toBe('21');
    expect(new Date(EXPIRA).getDate()).toBe(21);
  });
});

describe.each(ZONAS)('fechaLegible · con el proceso en %s', (zona) => {
  it(`vence a las 22:30 de Chile: el instante y el día del API dicen el MISMO día (${nombre(zona)})`, () => {
    moverA(zona);
    expect(diaDeInstante(EXPIRA)).toBe('20 de octubre de 2026');
    expect(diaDeCalendario(PLAZO)).toBe('20 de octubre de 2026');
    expect(diaDeInstante(EXPIRA)).toBe(diaDeCalendario(PLAZO));
  });

  it(`la hora es la de Chile, en 24 h (${nombre(zona)})`, () => {
    moverA(zona);
    expect(diaYHoraDeInstante(EXPIRA)).toBe('20 de octubre de 2026, 22:30');
  });

  it(`en invierno Chile va en UTC-4, y no se resta un número fijo (${nombre(zona)})`, () => {
    moverA(zona);
    // 03:30 UTC del 1 de julio = 23:30 del 30 de junio en Chile.
    expect(diaYHoraDeInstante('2026-07-01T03:30:00.000Z')).toBe('30 de junio de 2026, 23:30');
    // La misma hora UTC en verano (UTC-3) es ya el día siguiente a las 00:30.
    expect(diaYHoraDeInstante('2026-12-01T03:30:00.000Z')).toBe('1 de diciembre de 2026, 00:30');
  });

  it(`un día de calendario no se mueve: ni el primero del año ni el último (${nombre(zona)})`, () => {
    moverA(zona);
    expect(diaDeCalendario('2026-01-01')).toBe('1 de enero de 2026');
    expect(diaDeCalendario('2026-12-31')).toBe('31 de diciembre de 2026');
    expect(diaDeCalendario('2028-02-29')).toBe('29 de febrero de 2028');
  });
});

describe('fechaLegible · lo que no es una fecha', () => {
  it('un instante ilegible es `null`, no «Invalid Date»', () => {
    for (const valor of ['', 'sin-fecha', null, undefined]) {
      expect(diaDeInstante(valor)).toBeNull();
      expect(diaYHoraDeInstante(valor)).toBeNull();
    }
  });

  it('un día que no existe es `null`: no se pinta el 3 de marzo por el 31 de febrero', () => {
    expect(diaDeCalendario('2026-02-31')).toBeNull();
    expect(diaDeCalendario('2026-13-01')).toBeNull();
    expect(diaDeCalendario('2026-00-10')).toBeNull();
    expect(diaDeCalendario('20-10-2026')).toBeNull();
    expect(diaDeCalendario('')).toBeNull();
    expect(diaDeCalendario(null)).toBeNull();
  });

  it('de un instante entero que llegue donde se espera un día toma sus diez primeros caracteres', () => {
    // Por si un API anterior manda el instante: el día que trae escrito, sin zona.
    expect(diaDeCalendario('2026-10-20T03:00:00.000Z')).toBe('20 de octubre de 2026');
  });
});
