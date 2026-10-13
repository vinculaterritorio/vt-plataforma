import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect, vi } from "vitest";
import { Alert } from "./alert";

const css = readFileSync(
  resolve(import.meta.dirname, "alert.module.css"),
  "utf8"
);
const tsx = readFileSync(resolve(import.meta.dirname, "alert.tsx"), "utf8");

expect.extend(toHaveNoViolations);

describe("Alert", () => {
  it("renders with title", () => {
    render(<Alert title="Esta es una alerta" />);
    expect(screen.getByText("Esta es una alerta")).toBeInTheDocument();
  });

  it("renders with title and description", () => {
    render(
      <Alert
        title="Título"
        description="Esta es la descripción de la alerta"
      />
    );
    expect(screen.getByText("Título")).toBeInTheDocument();
    expect(screen.getByText("Esta es la descripción de la alerta")).toBeInTheDocument();
  });

  it("renders all variant icons with correct text", () => {
    const { rerender } = render(
      <Alert variant="success" title="Success" />
    );
    expect(screen.getByText("Success")).toBeInTheDocument();

    rerender(<Alert variant="warning" title="Warning" />);
    expect(screen.getByText("Warning")).toBeInTheDocument();

    rerender(<Alert variant="danger" title="Danger" />);
    expect(screen.getByText("Danger")).toBeInTheDocument();

    rerender(<Alert variant="info" title="Info" />);
    expect(screen.getByText("Info")).toBeInTheDocument();
  });

  it("renders all size variants", () => {
    const { rerender, container } = render(
      <Alert size="comfortable" title="Comfortable" />
    );
    expect(container.querySelector(".size-comfortable")).toBeInTheDocument();

    rerender(<Alert size="compact" title="Compact" />);
    expect(container.querySelector(".size-compact")).toBeInTheDocument();
  });

  it("renders action button when provided", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();

    render(
      <Alert
        title="Con acción"
        action={{
          label: "Deshacer",
          onClick: onAction,
        }}
      />
    );

    const button = screen.getByText("Deshacer");
    await user.click(button);

    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("renders dismiss button when dismissible is true", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();

    render(
      <Alert
        title="Dismissible"
        dismissible
        onDismiss={onDismiss}
      />
    );

    const dismissButton = screen.getByLabelText("Cerrar alerta");
    await user.click(dismissButton);

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("hides alert when dismissed", async () => {
    const user = userEvent.setup();

    render(
      <Alert
        title="Esta alerta se cierra"
        dismissible
      />
    );

    expect(screen.getByText("Esta alerta se cierra")).toBeInTheDocument();

    const dismissButton = screen.getByLabelText("Cerrar alerta");
    await user.click(dismissButton);

    expect(screen.queryByText("Esta alerta se cierra")).not.toBeInTheDocument();
  });

  it("renders children content", () => {
    render(
      <Alert title="Con contenido">
        <div>Contenido personalizado</div>
      </Alert>
    );
    expect(screen.getByText("Contenido personalizado")).toBeInTheDocument();
  });

  it("has role alert for accessibility", () => {
    const { container } = render(<Alert title="Test" />);
    expect(container.querySelector('[role="alert"]')).toBeInTheDocument();
  });

  it("no escribe literales de color, primitivos ni --vt-font-body", () => {
    const forbidden =
      /#[0-9a-fA-F]{3,8}|rgb\(|hsl\(|--vt-p-|--vt-font-body|--vt-ease-out|--vt-sem-int-disabled-fill|--vt-sem-border-emphasized|--vt-sem-text-link-active/;
    expect(css).not.toMatch(forbidden);
    expect(tsx).not.toMatch(forbidden);
    expect(css).toMatch(/--vt-sem-fb-success-surface/);
    expect(css).toMatch(/--vt-sem-fb-danger-border/);
  });

  it("has no accessibility violations (success)", async () => {
    const { container } = render(
      <Alert variant="success" title="Success alert" />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (warning)", async () => {
    const { container } = render(
      <Alert variant="warning" title="Warning alert" />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (danger)", async () => {
    const { container } = render(
      <Alert variant="danger" title="Danger alert" />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (info)", async () => {
    const { container } = render(
      <Alert variant="info" title="Info alert" />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations with action and dismiss", async () => {
    const { container } = render(
      <Alert
        title="Full featured"
        description="Con botones de acción y cierre"
        action={{
          label: "Acción",
          onClick: () => {},
        }}
        dismissible
      />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  describe("Keyboard navigation", () => {
    it("action button is reachable with Tab", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Before</button>
          <Alert
            title="Test"
            action={{
              label: "Action",
              onClick: () => {},
            }}
          />
        </>
      );
      await user.tab();
      expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
      await user.tab();
      expect(screen.getByRole("button", { name: "Action" })).toHaveFocus();
    });

    it("dismiss button is keyboard operable", async () => {
      const user = userEvent.setup();
      const onDismiss = vi.fn();

      render(
        <Alert
          title="Test"
          dismissible
          onDismiss={onDismiss}
        />
      );

      const dismissButton = screen.getByLabelText("Cerrar alerta");
      dismissButton.focus();
      await user.keyboard("{Enter}");

      expect(onDismiss).toHaveBeenCalledTimes(1);
    });
  });

  it("forwards ref", () => {
    const ref = React.createRef<HTMLDivElement>();
    render(<Alert ref={ref} title="Test" />);
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
  });

  describe("iconografia — Lucide, no glifos de la fuente del sistema", () => {
    it("el icono de variante es un SVG y no un caracter de texto", () => {
      // Esto eran «✓ ⚠ ✕ ℹ» renderizados por la fuente del sistema.
      // CLAUDE.md fija Lucide; ademas los cuatro tenian cajas opticas distintas
      // entre si y «⚠» sale a color en Windows.
      const { container } = render(<Alert variant="warning" title="Aviso" />);
      const svg = container.querySelector("svg.icon");
      expect(svg).toBeInTheDocument();
      expect(container.textContent).not.toMatch(/[✓⚠✕ℹ]/);
    });

    it("las cuatro variantes traen icono, y el de peligro no es el de cerrar", () => {
      // «✕» servia a la vez de «peligro» y de «cerrar»: el mismo caracter con
      // dos significados en la misma caja. Ahora son CircleX y X.
      for (const v of ["success", "warning", "danger", "info"] as const) {
        const { container, unmount } = render(<Alert variant={v} title="T" />);
        expect(container.querySelector("svg.icon")).toBeInTheDocument();
        unmount();
      }
      const { container } = render(
        <Alert variant="danger" title="T" dismissible onDismiss={() => {}} />,
      );
      const svgs = container.querySelectorAll("svg");
      expect(svgs.length).toBe(2);
      expect(svgs[0].innerHTML).not.toBe(svgs[1].innerHTML);
    });

    it("el icono no se dibuja con tipografia", () => {
      expect(css).not.toMatch(/\.icon\s*\{[^}]*font-size/);
      expect(css).not.toMatch(/\.icon\s*\{[^}]*font-weight/);
    });
  });

  describe("acciones — el Button del sistema, no una copia local", () => {
    it("ya no existe la hoja del boton propio", () => {
      // Se habia desviado en dos puntos medibles: sin `:focus-visible` (el
      // anillo lo ponia el navegador, no --vt-sem-focus-ring) y con
      // min-height:32px, bajo el objetivo tactil de 44px que pide CLAUDE.md.
      expect(css).not.toContain(".action-button");
      expect(css).not.toContain(".dismiss-button");
    });

    it("el boton de cerrar conserva su nombre accesible", async () => {
      const onDismiss = vi.fn();
      render(<Alert title="T" dismissible onDismiss={onDismiss} />);
      const cerrar = screen.getByRole("button", { name: "Cerrar alerta" });
      await userEvent.click(cerrar);
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it("la tipografia sale de la escala, no de literales", () => {
      expect(css).toContain("--vt-type-");
      expect(css).not.toMatch(/font-size:\s*1[0-9]px/);
    });
  });
  describe("anuncio — alert interrumpe, status espera (#255)", () => {
    it("por defecto se anuncia como alert, como siempre", () => {
      render(<Alert variant="danger" title="Falló" />);
      expect(screen.getByRole("alert")).toHaveTextContent("Falló");
    });

    it("una confirmación puede anunciarse como status y deja de ser alert", () => {
      render(<Alert variant="success" role="status" title="Hecho" />);
      expect(screen.getByRole("status")).toHaveTextContent("Hecho");
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("el título es h3 por defecto y admite otro nivel para no saltarse ninguno", () => {
      const { rerender } = render(<Alert title="Aviso" />);
      expect(screen.getByRole("heading", { level: 3, name: "Aviso" })).toBeInTheDocument();
      rerender(<Alert title="Aviso" headingLevel={2} />);
      expect(screen.getByRole("heading", { level: 2, name: "Aviso" })).toBeInTheDocument();
    });

    /*
     * #337 — un aviso que va ANTES del `<h1>` de la página. Ahí no hay nivel
     * bueno: con `h2` queda un apartado por delante del título de la pantalla,
     * colgando de nada, y `h1` serían dos. El título deja de ser encabezado y
     * se sigue viendo y anunciando igual.
     */
    it("con headingLevel «none» el título no es un encabezado, y sigue dentro del aviso", async () => {
      const { container } = render(
        <main>
          <Alert title="Aviso antes del título" description="Qué pasó y qué hacer." headingLevel="none" />
          <h1>Título de la página</h1>
        </main>
      );
      expect(screen.getAllByRole("heading").map((h) => h.tagName)).toEqual(["H1"]);
      const aviso = screen.getByRole("alert");
      const titulo = screen.getByText("Aviso antes del título");
      expect(aviso).toContainElement(titulo);
      expect(titulo.tagName).toBe("P");
      // La misma clase que el encabezado: no cambia de aspecto por dejar de serlo.
      expect(titulo.className).toContain("title");
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  /*
   * #270 — al cerrar, el foco no cae a <body>. Lo midió QA de #253 con
   * AvisoDeIngreso: Enter sobre «Cerrar alerta» → foco en BODY, y el siguiente
   * Tab empezaba desde el principio de la página. Cada prueba de aquí falla
   * sin el arreglo (mutación: quitar `devolverFoco()` de `handleDismiss`).
   *
   * Escape no cierra: un Alert no es modal y el patrón `alert` de ARIA no le
   * asigna tecla. Escape es del Dialog.
   */
  describe("foco al cerrar (#270)", () => {
    async function cerrarCon(tecla: "{Enter}" | " ") {
      const user = userEvent.setup();
      screen.getByRole("button", { name: "Cerrar alerta" }).focus();
      await user.keyboard(tecla);
    }

    it("con Enter vuelve al elemento que tenía el foco antes de entrar al aviso", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Antes</button>
          <Alert title="Aviso" dismissible />
          <button>Después</button>
        </>
      );
      await user.tab();
      await user.tab();
      expect(screen.getByRole("button", { name: "Cerrar alerta" })).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(screen.queryByText("Aviso")).toBeNull();
      expect(document.activeElement).not.toBe(document.body);
      expect(screen.getByRole("button", { name: "Antes" })).toHaveFocus();
      // Y el recorrido sigue donde estaba el aviso, no desde el principio.
      await user.tab();
      expect(screen.getByRole("button", { name: "Después" })).toHaveFocus();
    });

    it("con Espacio, igual", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Antes</button>
          <Alert title="Aviso" dismissible />
        </>
      );
      await user.tab();
      await user.tab();
      await user.keyboard(" ");
      expect(screen.queryByText("Aviso")).toBeNull();
      expect(screen.getByRole("button", { name: "Antes" })).toHaveFocus();
    });

    it("returnFocusTo manda sobre el resto (ref)", async () => {
      function Caso() {
        const origen = React.useRef<HTMLButtonElement>(null);
        return (
          <>
            <button ref={origen}>Guardar</button>
            <button>Otro</button>
            <Alert title="Guardado" dismissible returnFocusTo={origen} />
          </>
        );
      }
      render(<Caso />);
      await cerrarCon("{Enter}");
      expect(screen.getByRole("button", { name: "Guardar" })).toHaveFocus();
    });

    it("returnFocusTo admite también el elemento", async () => {
      render(<button>Origen</button>);
      const origen = screen.getByRole("button", { name: "Origen" });
      render(<Alert title="A" dismissible returnFocusTo={origen} />);
      await cerrarCon(" ");
      expect(origen).toHaveFocus();
    });

    it("si el anterior ya no está, va al contenedor enfocable más cercano", async () => {
      const user = userEvent.setup();
      function Caso() {
        const [previo, setPrevio] = React.useState(true);
        return (
          <>
            {previo && <button onBlur={() => setPrevio(false)}>Efímero</button>}
            <div tabIndex={-1} data-testid="avisos">
              <Alert title="Aviso" dismissible />
            </div>
          </>
        );
      }
      render(<Caso />);
      await user.tab();
      await user.tab();
      expect(screen.queryByRole("button", { name: "Efímero" })).toBeNull();
      await user.keyboard("{Enter}");
      expect(screen.getByTestId("avisos")).toHaveFocus();
    });

    it("sin nada mejor, va a main#contenido", async () => {
      render(
        <main id="contenido" tabIndex={0}>
          <Alert title="Aviso" dismissible />
        </main>
      );
      await cerrarCon("{Enter}");
      expect(screen.getByRole("main")).toHaveFocus();
    });

    it("un <main> sin tabindex se hace enfocable con -1, fuera del orden de Tab", async () => {
      render(
        <main>
          <Alert title="Aviso" dismissible />
        </main>
      );
      await cerrarCon("{Enter}");
      const main = screen.getByRole("main");
      expect(main).toHaveFocus();
      expect(main).toHaveAttribute("tabindex", "-1");
    });

    it("también cuando es la pantalla la que lo quita en onDismiss (patrón de membresías)", async () => {
      const user = userEvent.setup();
      function Pantalla() {
        const [msg, setMsg] = React.useState<string | null>("Hecho");
        return (
          <>
            <button>Agregar</button>
            <div tabIndex={-1} data-testid="avisos">
              {msg && (
                <Alert role="status" title={msg} dismissible onDismiss={() => setMsg(null)} />
              )}
            </div>
          </>
        );
      }
      render(<Pantalla />);
      // Como useAvisoConFoco: el foco llega al contenedor y de ahí al botón.
      screen.getByTestId("avisos").focus();
      await user.tab();
      await user.keyboard("{Enter}");
      expect(screen.queryByText("Hecho")).toBeNull();
      expect(screen.getByTestId("avisos")).toHaveFocus();
    });

    it("no toma el foco al montarse", () => {
      render(
        <>
          <button autoFocus>Fuera</button>
          <Alert title="Aviso" dismissible />
        </>
      );
      expect(screen.getByRole("button", { name: "Fuera" })).toHaveFocus();
    });

    it("sigue funcionando la ref que pasa quien lo usa (useAvisoConFoco)", () => {
      const ref = React.createRef<HTMLDivElement>();
      render(<Alert ref={ref} title="T" dismissible />);
      expect(ref.current).toHaveAttribute("role", "alert");
    });

    for (const tema of ["light", "dark"] as const) {
      for (const size of ["comfortable", "compact"] as const) {
        it(`tema ${tema}, densidad ${size}: el foco no cae a body y axe limpio`, async () => {
          const user = userEvent.setup();
          const { container } = render(
            <div data-vt-theme={tema}>
              <button>Antes</button>
              <Alert size={size} variant="warning" title="Aviso" description="Texto" dismissible />
            </div>
          );
          expect(await axe(container)).toHaveNoViolations();
          await user.tab();
          await user.tab();
          await user.keyboard("{Enter}");
          expect(document.activeElement).not.toBe(document.body);
          expect(screen.getByRole("button", { name: "Antes" })).toHaveFocus();
          expect(await axe(container)).toHaveNoViolations();
        });
      }
    }
  });
});
