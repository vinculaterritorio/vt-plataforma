import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect, vi } from "vitest";
import { Save, Trash2 } from "lucide-react";
import { Button, buttonLinkProps } from "./button";

const css = readFileSync(resolve(import.meta.dirname, "button.module.css"), "utf8");
const tsx = readFileSync(resolve(import.meta.dirname, "button.tsx"), "utf8");

expect.extend(toHaveNoViolations);

describe("Button", () => {
  it("renders with text", () => {
    render(<Button>Click me</Button>);
    expect(screen.getByText("Click me")).toBeInTheDocument();
  });

  it("renders all variants", () => {
    const { rerender } = render(<Button variant="primary">Primary</Button>);
    expect(screen.getByRole("button", { name: "Primary" })).toHaveClass(
      "variant-primary"
    );

    rerender(<Button variant="secondary">Secondary</Button>);
    expect(screen.getByRole("button", { name: "Secondary" })).toHaveClass(
      "variant-secondary"
    );

    rerender(<Button variant="tertiary">Tertiary</Button>);
    expect(screen.getByRole("button", { name: "Tertiary" })).toHaveClass(
      "variant-tertiary"
    );
  });

  it("renders all sizes", () => {
    const { rerender } = render(<Button size="comfortable">Comfortable</Button>);
    expect(screen.getByRole("button", { name: "Comfortable" })).toHaveClass(
      "size-comfortable"
    );

    rerender(<Button size="compact">Compact</Button>);
    expect(screen.getByRole("button", { name: "Compact" })).toHaveClass(
      "size-compact"
    );
  });

  it("handles disabled state", () => {
    render(<Button disabled>Disabled</Button>);
    expect(screen.getByRole("button", { name: "Disabled" })).toBeDisabled();
  });

  it("handles loading state", () => {
    render(<Button loading>Loading</Button>);
    const button = screen.getByRole("button", { name: "Loading" });
    // No es un `disabled` nativo: un control deshabilitado suelta el foco (#338).
    expect(button).not.toHaveAttribute("disabled");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveClass("loading");
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("por defecto no es submit (guardar ≠ publicar accidental)", () => {
    render(
      <form>
        <Button>Acción</Button>
      </form>
    );
    expect(screen.getByRole("button", { name: "Acción" })).toHaveAttribute(
      "type",
      "button"
    );
  });

  it("sella compact en el control para --vt-density-control, no en el perfil", () => {
    const { rerender } = render(<Button size="compact">Compact</Button>);
    expect(screen.getByRole("button", { name: "Compact" })).toHaveAttribute(
      "data-vt-density",
      "compact"
    );
    rerender(<Button size="comfortable">Comfortable</Button>);
    expect(
      screen.getByRole("button", { name: "Comfortable" })
    ).not.toHaveAttribute("data-vt-density");
  });

  it("no escribe literales de color, primitivos ni --vt-font-body", () => {
    const forbidden =
      /#[0-9a-fA-F]{3,8}|rgb\(|hsl\(|--vt-p-|--vt-font-body|--vt-ease-out|--vt-sem-int-disabled-fill|--vt-sem-border-emphasized|--vt-sem-text-link-active/;
    expect(css).not.toMatch(forbidden);
    expect(tsx).not.toMatch(forbidden);
    expect(css).toMatch(/--vt-font-ui/);
    expect(css).toMatch(/--vt-density-control/);
    expect(css).toMatch(/--vt-sem-focus-ring/);
  });

  it("has no accessibility violations (primary)", async () => {
    const { container } = render(<Button variant="primary">Primary</Button>);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (secondary)", async () => {
    const { container } = render(
      <Button variant="secondary">Secondary</Button>
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (tertiary)", async () => {
    const { container } = render(
      <Button variant="tertiary">Tertiary</Button>
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (loading y disabled)", async () => {
    const { container } = render(
      <>
        <Button loading>Guardando</Button>
        <Button disabled>No disponible</Button>
      </>
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  describe("Keyboard navigation", () => {
    it("is reachable with Tab in document order", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Before</button>
          <Button>Target</Button>
        </>
      );
      await user.tab();
      expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
      await user.tab();
      expect(screen.getByRole("button", { name: "Target" })).toHaveFocus();
    });

    it("activates with Enter", async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(<Button onClick={onClick}>Enter test</Button>);
      await user.tab();
      expect(screen.getByRole("button", { name: "Enter test" })).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("activates with Space", async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(<Button onClick={onClick}>Space test</Button>);
      await user.tab();
      await user.keyboard(" ");
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("is not reachable with Tab when disabled", async () => {
      const user = userEvent.setup();
      render(
        <>
          <Button disabled>Disabled</Button>
          <button>After</button>
        </>
      );
      await user.tab();
      expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    });
  });

  it("forwards ref", () => {
    const ref = React.createRef<HTMLButtonElement>();
    render(<Button ref={ref}>Ref test</Button>);
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
  });
});

/**
 * Lo que se anade el 13-09-2026: ranuras de icono y variante de peligro.
 *
 * El boton no tenia forma de llevar icono, asi que cada consumidor que queria
 * uno se construia su propio boton a mano —el «Cerrar sesion» de la barra
 * superior era uno de esos— y el sistema de diseno se quedaba mirando. Y no
 * habia lenguaje visual para lo destructivo en un producto que si tiene actos
 * irreversibles.
 */
describe("Button — iconos y peligro", () => {
  it("el icono es decorativo: el nombre accesible sigue siendo el rotulo", () => {
    const { container } = render(<Button iconStart={Save}>Guardar</Button>);
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute("aria-hidden")).toBe("true");
  });

  it("admite icono al inicio y al final a la vez", () => {
    const { container } = render(
      <Button iconStart={Save} iconEnd={Trash2}>
        Dos
      </Button>,
    );
    expect(container.querySelectorAll("svg")).toHaveLength(2);
  });

  it("con loading el icono de inicio cede el sitio al girador", () => {
    const { container } = render(
      <Button iconStart={Save} loading>
        Guardando
      </Button>,
    );
    // Un glifo girando y un icono fijo a la izquierda del mismo rotulo no
    // significan nada juntos.
    expect(container.querySelectorAll("svg")).toHaveLength(0);
    expect(screen.getByRole("button")).toHaveAttribute("aria-busy", "true");
  });

  it("un boton solo de icono avisa en desarrollo si no trae aria-label", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(<Button iconStart={Trash2} />);
    expect(aviso).toHaveBeenCalledOnce();
    aviso.mockRestore();
  });

  it("con aria-label no avisa, y ese es su nombre accesible", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(<Button iconStart={Trash2} aria-label="Eliminar" />);
    expect(aviso).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Eliminar" })).toBeInTheDocument();
    aviso.mockRestore();
  });

  it("la variante danger usa la familia de feedback, no un relleno solido", () => {
    // El par texto-sobre-superficie de peligro ya lo vigila check-contrast en
    // los dos temas; `--vt-sem-fb-danger-solid` no lo mide nadie y en oscuro es
    // un rojo claro. Esta prueba fija la decision para que no se revierta a
    // «primario pero rojo» sin darse cuenta.
    expect(css).toContain("--vt-sem-fb-danger-surface");
    expect(css).toContain("--vt-sem-fb-danger-text");
    expect(css).not.toMatch(/\.variant-danger\s*\{[^}]*background:\s*var\(--vt-sem-fb-danger-solid\)/);
  });

  it("danger no rompe axe", async () => {
    const { container } = render(
      <Button variant="danger" iconStart={Trash2}>
        Terminar convenio
      </Button>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  describe("buttonLinkProps — apariencia de boton sobre un enlace real", () => {
    it("un enlace con la apariencia sigue siendo un enlace, no un boton", () => {
      // Esta es la razon de existir del helper. `apps/web` pintaba los CTA de
      // navegacion con `.btn`/`.btnPrimary` copiados en la hoja de la pagina;
      // la alternativa facil habria sido <Button onClick={router.push}>, que
      // se ve igual y le cambia el rol a quien usa lector de pantalla.
      render(
        <a href="/needs/new" {...buttonLinkProps()}>
          Registrar necesidad
        </a>,
      );
      const enlace = screen.getByRole("link", { name: "Registrar necesidad" });
      expect(enlace).toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("devuelve exactamente las clases del boton del sistema", () => {
      const { className } = buttonLinkProps({ variant: "secondary" });
      expect(className.split(" ")).toContain("button");
      expect(className.split(" ")).toContain("variant-secondary");
      expect(className.split(" ")).toContain("size-comfortable");
    });

    it("compact viaja tambien por el atributo de densidad, como en Button", () => {
      // Sin esto el enlace compacto encogeria de letra pero no de caja: la
      // densidad de este sistema se resuelve con `data-vt-density`, no solo
      // con la clase.
      const props = buttonLinkProps({ size: "compact" });
      expect(props["data-vt-density"]).toBe("compact");
      expect(buttonLinkProps()["data-vt-density"]).toBeUndefined();
    });

    it("no ofrece `disabled`: un enlace no se deshabilita", () => {
      expect(tsx).not.toMatch(/ButtonLinkAppearance[\s\S]*?disabled/);
    });

    it("un enlace con apariencia de boton no rompe axe", async () => {
      const { container } = render(
        <a href="/contexto" {...buttonLinkProps()}>
          Elegir contexto
        </a>,
      );
      expect(await axe(container)).toHaveNoViolations();
    });
  });
});

/**
 * #338 — mientras se guarda, el foco no se pierde.
 *
 * `loading` era un `disabled` nativo, y un control que se deshabilita con el
 * foco puesto lo suelta: medido en Chromium, el foco pasaba por <body> en cada
 * guardado. Ahora `loading` es `aria-disabled`: el botón sigue enfocable y es el
 * propio botón el que se niega a activarse.
 *
 * jsdom no quita el foco a un control que se deshabilita, así que aquí se
 * afirma la CAUSA (no hay `disabled` nativo, sigue en el orden de tabulación);
 * el efecto se mide en el navegador (`apps/web/e2e/dialogo.spec.ts`).
 */
describe("Button — loading conserva el foco y no se activa dos veces (#338)", () => {
  function Guardable({ onClick }: { onClick: () => void }) {
    const [guardando, setGuardando] = React.useState(false);
    return (
      <Button
        loading={guardando}
        onClick={() => {
          onClick();
          setGuardando(true);
        }}
      >
        Guardar
      </Button>
    );
  }

  it("al pasar a loading con el foco puesto, el foco sigue en el botón", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Guardable onClick={onClick} />);
    await user.tab();
    await user.keyboard("{Enter}");
    const boton = screen.getByRole("button", { name: "Guardar" });
    expect(boton).toHaveAttribute("aria-busy", "true");
    expect(boton).not.toHaveAttribute("disabled");
    expect(document.activeElement).toBe(boton);
  });

  it("en loading sigue en el orden de tabulación", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Button loading>Guardando</Button>
        <button>Después</button>
      </>,
    );
    await user.tab();
    expect(screen.getByRole("button", { name: "Guardando" })).toHaveFocus();
  });

  it("clic, Enter y Espacio no llaman a onClick mientras está en loading", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Guardable onClick={onClick} />);
    const boton = screen.getByRole("button", { name: "Guardar" });
    await user.click(boton);
    expect(onClick).toHaveBeenCalledTimes(1);
    // Segunda, tercera y cuarta activación, con el botón ya guardando.
    await user.click(boton);
    await user.dblClick(boton);
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(boton);
  });

  it("el clic que se niega tampoco llega a quien envuelve al botón", async () => {
    const user = userEvent.setup();
    const delContenedor = vi.fn();
    render(
      <div role="presentation" onClick={delContenedor}>
        <Button loading>Guardando</Button>
      </div>,
    );
    await user.click(screen.getByRole("button", { name: "Guardando" }));
    expect(delContenedor).not.toHaveBeenCalled();
  });

  it("el nombre accesible se conserva, y `aria-busy`/`aria-disabled` sólo existen en loading", () => {
    const { rerender } = render(<Button iconStart={Save}>Guardar borrador</Button>);
    const boton = screen.getByRole("button", { name: "Guardar borrador" });
    expect(boton).not.toHaveAttribute("aria-busy");
    expect(boton).not.toHaveAttribute("aria-disabled");
    rerender(
      <Button iconStart={Save} loading>
        Guardar borrador
      </Button>,
    );
    expect(screen.getByRole("button", { name: "Guardar borrador" })).toBe(boton);
    expect(boton).toHaveAttribute("aria-busy", "true");
    expect(boton).toHaveAttribute("aria-disabled", "true");
  });

  describe("type=submit dentro de un <form>", () => {
    function Formulario({ loading, onSubmit }: { loading: boolean; onSubmit: () => void }) {
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <label htmlFor="nombre">Nombre</label>
          <input id="nombre" defaultValue="algo" />
          <Button type="submit" loading={loading}>
            Guardar
          </Button>
        </form>
      );
    }

    it("sin loading envía: con clic, con Enter en el botón y con Enter desde el campo", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn();
      render(<Formulario loading={false} onSubmit={onSubmit} />);
      await user.click(screen.getByRole("button", { name: "Guardar" }));
      await user.keyboard("{Enter}");
      await user.click(screen.getByLabelText("Nombre"));
      await user.keyboard("{Enter}");
      expect(onSubmit).toHaveBeenCalledTimes(3);
    });

    it("en loading no envía: ni clic, ni Enter o Espacio en el botón, ni Enter desde el campo", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn();
      render(<Formulario loading onSubmit={onSubmit} />);
      const boton = screen.getByRole("button", { name: "Guardar" });
      await user.click(boton);
      await user.keyboard("{Enter}");
      await user.keyboard(" ");
      // El envío implícito pasa por el botón por defecto del formulario: el
      // navegador le manda un clic, y ese clic es el que aquí se niega.
      await user.click(screen.getByLabelText("Nombre"));
      await user.keyboard("{Enter}");
      await user.keyboard("{Enter}");
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });

  describe("disabled sigue siendo el `disabled` nativo", () => {
    it("sin loading: atributo nativo, sin aria-disabled, fuera del tabulador y sin onClick", async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(
        <>
          <Button disabled onClick={onClick}>
            No disponible
          </Button>
          <button>Después</button>
        </>,
      );
      const boton = screen.getByRole("button", { name: "No disponible" });
      expect(boton).toBeDisabled();
      expect(boton).toHaveAttribute("disabled");
      expect(boton).not.toHaveAttribute("aria-disabled");
      expect(boton).not.toHaveAttribute("aria-busy");
      await user.click(boton);
      expect(onClick).not.toHaveBeenCalled();
      await user.tab();
      expect(screen.getByRole("button", { name: "Después" })).toHaveFocus();
    });

    it("`disabled` y `loading` a la vez (el `disabled={!listo || guardando}` de las pantallas): manda loading, y sigue sin activarse", async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(
        <Button disabled loading onClick={onClick}>
          Guardando
        </Button>,
      );
      const boton = screen.getByRole("button", { name: "Guardando" });
      expect(boton).not.toHaveAttribute("disabled");
      expect(boton).toHaveAttribute("aria-disabled", "true");
      await user.click(boton);
      await user.keyboard("{Enter}");
      expect(onClick).not.toHaveBeenCalled();
    });

    it("un `aria-disabled` que ponga el consumidor se respeta cuando no hay loading", () => {
      render(<Button aria-disabled="true">Sin permiso</Button>);
      expect(screen.getByRole("button", { name: "Sin permiso" })).toHaveAttribute("aria-disabled", "true");
    });
  });

  describe("el aspecto de loading es el de disabled, sin el atributo nativo", () => {
    const sinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const reglas = [...sinComentarios.matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1]!.trim());

    it("cada regla de `:disabled` cubre también `[aria-disabled=\"true\"]`", () => {
      const deDisabled = reglas.filter((r) => /:disabled/.test(r.replace(/:not\(:disabled\)/g, "")));
      expect(deDisabled.length).toBe(4); // primary, secondary, tertiary, danger
      for (const r of deDisabled) expect(r).toContain('[aria-disabled="true"]');
    });

    it("hover y active no se pintan sobre un botón en loading", () => {
      const interactivas = reglas.filter((r) => /:(hover|active)/.test(r));
      expect(interactivas.length).toBe(8); // 4 variantes × hover y active
      for (const r of interactivas) {
        expect(r).toContain(":not(:disabled)");
        expect(r).toContain(':not([aria-disabled="true"])');
      }
    });

    it("el anillo de foco no se le quita a ningún estado", () => {
      expect(sinComentarios).toMatch(/\.button:focus-visible\s*\{[^}]*outline:/);
      expect(sinComentarios).not.toMatch(/outline:\s*(none|0)/);
    });
  });

  it("axe sin violaciones en loading: las cuatro variantes y los tres tamaños", async () => {
    const { container } = render(
      <>
        {(["primary", "secondary", "tertiary", "danger"] as const).map((variant) =>
          (["comfortable", "compact", "lg"] as const).map((size) => (
            <Button key={variant + size} variant={variant} size={size} loading>
              Guardando {variant} {size}
            </Button>
          )),
        )}
      </>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
