/**
 * Lo que se prueba aquí es lo que distingue a esta pantalla de las demás: es la
 * única que mezcla filas propias y ajenas, y la única que recibe un campo en
 * `null` por un motivo de privacidad y no por falta de dato.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { CapabilitiesSearch } from "./CapabilitiesSearch";
import { dejarAvisoAlVolver, recogerAvisoAlVolver } from "@/lib/aviso-de-capacidad";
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
  // Deja pasar los atributos: el doble anterior se quedaba sólo con `href` y
  // tiraba el `aria-label`, así que el nombre accesible del enlace «Editar» no
  // se podía medir.
  default: ({
    href,
    children,
    ...resto
  }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...resto}>
      {children}
    </a>
  ),
}));

expect.extend(toHaveNoViolations);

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
 * MOTIVOS DE EJEMPLO. Están copiados de lo que el servidor escribía el
 * 13-10-2026 (`capability.service.ts`, en `ac64a09`) para que el ejemplo se
 * parezca a lo real; hasta ese día este fichero usaba una frase que el
 * servidor ya no escribía («…(segregación de funciones).»).
 *
 * Pero NINGUNA prueba depende de su redacción, y tiene que seguir así: la
 * pantalla no conoce estos textos, pinta el que llegue en cada fila. El API va
 * a cambiarlos (y `puedeRetirarDictamen`) para las organizaciones que no son
 * universidad; cuando lo haga, aquí no hay nada que tocar salvo, si se quiere,
 * poner al día el ejemplo.
 */
const MOTIVO_ES_LA_AUTORA =
  "No puedes validar ni rechazar una capacidad que registraste tú. " +
  "Tiene que hacerlo otra persona gestora de tu universidad.";
const MOTIVO_ES_LA_ULTIMA_EDITORA =
  "No puedes validar ni rechazar una capacidad cuyo contenido editaste tú por última vez. " +
  "Tiene que hacerlo otra persona gestora de tu universidad.";
/** P3b del concilio: con una sola gestora, el paso real es otro. */
const MOTIVO_UNA_SOLA_GESTORA =
  "No puedes validar ni rechazar una capacidad que registraste tú, y hoy tu universidad no tiene otra persona gestora que pueda hacerlo. " +
  "Pide a la administración de la plataforma que incorpore a otra persona gestora; " +
  "hasta entonces la capacidad queda sin validar.";
const MOTIVO_NO_QUITA_VALIDACION_AJENA =
  "No puedes quitar la validación que otra persona puso a una capacidad que registraste tú. " +
  "Puede quitarla quien la validó u otra persona gestora de tu universidad. " +
  "Si lo que cambió es el contenido, edítala: al guardar un cambio vuelve a «declarada».";
const MOTIVO_NO_REVIERTE_RECHAZO_AJENO =
  "No puedes revertir el rechazo que otra persona puso a una capacidad que registraste tú. " +
  "Corrige su contenido y guárdala: con un cambio vuelve a «declarada» y otra persona gestora podrá validarla.";

beforeEach(() => {
  buscar.mockReset();
  taxonomia.mockReset();
  actualizar.mockReset();
  // Sin esto la respuesta de una prueba servía a la siguiente: un botón que no
  // debía llamar a nada «funcionaba» con el doble que dejó la anterior.
  vi.mocked(setValidationStatus).mockReset();
  vi.mocked(setVisibility).mockReset();
  taxonomia.mockResolvedValue([]);
  // El aviso «al volver de editar» es de un solo uso; se vacía entre pruebas.
  recogerAvisoAlVolver(null);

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

    fireEvent.click(screen.getByRole('button', { name: /Sólo mi institución/i }));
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

  describe('cada control de fila dice de QUÉ capacidad es (gate de UI)', () => {
    // Con N capacidades había N «Editar» y N «Validar»: en la lista de enlaces
    // o de botones de un lector de pantalla, fuera de la tabla, no se sabía
    // cuál era cuál.
    const FILAS = [
      cap({ id: 'c-a', title: 'Laboratorio de suelos', puedeValidar: true }),
      cap({ id: 'c-b', title: 'Planta piloto', puedeValidar: true }),
      cap({ id: 'c-c', title: 'Sala limpia', validationStatus: 'validada', puedeRetirarDictamen: true, visibility: 'ecosistema' }),
      cap({ id: 'c-d', title: 'Cámara de frío', validationStatus: 'rechazada', puedeRetirarDictamen: true }),
    ];
    const controles = () =>
      [...screen.getAllByRole('link'), ...screen.getAllByRole('button')].filter((el) => el.closest('tr'));

    async function montar() {
      buscar.mockResolvedValue({ capacidades: FILAS as never, total: FILAS.length });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByTestId('cap-c-a');
    }

    it('el nombre accesible lleva el título de la capacidad', async () => {
      await montar();
      const a = within(screen.getByTestId('cap-c-a'));
      expect(a.getByRole('link', { name: 'Editar «Laboratorio de suelos»' }).getAttribute('href')).toBe(
        '/capabilities/c-a/editar',
      );
      expect(a.getByRole('button', { name: 'Pedir revisión «Laboratorio de suelos»' })).toBeDefined();
      expect(a.getByRole('button', { name: 'Validar «Laboratorio de suelos»' })).toBeDefined();
      expect(a.getByRole('button', { name: 'Compartir con la región «Laboratorio de suelos»' })).toBeDefined();
      const c = within(screen.getByTestId('cap-c-c'));
      expect(c.getByRole('button', { name: 'Quitar validación «Sala limpia»' })).toBeDefined();
      expect(c.getByRole('button', { name: 'Reservar a mi institución «Sala limpia»' })).toBeDefined();
      expect(
        within(screen.getByTestId('cap-c-d')).getByRole('button', { name: 'Retirar rechazo «Cámara de frío»' }),
      ).toBeDefined();
    });

    it('no hay dos controles con el mismo nombre en toda la tabla', async () => {
      await montar();
      const nombres = controles().map((el) => el.getAttribute('aria-label'));
      expect(nombres.every(Boolean)).toBe(true);
      expect(new Set(nombres).size).toBe(nombres.length);
      // Y hay con qué compararlo: dos filas con los mismos cuatro controles.
      expect(nombres.length).toBeGreaterThanOrEqual(13);
    });

    it('el texto que se ve no cambia, y el nombre accesible EMPIEZA por él (WCAG 2.5.3)', async () => {
      await montar();
      for (const el of controles()) {
        const visible = el.textContent?.trim() ?? '';
        expect(visible).not.toBe('');
        expect(visible).not.toContain('«');
        expect(el.getAttribute('aria-label')!.startsWith(`${visible} «`)).toBe(true);
      }
    });

    it('«Pedir revisión» conserva su descripción: el nombre dice cuál, la nota dice qué hace', async () => {
      await montar();
      const pedir = screen.getByRole('button', { name: 'Pedir revisión «Planta piloto»' });
      expect(document.getElementById(pedir.getAttribute('aria-describedby') ?? '')?.textContent).toMatch(
        /Pedir revisión no es validar/,
      );
    });
  });

  describe('el título de la fila es texto, y no promete un destino que no existe (gate de UI)', () => {
    it('no es un enlace ni un botón, y no lleva la clase del enlace de título de los listados', async () => {
      buscar.mockResolvedValue({ capacidades: [cap() as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      const titulo = within(fila).getByText('Laboratorio de agroindustria');
      expect(titulo.tagName).toBe('SPAN');
      expect(titulo.closest('a, button')).toBeNull();
      expect(titulo.hasAttribute('tabindex')).toBe(false);
      // `.titleLink` es para un enlace de verdad: hover azul y subrayado, y 44 px en móvil.
      expect(titulo.className).not.toMatch(/titleLink/);
      expect(titulo.className).toMatch(/tituloDeFila/);
    });

    it('su regla no tiene nada que diga «tócame»: ni hover, ni alto mínimo, ni cursor, ni subrayado', () => {
      const css = readFileSync(resolve(__dirname, 'CapabilitiesSearch.module.css'), 'utf8').replace(
        /\/\*[\s\S]*?\*\//g,
        '',
      );
      const reglas = [...css.matchAll(/([^{}]*\.tituloDeFila[^{}]*)\{([^}]*)\}/g)];
      // Una sola regla, sin pseudoclases ni variantes por ancho.
      expect(reglas.map((r) => r[1]!.trim())).toEqual(['.tituloDeFila']);
      const cuerpo = reglas[0]![2]!;
      expect(cuerpo).not.toMatch(/min-height|cursor|text-decoration|transition/);
      expect(cuerpo).toMatch(/color:\s*var\(--vt-sem-text-primary\)/);
      expect(cuerpo).toMatch(/font-weight:\s*600/);
    });
  });

  describe('quién la ve se lee en la fila, y no en texto terciario (reserva de ui-ux)', () => {
    it.each([
      ['institucional', 'Sólo mi institución'],
      ['ecosistema', 'Compartida con la región'],
    ])('una capacidad propia «%s» lo dice junto a su estado, con la clase de dato de fila', async (visibility, etiqueta) => {
      buscar.mockResolvedValue({ capacidades: [cap({ visibility }) as never], total: 1 });
      render(<CapabilitiesSearch />);
      const fila = await screen.findByTestId('cap-c-1');
      const quien = fila.querySelector('[data-quien-la-ve]') as HTMLElement;
      expect(quien.textContent).toContain(etiqueta);
      expect(quien.className).toMatch(/datoDeFila/);
      // `.visibility` es el terciario a 12 px de la hoja común de listados.
      expect(quien.className).not.toMatch(/visibility/);
    });

    it('«De otra institución» y la categoría van con la misma clase', async () => {
      buscar.mockResolvedValue({
        capacidades: [cap({ ownedByMe: false, taxonomyLabel: 'Agroindustria' }) as never],
        total: 1,
      });
      render(<CapabilitiesSearch />);
      const fila = await screen.findByTestId('cap-c-1');
      expect(within(fila).getByText(/De otra institución/).className).toMatch(/datoDeFila/);
      expect(within(fila).getByText(/Agroindustria/).className).toMatch(/datoDeFila/);
      // De una ajena no se dice quién la ve: si se ve aquí, es que está compartida.
      expect(fila.querySelector('[data-quien-la-ve]')).toBeNull();
    });

    it('la regla usa texto secundario y un tamaño de la escala, no píxeles', () => {
      const css = readFileSync(resolve(__dirname, 'CapabilitiesSearch.module.css'), 'utf8').replace(
        /\/\*[\s\S]*?\*\//g,
        '',
      );
      const regla = /\.datoDeFila\s*\{([^}]*)\}/.exec(css);
      expect(regla).not.toBeNull();
      expect(regla![1]).toMatch(/color:\s*var\(--vt-sem-text-secondary\)/);
      expect(regla![1]).toMatch(/font-size:\s*var\(--vt-type-caption\)/);
      expect(regla![1]).not.toMatch(/tertiary|\dpx/);
    });
  });

  describe('una sola palabra para lo mismo: «institución» (reserva de ui-ux)', () => {
    // La pantalla ya decía «Institución» en la columna, «De otra institución»,
    // «Sólo mi institución» y «Reservar a mi institución», y «organización» en
    // el filtro y en un vacío. Se queda la que usa el resto de la pantalla.
    //
    // Lo que NO se tocó: «Organización» como TIPO de sujeto en «De quién»
    // (organización, unidad o persona). Es otro concepto —de quién es la
    // capacidad dentro de la institución—, sale de `labels.ts` y refleja el
    // valor del wire; por eso estas pruebas miran las frases, no el documento.
    it('el filtro dice «Sólo las de mi institución»', async () => {
      buscar.mockResolvedValue({ capacidades: [cap() as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByTestId('cap-c-1');
      expect(screen.getByRole('button', { name: 'Sólo mi institución' })).toBeDefined();
      expect(screen.queryByRole('button', { name: /mi organización/i })).toBeNull();
    });

    it('el vacío con filtros dice «las de tu institución»', async () => {
      buscar.mockResolvedValue({ capacidades: [], total: 0 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByText(/Todavía no hay capacidades/);
      fireEvent.change(screen.getByLabelText(/Buscar/i), { target: { value: 'frío' } });
      expect(await screen.findByText(/Aquí se ven las de tu institución/)).toBeDefined();
      expect(screen.queryByText(/tu organización/i)).toBeNull();
    });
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
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');

      fireEvent.click(within(fila).getByRole('button', { name: /^Compartir con la región «/ }));
      const aviso = await screen.findByRole('status');
      expect(aviso.textContent).toBe(
        '«Laboratorio de agroindustria» quedó compartida con la región: ahora la ven también otras instituciones.',
      );
      expect(setVisibility).toHaveBeenCalledWith('c-1', 'ecosistema');

      const despues = screen.getByTestId('cap-c-1');
      expect(within(despues).getByText(/Compartida con la región/)).toBeDefined();
      expect(within(despues).getByRole('button', { name: /^Reservar a mi institución «/ })).toBeDefined();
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
    render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
    const fila = await screen.findByTestId('cap-c-1');
    fireEvent.click(within(fila).getByRole('button', { name: /^Validar «/ }));
    const aviso = await screen.findByRole('status');
    // Con el título: tras la acción el foco va al aviso, lejos de la fila, y
    // «Capacidad validada.» a secas no decía cuál.
    expect(aviso.textContent).toBe('«Laboratorio de agroindustria» quedó validada.');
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
    expect(within(fila).queryByRole('button', { name: /^Validar «/ })).toBeNull();
    expect(within(fila).queryByRole('button', { name: /reservar|compartir/i })).toBeNull();
  });

  describe('los controles de validación los decide el servidor (#344 punto 2, I-14 e I-15)', () => {
    /** Una sola fila propia, con quien gestiona mirando. */
    async function filaCon(over: Record<string, unknown>) {
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1', ...over }) as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      return screen.findByTestId('cap-c-1');
    }
    const botones = (fila: HTMLElement) =>
      within(fila)
        .queryAllByRole('button')
        .map((b) => b.textContent);
    /** Ningún control de la fila está apagado: o se ofrece, o no está. */
    const ningunoApagado = (fila: HTMLElement) =>
      within(fila)
        .queryAllByRole('button')
        .every((b) => !(b as HTMLButtonElement).disabled);

    it('quien registró la capacidad no la valida: no hay botón, y se lee el motivo del servidor', async () => {
      const fila = await filaCon({ puedeValidar: false, motivoNoPuedeValidar: MOTIVO_ES_LA_AUTORA });
      // Ni botón apagado ni botón que dará 403: no hay botón, y se lee por qué.
      expect(within(fila).queryByRole('button', { name: /^Validar «/ })).toBeNull();
      expect(within(fila).getByText(MOTIVO_ES_LA_AUTORA)).toBeDefined();
      expect(ningunoApagado(fila)).toBe(true);
    });

    it('quien la editó por última vez tampoco, también «en revisión»', async () => {
      const fila = await filaCon({
        validationStatus: 'en_revision',
        puedeValidar: false,
        motivoNoPuedeValidar: MOTIVO_ES_LA_ULTIMA_EDITORA,
      });
      expect(within(fila).queryByRole('button', { name: /^Validar «/ })).toBeNull();
      expect(within(fila).getByText(MOTIVO_ES_LA_ULTIMA_EDITORA)).toBeDefined();
    });

    it('con una sola gestora, el motivo dice el paso real: que la plataforma incorpore a otra (P3b)', async () => {
      const fila = await filaCon({ puedeValidar: false, motivoNoPuedeValidar: MOTIVO_UNA_SOLA_GESTORA });
      expect(within(fila).getByText(MOTIVO_UNA_SOLA_GESTORA)).toBeDefined();
    });

    it.each(['declarada', 'en_revision'])(
      'otra gestora sí valida una capacidad «%s»: hay botón y no hay motivo',
      async (validationStatus) => {
        vi.mocked(setValidationStatus).mockResolvedValue(
          cap({ id: 'c-1', validationStatus: 'validada', puedeRetirarDictamen: true }) as never,
        );
        const fila = await filaCon({ validationStatus, puedeValidar: true });
        expect(fila.querySelector('[data-motivo]')).toBeNull();
        fireEvent.click(within(fila).getByRole('button', { name: /^Validar «/ }));
        await screen.findByRole('status');
        expect(setValidationStatus).toHaveBeenCalledWith('c-1', 'validada');
      },
    );

    it('«Quitar validación» se ofrece a quien puede retirar el dictamen, y devuelve a «declarada»', async () => {
      vi.mocked(setValidationStatus).mockResolvedValue(
        cap({ id: 'c-1', validationStatus: 'declarada' }) as never,
      );
      const fila = await filaCon({
        validationStatus: 'validada',
        puedeValidar: true,
        puedeRetirarDictamen: true,
      });
      // Sobre una validada no se ofrece «Validar»: ya lo está.
      expect(botones(fila)).toEqual(['Quitar validación', 'Compartir con la región']);
      fireEvent.click(within(fila).getByRole('button', { name: /^Quitar validación «/ }));
      const aviso = await screen.findByRole('status');
      expect(setValidationStatus).toHaveBeenCalledWith('c-1', 'declarada');
      expect(aviso.textContent).toBe(
        'Se quitó la validación de «Laboratorio de agroindustria»: volvió a «Declarada».',
      );
    });

    it('la autora NO quita la validación que puso otra persona: no hay botón que dará 403', async () => {
      const fila = await filaCon({
        validationStatus: 'validada',
        puedeValidar: false,
        motivoNoPuedeValidar: MOTIVO_ES_LA_AUTORA,
        puedeRetirarDictamen: false,
        motivoNoPuedeRetirarDictamen: MOTIVO_NO_QUITA_VALIDACION_AJENA,
      });
      expect(within(fila).queryByRole('button', { name: /^Quitar validación «/ })).toBeNull();
      expect(within(fila).queryByRole('button', { name: /^Validar «/ })).toBeNull();
      // Se lee el motivo de ESTA acción, no el de validar: el que dice qué hacer.
      expect(within(fila).getByText(MOTIVO_NO_QUITA_VALIDACION_AJENA)).toBeDefined();
      expect(within(fila).queryByText(MOTIVO_ES_LA_AUTORA)).toBeNull();
      expect(ningunoApagado(fila)).toBe(true);
      // Lo que no es un dictamen sigue a mano: editar y cambiar la visibilidad.
      expect(within(fila).getByRole('link', { name: /^Editar «/ })).toBeDefined();
      expect(botones(fila)).toEqual(['Compartir con la región']);
    });

    it('la autora NO revierte el rechazo de otra persona: no hay botón, y el motivo dice que corrija el contenido', async () => {
      const fila = await filaCon({
        validationStatus: 'rechazada',
        puedeValidar: false,
        motivoNoPuedeValidar: MOTIVO_ES_LA_AUTORA,
        puedeRetirarDictamen: false,
        motivoNoPuedeRetirarDictamen: MOTIVO_NO_REVIERTE_RECHAZO_AJENO,
      });
      expect(within(fila).queryByRole('button', { name: /rechazo|validar/i })).toBeNull();
      expect(within(fila).getByText(MOTIVO_NO_REVIERTE_RECHAZO_AJENO)).toBeDefined();
      expect(within(fila).getByRole('link', { name: /^Editar «/ })).toBeDefined();
    });

    it('quien puede retirar un rechazo lo retira, y la capacidad vuelve a «declarada»', async () => {
      vi.mocked(setValidationStatus).mockResolvedValue(
        cap({ id: 'c-1', validationStatus: 'declarada' }) as never,
      );
      const fila = await filaCon({
        validationStatus: 'rechazada',
        puedeValidar: true,
        puedeRetirarDictamen: true,
      });
      fireEvent.click(within(fila).getByRole('button', { name: /^Retirar rechazo «/ }));
      const aviso = await screen.findByRole('status');
      expect(setValidationStatus).toHaveBeenCalledWith('c-1', 'declarada');
      expect(aviso.textContent).toBe(
        'Se retiró el rechazo de «Laboratorio de agroindustria»: volvió a «Declarada».',
      );
    });

    it('nunca hay a la vez un botón de validación y un motivo en la misma fila', async () => {
      const casos = [
        { validationStatus: 'declarada', puedeValidar: true },
        { validationStatus: 'declarada', puedeValidar: false, motivoNoPuedeValidar: MOTIVO_ES_LA_AUTORA },
        { validationStatus: 'validada', puedeRetirarDictamen: true },
        {
          validationStatus: 'validada',
          puedeRetirarDictamen: false,
          motivoNoPuedeRetirarDictamen: MOTIVO_NO_QUITA_VALIDACION_AJENA,
        },
      ];
      buscar.mockResolvedValue({
        capacidades: casos.map((c, i) => cap({ id: `c-${i}`, ...c }) as never),
        total: casos.length,
      });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByTestId('cap-c-0');
      for (let i = 0; i < casos.length; i += 1) {
        const fila = screen.getByTestId(`cap-c-${i}`);
        const hayBoton =
          within(fila).queryByRole('button', { name: /^(Validar|Quitar validación|Retirar rechazo) «/ }) !== null;
        const hayMotivo = fila.querySelector('[data-motivo]') !== null;
        expect([i, hayBoton !== hayMotivo]).toEqual([i, true]);
      }
    });

    it('si el servidor dice que no y no da motivo, no se inventa una causa: se dice qué hacer', async () => {
      const fila = await filaCon({ puedeValidar: false, motivoNoPuedeValidar: null });
      expect(within(fila).queryByRole('button', { name: /^Validar «/ })).toBeNull();
      expect(
        within(fila).getByText(/no dijo por qué\. Vuelve a cargar la página; si sigue igual, avisa/),
      ).toBeDefined();
    });

    describe('si el servidor no dice si se puede, no se ofrece (campo ausente)', () => {
      // `undefined` es un API que no sabe quién puede dictaminar. Hasta el
      // 13-10-2026 la web lo leía como «se puede»: el botón salía, y sobre un
      // API anterior la autora validaba lo suyo.
      /** Una fila propia tal como la mandaría un API sin esos campos. */
      async function filaSin(campos: string[], over: Record<string, unknown>) {
        const fila = cap({ id: 'c-1', ...over }) as Record<string, unknown>;
        for (const campo of campos) delete fila[campo];
        buscar.mockResolvedValue({ capacidades: [fila as never], total: 1 });
        render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
        return screen.findByTestId('cap-c-1');
      }

      it.each(['validada', 'rechazada'])(
        'una «%s» sin `puedeRetirarDictamen`: ni botón de retirar ni motivo',
        async (validationStatus) => {
          const fila = await filaSin(['puedeRetirarDictamen', 'motivoNoPuedeRetirarDictamen'], {
            validationStatus,
            puedeValidar: true,
          });
          expect(
            within(fila).queryByRole('button', { name: /Quitar validación|Retirar rechazo|Validar/ }),
          ).toBeNull();
          // Tampoco se inventa un motivo: el servidor no dijo que no.
          expect(fila.querySelector('[data-motivo]')).toBeNull();
        },
      );

      it.each(['declarada', 'en_revision'])(
        'una «%s» sin `puedeValidar`: ni «Validar» ni motivo',
        async (validationStatus) => {
          const fila = await filaSin(['puedeValidar', 'motivoNoPuedeValidar'], { validationStatus });
          expect(within(fila).queryByRole('button', { name: /^Validar «/ })).toBeNull();
          expect(fila.querySelector('[data-motivo]')).toBeNull();
        },
      );

      it('cada botón mira SU campo: `puedeRetirarDictamen: true` no responde por «Validar»', async () => {
        // (El caso inverso —`puedeValidar: true` sobre una validada sin el otro
        // campo— es el primero de arriba.)
        const fila = await filaSin(['puedeValidar', 'motivoNoPuedeValidar'], {
          validationStatus: 'declarada',
          puedeRetirarDictamen: true,
        });
        expect(within(fila).queryByRole('button', { name: /^Validar «/ })).toBeNull();
      });

      it('lo que no es un dictamen —cambiar la visibilidad— sigue a mano', async () => {
        const fila = await filaSin(
          ['puedeValidar', 'motivoNoPuedeValidar', 'puedeRetirarDictamen', 'motivoNoPuedeRetirarDictamen'],
          {},
        );
        expect(botones(fila)).toEqual(['Compartir con la región']);
      });
    });

    it('sin el permiso por rol no hay ni botón ni motivo, diga lo que diga la fila', async () => {
      buscar.mockResolvedValue({
        capacidades: [
          cap({
            id: 'c-1',
            validationStatus: 'validada',
            puedeRetirarDictamen: false,
            motivoNoPuedeRetirarDictamen: MOTIVO_NO_QUITA_VALIDACION_AJENA,
          }) as never,
        ],
        total: 1,
      });
      render(<CapabilitiesSearch canManage={false} />);
      const fila = await screen.findByTestId('cap-c-1');
      expect(within(fila).queryAllByRole('button')).toHaveLength(0);
      expect(fila.querySelector('[data-motivo]')).toBeNull();
    });

    it('sobre una capacidad ajena no hay nada, aunque quien mira gestione su casa', async () => {
      buscar.mockResolvedValue({
        capacidades: [
          cap({ id: 'c-1', ownedByMe: false, puedeValidar: false, puedeRetirarDictamen: false }) as never,
        ],
        total: 1,
      });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      expect(within(fila).queryAllByRole('button')).toHaveLength(0);
      expect(within(fila).queryAllByRole('link')).toHaveLength(0);
      expect(fila.querySelector('[data-motivo]')).toBeNull();
    });
  });

  describe('pedir revisión tiene control en pantalla, y dice que no es validar (I-15)', () => {
    const NOTA = /Pedir revisión no es validar: deja la capacidad «En revisión», y sigue sin validar\. Si no puedes validarla tú, su fila dice por qué\./;
    /*
     * Lo que la web NO dice con palabras propias: la regla de quién valida es
     * del servidor y llega redactada en cada fila. Hasta el 13-10-2026 la nota
     * y dos ramas del aviso la repetían, y decían «tu universidad».
     */
    const REGLA_CON_PALABRAS_PROPIAS = /universidad|gestor|registr|edit[oó]/i;
    /*
     * Ni promete que alguien la vaya a validar (H-5 del CONTRA): el servidor lo
     * niega para una capacidad sin autora y para una universidad con una sola
     * gestora. Lo cierto siempre es que queda sin validar.
     */
    const PROMETE_QUE_ALGUIEN_VALIDARA = /otra persona|tiene que validarla|tendrá que|a la espera de que|quién tiene que/i;

    it('la nota no enuncia la regla ni nombra el tipo de organización: remite a la fila', async () => {
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByTestId('cap-c-1');
      const nota = screen.getByText(NOTA);
      expect(nota.textContent).not.toMatch(REGLA_CON_PALABRAS_PROPIAS);
      expect(nota.textContent).not.toMatch(PROMETE_QUE_ALGUIEN_VALIDARA);
    });

    it('si el servidor dice que no puede y no da motivo, el aviso no inventa la regla ni promete que alguien la valide', async () => {
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      vi.mocked(setValidationStatus).mockResolvedValue(
        cap({ id: 'c-1', validationStatus: 'en_revision', puedeValidar: false, motivoNoPuedeValidar: null }) as never,
      );
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      fireEvent.click(within(fila).getByRole('button', { name: /^Pedir revisión «/ }));
      const aviso = await screen.findByRole('status');
      expect(aviso.textContent).toBe(
        'Se pidió la revisión de «Laboratorio de agroindustria». Todavía no está validada: queda «En revisión».',
      );
      expect(aviso.textContent).not.toMatch(REGLA_CON_PALABRAS_PROPIAS);
      expect(aviso.textContent).not.toMatch(PROMETE_QUE_ALGUIEN_VALIDARA);
    });

    it('la autora puede pedir revisión de lo suyo, aunque no pueda validarlo', async () => {
      buscar.mockResolvedValue({
        capacidades: [
          cap({ id: 'c-1', puedeValidar: false, motivoNoPuedeValidar: MOTIVO_ES_LA_AUTORA }) as never,
        ],
        total: 1,
      });
      vi.mocked(setValidationStatus).mockResolvedValue(
        cap({
          id: 'c-1',
          validationStatus: 'en_revision',
          puedeValidar: false,
          motivoNoPuedeValidar: MOTIVO_ES_LA_AUTORA,
        }) as never,
      );
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      // Un botón de verdad, no una fila clicable ni un enlace.
      const pedir = within(fila).getByRole('button', { name: /^Pedir revisión «/ });
      expect(pedir.tagName).toBe('BUTTON');
      expect(within(fila).queryByRole('button', { name: /^Validar «/ })).toBeNull();

      fireEvent.click(pedir);
      const aviso = await screen.findByRole('status');
      expect(setValidationStatus).toHaveBeenCalledWith('c-1', 'en_revision');
      // Qué pasó, que NO quedó validada, y quién la validará —con las palabras
      // del servidor, que es quien sabe si hay otra persona gestora—.
      expect(aviso.textContent).toBe(
        'Se pidió la revisión de «Laboratorio de agroindustria». Todavía no está validada: queda «En revisión». ' +
          MOTIVO_ES_LA_AUTORA,
      );

      const despues = screen.getByTestId('cap-c-1');
      expect(within(despues).getByText('En revisión')).toBeDefined();
      // Ya está pedida: el botón no se queda para pulsarlo otra vez.
      expect(within(despues).queryByRole('button', { name: /^Pedir revisión «/ })).toBeNull();
    });

    it('con una sola gestora, el aviso dice el paso real y no promete a nadie (P3b)', async () => {
      buscar.mockResolvedValue({
        capacidades: [
          cap({ id: 'c-1', puedeValidar: false, motivoNoPuedeValidar: MOTIVO_UNA_SOLA_GESTORA }) as never,
        ],
        total: 1,
      });
      vi.mocked(setValidationStatus).mockResolvedValue(
        cap({
          id: 'c-1',
          validationStatus: 'en_revision',
          puedeValidar: false,
          motivoNoPuedeValidar: MOTIVO_UNA_SOLA_GESTORA,
        }) as never,
      );
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      fireEvent.click(within(fila).getByRole('button', { name: /^Pedir revisión «/ }));
      const aviso = await screen.findByRole('status');
      expect(aviso.textContent).toContain(
        'Pide a la administración de la plataforma que incorpore a otra persona gestora',
      );
    });

    it('otra gestora también puede pedirla, y el aviso le dice que puede validarla ella', async () => {
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1', puedeValidar: true }) as never], total: 1 });
      vi.mocked(setValidationStatus).mockResolvedValue(
        cap({ id: 'c-1', validationStatus: 'en_revision', puedeValidar: true }) as never,
      );
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      fireEvent.click(within(fila).getByRole('button', { name: /^Pedir revisión «/ }));
      const aviso = await screen.findByRole('status');
      expect(aviso.textContent).toBe(
        'Se pidió la revisión de «Laboratorio de agroindustria». Todavía no está validada: queda «En revisión». ' +
          'Puedes validarla tú desde su fila.',
      );
      expect(aviso.textContent).not.toMatch(REGLA_CON_PALABRAS_PROPIAS);
      // Y el botón de validar sigue en la fila.
      expect(within(screen.getByTestId('cap-c-1')).getByRole('button', { name: /^Validar «/ })).toBeDefined();
    });

    it('el botón lleva como descripción accesible que pedir revisión no es validar, y dónde se lee quién validará', async () => {
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      const pedir = within(fila).getByRole('button', { name: /^Pedir revisión «/ });
      const nota = document.getElementById(pedir.getAttribute('aria-describedby') ?? '');
      expect(nota?.textContent).toMatch(NOTA);
      // Y está a la vista, no sólo para el lector de pantalla.
      expect(screen.getByText(NOTA)).toBeDefined();
    });

    it.each(['en_revision', 'validada', 'rechazada'])(
      'una capacidad «%s» no ofrece pedir revisión: sólo se pide desde «declarada»',
      async (validationStatus) => {
        buscar.mockResolvedValue({
          capacidades: [cap({ id: 'c-1', validationStatus, puedeRetirarDictamen: true }) as never],
          total: 1,
        });
        render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
        const fila = await screen.findByTestId('cap-c-1');
        expect(within(fila).queryByRole('button', { name: /^Pedir revisión «/ })).toBeNull();
        // Sin botón que la necesite, la nota no ocupa la pantalla.
        expect(screen.queryByText(NOTA)).toBeNull();
      },
    );

    it('quien no gestiona no ve ni el botón ni la nota', async () => {
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      render(<CapabilitiesSearch canManage={false} />);
      const fila = await screen.findByTestId('cap-c-1');
      expect(within(fila).queryByRole('button', { name: /^Pedir revisión «/ })).toBeNull();
      expect(screen.queryByText(NOTA)).toBeNull();
    });

    it('sobre una capacidad «declarada» de otra institución no se ofrece', async () => {
      buscar.mockResolvedValue({
        capacidades: [cap({ id: 'c-1', ownedByMe: false }) as never],
        total: 1,
      });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      expect(within(fila).queryByRole('button', { name: /^Pedir revisión «/ })).toBeNull();
      expect(screen.queryByText(NOTA)).toBeNull();
    });
  });

  describe('cuando una acción falla: qué pasó y qué hacer, sin códigos (#344, criterio 7)', () => {
    /** El error tal como lo arma `services/api.ts` con la respuesta del API. */
    const errorDelApi = (mensaje: string, status: number, code: string) =>
      Object.assign(new Error(mensaje), {
        code,
        status,
        details: [{ field: 'status' }],
        correlationId: '7f3c2b1a-0000-4000-8000-00000000c0de',
      });

    it('un 403 muestra qué se intentó, el motivo del servidor con sus palabras, y qué hacer', async () => {
      // El listado se cargó cuando todavía podía; entretanto alguien validó.
      vi.mocked(setValidationStatus).mockRejectedValue(
        errorDelApi(MOTIVO_NO_QUITA_VALIDACION_AJENA, 403, 'VT_AUTH_FORBIDDEN'),
      );
      buscar.mockResolvedValue({
        capacidades: [cap({ id: 'c-1', validationStatus: 'validada', puedeRetirarDictamen: true }) as never],
        total: 1,
      });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      fireEvent.click(within(fila).getByRole('button', { name: /^Quitar validación «/ }));

      const alerta = await screen.findByRole('alert');
      const texto = alerta.textContent ?? '';
      expect(texto).toContain('No se pudo quitar la validación de «Laboratorio de agroindustria».');
      expect(texto).toContain(MOTIVO_NO_QUITA_VALIDACION_AJENA);
      expect(texto).toContain('actualízalo para ver cómo quedó');
      expect(within(alerta).getByRole('button', { name: 'Actualizar el listado' })).toBeDefined();
      // Nada de lo que viaja con el error y no es para la persona.
      expect(texto).not.toMatch(/VT_[A-Z_]+/);
      expect(texto).not.toContain('403');
      expect(texto).not.toContain('c0de');
      expect(texto).not.toContain('c-1');
      // Y la fila no se pinta como si hubiera salido bien.
      expect(within(screen.getByTestId('cap-c-1')).getByText('Validada')).toBeDefined();
      expect(screen.queryByRole('status')).toBeNull();
    });

    it('si falla compartir, dice cómo quedó: sigue visible sólo para la institución', async () => {
      vi.mocked(setVisibility).mockRejectedValue(
        errorDelApi('Esa capacidad no existe o no está disponible.', 404, 'VT_NOT_FOUND'),
      );
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      fireEvent.click(within(fila).getByRole('button', { name: /^Compartir con la región «/ }));
      const texto = (await screen.findByRole('alert')).textContent ?? '';
      expect(texto).toContain(
        'No se pudo compartir «Laboratorio de agroindustria» con la región: sigue visible sólo para tu institución.',
      );
      expect(texto).toContain('Esa capacidad no existe o no está disponible.');
      expect(texto).not.toMatch(/VT_[A-Z_]+|404/);
    });

    it('si lo lanzado no trae mensaje, al menos dice qué hacer', async () => {
      vi.mocked(setValidationStatus).mockRejectedValue('boom');
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      fireEvent.click(within(fila).getByRole('button', { name: /^Validar «/ }));
      const texto = (await screen.findByRole('alert')).textContent ?? '';
      expect(texto).toContain('No se pudo validar «Laboratorio de agroindustria».');
      expect(texto).toContain('Inténtalo de nuevo en un momento.');
      expect(texto).not.toContain('boom');
    });

    it('«Actualizar el listado» lo vuelve a pedir, quita el error y deja el foco en el aviso', async () => {
      vi.mocked(setValidationStatus).mockRejectedValue(
        errorDelApi(MOTIVO_ES_LA_ULTIMA_EDITORA, 403, 'VT_AUTH_FORBIDDEN'),
      );
      buscar.mockResolvedValueOnce({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      // Lo que el servidor dice AHORA: ya no puede validarla.
      buscar.mockResolvedValue({
        capacidades: [
          cap({ id: 'c-1', puedeValidar: false, motivoNoPuedeValidar: MOTIVO_ES_LA_ULTIMA_EDITORA }) as never,
        ],
        total: 1,
      });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      fireEvent.click(within(fila).getByRole('button', { name: /^Validar «/ }));
      const alerta = await screen.findByRole('alert');
      const pedidas = buscar.mock.calls.length;

      const actualizar = within(alerta).getByRole('button', { name: 'Actualizar el listado' });
      actualizar.focus();
      fireEvent.click(actualizar);

      await waitFor(() =>
        expect(screen.getByText(/Listado actualizado: cada capacidad aparece como está ahora\./)).toBeDefined(),
      );
      expect(buscar.mock.calls.length).toBe(pedidas + 1);
      expect(screen.queryByRole('alert')).toBeNull();
      // El botón pulsado ya no existe: el foco está en el aviso, no en <body>.
      expect(document.activeElement).not.toBe(document.body);
      expect((document.activeElement as HTMLElement).getAttribute('tabindex')).toBe('-1');
      // Y la fila refleja lo que el servidor permite ahora.
      const despues = await screen.findByTestId('cap-c-1');
      expect(within(despues).queryByRole('button', { name: /^Validar «/ })).toBeNull();
      expect(within(despues).getByText(MOTIVO_ES_LA_ULTIMA_EDITORA)).toBeDefined();
    });

    it('«Actualizando el listado…» no se pinta como éxito mientras está en vuelo: neutro hasta saber cómo acaba (H-12)', async () => {
      vi.mocked(setValidationStatus).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
      buscar.mockResolvedValueOnce({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      let responder: (r: never) => void = () => {};
      buscar.mockReturnValueOnce(
        new Promise((resolver) => {
          responder = resolver as (r: never) => void;
        }) as never,
      );
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      fireEvent.click(within(fila).getByRole('button', { name: /^Validar «/ }));
      const alerta = await screen.findByRole('alert');
      fireEvent.click(within(alerta).getByRole('button', { name: 'Actualizar el listado' }));

      // En vuelo: se dice, pero sin el verde de «hecho».
      const enVuelo = await screen.findByText('Actualizando el listado…');
      expect(enVuelo.getAttribute('role')).toBe('status');
      expect(enVuelo.getAttribute('data-aviso-de-accion')).toBe('en-curso');
      expect(enVuelo.className).toMatch(/enCurso/);
      expect(enVuelo.className).not.toMatch(/hecho/);

      // Cuando vuelve bien, entonces sí.
      responder({ capacidades: [cap({ id: 'c-1' })], total: 1 } as never);
      const listo = await screen.findByText(/Listado actualizado/);
      expect(listo.getAttribute('data-aviso-de-accion')).toBe('hecho');
      expect(listo.className).toMatch(/hecho/);
      expect(listo.className).not.toMatch(/enCurso/);
    });

    it('la regla de «en curso» no usa ningún token de éxito', () => {
      const css = readFileSync(resolve(__dirname, 'CapabilitiesSearch.module.css'), 'utf8').replace(
        /\/\*[\s\S]*?\*\//g,
        '',
      );
      const regla = /\.enCurso\s*\{([^}]*)\}/.exec(css);
      expect(regla).not.toBeNull();
      expect(regla![1]).not.toMatch(/success/);
      expect(regla![1]).toMatch(/--vt-sem-text-primary/);
    });

    it('el resultado de una acción hecha sí va con el estilo de «hecho»', async () => {
      vi.mocked(setValidationStatus).mockResolvedValue(
        cap({ id: 'c-1', validationStatus: 'validada', puedeRetirarDictamen: true }) as never,
      );
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      fireEvent.click(within(fila).getByRole('button', { name: /^Validar «/ }));
      const hecho = await screen.findByText(/quedó validada/);
      expect(hecho.getAttribute('data-aviso-de-accion')).toBe('hecho');
    });

    it('si actualizar también falla, lo dice el fallo de carga y no queda un «actualizando» colgado', async () => {
      vi.mocked(setValidationStatus).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
      buscar.mockResolvedValueOnce({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      buscar.mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      fireEvent.click(within(fila).getByRole('button', { name: /^Validar «/ }));
      const alerta = await screen.findByRole('alert');
      fireEvent.click(within(alerta).getByRole('button', { name: 'Actualizar el listado' }));

      await waitFor(() =>
        expect(screen.getByText('No se pudieron buscar las capacidades.')).toBeDefined(),
      );
      expect(screen.queryByText(/Actualizando el listado/)).toBeNull();
      expect(screen.queryByText(/Listado actualizado/)).toBeNull();
    });
  });

  describe('al volver de editar, el listado dice qué pasó y qué hacer (criterio 2; concilio, P1)', () => {
    const avisoAlVolver = () => document.querySelector('[data-aviso-al-volver]') as HTMLElement | null;
    /** Monta el listado como si se llegara de la página de edición con ese aviso. */
    async function volverCon(aviso: Parameters<typeof dejarAvisoAlVolver>[0]) {
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      dejarAvisoAlVolver(aviso, 'm-1');
      const montado = render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByTestId('cap-c-1');
      return montado;
    }

    it('si la edición anuló un sello: un aviso visible, con icono, qué pasó y qué hacer', async () => {
      await volverCon({ tipo: 'sello_anulado', titulo: 'Laboratorio de suelos', compartida: false });
      const aviso = avisoAlVolver()!;
      expect(aviso.getAttribute('role')).toBe('status');
      // Qué pasó.
      expect(aviso.textContent).toContain('Se anuló la validación o el rechazo de «Laboratorio de suelos»');
      expect(aviso.textContent).toContain('lo que se había validado o rechazado era el texto anterior');
      expect(aviso.textContent).toContain('volvió a «Declarada»');
      // Qué hacer.
      expect(aviso.textContent).toContain('queda sin validar');
      expect(aviso.textContent).toContain(
        'Su fila dice si puedes validarla o por qué no, y desde ahí se puede pedir revisión.',
      );
      // No promete que otra persona la vaya a validar: puede no haberla (H-5).
      expect(aviso.textContent).not.toMatch(/otra persona|tiene que validarla|tendrá que/i);
      // El color no va solo: icono decorativo y título.
      expect(aviso.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      // Y no es el párrafo gris de «lista cortada» ni el de un motivo.
      expect(aviso.className).toMatch(/alVolverAnulo/);
      // No nombra el tipo de organización ni el rol: vale para cualquiera.
      expect(aviso.textContent).not.toMatch(/universidad|gestor/i);
    });

    it('si anuló una revisión pedida, lo dice y dice que hay que volver a pedirla', async () => {
      await volverCon({ tipo: 'revision_anulada', titulo: 'Laboratorio de suelos', compartida: false });
      const aviso = avisoAlVolver()!;
      expect(aviso.textContent).toContain('Se anuló la revisión pedida para «Laboratorio de suelos»');
      expect(aviso.textContent).toContain('vuelve a pedir revisión desde su fila');
      expect(aviso.className).toMatch(/alVolverAnulo/);
    });

    it('un código de anulación que la web no conoce avisa sin inventar qué fue', async () => {
      await volverCon({ tipo: 'anulacion', titulo: 'Laboratorio de suelos', compartida: false });
      const aviso = avisoAlVolver()!;
      expect(aviso.textContent).toContain('«Laboratorio de suelos» volvió a «Declarada»');
      expect(aviso.textContent).not.toMatch(/validación o el rechazo|revisión pedida/);
    });

    it.each([
      [false, 'Sigue visible sólo para tu institución.'],
      [true, 'Sigue compartida con la región: las demás instituciones ya ven el cambio.'],
    ])('si no anuló nada (compartida: %s): confirma el guardado y dice quién la ve, sin aviso de anulación', async (compartida, quienLaVe) => {
      await volverCon({ tipo: 'guardada', titulo: 'Laboratorio de suelos', compartida });
      const aviso = avisoAlVolver()!;
      expect(aviso.textContent).toBe(`Se guardaron los cambios de «Laboratorio de suelos»${quienLaVe}`);
      expect(aviso.className).toMatch(/alVolverGuardo/);
      expect(aviso.className).not.toMatch(/alVolverAnulo/);
      expect(document.body.textContent).not.toMatch(/anul/i);
    });

    it('si el servidor no dijo qué pasó y el estado cambió: no dice «guardada» a secas, ni afirma una anulación (H-1)', async () => {
      await volverCon({ tipo: 'estado_cambio', titulo: 'Laboratorio de suelos', compartida: false });
      const aviso = avisoAlVolver()!;
      expect(aviso.textContent).toBe(
        'Se guardaron los cambios de «Laboratorio de suelos», y su estado de validación cambió' +
          'El servidor no dijo qué pasó con la validación que tenía. ' +
          'Mira su fila para ver cómo quedó y qué puedes hacer ahora.',
      );
      // Advertencia, no éxito: hay algo que mirar.
      expect(aviso.className).toMatch(/alVolverAnulo/);
      expect(aviso.textContent).not.toMatch(/Se anuló/);
    });

    it('al volver de REGISTRAR: dice que se registró, cómo queda y quién la ve', async () => {
      // Antes «Registrar capacidad» volvía al listado sin decir nada.
      await volverCon({ tipo: 'registrada', titulo: 'Laboratorio de suelos', compartida: false });
      const aviso = avisoAlVolver()!;
      expect(aviso.getAttribute('role')).toBe('status');
      expect(aviso.textContent).toBe(
        'Se registró «Laboratorio de suelos»' +
          'Queda «Declarada» y visible sólo para tu institución. ' +
          'Validarla y compartirla con la región son pasos aparte, desde su fila.',
      );
      expect(aviso.className).toMatch(/alVolverGuardo/);
      expect(aviso.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    });

    describe('el aviso es del contexto que lo dejó (H-4 del CONTRA)', () => {
      const AVISO = { tipo: 'sello_anulado' as const, titulo: 'Laboratorio de suelos', compartida: false };

      it('si se llega con OTRA membresía —se cambió de contexto tras guardar— no se pinta', async () => {
        buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
        dejarAvisoAlVolver(AVISO, 'm-de-la-universidad');
        render(<CapabilitiesSearch canManage={true} membershipId="m-de-la-secretaria" />);
        await screen.findByTestId('cap-c-1');
        expect(avisoAlVolver()).toBeNull();
        // Ni el título de una capacidad que desde aquí quizá ni se ve.
        expect(document.body.textContent).not.toContain('Laboratorio de suelos');
        // Y el foco no se movió a un aviso que no existe.
        expect(document.activeElement).toBe(document.body);
      });

      it('y no reaparece al volver al contexto que lo dejó: se descartó', async () => {
        buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
        dejarAvisoAlVolver(AVISO, 'm-de-la-universidad');
        const ajeno = render(<CapabilitiesSearch canManage={true} membershipId="m-de-la-secretaria" />);
        await screen.findByTestId('cap-c-1');
        ajeno.unmount();

        render(<CapabilitiesSearch canManage={true} membershipId="m-de-la-universidad" />);
        await screen.findByTestId('cap-c-1');
        expect(avisoAlVolver()).toBeNull();
      });

      it('sin saber con qué membresía se llega, no se pinta', async () => {
        buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
        dejarAvisoAlVolver(AVISO, 'm-de-la-universidad');
        render(<CapabilitiesSearch canManage />);
        await screen.findByTestId('cap-c-1');
        expect(avisoAlVolver()).toBeNull();
      });

      it('con la misma membresía, sí', async () => {
        buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
        dejarAvisoAlVolver(AVISO, 'm-de-la-universidad');
        render(<CapabilitiesSearch canManage={true} membershipId="m-de-la-universidad" />);
        await screen.findByTestId('cap-c-1');
        expect(avisoAlVolver()).not.toBeNull();
      });
    });

    it('sin venir de editar no hay aviso', async () => {
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByTestId('cap-c-1');
      expect(avisoAlVolver()).toBeNull();
    });

    it('no reaparece al recargar: es de un solo uso', async () => {
      const primera = await volverCon({ tipo: 'sello_anulado', titulo: 'Laboratorio de suelos', compartida: false });
      expect(avisoAlVolver()).not.toBeNull();
      primera.unmount();

      // La recarga: el listado se monta de nuevo, sin pasar por la edición.
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByTestId('cap-c-1');
      expect(avisoAlVolver()).toBeNull();
    });

    it('el foco va al aviso: se llega de otra página y es lo primero que hay que leer', async () => {
      await volverCon({ tipo: 'sello_anulado', titulo: 'Laboratorio de suelos', compartida: false });
      await waitFor(() => expect(document.activeElement).not.toBe(document.body));
      const foco = document.activeElement as HTMLElement;
      expect(foco.getAttribute('tabindex')).toBe('-1');
      expect(foco.contains(avisoAlVolver())).toBe(true);
    });

    it('sin aviso que leer, el foco no se mueve al montar', async () => {
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByTestId('cap-c-1');
      expect(document.activeElement).toBe(document.body);
    });

    it('deja paso al resultado de la acción siguiente: «pide revisión» no sigue ahí tras pedirla', async () => {
      vi.mocked(setValidationStatus).mockResolvedValue(
        cap({ id: 'c-1', validationStatus: 'en_revision' }) as never,
      );
      await volverCon({ tipo: 'sello_anulado', titulo: 'Laboratorio de agroindustria', compartida: false });
      fireEvent.click(
        within(screen.getByTestId('cap-c-1')).getByRole('button', { name: /^Pedir revisión «/ }),
      );
      await screen.findByText(/Se pidió la revisión de «Laboratorio de agroindustria»/);
      expect(avisoAlVolver()).toBeNull();
    });

    it('lo ve también quien llega mientras la lista todavía carga', async () => {
      buscar.mockReturnValue(new Promise(() => {}) as never);
      dejarAvisoAlVolver({ tipo: 'revision_anulada', titulo: 'Laboratorio de suelos', compartida: false }, 'm-1');
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await waitFor(() => expect(avisoAlVolver()).not.toBeNull());
      expect(screen.getByText('Buscando capacidades…')).toBeDefined();
    });
  });

  describe('teclado: el orden de tabulación es el orden visual, y todo se activa sin ratón (criterio 12)', () => {
    /** Las cuatro filas que enseñan todos los controles que puede tener una fila. */
    const FILAS = [
      // Declarada, y quien mira puede validarla: los cuatro controles.
      cap({ id: 'c-todo', title: 'A · con todo', puedeValidar: true }),
      // Validada, y quien mira puede quitar la validación.
      cap({ id: 'c-validada', title: 'B · validada', validationStatus: 'validada', puedeRetirarDictamen: true }),
      // Declarada y propia de quien mira: sin «Validar», con motivo.
      cap({
        id: 'c-motivo',
        title: 'C · con motivo',
        puedeValidar: false,
        motivoNoPuedeValidar: MOTIVO_ES_LA_AUTORA,
      }),
      // De otra institución: sin controles.
      cap({ id: 'c-ajena', title: 'D · ajena', ownedByMe: false, organizationName: 'Agrícola Las Vegas Ltda.' }),
    ];

    async function montar() {
      buscar.mockResolvedValue({ capacidades: FILAS as never, total: FILAS.length });
      const user = userEvent.setup();
      const montado = render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByTestId('cap-c-todo');
      return { user, ...montado };
    }

    /** Lo que tiene el foco, dicho como lo leería una persona: «rol nombre · fila». */
    const dondeEstaElFoco = () => {
      const el = document.activeElement as HTMLElement;
      const fila = el.closest('tr')?.getAttribute('data-testid') ?? 'fuera';
      const rol = el.tagName === 'A' ? 'enlace' : el.tagName === 'BUTTON' ? 'botón' : el.tagName.toLowerCase();
      return `${rol} «${el.textContent?.trim()}» · ${fila}`;
    };

    it('recorre las filas en orden: Editar, Pedir revisión, Validar o Quitar, y la visibilidad', async () => {
      const { user } = await montar();
      // Se parte del último filtro: lo siguiente es la tabla.
      screen.getByRole('button', { name: /Sólo mi institución/i }).focus();

      const recorrido: string[] = [];
      for (let i = 0; i < 10; i += 1) {
        await user.tab();
        if (document.activeElement === document.body) break;
        recorrido.push(dondeEstaElFoco());
      }

      expect(recorrido).toEqual([
        'enlace «Editar» · cap-c-todo',
        'botón «Pedir revisión» · cap-c-todo',
        'botón «Validar» · cap-c-todo',
        'botón «Compartir con la región» · cap-c-todo',
        'enlace «Editar» · cap-c-validada',
        'botón «Quitar validación» · cap-c-validada',
        'botón «Compartir con la región» · cap-c-validada',
        // Sin «Validar»: el motivo es texto y el tabulador no se para en él.
        'enlace «Editar» · cap-c-motivo',
        'botón «Pedir revisión» · cap-c-motivo',
        'botón «Compartir con la región» · cap-c-motivo',
      ]);
      // Y ahí se acaba: la fila ajena no tiene nada donde pararse.
      await user.tab();
      expect(document.activeElement?.closest('tr')).toBeNull();
    });

    it('hacia atrás el orden es el inverso', async () => {
      const { user } = await montar();
      within(screen.getByTestId('cap-c-validada')).getByRole('button', { name: /^Quitar validación «/ }).focus();
      await user.tab({ shift: true });
      expect(dondeEstaElFoco()).toBe('enlace «Editar» · cap-c-validada');
      await user.tab({ shift: true });
      expect(dondeEstaElFoco()).toBe('botón «Compartir con la región» · cap-c-todo');
    });

    it('nada que no sea un enlace o un botón de verdad entra en el orden: ni filas, ni celdas, ni motivos', async () => {
      const { container } = await montar();
      const conTabindex = Array.from(container.querySelectorAll('[tabindex]'));
      // Sólo el contenedor de avisos, y con -1: recibe el foco por programa.
      expect(conTabindex.map((el) => [el.tagName, el.getAttribute('tabindex')])).toEqual([['DIV', '-1']]);
      expect(container.querySelectorAll('tr[onclick], td[onclick], tr[role="button"]').length).toBe(0);
    });

    it('«Pedir revisión» se activa con Intro, sin ratón', async () => {
      vi.mocked(setValidationStatus).mockResolvedValue(
        cap({ id: 'c-todo', title: 'A · con todo', validationStatus: 'en_revision' }) as never,
      );
      const { user } = await montar();
      within(screen.getByTestId('cap-c-todo')).getByRole('link', { name: /^Editar «/ }).focus();
      await user.tab();
      await user.keyboard('{Enter}');
      await screen.findByText(/Se pidió la revisión de «A · con todo»/);
      expect(setValidationStatus).toHaveBeenCalledWith('c-todo', 'en_revision');
    });

    it('«Quitar validación» se activa con Espacio, y el foco acaba en el aviso', async () => {
      vi.mocked(setValidationStatus).mockResolvedValue(
        cap({ id: 'c-validada', title: 'B · validada', validationStatus: 'declarada' }) as never,
      );
      const { user } = await montar();
      within(screen.getByTestId('cap-c-validada')).getByRole('button', { name: /^Quitar validación «/ }).focus();
      await user.keyboard(' ');
      const aviso = await screen.findByText(/Se quitó la validación de «B · validada»/);
      expect(setValidationStatus).toHaveBeenCalledWith('c-validada', 'declarada');
      await waitFor(() => expect((document.activeElement as HTMLElement).contains(aviso)).toBe(true));
      expect(document.activeElement).not.toBe(document.body);
      // Desde el aviso, el siguiente tabulador entra en la tabla por arriba.
      await user.tab();
      expect(dondeEstaElFoco()).toBe('enlace «Editar» · cap-c-todo');
    });

    it('en el aviso de error, «Actualizar el listado» se alcanza con un tabulador desde el aviso', async () => {
      vi.mocked(setValidationStatus).mockRejectedValue(new Error(MOTIVO_ES_LA_AUTORA));
      const { user } = await montar();
      within(screen.getByTestId('cap-c-todo')).getByRole('button', { name: /^Validar «/ }).focus();
      await user.keyboard('{Enter}');
      const alerta = await screen.findByRole('alert');
      await waitFor(() => expect((document.activeElement as HTMLElement).contains(alerta)).toBe(true));
      await user.tab();
      expect(document.activeElement).toBe(within(alerta).getByRole('button', { name: 'Actualizar el listado' }));
    });
  });

  describe('axe sin violaciones (criterio 12)', () => {
    const FILAS = [
      cap({ id: 'c-todo', title: 'A · con todo', puedeValidar: true }),
      cap({ id: 'c-validada', title: 'B · validada', validationStatus: 'validada', puedeRetirarDictamen: true }),
      cap({
        id: 'c-motivo',
        title: 'C · con motivo',
        validationStatus: 'rechazada',
        puedeRetirarDictamen: false,
        motivoNoPuedeRetirarDictamen: MOTIVO_NO_REVIERTE_RECHAZO_AJENO,
      }),
      cap({ id: 'c-revision', title: 'D · en revisión', validationStatus: 'en_revision', puedeValidar: true }),
      cap({ id: 'c-ajena', title: 'E · ajena', ownedByMe: false, organizationName: 'Agrícola Las Vegas Ltda.' }),
    ];

    it('el listado con todas las acciones a la vista, los cuatro estados, un motivo y la nota', async () => {
      buscar.mockResolvedValue({ capacidades: FILAS as never, total: FILAS.length });
      const { container } = render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByTestId('cap-c-todo');
      // Lo que se está midiendo está de verdad en pantalla.
      expect(screen.getAllByRole('button', { name: /^Validar «/ })).toHaveLength(2);
      expect(screen.getByRole('button', { name: /^Quitar validación «/ })).toBeDefined();
      expect(screen.getByRole('button', { name: /^Pedir revisión «/ })).toBeDefined();
      expect(screen.getByText(MOTIVO_NO_REVIERTE_RECHAZO_AJENO)).toBeDefined();
      expect(screen.getByText(/Pedir revisión no es validar/)).toBeDefined();
      expect(await axe(container)).toHaveNoViolations();
    });

    it.each([
      ['de anulación', { tipo: 'sello_anulado' as const, titulo: 'A · con todo', compartida: false }],
      ['de guardado', { tipo: 'guardada' as const, titulo: 'A · con todo', compartida: true }],
    ])('con el aviso %s al volver de editar', async (_cual, aviso) => {
      buscar.mockResolvedValue({ capacidades: FILAS as never, total: FILAS.length });
      dejarAvisoAlVolver(aviso, 'm-1');
      const { container } = render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByTestId('cap-c-todo');
      expect(container.querySelector('[data-aviso-al-volver]')).not.toBeNull();
      expect(await axe(container)).toHaveNoViolations();
    });

    it('con el aviso de una acción que salió bien', async () => {
      vi.mocked(setValidationStatus).mockResolvedValue(
        cap({ id: 'c-todo', title: 'A · con todo', validationStatus: 'en_revision' }) as never,
      );
      buscar.mockResolvedValue({ capacidades: FILAS as never, total: FILAS.length });
      const { container } = render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-todo');
      fireEvent.click(within(fila).getByRole('button', { name: /^Pedir revisión «/ }));
      await screen.findByText(/Se pidió la revisión/);
      expect(await axe(container)).toHaveNoViolations();
    });

    it('con el aviso de una acción que falló, y su botón', async () => {
      vi.mocked(setValidationStatus).mockRejectedValue(new Error(MOTIVO_ES_LA_AUTORA));
      buscar.mockResolvedValue({ capacidades: FILAS as never, total: FILAS.length });
      const { container } = render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-todo');
      fireEvent.click(within(fila).getByRole('button', { name: /^Validar «/ }));
      await screen.findByRole('alert');
      expect(screen.getByRole('button', { name: 'Actualizar el listado' })).toBeDefined();
      expect(await axe(container)).toHaveNoViolations();
    });

    it('vacío, y con el fallo de carga', async () => {
      buscar.mockResolvedValueOnce({ capacidades: [], total: 0 });
      const vacio = render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByText(/Todavía no hay capacidades/);
      expect(await axe(vacio.container)).toHaveNoViolations();
      vacio.unmount();

      buscar.mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
      const roto = render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      await screen.findByText('No se pudieron buscar las capacidades.');
      expect(await axe(roto.container)).toHaveNoViolations();
    });
  });

  describe('mientras una acción espera respuesta, y después', () => {
    it('el botón pulsado dice que sigue en curso sin soltar el foco, y un segundo clic no repite la petición', async () => {
      let responder: (c: never) => void = () => {};
      vi.mocked(setValidationStatus).mockReturnValue(
        new Promise((resolver) => {
          responder = resolver as (c: never) => void;
        }) as never,
      );
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      const validar = within(fila).getByRole('button', { name: /^Validar «/ });
      validar.focus();

      fireEvent.click(validar);
      await waitFor(() => expect(validar.getAttribute('aria-busy')).toBe('true'));
      // `loading`, no `disabled`: el foco no se cae a <body> (#338).
      expect((validar as HTMLButtonElement).disabled).toBe(false);
      expect(document.activeElement).toBe(validar);
      // El otro control de la fila no se puede pulsar entretanto.
      expect(
        (within(fila).getByRole('button', { name: /^Compartir con la región «/ }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);

      fireEvent.click(validar);
      expect(setValidationStatus).toHaveBeenCalledTimes(1);

      responder(cap({ id: 'c-1', validationStatus: 'validada', puedeRetirarDictamen: true }) as never);
      await screen.findByRole('status');
    });

    it('tras la acción el foco va al aviso, no a <body>: el botón pulsado ya no existe (#255)', async () => {
      vi.mocked(setValidationStatus).mockResolvedValue(
        // Quien acaba de validar puede retirar lo suyo; el botón «Validar» desaparece.
        cap({ id: 'c-1', validationStatus: 'validada', puedeRetirarDictamen: true }) as never,
      );
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      const validar = within(fila).getByRole('button', { name: /^Validar «/ });
      validar.focus();
      fireEvent.click(validar);

      const aviso = await screen.findByRole('status');
      await waitFor(() => expect(document.activeElement).not.toBe(document.body));
      const foco = document.activeElement as HTMLElement;
      expect(foco.contains(aviso)).toBe(true);
      // Enfocable por programa, fuera del orden de tabulación.
      expect(foco.getAttribute('tabindex')).toBe('-1');
    });

    it('si la acción falla, el foco también va al aviso, que es donde se lee el error', async () => {
      vi.mocked(setValidationStatus).mockRejectedValue(new Error(MOTIVO_ES_LA_AUTORA));
      buscar.mockResolvedValue({ capacidades: [cap({ id: 'c-1' }) as never], total: 1 });
      render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
      const fila = await screen.findByTestId('cap-c-1');
      fireEvent.click(within(fila).getByRole('button', { name: /^Validar «/ }));

      const alerta = await screen.findByRole('alert');
      // «No es <body>» va primero: <body> también contiene la alerta, y sin
      // esa línea la prueba pasaba con el foco perdido (medido al mutarla).
      await waitFor(() => expect(document.activeElement).not.toBe(document.body));
      const foco = document.activeElement as HTMLElement;
      expect(foco.getAttribute('tabindex')).toBe('-1');
      expect(foco.contains(alerta)).toBe(true);
    });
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
    render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
    const fila = await screen.findByTestId('cap-c-1');
    const enlace = within(fila).getByRole('link', { name: /^Editar «/ });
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
    render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
    const fila = await screen.findByTestId('cap-c-1');
    expect(within(fila).queryByRole('link', { name: /^Editar «/ })).toBeNull();
    // Tampoco «Pedir revisión» ni «Validar»: ese API no sabe quién puede
    // dictaminar, y una revisión pedida ahí no la validaría nadie desde aquí.
    expect(within(fila).queryByRole('button', { name: /^Pedir revisión «/ })).toBeNull();
    expect(within(fila).queryByRole('button', { name: /^Validar «/ })).toBeNull();
    expect(screen.queryByText(/Pedir revisión no es validar/)).toBeNull();
    // Lo que el API anterior sí sabe hacer y no es un dictamen sigue ofrecido.
    expect(within(fila).getByRole('button', { name: /^Compartir con la región «/ })).toBeTruthy();
  });
});

