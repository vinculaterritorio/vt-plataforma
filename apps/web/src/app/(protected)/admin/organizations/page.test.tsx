/**
 * Mantenedor de organizaciones — tests de la superficie.
 *
 * Cubre: listar, buscar, cargar,error, empty state, form validación.
 * No cubre POST/PATCH (eso es de integración con API mock).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import PlatformOrganizationsPage from './page';
import { esperaObligatorio, esperaOpcional, leyendaEn } from '@/__tests__/obligatorio';
import { comprobarMinimo } from '@/__tests__/minimo';
import { MIN_NOMBRE_LEGAL_ORGANIZACION } from '@vt/contracts';
import { createOrganization } from '@/services/platform';

expect.extend(toHaveNoViolations);

interface SessionContextValue {
  session: { platformAdmin: boolean } | null;
  loading: boolean;
}

let sessionContext: SessionContextValue = {
  session: { platformAdmin: true },
  loading: false,
};

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => sessionContext,
}));

vi.mock('@/services/platform', () => ({
  listOrganizations: vi.fn(async () => [
    {
      organizationId: 'org-1',
      organizationName: 'Universidad Adventista',
      kind: 'universidad',
    },
  ]),
  createOrganization: vi.fn(async (data) => ({
    organizationId: 'org-new',
    organizationName: data.legalName,
    kind: data.kind,
  })),
}));

vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn(async () => []),
  getComunas: vi.fn(async () => []),
}));

vi.mock('@/components/ImportarOrganizaciones', () => ({
  ImportarOrganizaciones: () => <div data-testid="importador">Importador</div>,
}));

vi.mock('@/services/labels', () => ({
  organizationKindLabel: (kind: string) => {
    const labels: Record<string, string> = {
      universidad: 'Universidad',
      empresa: 'Empresa',
      estado: 'Estado',
      operador: 'Operador',
      territorial: 'Organización territorial',
    };
    return labels[kind] || kind;
  },
}));

describe('AdminOrganizationsPage', () => {
  beforeEach(() => {
    sessionContext = { session: { platformAdmin: true }, loading: false };
  });

  it('muestra título y descripción', () => {
    render(<PlatformOrganizationsPage />);
    expect(screen.getByText('Organizaciones')).toBeTruthy();
  });

  it('rechaza acceso sin platformAdmin', () => {
    sessionContext = { session: { platformAdmin: false }, loading: false };
    render(<PlatformOrganizationsPage />);
    expect(screen.getByText(/Solo quien administra la plataforma/)).toBeTruthy();
  });

  it('muestra loading mientras se carga sesión', () => {
    sessionContext = { session: null, loading: true };
    render(<PlatformOrganizationsPage />);
    expect(screen.getByText('Cargando…')).toBeTruthy();
  });

  it('incluye el componente de importación', () => {
    render(<PlatformOrganizationsPage />);
    expect(screen.getByTestId('importador')).toBeTruthy();
  });

  it('el alta ofrece la organización territorial con su etiqueta (#469)', () => {
    render(<PlatformOrganizationsPage />);
    const tipo = screen.getByLabelText('Tipo') as HTMLSelectElement;
    const opciones = Array.from(tipo.options).map((o) => [o.value, o.textContent]);
    expect(opciones).toContainEqual(['territorial', 'Organización territorial']);
    // Los cinco del contrato, ni uno más: el rol no es un tipo.
    expect(opciones.map(([v]) => v).sort()).toEqual(
      ['empresa', 'estado', 'operador', 'territorial', 'universidad'],
    );
  });

  it('tiene campo de búsqueda', () => {
    render(<PlatformOrganizationsPage />);
    expect(screen.getByLabelText(/Buscar por nombre/)).toBeTruthy();
  });

  it('tiene formulario de alta con campos requeridos', () => {
    render(<PlatformOrganizationsPage />);
    expect(screen.getByLabelText('Nombre legal')).toBeTruthy();
    expect(screen.getByLabelText('Tipo')).toBeTruthy();
  });
});

describe('#223 · alta de organización', () => {
  beforeEach(() => {
    sessionContext = { session: { platformAdmin: true }, loading: false };
  });

  it('el nombre legal sí (platform-admin «2-200 caracteres»), con la leyenda; la búsqueda no', () => {
    render(<PlatformOrganizationsPage />);
    const nombre = screen.getByLabelText('Nombre legal');
    esperaObligatorio(nombre);
    esperaOpcional(screen.getByLabelText('Buscar por nombre o tipo'));
    expect(leyendaEn(nombre.closest('form')!)).not.toBeNull();
  });
});

describe('#273 · el listado no afirma un estado que no consulta', () => {
  beforeEach(() => {
    sessionContext = { session: { platformAdmin: true }, loading: false };
  });

  it('las columnas son las que el API sostiene: nombre y tipo, sin «Estado»', async () => {
    render(<PlatformOrganizationsPage />);
    const tabla = await screen.findByRole('table');
    const cabeceras = within(tabla)
      .getAllByRole('columnheader')
      .map((th) => th.textContent?.trim());
    expect(cabeceras).toEqual(['Organización', 'Tipo']);
    // El dato de prueba no trae estado: nada en la fila puede inventarlo.
    expect(within(tabla).queryByText('Activa')).toBeNull();
  });

  it('ninguna celda lleva estilo escrito a mano (nada fuera de los tokens)', async () => {
    render(<PlatformOrganizationsPage />);
    const tabla = await screen.findByRole('table');
    expect(tabla.querySelectorAll('[style]').length).toBe(0);
  });

  it('pasa axe con el listado cargado', async () => {
    const { container } = render(<PlatformOrganizationsPage />);
    await screen.findByRole('table');
    expect(await axe(container)).toHaveNoViolations();
  });
});

/**
 * #280 (patrón de #274) — `POST /admin/organizations` rechaza un nombre legal
 * de menos de 2 caracteres (platform-admin.controller.ts). Hasta el 02-10-2026
 * «Dar de alta organización» estaba encendido siempre y el «2» sólo aparecía
 * escrito a mano en la leyenda: con un carácter, el alta volvía en 400.
 */
describe('#280 · el nombre legal pide el mínimo del API', () => {
  beforeEach(() => {
    sessionContext = { session: { platformAdmin: true }, loading: false };
    vi.mocked(createOrganization).mockClear();
  });

  it('apagado por debajo, nota atada al campo y al botón, alerta sin viaje; en el mínimo, sí', async () => {
    render(<PlatformOrganizationsPage />);
    await screen.findByRole('table');
    await comprobarMinimo({
      campo: () => screen.getByLabelText('Nombre legal'),
      boton: () => screen.getByRole('button', { name: 'Dar de alta organización' }),
      minimo: MIN_NOMBRE_LEGAL_ORGANIZACION,
      servicio: vi.mocked(createOrganization),
    });
  });

  it('la leyenda dice el mínimo del contrato, no un número propio', async () => {
    render(<PlatformOrganizationsPage />);
    const form = screen.getByLabelText('Nombre legal').closest('form')!;
    expect(form.textContent).toContain(
      `entre ${MIN_NOMBRE_LEGAL_ORGANIZACION} y 200 caracteres`,
    );
  });
});

/**
 * #338 — el alta se protege sola. El botón en `loading` conserva el foco y se
 * niega a activarse otra vez, pero un envío que no pase por él llega al
 * manejador, y el manejador escribe (`POST /admin/organizations`).
 */
describe('#338 · dar de alta no crea dos organizaciones', () => {
  beforeEach(() => {
    sessionContext = { session: { platformAdmin: true }, loading: false };
    vi.mocked(createOrganization).mockClear();
  });

  it('el formulario enviado tres veces con el alta en curso crea UNA, y al terminar el foco no se queda en el botón que se apaga', async () => {
    let soltar!: (v: unknown) => void;
    vi.mocked(createOrganization).mockReturnValueOnce(new Promise((r) => (soltar = r)) as never);
    render(<PlatformOrganizationsPage />);
    await screen.findByRole('table');
    const nombre = screen.getByLabelText('Nombre legal') as HTMLInputElement;
    const boton = screen.getByRole('button', { name: 'Dar de alta organización' }) as HTMLButtonElement;
    fireEvent.change(nombre, { target: { value: 'Universidad de la prueba' } });

    boton.focus();
    fireEvent.click(boton);
    await waitFor(() => expect(createOrganization).toHaveBeenCalledTimes(1));
    expect(boton.getAttribute('aria-busy')).toBe('true');
    expect(boton.disabled).toBe(false);
    expect(document.activeElement).toBe(boton);

    // Por el botón y sin pasar por él.
    fireEvent.click(boton);
    fireEvent.submit(nombre.closest('form')!);
    fireEvent.submit(nombre.closest('form')!);
    expect(createOrganization).toHaveBeenCalledTimes(1);

    soltar({ organizationId: 'org-new', organizationName: 'Universidad de la prueba', kind: 'universidad' });
    await screen.findByText(/quedó dada de alta/);
    expect(createOrganization).toHaveBeenCalledTimes(1);
    // Con el nombre vacío el botón vuelve a ser `disabled` nativo: el foco ya
    // no está en él, sino en el primer campo del formulario.
    expect(nombre.value).toBe('');
    expect(boton.disabled).toBe(true);
    expect(document.activeElement).toBe(nombre);
  });
});
