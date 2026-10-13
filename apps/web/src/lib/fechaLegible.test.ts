/**
 * `fechaLegible` — H-02 de ui-ux (#343).
 *
 * Lo que se mide es que el día NO depende de dónde esté quien mira.
 *
 * CÓMO SE SIMULA «OTRO NAVEGADOR», y por qué así. La máquina en que se escribió
 * esto está en `America/Santiago`, donde un formato SIN zona fijada da lo mismo
 * que uno con la del negocio. Mover `process.env.TZ` dentro de la prueba no
 * basta: el módulo crea su `Intl.DateTimeFormat` al cargarse, y un formateador
 * sin zona explícita captura la zona por defecto DE ESE MOMENTO. La primera
 * versión de este fichero movía la zona después de importar y pasaba en verde
 * con `timeZone` quitado —lo cazó el control por mutación, el 13-10-2026—: no
 * medía nada.
 *
 * Un navegador en Tokio está en Tokio cuando carga el módulo Y cuando lo usa.
 * Así que cada caso mueve la zona, DESCARTA el módulo ya cargado
 * (`vi.resetModules`) y lo importa otra vez, ya en esa zona.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

type Modulo = typeof import('./fechaLegible');

/*
 * La zona de la máquina, por su NOMBRE y leída antes de mover nada. Para
 * devolver el proceso a donde estaba hay que volver a ponerla: `delete
 * process.env.TZ` NO lo hace —medido el 13-10-2026 en Node 24 sobre Windows: el
 * proceso se queda en la última zona que se le puso—, y dejaría en Tokio a lo
 * que corriera después en este mismo proceso.
 */
const ZONA_DE_LA_MAQUINA = Intl.DateTimeFormat().resolvedOptions().timeZone;
afterEach(() => {
  process.env.TZ = ZONA_DE_LA_MAQUINA;
  vi.resetModules();
});

/** Carga el módulo como lo cargaría un navegador que está en `zona`. */
async function cargadoEn(zona: string | undefined): Promise<Modulo> {
  process.env.TZ = zona ?? ZONA_DE_LA_MAQUINA;
  vi.resetModules();
  return import('./fechaLegible');
}

/*
 * El caso del hallazgo: una invitación que vence a las 22:30 de Chile. En
 * octubre Chile va en UTC-3, así que el instante es la 01:30 UTC del día
 * SIGUIENTE. El API manda las dos cosas: `expiresAt` (el instante) a la ficha y
 * al listado, y `plazo` (el día de Chile, «2026-10-20») a la bandeja.
 */
const EXPIRA = '2026-10-21T01:30:00.000Z';
const PLAZO = '2026-10-20';

/** El día de ese instante según un formato SIN zona: el de donde esté el proceso. */
const diaSinZonaFijada = () =>
  new Intl.DateTimeFormat('es-CL', { day: 'numeric' }).format(new Date(EXPIRA));

describe('fechaLegible · la simulación mide', () => {
  it('es la misma zona que usa el API', async () => {
    expect((await cargadoEn(undefined)).ZONA_DEL_NEGOCIO).toBe('America/Santiago');
  });

  it('CONTROL: en Tokio y en UTC, un formato sin zona fijada dice ya el 21; si no, lo de abajo no mide nada', async () => {
    await cargadoEn('Asia/Tokyo');
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
    expect(diaSinZonaFijada()).toBe('21');

    await cargadoEn('UTC');
    expect(diaSinZonaFijada()).toBe('21');
  });

  it('CONTROL: Los Ángeles NO distingue este instante (allí sigue siendo el 20): por eso no basta con ella', async () => {
    await cargadoEn('America/Los_Angeles');
    expect(diaSinZonaFijada()).toBe('20');
  });

  it('CONTROL: «la zona de la máquina» es de verdad la de la máquina, también después de haber pasado por Tokio', async () => {
    await cargadoEn('Asia/Tokyo');
    await cargadoEn(undefined);
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(ZONA_DE_LA_MAQUINA);
  });
});

/** `undefined` = la zona de la máquina. Tokio y UTC son las que delatan el defecto. */
const ZONAS = [undefined, 'Asia/Tokyo', 'UTC', 'America/Los_Angeles'] as const;

describe.each(ZONAS)('fechaLegible · con el navegador en %s', (zona) => {
  it('vence a las 22:30 de Chile: el instante y el día del API dicen el MISMO día', async () => {
    const m = await cargadoEn(zona);
    expect(m.diaDeInstante(EXPIRA)).toBe('20 de octubre de 2026');
    expect(m.diaDeCalendario(PLAZO)).toBe('20 de octubre de 2026');
    expect(m.diaDeInstante(EXPIRA)).toBe(m.diaDeCalendario(PLAZO));
  });

  it('la hora es la de Chile, en 24 h', async () => {
    const m = await cargadoEn(zona);
    expect(m.diaYHoraDeInstante(EXPIRA)).toBe('20 de octubre de 2026, 22:30');
  });

  it('en invierno Chile va en UTC-4, y no se resta un número fijo', async () => {
    const m = await cargadoEn(zona);
    // 03:30 UTC del 1 de julio = 23:30 del 30 de junio en Chile.
    expect(m.diaYHoraDeInstante('2026-07-01T03:30:00.000Z')).toBe('30 de junio de 2026, 23:30');
    // La misma hora UTC en verano (UTC-3) es ya el día siguiente a las 00:30.
    expect(m.diaYHoraDeInstante('2026-12-01T03:30:00.000Z')).toBe('1 de diciembre de 2026, 00:30');
  });

  it('un día de calendario no se mueve: ni el primero del año ni el último', async () => {
    const m = await cargadoEn(zona);
    expect(m.diaDeCalendario('2026-01-01')).toBe('1 de enero de 2026');
    expect(m.diaDeCalendario('2026-12-31')).toBe('31 de diciembre de 2026');
    expect(m.diaDeCalendario('2028-02-29')).toBe('29 de febrero de 2028');
  });
});

describe('fechaLegible · lo que no es una fecha', () => {
  it('un instante ilegible es `null`, no «Invalid Date»', async () => {
    const m = await cargadoEn(undefined);
    for (const valor of ['', 'sin-fecha', null, undefined]) {
      expect(m.diaDeInstante(valor)).toBeNull();
      expect(m.diaYHoraDeInstante(valor)).toBeNull();
    }
  });

  it('un día que no existe es `null`: no se pinta el 3 de marzo por el 31 de febrero', async () => {
    const m = await cargadoEn(undefined);
    expect(m.diaDeCalendario('2026-02-31')).toBeNull();
    expect(m.diaDeCalendario('2026-13-01')).toBeNull();
    expect(m.diaDeCalendario('2026-00-10')).toBeNull();
    expect(m.diaDeCalendario('20-10-2026')).toBeNull();
    expect(m.diaDeCalendario('')).toBeNull();
    expect(m.diaDeCalendario(null)).toBeNull();
  });

  it('de un instante entero que llegue donde se espera un día toma sus diez primeros caracteres', async () => {
    // Por si un API anterior manda el instante: el día que trae escrito, sin zona.
    const m = await cargadoEn(undefined);
    expect(m.diaDeCalendario('2026-10-20T03:00:00.000Z')).toBe('20 de octubre de 2026');
  });
});
