/**
 * El plazo de una invitación dice EL MISMO DÍA, y con las mismas palabras, en
 * las tres pantallas que lo pintan — H-02 de ui-ux, #343.
 *
 *   «Mi trabajo»   `plazo` de /work-queue: un DÍA de calendario, que el API
 *                  calcula en America/Santiago;
 *   «Desafíos»     `expiresAt` de la invitación: un INSTANTE;
 *   la ficha       el mismo `expiresAt`.
 *
 * El caso es el del hallazgo: vence a las 22:30 de Chile. En octubre eso es la
 * 01:30 UTC del día SIGUIENTE, así que quien pinte el instante en UTC —o en la
 * zona de un navegador que no esté en Chile— dice «21 de octubre» mientras la
 * bandeja dice «20». Antes, además, eran tres formatos: «2026-10-20»,
 * «20-10-2026» y «20 de octubre de 2026, 15:00».
 *
 * La máquina en que se escribió esto está en America/Santiago, donde quitar la
 * zona del formato no cambia nada. Por eso cada pantalla se monta con el
 * proceso movido a Tokio, a Los Ángeles y a UTC: lo que se mide es que el día no
 * depende de dónde esté quien mira.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { WorkQueue } from '@/components/WorkQueue';
import { ChallengesList } from '@/components/ChallengesList';
import { InvitacionesRecibidas } from '@/components/InvitacionesRecibidas';
import { getWorkQueue } from '@/services/bandeja';
import { listChallenges, listInvitedChallenges, type Challenge } from '@/services/challenges';

vi.mock('@/services/bandeja', async () => {
  const real = await vi.importActual<typeof import('@/services/bandeja')>('@/services/bandeja');
  return { ...real, getWorkQueue: vi.fn() };
});
vi.mock('@/services/challenges', async () => {
  const real = await vi.importActual<typeof import('@/services/challenges')>('@/services/challenges');
  return { ...real, listChallenges: vi.fn(), listInvitedChallenges: vi.fn() };
});

/** 22:30 del 20 de octubre en Chile (UTC-3 en octubre). */
const EXPIRA = '2026-10-21T01:30:00.000Z';
/** Lo que el API manda en `plazo` para ese instante: el día de Chile. */
const PLAZO = '2026-10-20';
const EL_DIA = '20 de octubre de 2026';

const invitacion = {
  id: 'inv-1',
  status: 'enviada' as const,
  message: null,
  sentAt: '2026-10-07T01:30:00.000Z',
  expiresAt: EXPIRA,
  respondedAt: null,
  responseNote: null,
  capabilityId: 'cap-9',
  capabilityTitle: 'Laboratorio de poscosecha',
};

const desafioInvitado: Challenge = {
  id: 'ch-77',
  version: 1,
  needId: null,
  title: 'Riego tecnificado en berries',
  objective: null,
  scope: null,
  status: 'published',
  visibility: 'ecosystem',
  priority: null,
  infoRequest: null,
  infoRequestedAt: null,
  reviewedAt: null,
  sentToMatchingAt: null,
  closedAt: null,
  closureReason: null,
  createdAt: '2026-09-01T10:00:00.000Z',
  organizationName: 'Agrícola Las Vegas Ltda.',
  ownedByActiveOrganization: false,
  access: 'invitation',
  receivedInvitations: [invitacion],
};

beforeEach(() => {
  // jsdom no implementa `<dialog>`, y la ficha monta —cerrada— la confirmación
  // del rechazo. Aquí no se abre: basta con que existan.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

const TZ_ORIGINAL = process.env.TZ;
afterEach(() => {
  if (TZ_ORIGINAL === undefined) delete process.env.TZ;
  else process.env.TZ = TZ_ORIGINAL;
  vi.mocked(getWorkQueue).mockReset();
  vi.mocked(listChallenges).mockReset();
  vi.mocked(listInvitedChallenges).mockReset();
});

/** El texto del plazo en «Mi trabajo», y su valor de máquina. */
async function enLaBandeja() {
  vi.mocked(getWorkQueue).mockResolvedValue({
    items: [
      {
        tipo: 'collaboration_invitation',
        id: 'inv-1',
        titulo: 'Riego tecnificado en berries',
        estado: 'enviada',
        siguienteAccion: 'Responder la invitación.',
        plazo: PLAZO,
        urgencia: 'por_vencer',
        organizacion: 'Agrícola Las Vegas Ltda.',
        desafioId: 'ch-77',
      },
    ],
    resumen: { total: 1, atrasados: 0, porVencer: 1 },
  });
  const vista = render(<WorkQueue />);
  const item = (await screen.findByRole('link', { name: 'Riego tecnificado en berries' })).closest('li')!;
  const hora = item.querySelector('time')!;
  const salida = { texto: hora.textContent ?? '', maquina: hora.getAttribute('datetime'), todo: item.textContent ?? '' };
  vista.unmount();
  return salida;
}

/** El texto del plazo en la fila del listado de invitados. */
async function enElListado() {
  vi.mocked(listChallenges).mockResolvedValue([]);
  vi.mocked(listInvitedChallenges).mockResolvedValue([desafioInvitado]);
  const vista = render(<ChallengesList />);
  const tabla = await screen.findByRole('table', { name: 'Desafíos a los que invitaron a tu organización' });
  const celda = within(tabla)
    .getAllByRole('cell')
    .find((c) => c.getAttribute('data-label') === 'Tu invitación')!;
  const hora = celda.querySelector('time')!;
  const salida = { texto: hora.textContent ?? '', maquina: hora.getAttribute('datetime'), todo: celda.textContent ?? '' };
  vista.unmount();
  return salida;
}

/** El texto del plazo en la ficha. */
function enLaFicha() {
  const vista = render(
    <InvitacionesRecibidas
      invitaciones={[invitacion]}
      tituloDelDesafio="Riego tecnificado en berries"
      invita="Agrícola Las Vegas Ltda."
      organizacion="Universidad de Ñuble"
      onResponder={async () => ({})}
    />,
  );
  const dato = screen.getByText('Se puede responder hasta').parentElement!;
  const hora = dato.querySelector('time')!;
  const salida = { texto: hora.textContent ?? '', maquina: hora.getAttribute('datetime'), todo: dato.textContent ?? '' };
  vista.unmount();
  return salida;
}

describe.each([undefined, 'Asia/Tokyo', 'America/Los_Angeles', 'UTC'] as const)(
  'el plazo de una invitación, con quien mira en %s',
  (zona) => {
    const mover = () => {
      if (zona !== undefined) process.env.TZ = zona;
    };

    it('dice el mismo día en «Mi trabajo», en «Desafíos» y en la ficha', async () => {
      mover();
      const bandeja = await enLaBandeja();
      const listado = await enElListado();
      const ficha = enLaFicha();

      expect(bandeja.texto).toBe(EL_DIA);
      expect(listado.texto).toBe(EL_DIA);
      // La ficha añade la hora: el día va delante y es el mismo.
      expect(ficha.texto).toBe(`${EL_DIA}, 22:30`);
      expect(ficha.texto.startsWith(bandeja.texto)).toBe(true);
      expect(listado.texto).toBe(bandeja.texto);
    });

    it('ninguna de las tres pinta el día UTC ni la fecha de máquina; ésa va en `dateTime`', async () => {
      mover();
      const bandeja = await enLaBandeja();
      const listado = await enElListado();
      const ficha = enLaFicha();

      for (const pantalla of [bandeja, listado, ficha]) {
        expect(pantalla.todo).not.toMatch(/21 de octubre/);
        expect(pantalla.todo).not.toMatch(/\d{4}-\d{2}-\d{2}|\d{2}-\d{2}-\d{4}/);
      }
      // Cada una conserva el valor de máquina que le llegó, sin transformar.
      expect(bandeja.maquina).toBe(PLAZO);
      expect(listado.maquina).toBe(EXPIRA);
      expect(ficha.maquina).toBe(EXPIRA);
    });
  },
);

describe('el plazo de una invitación · control', () => {
  it('mover la zona del proceso surte efecto: sin zona fijada, en Tokio ese instante es ya el 21', () => {
    process.env.TZ = 'Asia/Tokyo';
    expect(new Date(EXPIRA).getDate()).toBe(21);
  });
});
