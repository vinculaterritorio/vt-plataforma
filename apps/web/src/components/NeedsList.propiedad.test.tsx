/**
 * #329 · El listado dice de QUIÉN es cada necesidad.
 *
 * Desde #327 `GET /needs` le sirve a una universidad, además de las suyas, las
 * necesidades convertidas de las empresas de su región. La tabla las pintaba
 * todas igual, con «Quién puede verlo: solo tu organización» al lado.
 *
 * Lo que se mide:
 *
 *  1. Cada fila nombra su organización y dice, CON TEXTO, si es la tuya, de
 *     otra o si no se pudo confirmar (no sólo con color).
 *  2. Falla cerrado: sin `ownedByActiveOrganization` la fila NO se trata como
 *     propia, y no se promete «solo tu organización».
 *  3. El recuento no se presenta como de la organización cuando `X-Total-Count`
 *     suma ajenas, y no hay ningún conteo por organización (small-N, k = 5).
 *  4. Vacío, carga y error se distinguen.
 *  5. Teclado y axe.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { NeedsList } from "./NeedsList";
import { listNeeds } from "@/services/needs";
import { listChallenges } from "@/services/challenges";

expect.extend(toHaveNoViolations);

vi.mock("@/services/needs", () => ({ listNeeds: vi.fn(), TOPE_DEL_LISTADO: 200 }));
vi.mock("@/services/challenges", () => ({ listChallenges: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const mock = vi.mocked(listNeeds);

const fila = (over: Record<string, unknown> = {}) => ({
  id: "n-propia",
  title: "Vinculación con productores de berries",
  description: "x",
  territory: "Chillán",
  communeCut: "16101",
  status: "draft",
  visibility: "private",
  createdAt: "2026-10-01T12:00:00.000Z",
  updatedAt: "2026-10-01T12:00:00.000Z",
  version: 1,
  ...over,
});

const PROPIA = fila({
  organizationName: "Universidad del Bío-Bío",
  ownedByActiveOrganization: true,
});
const AJENA = fila({
  id: "n-ajena",
  title: "Pérdidas post-cosecha en frambuesa",
  status: "converted",
  organizationName: "Agrícola del Itata SpA",
  ownedByActiveOrganization: false,
});
const OTRA_AJENA = fila({
  id: "n-ajena-2",
  title: "Trazabilidad de la miel",
  status: "converted",
  organizationName: "Apícola Ñuble Ltda.",
  ownedByActiveOrganization: false,
});
/** Lo que mandaría un API que no declara de quién es la fila. */
const SIN_CAMPO = fila({ id: "n-sin", title: "Sin dato de propiedad", status: "converted" });

beforeEach(() => {
  mock.mockReset();
  vi.mocked(listChallenges).mockReset().mockResolvedValue([]);
});

const filaDe = (titulo: string) =>
  screen
    .getAllByRole("row")
    .slice(1)
    .find((r) => within(r).queryByRole("link", { name: titulo }))!;

const celdaDe = (titulo: string, columna: string) => {
  const cabeceras = screen.getAllByRole("columnheader").map((c) => c.textContent ?? "");
  const i = cabeceras.findIndex((c) => c.includes(columna));
  expect(i, `columna «${columna}»`).toBeGreaterThanOrEqual(0);
  return within(filaDe(titulo)).getAllByRole("cell")[i]!;
};

describe("#329 · NeedsList — de qué organización es cada fila", () => {
  it("cada fila nombra su organización y dice con texto si es la tuya o de otra", async () => {
    mock.mockResolvedValue({ items: [PROPIA, AJENA] as never, total: 2 });
    render(<NeedsList conFiltroDeEstado />);
    await screen.findByRole("table");

    const propia = celdaDe("Vinculación con productores de berries", "Organización");
    expect(propia.textContent).toContain("Universidad del Bío-Bío");
    expect(propia.textContent).toContain("Tu organización");

    const ajena = celdaDe("Pérdidas post-cosecha en frambuesa", "Organización");
    expect(ajena.textContent).toContain("Agrícola del Itata SpA");
    expect(ajena.textContent).toContain("Otra organización");
    expect(ajena.textContent).toMatch(/sólo lectura/i);
    expect(ajena.textContent).not.toContain("Tu organización");
  });

  it("de la ajena NO dice «solo tu organización»: dice que desde la tuya sólo se lee", async () => {
    mock.mockResolvedValue({ items: [PROPIA, AJENA] as never, total: 2 });
    render(<NeedsList />);
    await screen.findByRole("table");
    const quien = celdaDe("Pérdidas post-cosecha en frambuesa", "Quién puede verlo").textContent ?? "";
    expect(quien).not.toMatch(/tu organización y|solo tu organización|Privada/i);
    expect(quien).toBe("Su organización; desde la tuya se lee sin poder cambiarla");
    // La propia sigue diciendo lo de siempre.
    expect(celdaDe("Vinculación con productores de berries", "Quién puede verlo").textContent).toBe(
      "Privada · solo tu organización",
    );
  });

  it("FALLA CERRADO: sin el campo, la fila no es «tuya» ni promete privacidad", async () => {
    mock.mockResolvedValue({ items: [SIN_CAMPO] as never, total: 1 });
    render(<NeedsList />);
    await screen.findByRole("table");
    const org = celdaDe("Sin dato de propiedad", "Organización").textContent ?? "";
    expect(org).not.toContain("Tu organización");
    expect(org).toMatch(/Sin confirmar/);
    expect(org).toMatch(/sólo lectura/i);
    const quien = celdaDe("Sin dato de propiedad", "Quién puede verlo").textContent ?? "";
    expect(quien).not.toMatch(/tu organización/i);
    expect(quien).toMatch(/No se pudo confirmar/);
  });

  it("los desafíos propios sólo se preguntan por una convertida PROPIA", async () => {
    mock.mockResolvedValue({ items: [PROPIA, AJENA, SIN_CAMPO] as never, total: 3 });
    render(<NeedsList />);
    await screen.findByRole("table");
    // Las convertidas son la ajena y la sin confirmar: su desafío no es de aquí.
    expect(listChallenges).not.toHaveBeenCalled();
  });

  it("el recuento no se presenta como de la organización cuando suma ajenas", async () => {
    mock.mockResolvedValue({ items: [PROPIA, AJENA, OTRA_AJENA] as never, total: 3 });
    const { container } = render(<NeedsList conFiltroDeEstado />);
    await screen.findByRole("table");
    expect(screen.getByText("3 necesidades, contando las de otras organizaciones")).toBeDefined();
    expect(container.textContent).not.toMatch(/necesidades registradas/i);
  });

  it("con todas propias el recuento es el de siempre", async () => {
    mock.mockResolvedValue({ items: [PROPIA] as never, total: 1 });
    render(<NeedsList conFiltroDeEstado />);
    await screen.findByRole("table");
    expect(screen.getByText("1 necesidad")).toBeDefined();
  });

  it("no pinta ningún conteo de ajenas, ni total ni por organización (small-N)", async () => {
    mock.mockResolvedValue({ items: [PROPIA, AJENA, OTRA_AJENA] as never, total: 3 });
    const { container } = render(<NeedsList conFiltroDeEstado />);
    await screen.findByRole("table");
    const texto = (container.textContent ?? "").replace(/\s+/g, " ");
    // El único número de la barra es el total; ninguno acompaña a un nombre.
    expect(texto).not.toMatch(/\b[12]\s+(ajenas?|de otras?|de Agrícola|de Apícola)/i);
    expect(texto).not.toMatch(/(Agrícola del Itata SpA|Apícola Ñuble Ltda\.)\s*[(:·]\s*\d/);
    expect(texto).not.toMatch(/\d+\s+propias?/i);
  });

  it("se puede ordenar por organización, con un botón real en la cabecera", async () => {
    mock.mockResolvedValue({ items: [PROPIA, AJENA, OTRA_AJENA] as never, total: 3 });
    render(<NeedsList />);
    await screen.findByRole("table");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Organización/ }));
    const titulos = screen
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getByRole("link").textContent);
    expect(titulos).toEqual([
      "Pérdidas post-cosecha en frambuesa", // Agrícola…
      "Trazabilidad de la miel", // Apícola…
      "Vinculación con productores de berries", // Universidad…
    ]);
  });

  it("la fila ajena se abre con un ENLACE real, y con el teclado", async () => {
    mock.mockResolvedValue({ items: [AJENA] as never, total: 1 });
    render(<NeedsList />);
    await screen.findByRole("table");
    const enlace = screen.getByRole("link", { name: "Pérdidas post-cosecha en frambuesa" });
    expect(enlace.getAttribute("href")).toBe("/needs/n-ajena");
    expect(filaDe("Pérdidas post-cosecha en frambuesa").getAttribute("tabindex")).toBeNull();
    expect(filaDe("Pérdidas post-cosecha en frambuesa").getAttribute("onclick")).toBeNull();
    enlace.focus();
    expect(document.activeElement).toBe(enlace);
  });

  it("pasa axe con propias, ajenas y sin confirmar", async () => {
    mock.mockResolvedValue({ items: [PROPIA, AJENA, SIN_CAMPO] as never, total: 3 });
    const { container } = render(<NeedsList conFiltroDeEstado />);
    await screen.findByRole("table");
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("#329 · NeedsList — vacío, carga y error se distinguen", () => {
  it("CARGA: dice que está cargando, y no hay tabla ni «no hay»", () => {
    mock.mockReturnValue(new Promise(() => {}));
    const { container } = render(<NeedsList />);
    expect(screen.getByText("Cargando necesidades…")).toBeDefined();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(container.textContent).not.toMatch(/No hay necesidades/);
  });

  it("ERROR: es una alerta con qué hacer, y NO se disfraza de lista vacía", async () => {
    mock.mockRejectedValue(
      new Error("No se pudieron cargar las necesidades. Revisa tu conexión e intenta de nuevo."),
    );
    const { container } = render(<NeedsList />);
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudieron cargar las necesidades\. Revisa tu conexión/);
    expect(container.textContent).not.toMatch(/No hay necesidades/);
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("VACÍO: lo dice sin alerta, y a quien no registra le dice qué verá aquí", async () => {
    mock.mockResolvedValue({ items: [], total: 0 });
    const { container } = render(<NeedsList canRegister={false} />);
    expect(await screen.findByText("No hay necesidades aún")).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Cargando necesidades…")).toBeNull();
    // No afirma que el listado sea sólo de la organización.
    expect(container.textContent).toMatch(/de tu organización ni de otras que puedas leer/);
  });
});
