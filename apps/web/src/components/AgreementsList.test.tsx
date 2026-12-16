/**
 * Lo que se prueba aquí es lo que distingue a este listado: **muestra el estado
 * efectivo, no el guardado**.
 *
 * Un convenio caducado tiene `status: 'vigente'` en la base —«vencido» no se
 * guarda, se calcula— así que una pantalla que pintara `status` diría que vale
 * un convenio que no vale. Es el fallo exacto que el diseño del módulo evita, y
 * sería absurdo cometerlo en la última capa.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { AgreementsList } from "./AgreementsList";
import { esperaObligatorio, esperaOpcional, leyendaEn } from "@/__tests__/obligatorio";
import {
  listAgreements,
  listExpiring,
  createAgreement,
  listParties,
  addParty,
  removeParty,
  listProjects,
  linkProject,
  unlinkProject,
  listDocuments,
  attachDocument,
} from "@/services/agreements";
import { listOrganizationDirectory } from "@/services/organizations";
import { listProjects as listAllProjects } from "@/services/projects";

vi.mock("@/services/agreements", () => ({
  listAgreements: vi.fn(),
  listExpiring: vi.fn(),
  createAgreement: vi.fn(),
  activateAgreement: vi.fn(),
  terminateAgreement: vi.fn(),
  listParties: vi.fn(),
  addParty: vi.fn(),
  removeParty: vi.fn(),
  listProjects: vi.fn(),
  linkProject: vi.fn(),
  unlinkProject: vi.fn(),
  listDocuments: vi.fn(),
  attachDocument: vi.fn(),
  downloadDocument: vi.fn(),
}));
vi.mock("@/services/organizations", () => ({ listOrganizationDirectory: vi.fn() }));
vi.mock("@/services/projects", () => ({ listProjects: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const todos = vi.mocked(listAgreements);
const porVencer = vi.mocked(listExpiring);

const conv = (over: Record<string, unknown> = {}) => ({
  id: "ag-1",
  title: "Convenio marco con la cooperativa",
  kind: "marco",
  summary: null,
  signedOn: "2026-01-10",
  validFrom: "2026-02-01",
  validUntil: "2026-12-31",
  status: "vigente",
  effectiveStatus: "vigente",
  terminatedOn: null,
  terminationNote: null,
  createdAt: "2026-01-10T00:00:00.000Z",
  ...over,
});

const partes = vi.mocked(listParties);
const sumarParte = vi.mocked(addParty);
const proyectos = vi.mocked(listProjects);
const relacionar = vi.mocked(linkProject);
const desligar = vi.mocked(unlinkProject);
const desligarParte = vi.mocked(removeParty);
const documentos = vi.mocked(listDocuments);
const adjuntar = vi.mocked(attachDocument);
const crear = vi.mocked(createAgreement);
const directorio = vi.mocked(listOrganizationDirectory);
const todosLosProyectos = vi.mocked(listAllProjects);

beforeEach(() => {
  vi.clearAllMocks();
  todos.mockReset();
  porVencer.mockReset();
  porVencer.mockResolvedValue([]);
  partes.mockResolvedValue([]);
  proyectos.mockResolvedValue([]);
  documentos.mockResolvedValue([]);
  directorio.mockResolvedValue([
    { id: "org-agricola", legalName: "Agricola Las Vegas" },
    { id: "org-muni", legalName: "Municipalidad de Chillan" },
  ]);
  todosLosProyectos.mockResolvedValue({
    proyectos: [
      { id: "proj-1", title: "Riego tecnificado" },
      { id: "proj-2", title: "Huerto escolar" },
    ] as never,
    total: 2,
  });
  crear.mockResolvedValue(conv() as never);
  sumarParte.mockResolvedValue([] as never);
  relacionar.mockResolvedValue({ ok: true });
  desligar.mockResolvedValue({ ok: true });
  desligarParte.mockResolvedValue([] as never);
  adjuntar.mockResolvedValue({
    id: "doc-nuevo",
    fileName: "adenda.pdf",
    mimeType: "application/pdf",
    sizeBytes: 10,
    createdAt: "2026-03-01T00:00:00.000Z",
  });
});

/** Abre el panel de detalle del convenio y espera a que cargue. */
async function abrirDetalle(id = "ag-1") {
  const fila = await screen.findByTestId(`ag-${id}`);
  fireEvent.click(within(fila).getByRole("button", { name: /ver detalle/i }));
  return screen.findByTestId(`detalle-${id}`);
}

describe("AgreementsList", () => {
  it("muestra el estado EFECTIVO, no el guardado", async () => {
    // La base dice `vigente` porque «vencido» no se guarda. La pantalla tiene
    // que decir «Vencido» o estaría afirmando que vale algo que no vale.
    todos.mockResolvedValue({ convenios: [conv({ status: "vigente", effectiveStatus: "vencido" }) as never], total: 1 });
    render(<AgreementsList />);

    const fila = await screen.findByTestId("ag-ag-1");
    expect(within(fila).getByText(/Vencido/i)).toBeDefined();
    expect(within(fila).queryByText(/^Vigente$/i)).toBeNull();
  });

  it("y cuando coinciden, dice lo mismo", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría no diciendo
    // «Vigente» nunca.
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    render(<AgreementsList />);
    const fila = await screen.findByTestId("ag-ag-1");
    expect(within(fila).getByText(/Vigente/i)).toBeDefined();
  });

  it("distingue un convenio que caducó de uno que alguien terminó", async () => {
    // Los dos han dejado de valer, pero por motivos distintos, y eso importa
    // cuando hay que explicar por qué un proyecto se quedó sin amparo.
    todos.mockResolvedValue({ convenios: [
      conv({ id: "a", title: "Caducado", status: "vigente", effectiveStatus: "vencido" }) as never,
      conv({
        id: "b",
        title: "Cortado",
        status: "terminado",
        effectiveStatus: "terminado",
        terminationNote: "Termino anticipado por acuerdo de las partes.",
      }) as never,
    ], total: 1 });
    render(<AgreementsList />);

    expect(within(await screen.findByTestId("ag-a")).getByText(/Vencido/i)).toBeDefined();
    const cortado = screen.getByTestId("ag-b");
    expect(within(cortado).getByText(/Terminado/i)).toBeDefined();
    expect(within(cortado).getByText(/acuerdo de las partes/)).toBeDefined();
  });

  it("los que vencen pronto salen arriba, sin ir a buscarlos (RF-007)", async () => {
    // Un aviso que hay que ir a buscar no es un aviso.
    porVencer.mockResolvedValue([conv({ id: "x", title: "Cerca del final" }) as never]);
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    render(<AgreementsList />);

    const aviso = await screen.findByTestId("avisos");
    expect(within(aviso).getByText(/Cerca del final/)).toBeDefined();
  });

  it("el aviso distingue el que YA vencio del que vence pronto", async () => {
    // La consulta de RF-007 incluye los ya vencidos, y son mas urgentes, no
    // menos. Llamarlos a todos «vencen pronto» seria inexacto justo en el aviso
    // que existe para que nadie se sorprenda.
    porVencer.mockResolvedValue([
      conv({ id: "x", title: "Ya paso", effectiveStatus: "vencido", validUntil: "2026-08-15" }) as never,
      conv({ id: "y", title: "Todavia no", effectiveStatus: "vigente", validUntil: "2026-10-20" }) as never,
    ]);
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    render(<AgreementsList />);

    const aviso = await screen.findByTestId("avisos");
    expect(within(aviso).getByText(/Ya paso — venció el/)).toBeDefined();
    expect(within(aviso).getByText(/Todavia no — vence el/)).toBeDefined();
    expect(within(aviso).queryByText(/vencen pronto/i)).toBeNull();
  });

  it("las fechas del convenio se pintan como el día guardado, también al oeste de UTC (#285)", async () => {
    // Desde #285 el API manda `validFrom: "2026-02-01"`, no un instante. Con
    // `new Date(...).toLocaleDateString` eso se corría a la víspera en Chile.
    // El huso se fija aquí para que la prueba no dependa de la máquina.
    const antes = process.env.TZ;
    process.env.TZ = "America/Santiago";
    try {
      porVencer.mockResolvedValue([]);
      todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
      render(<AgreementsList />);
      const fila = await screen.findByTestId("ag-ag-1");
      expect(fila.textContent).toContain("Del 01-02-2026 al 31-12-2026");
      expect(fila.textContent).toContain("firmado el 10-01-2026");
    } finally {
      if (antes === undefined) delete process.env.TZ;
      else process.env.TZ = antes;
    }
  });

  it("sin vencimientos próximos no se pinta un aviso vacío", async () => {
    porVencer.mockResolvedValue([]);
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    render(<AgreementsList />);
    await screen.findByTestId("ag-ag-1");
    expect(screen.queryByTestId("avisos")).toBeNull();
  });

  it("un borrador no promete vigencia", async () => {
    todos.mockResolvedValue({ convenios: [
      conv({ status: "borrador", effectiveStatus: "borrador", validFrom: null, validUntil: null }) as never,
    ], total: 1 });
    render(<AgreementsList />);
    const fila = await screen.findByTestId("ag-ag-1");
    expect(within(fila).getByText(/Borrador/i)).toBeDefined();
    expect(within(fila).queryByText(/hasta/i)).toBeNull();
  });

  it("cuando el API falla lo dice", async () => {
    todos.mockImplementation(() => Promise.reject(new Error("No se pudo cargar.")));
    render(<AgreementsList />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo cargar.");
  });

  it("sin convenios lo explica", async () => {
    todos.mockResolvedValue({ convenios: [], total: 0 });
    render(<AgreementsList />);
    await waitFor(() => expect(screen.getByText(/No hay convenios/i)).toBeDefined());
  });
});

// ---------------------------------------------------------- huecos de pantalla

describe("el detalle del convenio", () => {
  it("no pide nada hasta que alguien lo abre", async () => {
    // Con veinte convenios en la lista, cargar las partes, los proyectos y los
    // documentos de todos al entrar son sesenta peticiones para ver ninguna.
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    render(<AgreementsList />);
    await screen.findByTestId("ag-ag-1");
    expect(partes).not.toHaveBeenCalled();
    expect(proyectos).not.toHaveBeenCalled();
    expect(documentos).not.toHaveBeenCalled();
  });

  it("y al abrirlo pide lo de ESE convenio", async () => {
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    render(<AgreementsList />);
    await abrirDetalle();
    expect(partes).toHaveBeenCalledWith("ag-1");
    expect(proyectos).toHaveBeenCalledWith("ag-1");
    expect(documentos).toHaveBeenCalledWith("ag-1");
  });
});

describe("partes del convenio (RF-002)", () => {
  it("se VEN, y con su nombre y no con su uuid", async () => {
    // Hasta hoy el API las devolvia y la pantalla no las pedia: un convenio
    // «entre varias organizaciones» en el que no se podia ver cuales.
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    partes.mockResolvedValue([
      { organizationId: "org-agricola", organizationName: "Agricola Las Vegas", role: "firmante" },
    ]);
    render(<AgreementsList />);
    const detalle = await abrirDetalle();
    // Acotado a la lista: «Agricola Las Vegas» sale tambien como opcion del
    // selector de contraparte, y comprobarlo sin acotar pasaria por el selector
    // aunque la lista estuviese vacia.
    //
    // `findBy` y no `getBy`: el panel y las partes son DOS cargas distintas y
    // `abrirDetalle` sólo espera la primera. El porqué completo, en el caso de
    // «desligar» más abajo, que es donde se manifestó.
    const lista = await within(detalle).findByTestId("partes-ag-1");
    expect(within(lista).getByText(/Agricola Las Vegas/)).toBeDefined();
    expect(within(lista).getByText(/Firmante/i)).toBeDefined();
    expect(within(lista).queryByText("org-agricola")).toBeNull();
  });

  it("cuando no hay ninguna, lo dice en vez de dejar el hueco en blanco", async () => {
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    partes.mockResolvedValue([]);
    render(<AgreementsList />);
    const detalle = await abrirDetalle();
    expect(within(detalle).getByText(/Sin otras partes/i)).toBeDefined();
  });

  it("y se desliga la que se sumo por error, que antes no tenia vuelta atras", async () => {
    // 0017 concedio el DELETE sobre `agreement_organization` por escrito y no
    // habia ni ruta ni boton: sumar la contraparte equivocada dejaba una
    // relacion falsa para siempre. El convenio se sigue sin poder borrar.
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    partes.mockResolvedValue([
      { organizationId: "org-agricola", organizationName: "Agricola Las Vegas", role: "firmante" },
    ]);
    render(<AgreementsList />);
    const detalle = await abrirDetalle();
    /*
     * `findBy` Y NO `getBy` — rojo intermitente, 21-09-2026.
     *
     * Este caso cayó DENTRO de la puerta y pasó al correrlo solo, y la suite
     * entera del front también pasó sola: 520/520. La diferencia es la carga —la
     * puerta corre los tres paquetes a la vez—, no el código.
     *
     * La causa no es un temporizador corto: es una consulta SÍNCRONA sobre
     * contenido que llega ASÍNCRONO. El panel de detalle y la lista de partes son
     * dos cargas distintas, y `abrirDetalle` sólo espera la primera. Con la
     * máquina descargada la segunda ya llegó cuando se pregunta; con la máquina
     * cargada, no.
     *
     * Un rojo que se arregla reintentando enseña a reintentar, y entonces el día
     * que la puerta avise de algo real nadie la mirará.
     */
    const lista = await within(detalle).findByTestId("partes-ag-1");
    fireEvent.click(within(lista).getByRole("button", { name: /Desligar/i }));
    await waitFor(() => expect(desligarParte).toHaveBeenCalledWith("ag-1", "org-agricola"));
  });

  it("se suma una parte eligiendo organizacion y papel", async () => {
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    render(<AgreementsList />);
    const detalle = await abrirDetalle();
    await waitFor(() => expect(directorio).toHaveBeenCalled());

    fireEvent.change(within(detalle).getByLabelText(/Organizaci[oó]n/i), {
      target: { value: "org-muni" },
    });
    fireEvent.change(within(detalle).getByLabelText(/Papel/i), {
      target: { value: "patrocinador" },
    });
    fireEvent.click(within(detalle).getByRole("button", { name: /Sumar parte/i }));

    await waitFor(() =>
      expect(sumarParte).toHaveBeenCalledWith("ag-1", "org-muni", "patrocinador"),
    );
    // Y se vuelve a preguntar: la lista de partes que se ve tiene que ser la de
    // despues de sumar, no la de antes.
    await waitFor(() => expect(partes.mock.calls.length).toBeGreaterThan(1));
  });

  it("sin elegir organizacion el boton no hace nada", async () => {
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    directorio.mockResolvedValue([]);
    render(<AgreementsList />);
    const detalle = await abrirDetalle();
    const boton = within(detalle).getByRole("button", { name: /Sumar parte/i });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("proyectos amparados (RF-005)", () => {
  it("se ven con su titulo", async () => {
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    proyectos.mockResolvedValue([
      {
        projectId: "proj-1",
        title: "Riego tecnificado",
        status: "en_ejecucion",
        linkedAt: "2026-02-10T00:00:00.000Z",
      },
    ]);
    render(<AgreementsList />);
    const detalle = await abrirDetalle();
    const lista = within(detalle).getByTestId("proyectos-ag-1");
    expect(within(lista).getByText(/Riego tecnificado/)).toBeDefined();
  });

  it("se relaciona uno nuevo", async () => {
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    render(<AgreementsList />);
    const detalle = await abrirDetalle();
    await waitFor(() => expect(todosLosProyectos).toHaveBeenCalled());

    fireEvent.change(within(detalle).getByLabelText(/Proyecto/i), {
      target: { value: "proj-2" },
    });
    fireEvent.click(within(detalle).getByRole("button", { name: /Relacionar proyecto/i }));
    await waitFor(() => expect(relacionar).toHaveBeenCalledWith("ag-1", "proj-2"));
  });

  it("y se desliga el que se relaciono por error", async () => {
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    proyectos.mockResolvedValue([
      {
        projectId: "proj-1",
        title: "Riego tecnificado",
        status: "en_ejecucion",
        linkedAt: "2026-02-10T00:00:00.000Z",
      },
    ]);
    render(<AgreementsList />);
    const detalle = await abrirDetalle();
    fireEvent.click(within(detalle).getByRole("button", { name: /Desligar/i }));
    await waitFor(() => expect(desligar).toHaveBeenCalledWith("ag-1", "proj-1"));
  });
});

describe("documentos y versiones (RF-004)", () => {
  it("se listan de la mas antigua a la mas nueva y la ultima es la vigente", async () => {
    // 0017 decidio que no hay columna de version: el orden de carga ES el
    // historial. La pantalla tiene que decir cual es la vigente, o el orden es
    // una lista de archivos sin significado.
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    documentos.mockResolvedValue([
      {
        id: "d1",
        fileName: "convenio.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1024,
        createdAt: "2026-01-10T00:00:00.000Z",
      },
      {
        id: "d2",
        fileName: "convenio-con-adenda.pdf",
        mimeType: "application/pdf",
        sizeBytes: 2048,
        createdAt: "2026-03-02T00:00:00.000Z",
      },
    ]);
    render(<AgreementsList />);
    const detalle = await abrirDetalle();
    const filas = within(detalle).getAllByTestId(/^doc-/);
    expect(filas.map((f) => f.getAttribute("data-testid"))).toEqual(["doc-d1", "doc-d2"]);
    expect(within(filas[1]!).getByText(/vigente/i)).toBeDefined();
    expect(within(filas[0]!).queryByText(/vigente/i)).toBeNull();
  });

  it("adjuntar sube el archivo y vuelve a listar", async () => {
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    render(<AgreementsList />);
    const detalle = await abrirDetalle();

    const archivo = new File(["adenda"], "adenda.pdf", { type: "application/pdf" });
    const campo = within(detalle).getByLabelText(/Adjuntar documento/i) as HTMLInputElement;
    fireEvent.change(campo, { target: { files: [archivo] } });

    await waitFor(() => expect(adjuntar).toHaveBeenCalledWith("ag-1", archivo));
    await waitFor(() => expect(documentos.mock.calls.length).toBeGreaterThan(1));
  });

  it("si el API rechaza el archivo, la pantalla ensena su motivo", async () => {
    // El mensaje del API dice QUE formatos valen. Tragarselo y poner «no se
    // pudo» deja a la persona probando extensiones a ciegas.
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    adjuntar.mockRejectedValue(new Error("Tipo de archivo no admitido. Usa PDF, texto plano..."));
    render(<AgreementsList />);
    const detalle = await abrirDetalle();
    fireEvent.change(within(detalle).getByLabelText(/Adjuntar documento/i), {
      target: { files: [new File(["x"], "virus.exe", { type: "application/x-msdownload" })] },
    });
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("Tipo de archivo no admitido"),
    );
  });
});

describe("registrar un convenio (RF-001)", () => {
  it("manda tambien el resumen y la fecha de firma", async () => {
    // El formulario mandaba solo titulo y tipo. Como no hay edicion, un convenio
    // registrado desde la pantalla no podia decir NUNCA cuando se firmo.
    todos.mockResolvedValue({ convenios: [], total: 0 });
    render(<AgreementsList />);
    await waitFor(() => expect(screen.getByText(/No hay convenios/i)).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: /\+ Nuevo convenio/i }));

    fireEvent.change(screen.getByLabelText(/Nombre del convenio/i), {
      target: { value: "Convenio marco con la cooperativa" },
    });
    fireEvent.change(screen.getByLabelText(/Resumen/i), {
      target: { value: "Cubre asesoria tecnica en riego." },
    });
    fireEvent.change(screen.getByLabelText(/Fecha de firma/i), {
      target: { value: "2026-02-14" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Registrar convenio/i }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith({
        title: "Convenio marco con la cooperativa",
        kind: "marco",
        summary: "Cubre asesoria tecnica en riego.",
        signedOn: "2026-02-14",
      }),
    );
  });

  it("y omite lo que se dejo en blanco en vez de mandar cadenas vacias", async () => {
    // `signedOn: ""` llega a una columna `date` y revienta. Lo que no se
    // escribio no se manda.
    todos.mockResolvedValue({ convenios: [], total: 0 });
    render(<AgreementsList />);
    await waitFor(() => expect(screen.getByText(/No hay convenios/i)).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: /\+ Nuevo convenio/i }));
    fireEvent.change(screen.getByLabelText(/Nombre del convenio/i), {
      target: { value: "Solo el titulo" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Registrar convenio/i }));
    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith({ title: "Solo el titulo", kind: "marco" }),
    );
  });
});

/**
 * Los avisos de vencimiento, por sus tres lados.
 *
 * El del medio es el que faltaba: hasta el 08-09-2026, si la consulta de
 * vencimientos fallaba, se guardaba una lista VACÍA y la pantalla decía —sin
 * saberlo— que no había ningún convenio por vencer. Un fallo de red se leía como
 * una buena noticia, que es la peor forma de equivocarse en un aviso.
 */
describe("AgreementsList — los vencimientos no se callan al fallar", () => {
  it("si no se pudieron comprobar, LO DICE", async () => {
    todos.mockResolvedValue({ convenios: [], total: 0 });
    porVencer.mockRejectedValue(new Error("se cayó la red"));
    render(<AgreementsList />);

    expect(
      await screen.findByTestId("avisos-sin-comprobar"),
      "un fallo al comprobar vencimientos se leía como «no vence ninguno»",
    ).toBeDefined();
  });

  it("y si de verdad no vence ninguno, NO dice nada", async () => {
    todos.mockResolvedValue({ convenios: [], total: 0 });
    porVencer.mockResolvedValue([]);
    render(<AgreementsList />);

    await waitFor(() => expect(screen.getByText(/No hay convenios/i)).toBeDefined());
    expect(
      screen.queryByTestId("avisos-sin-comprobar"),
      "avisa de un fallo que no hubo",
    ).toBeNull();
    expect(screen.queryByTestId("avisos")).toBeNull();
  });

  it('dice CUÁNTOS convenios hay, no sólo que la lista llegó al tope', async () => {
    /*
     * Hasta el 12-09-2026 esta pantalla pasaba `total={null}` siempre, porque el
     * API no lo decía: `GET /agreements` devolvía TODOS los de la organización.
     * Medido con 50.000 filas: 277 ms, ordenación EN DISCO y 22 MB de respuesta
     * —con las columnas de texto vacías—. Eso no es lentitud: es una pantalla
     * que no carga.
     */
    todos.mockResolvedValue({
      convenios: Array.from({ length: 200 }, (_, i) => conv({ id: `c-${i}`, title: `Convenio ${i}` })) as never,
      total: 413,
    });
    render(<AgreementsList />);
    await waitFor(() => expect(screen.getByText(/se muestran 200 de 413/i)).toBeDefined());
  });

  it('y calla cuando están todos: un aviso permanente se ignora', async () => {
    todos.mockResolvedValue({
      convenios: [conv({ id: 'c-solo', title: 'El único' })] as never,
      total: 1,
    });
    render(<AgreementsList />);
    // Se espera a que la carga HAYA ocurrido antes de afirmar una ausencia: una
    // ausencia comprobada demasiado pronto es cierta por accidente y no mide nada.
    await waitFor(() => expect(todos).toHaveBeenCalled());
    expect(screen.queryByText(/se muestran/i)).toBeNull();
  });

});

describe("#223 — obligatorio en el alta de convenio", () => {
  it("nombre sí (agreement.service «El convenio necesita un título»); firma y resumen no", async () => {
    todos.mockResolvedValue({ convenios: [], total: 0 });
    render(<AgreementsList />);
    fireEvent.click(await screen.findByRole("button", { name: /\+ Nuevo convenio/i }));
    const nombre = await screen.findByLabelText("Nombre del convenio");
    esperaObligatorio(nombre);
    esperaOpcional(screen.getByLabelText("Fecha de firma"));
    esperaOpcional(screen.getByLabelText("Resumen"));
    expect(leyendaEn(nombre.closest("section")!)).not.toBeNull();
  });
});

describe("#223 (reparo de QA) — cada bloque con obligatorios lleva su leyenda", () => {
  const leyendas = (donde: HTMLElement) =>
    Array.from(donde.querySelectorAll("p")).filter((p) =>
      /Los campos marcados con \* son obligatorios\./.test(p.textContent ?? ""),
    );

  it("poner en vigencia: aparece con el bloque", async () => {
    todos.mockResolvedValue({ convenios: [conv({ status: "borrador", effectiveStatus: "borrador" }) as never], total: 1 });
    render(<AgreementsList />);
    const fila = await screen.findByTestId("ag-ag-1");
    expect(leyendas(fila)).toHaveLength(0);
    fireEvent.click(within(fila).getByRole("button", { name: "Poner en vigencia" }));
    esperaObligatorio(screen.getByLabelText("Vigente desde"));
    expect(leyendas(fila)).toHaveLength(1);
  });

  it("terminar: la leyenda va dentro de su formulario", async () => {
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    render(<AgreementsList />);
    const fila = await screen.findByTestId("ag-ag-1");
    fireEvent.click(within(fila).getByRole("button", { name: "Terminar" }));
    const motivo = screen.getByLabelText(/Por qué se termina/);
    esperaObligatorio(motivo);
    expect(leyendaEn(motivo.closest("form")!)).not.toBeNull();
  });

  it("partes y proyectos: una leyenda por bloque en el detalle", async () => {
    todos.mockResolvedValue({ convenios: [conv() as never], total: 1 });
    render(<AgreementsList />);
    const detalle = await abrirDetalle();
    await waitFor(() => expect(within(detalle).getByLabelText(/^Organización/)).toBeDefined());
    esperaObligatorio(within(detalle).getByLabelText(/^Organización/));
    esperaObligatorio(within(detalle).getByLabelText(/^Proyecto/));
    expect(leyendas(detalle)).toHaveLength(2);
  });
});
