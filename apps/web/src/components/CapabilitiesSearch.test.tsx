/**
 * Lo que se prueba aquí es lo que distingue a esta pantalla de las demás: es la
 * única que mezcla filas propias y ajenas, y la única que recibe un campo en
 * `null` por un motivo de privacidad y no por falta de dato.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { CapabilitiesSearch } from "./CapabilitiesSearch";
import {
  searchCapabilities,
  listTaxonomy,
  setValidationStatus,
  setVisibility,
  updateCapability,
} from "@/services/capabilities";

vi.mock("@/services/capabilities", () => ({
  searchCapabilities: vi.fn(),
  listTaxonomy: vi.fn(),
  setValidationStatus: vi.fn(),
  setVisibility: vi.fn(),
  updateCapability: vi.fn(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const buscar = vi.mocked(searchCapabilities);
const taxonomia = vi.mocked(listTaxonomy);
const actualizar = vi.mocked(updateCapability);

type Proto = {
  showModal?: (this: HTMLDialogElement) => void;
  close?: (this: HTMLDialogElement) => void;
};
const proto = HTMLDialogElement.prototype as unknown as Proto;
const originales: Proto = { showModal: proto.showModal, close: proto.close };

const cap = (over: Record<string, unknown> = {}) => ({
  id: "c-1",
  organizationId: "org-A",
  organizationName: "Universidad Adventista de Chile",
  subjectType: "organizacion",
  subjectUnit: null,
  personName: null,
  title: "Laboratorio de agroindustria",
  description: null,
  taxonomyId: null,
  taxonomyLabel: null,
  validationStatus: "declarada",
  visibility: "institucional",
  availability: null,
  ownedByMe: true,
  puedeValidar: true,
  motivoNoPuedeValidar: null,
  // Declarada: no hay dictamen que retirar, y entonces el motivo es `null`.
  puedeRetirarDictamen: false,
  motivoNoPuedeRetirarDictamen: null,
  createdAt: "2026-09-05T00:00:00.000Z",
  ...over,
});

/*
 * Los motivos son los del servidor, letra por letra (`capability.service.ts`,
 * `motivoDeNoDictaminar` y `motivoDeNoRetirarDictamen`): el contrato dice que
 * son el mismo texto del 403. Hasta el 13-10-2026 este fichero usaba una frase
 * que el servidor ya no escribe («…(segregación de funciones).»).
 */
const MOTIVO_ES_LA_AUTORA =
  "No puedes validar ni rechazar una capacidad que registraste tú. " +
  "Tiene que hacerlo otra persona gestora de tu universidad.";

beforeEach(() => {
  buscar.mockReset();
  taxonomia.mockReset();
  actualizar.mockReset();
  // Sin esto la respuesta de una prueba servía a la siguiente: un botón que no
  // debía llamar a nada «funcionaba» con el doble que dejó la anterior.
  vi.mocked(setValidationStatus).mockReset();
  vi.mocked(setVisibility).mockReset();
  taxonomia.mockResolvedValue([]);

  proto.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  });
  proto.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  });
});

afterEach(() => {
  proto.showModal = originales.showModal;
  proto.close = originales.close;
});

describe("CapabilitiesSearch", () => {
  it("distingue a simple vista lo propio de lo de otra institución", async () => {
    // Sin la marca, alguien intenta validar una capacidad ajena y recibe un 404
    // sin entender por qué. La organización se nombra SIEMPRE, incluida la
    // propia: en una lista mezclada, la ausencia de dato no es una señal.
    buscar.mockResolvedValue({ capacidades: [
      cap() as never,
      cap({
        id: "c-2",
        organizationName: "Agrícola Las Vegas Ltda.",
        title: "Packing con cadena de frío",
        ownedByMe: false,
      }) as never,
    ], total: 1 });
    render(<CapabilitiesSearch />);

    const propia = await screen.findByTestId("cap-c-1");
    const ajena = screen.getByTestId("cap-c-2");
    expect(within(propia).getByText(/Universidad Adventista/)).toBeDefined();
    expect(within(ajena).getByText(/Agrícola Las Vegas/)).toBeDefined();
    expect(within(propia).queryByText(/De otra institución/i)).toBeNull();
    expect(within(ajena).getByText(/De otra institución/i)).toBeDefined();
  });

  it("no muestra un hueco donde iría el nombre de una persona ajena (RF-006)", async () => {
    // `personName: null` en una fila ajena NO es un dato que falte: es el
    // recorte de privacidad. Pintar «—» o «sin nombre» invitaría a alguien a
    // «arreglarlo».
    buscar.mockResolvedValue({ capacidades: [
      cap({
        id: "c-3",
        subjectType: "persona",
        personName: null,
        ownedByMe: false,
        organizationName: "Agrícola Las Vegas Ltda.",
      }) as never,
    ], total: 1 });
    render(<CapabilitiesSearch />);

    const fila = await screen.findByTestId("cap-c-3");
    expect(within(fila).queryByText("—")).toBeNull();
    expect(within(fila).getByText(/Persona de Agrícola Las Vegas/i)).toBeDefined();
  });

  it("y sí lo muestra cuando la persona es de la propia organización", async () => {
    // El lado que debe pasar. Sin él, lo anterior se cumpliría no mostrando
    // nunca un nombre.
    buscar.mockResolvedValue({ capacidades: [
      cap({ id: "c-4", subjectType: "persona", personName: "María Fuentes" }) as never,
    ], total: 1 });
    render(<CapabilitiesSearch />);
    const fila = await screen.findByTestId("cap-c-4");
    expect(within(fila).getByText(/María Fuentes/)).toBeDefined();
  });

  it("«sólo las mías» se lo pide al API, no filtra lo ya recibido", async () => {
    buscar.mockResolvedValue({ capacidades: [cap() as never], total: 1 });
    render(<CapabilitiesSearch />);
    await screen.findByTestId("cap-c-1");

    fireEvent.click(screen.getByLabelText(/Sólo las de mi organización/i));
    await waitFor(() =>
      expect(buscar).toHaveBeenLastCalledWith(
        expect.objectContaining({ onlyMine: true }),
      ),
    );
  });

  it("sin resultados con filtro dice otra cosa que sin ninguno", async () => {
    buscar.mockResolvedValue({ capacidades: [], total: 0 });
    render(<CapabilitiesSearch />);
    await waitFor(() => expect(screen.getByText(/Todavía no hay capacidades/)).toBeDefined());

    fireEvent.change(screen.getByLabelText(/Buscar/i), { target: { value: "frío" } });
    await waitFor(() => expect(screen.getByText(/con esa búsqueda/i)).toBeDefined());
  });

  it("cuando el API falla lo dice, y no finge una lista vacía", async () => {
    buscar.mockImplementation(() => Promise.reject(new Error("No se pudo consultar.")));
    render(<CapabilitiesSearch />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo consultar.");
    expect(screen.queryByText(/Todavía no hay capacidades/)).toBeNull();
  });

  it("el estado de validación se traduce, no se muestra el id del wire", async () => {
    buscar.mockResolvedValue({ capacidades: [cap({ validationStatus: "en_revision" }) as never], total: 1 });
    render(<CapabilitiesSearch />);
    const fila = await screen.findByTestId("cap-c-1");
    expect(within(fila).getByText("En revisión")).toBeDefined();
    expect(within(fila).queryByText("en_revision")).toBeNull();
  });

  it('los cuatro estados se pintan con cuatro insignias distintas, no dos (#344, P4)', async () => {
    // Antes «declarada», «en revisión» y «rechazada» salían con la misma
    // insignia de borrador. El detalle de texto, forma y tono está en
    // `InsigniaDeValidacion.test.tsx`; aquí se fija que el LISTADO la usa.
    const estados = ['declarada', 'en_revision', 'validada', 'rechazada'];
    buscar.mockResolvedValue({
      capacidades: estados.map((validationStatus) =>
        cap({ id: `c-${validationStatus}`, validationStatus }) as never,
      ),
      total: 4,
    });
    render(<CapabilitiesSearch />);
    await screen.findByTestId('cap-c-declarada');
    const insignias = estados.map((e) =>
      within(screen.getByTestId(`cap-c-${e}`)).getByText(
        { declarada: 'Declarada', en_revision: 'En revisión', validada: 'Validada', rechazada: 'Rechazada' }[e]!,
      ),
    );
    expect(insignias.map((i) => i.getAttribute('data-estado'))).toEqual(estados);
    expect(new Set(insignias.map((i) => i.className)).size).toBe(4);
    expect(new Set(insignias.map((i) => i.querySelector('svg')!.innerHTML)).size).toBe(4);
  });

  describe('«la región», no «el ecosistema» (I-6)', () => {
    // El valor del wire sigue siendo `ecosistema`; lo que cambia es lo que se
    // le dice a la persona. Ninguna de estas frases dice «sólo la región»: la
    // base no limita por región (ver `CAPABILITY_SHARED_SCOPE`).
    it('la etiqueta, el botón y el aviso de compartir dicen «la región»', async () => {
      buscar.mockResolvedValue({
        capacidades: [cap({ id: 'c-1', visibility: 'institucional' }) as never],
        total: 1,
      });
      vi.mocked(setVisibility).mockResolvedValue(
        cap({ id: 'c-1', visibility: 'ecosistema' }) as never,
      );
      render(<CapabilitiesSearch canManage={true} />);
      const fila = await screen.findByTestId('cap-c-1');

      fireEvent.click(within(fila).getByRole('button', { name: 'Compartir con la región' }));
      const aviso = await screen.findByRole('status');
      expect(aviso.textContent).toContain('Capacidad compartida con la región.');
      expect(setVisibility).toHaveBeenCalledWith('c-1', 'ecosistema');

      const despues = screen.getByTestId('cap-c-1');
      expect(within(despues).getByText(/Compartida con la región/)).toBeDefined();
      expect(within(despues).getByRole('button', { name: 'Reservar a mi institución' })).toBeDefined();
      expect(document.body.textContent).not.toMatch(/ecosistema/i);
    });

    it.each([
      ['quien gestiona', true, /compartirla con la región es un paso aparte/i],
      ['quien sólo consulta', false, /ni compartido capacidades con la región/i],
    ])('el vacío sin filtros, para %s', async (_quien, canManage, frase) => {
      buscar.mockResolvedValue({ capacidades: [], total: 0 });
      render(<CapabilitiesSearch canManage={canManage} />);
      expect(await screen.findByText(frase)).toBeDefined();
      expect(document.body.textContent).not.toMatch(/ecosistema/i);
    });

    it('el vacío con filtros', async () => {
      buscar.mockResolvedValue({ capacidades: [], total: 0 });
      render(<CapabilitiesSearch />);
      await screen.findByText(/Todavía no hay capacidades/);
      fireEvent.change(screen.getByLabelText(/Buscar/i), { target: { value: 'frío' } });
      expect(await screen.findByText(/han compartido con la región/i)).toBeDefined();
      expect(document.body.textContent).not.toMatch(/ecosistema/i);
    });
  });

  it('validar y compartir anuncian el cambio con role="status" (#345)', async () => {
    buscar.mockResolvedValue({
      capacidades: [
        cap({ id: 'c-1', validationStatus: 'declarada', visibility: 'institucional' }) as never,
      ],
      total: 1,
    });
    vi.mocked(setValidationStatus).mockResolvedValue(
      cap({ id: 'c-1', validationStatus: 'validada', visibility: 'institucional' }) as never,
    );
    render(<CapabilitiesSearch canManage={true} />);
    const fila = await screen.findByTestId('cap-c-1');
    fireEvent.click(within(fila).getByRole('button', { name: 'Validar' }));
    const aviso = await screen.findByRole('status');
    expect(aviso.textContent).toContain('Capacidad validada.');
  });

  it('con canManage=false no ofrece columna ni botones de acciones (#330)', async () => {
    buscar.mockResolvedValue({
      capacidades: [
        cap({ id: 'c-1', validationStatus: 'declarada', visibility: 'institucional' }) as never,
      ],
      total: 1,
    });
    render(<CapabilitiesSearch canManage={false} />);
    const fila = await screen.findByTestId('cap-c-1');
    expect(screen.queryByRole('columnheader', { name: 'Acciones' })).toBeNull();
    expect(within(fila).queryByRole('button', { name: 'Validar' })).toBeNull();
    expect(within(fila).queryByRole('button', { name: /reservar|compartir/i })).toBeNull();
  });

  it('quien registró la capacidad no puede validarla ella misma (#344 Punto 2, M5)', async () => {
    buscar.mockResolvedValue({
      capacidades: [
        cap({
          id: 'c-propia',
          puedeValidar: false,
          motivoNoPuedeValidar: MOTIVO_ES_LA_AUTORA,
          validationStatus: 'declarada',
          visibility: 'institucional',
        }) as never,
      ],
      total: 1,
    });
    render(<CapabilitiesSearch canManage={true} />);
    const fila = await screen.findByTestId('cap-c-propia');
    const botonValidar = within(fila).getByRole('button', { name: 'Validar' });
    expect(botonValidar).toHaveProperty('disabled', true);
    expect(within(fila).getByText(MOTIVO_ES_LA_AUTORA)).toBeDefined();
  });

  it('editar capacidad desde su fila ofrece enlace a la página de edición (I-16, #344 Punto 2)', async () => {
    buscar.mockResolvedValue({
      capacidades: [
        cap({
          id: 'c-1',
          title: 'Laboratorio original',
          subjectType: 'organizacion',
          validationStatus: 'declarada',
        }) as never,
      ],
      total: 1,
    });
    render(<CapabilitiesSearch canManage={true} />);
    const fila = await screen.findByTestId('cap-c-1');
    const enlace = within(fila).getByRole('link', { name: 'Editar' });
    expect(enlace.getAttribute('href')).toBe('/capabilities/c-1/editar');
  });

  it('no ofrece «Editar» si el API que responde no sabe editar (no manda puedeValidar)', async () => {
    // Un API anterior a `PATCH /capabilities/:id` no trae `puedeValidar` en la
    // fila. La web puede ir desplegada por delante: no ofrece una acción cuyo
    // guardado fallaría siempre (concilio del 09-10-2026, P5).
    const delApiAnterior = cap({ id: 'c-1', title: 'Laboratorio original' }) as Record<string, unknown>;
    delete delApiAnterior.puedeValidar;
    delete delApiAnterior.motivoNoPuedeValidar;
    buscar.mockResolvedValue({ capacidades: [delApiAnterior as never], total: 1 });
    render(<CapabilitiesSearch canManage={true} />);
    const fila = await screen.findByTestId('cap-c-1');
    expect(within(fila).queryByRole('link', { name: 'Editar' })).toBeNull();
    // Lo que el API anterior sí sabe hacer sigue ofrecido.
    expect(within(fila).getByRole('button', { name: 'Validar' })).toBeTruthy();
  });
});

