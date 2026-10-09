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
  createdAt: "2026-09-05T00:00:00.000Z",
  ...over,
});

beforeEach(() => {
  buscar.mockReset();
  taxonomia.mockReset();
  actualizar.mockReset();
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
    render(<CapabilitiesSearch />);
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

  it('quien registró la capacidad no puede validarla ella misma (segregación de funciones, #344 Punto 2)', async () => {
    const miUsuario = 'usuario-propio-123';
    buscar.mockResolvedValue({
      capacidades: [
        cap({
          id: 'c-propia',
          createdBy: miUsuario,
          validationStatus: 'declarada',
          visibility: 'institucional',
        }) as never,
      ],
      total: 1,
    });
    render(<CapabilitiesSearch currentIdentityId={miUsuario} />);
    const fila = await screen.findByTestId('cap-c-propia');
    const botonValidar = within(fila).getByRole('button', { name: 'Validar' });
    expect(botonValidar).toHaveProperty('disabled', true);
    expect(botonValidar.getAttribute('title')).toContain('segregación de funciones');
  });

  it('editar capacidad desde su fila abre el modal y guarda los cambios (#344 Punto 2)', async () => {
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
    actualizar.mockResolvedValue(
      cap({
        id: 'c-1',
        title: 'Laboratorio modificado',
        subjectType: 'organizacion',
      }) as never,
    );
    render(<CapabilitiesSearch />);
    const fila = await screen.findByTestId('cap-c-1');

    // Pulsar botón Editar
    fireEvent.click(within(fila).getByRole('button', { name: 'Editar' }));

    // El diálogo modal se abre con el título
    expect(await screen.findByRole('heading', { name: 'Editar capacidad' })).toBeDefined();

    // Modificar título
    const inputTitulo = screen.getByLabelText(/Título/i);
    fireEvent.change(inputTitulo, { target: { value: 'Laboratorio modificado' } });

    // Guardar cambios
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() =>
      expect(actualizar).toHaveBeenCalledWith('c-1', expect.objectContaining({
        title: 'Laboratorio modificado',
      })),
    );

    const aviso = await screen.findByRole('status');
    expect(aviso.textContent).toContain('Capacidad actualizada.');
  });
});

