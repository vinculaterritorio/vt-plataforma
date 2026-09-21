import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect, vi } from "vitest";
import { ErrorPanel } from "./error-panel";
import { Button, buttonLinkProps } from "../button/button";

const css = readFileSync(resolve(import.meta.dirname, "error-panel.module.css"), "utf8");

/**
 * La hoja sin comentarios.
 *
 * Las reglas de pureza son sobre lo que el navegador aplica, no sobre la prosa
 * que lo explica: el comentario de cabecera cita «#126» y la frase «cero
 * --vt-p-*», y las dos hacían saltar sus propias comprobaciones. Una guarda que
 * se dispara con su propia documentación enseña a quitar los comentarios.
 */
const declaraciones = css.replace(/\/\*[\s\S]*?\*\//g, "");
const tsx = readFileSync(resolve(import.meta.dirname, "error-panel.tsx"), "utf8");

expect.extend(toHaveNoViolations);

/** El caso que motiva el componente: contexto revocado al conmutar (S-003). */
const CONTEXTO_REVOCADO = {
  title: "No pudimos activar el contexto Gobierno Regional de Ñuble",
  reassurance: "Sigues trabajando en UnACh; nada de lo que hiciste se perdió.",
  whatHappened:
    "Tu membresía en esa organización ya no está activa. Los permisos se revisan en el servidor cada vez que cambias de contexto.",
  whatToDo:
    "Pide a quien administra esa organización que reactive tu membresía, o elige otro contexto.",
} as const;

describe("ErrorPanel", () => {
  it("dice qué pasó y qué hacer, con las dos etiquetas visibles", () => {
    render(<ErrorPanel {...CONTEXTO_REVOCADO} />);
    expect(screen.getByText("Qué pasó")).toBeInTheDocument();
    expect(screen.getByText("Qué hacer")).toBeInTheDocument();
    expect(screen.getByText(CONTEXTO_REVOCADO.whatHappened)).toBeInTheDocument();
    expect(screen.getByText(CONTEXTO_REVOCADO.whatToDo)).toBeInTheDocument();
  });

  it("el título es el encabezado del panel, no un párrafo suelto", () => {
    render(<ErrorPanel {...CONTEXTO_REVOCADO} />);
    expect(
      screen.getByRole("heading", { name: CONTEXTO_REVOCADO.title, level: 1 }),
    ).toBeInTheDocument();
  });

  it("dentro de una pantalla que ya tiene h1, el titulo baja a h2", () => {
    // Dos h1 en un documento dejan a quien navega por encabezados sin saber
    // donde esta. `h1` por defecto porque los dos consumidores de hoy
    // --error.tsx y not-found.tsx-- SON la pantalla.
    render(<ErrorPanel {...CONTEXTO_REVOCADO} titleAs="h2" />);
    expect(
      screen.getByRole("heading", { name: CONTEXTO_REVOCADO.title, level: 2 }),
    ).toBeInTheDocument();
  });

  it("se anuncia como alerta sin atrapar el foco", () => {
    // `alert` y no `alertdialog`: informa de lo ya ocurrido y ofrece salidas.
    // Atrapar el foco dejaría sin salida a quien llega con el teclado.
    render(<ErrorPanel {...CONTEXTO_REVOCADO} />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("lo que sigue siendo cierto se dice, y es opcional", () => {
    const { rerender } = render(<ErrorPanel {...CONTEXTO_REVOCADO} />);
    expect(screen.getByText(CONTEXTO_REVOCADO.reassurance)).toBeInTheDocument();

    const { reassurance, ...sinConsuelo } = CONTEXTO_REVOCADO;
    rerender(<ErrorPanel {...sinConsuelo} />);
    expect(screen.queryByText(reassurance)).not.toBeInTheDocument();
  });

  // ── La regla dura ───────────────────────────────────────────────────────

  describe("nunca un identificador interno ni un código sin traducir", () => {
    it("la API no tiene por dónde colar un código, un correlationId ni una traza", () => {
      // No es «se recomienda no pasarlos»: es que no hay propiedad donde
      // ponerlos. Una recomendación se incumple; una API que no lo admite, no.
      const props = tsx.slice(
        tsx.indexOf("export interface ErrorPanelProps"),
        tsx.indexOf("}", tsx.indexOf("export interface ErrorPanelProps")),
      );
      // Los nombres declarados, no el texto: los comentarios de arriba CITAN
      // «correlationId» para explicar por qué no está, y una comprobación que
      // se dispara con su propia explicación enseña a borrar la explicación.
      const declarados = props
        .split("\n")
        .map((linea) => /^\s{2}(\w+)\??:/.exec(linea)?.[1])
        .filter((nombre): nombre is string => Boolean(nombre));

      expect(declarados.length).toBeGreaterThan(0);
      for (const prohibida of ["code", "correlationId", "stack", "error", "detail", "digest"]) {
        expect(declarados, `ErrorPanelProps no puede tener «${prohibida}»`).not.toContain(
          prohibida,
        );
      }
    });

    it("la hora ocupa el lugar del correlationId y es texto legible", () => {
      render(<ErrorPanel {...CONTEXTO_REVOCADO} occurredAt="14:32" />);
      expect(screen.getByText("14:32")).toBeInTheDocument();
      expect(screen.getByText(/escribe a soporte con la hora/i)).toBeInTheDocument();
    });

    it("la hora es la de Chile aunque el proceso corra en UTC, como el servidor", () => {
      /*
       * El 404 local se rompía al hidratar: el servidor (UTC) escribía «13:26» y
       * el navegador «10:26», y React volvía a renderizar el árbol entero en el
       * cliente. Se fija el instante y se pone el PROCESO en UTC, que es como
       * pinta el servidor: la hora tiene que salir igual que en el navegador.
       */
      const zonaPrevia = process.env.TZ;
      process.env.TZ = "UTC";
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-09-21T13:26:00Z"));
      try {
        const { container } = render(<ErrorPanel {...CONTEXTO_REVOCADO} />);
        expect(container.querySelector("time")?.textContent).toBe("10:26");
      } finally {
        vi.useRealTimers();
        if (zonaPrevia === undefined) delete process.env.TZ;
        else process.env.TZ = zonaPrevia;
      }
    });

    it("sin pasarla, se toma la hora de cuando la persona vio el fallo", () => {
      // No es decoracion: si hay que escribir a soporte, la hora local es el
      // unico dato que permite encontrar el suceso en los registros sin ensenar
      // un identificador interno en pantalla.
      const { container } = render(<ErrorPanel {...CONTEXTO_REVOCADO} />);
      const reloj = container.querySelector("time");
      expect(reloj).toBeInTheDocument();
      expect(reloj?.textContent).toMatch(/^\d{1,2}:\d{2}$/);
    });
  });

  // ── Punto 1 del DoD: estados ────────────────────────────────────────────

  describe("estados: los de las acciones, que es donde hay interacción", () => {
    it("las acciones que recibe funcionan y conservan su semantica", async () => {
      const reintentar = vi.fn();
      render(
        <ErrorPanel
          {...CONTEXTO_REVOCADO}
          actions={
            <>
              <Button variant="primary" onClick={reintentar}>
                Reintentar
              </Button>
              <a href="/mi-trabajo" {...buttonLinkProps({ variant: "secondary" })}>
                Ir a Mi trabajo
              </a>
            </>
          }
        />,
      );
      await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(reintentar).toHaveBeenCalledTimes(1);
      // El que navega sigue siendo un ENLACE, no un boton con onClick: se abre
      // en otra pestana, se copia, y el lector de pantalla lo anuncia como tal.
      expect(screen.getByRole("link", { name: "Ir a Mi trabajo" })).toBeInTheDocument();
    });

    it("el panel no trae hoja de boton propia: la pone quien pasa la accion", () => {
      // El defecto que ya cayó en Alert, EmptyState, TopBar y ContextSwitcher:
      // una copia a mano se desvía en `:focus-visible` y en el objetivo táctil.
      expect(css).not.toMatch(/\.(boton|button|accion(Primaria|Secundaria))\s*\{/);
      expect(css).not.toContain("cursor: pointer");
    });

    it("el panel no suprime el anillo de foco de nada que contenga", () => {
      expect(css).not.toMatch(/outline:\s*none/);
    });
  });

  // ── Punto 2 del DoD: las dos densidades ─────────────────────────────────

  describe("las dos densidades", () => {
    it("compact marca el atributo para que lo hereden los botones", () => {
      const { container, rerender } = render(
        <ErrorPanel {...CONTEXTO_REVOCADO} size="compact" />,
      );
      expect(container.firstElementChild).toHaveAttribute("data-vt-density", "compact");

      rerender(<ErrorPanel {...CONTEXTO_REVOCADO} size="comfortable" />);
      expect(container.firstElementChild).not.toHaveAttribute("data-vt-density");
    });

    it("compact cambia de verdad el espaciado, no sólo la clase", () => {
      expect(css).toMatch(/\.panel\.size-compact\s*\{[^}]*padding/);
      expect(css).toMatch(/\.panel\.size-compact\s*\{[^}]*gap/);
    });

    it("la densidad se lee de los tokens, no de números sueltos", () => {
      expect(css).toContain("var(--vt-density-control)");
    });
  });

  // ── Puntos 3 y 7 del DoD: temas y pureza ────────────────────────────────

  describe("pureza: cero literales, cero primitivos, cero tamaños fuera de la escala", () => {
    it("ningún color escrito a mano", () => {
      expect(declaraciones).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(declaraciones).not.toMatch(/\brgba?\(/);
      expect(declaraciones).not.toMatch(/\bhsla?\(/);
    });

    it("ningún primitivo --vt-p-*: sólo la capa semántica", () => {
      expect(declaraciones).not.toContain("--vt-p-");
    });

    it("ningún tamaño de letra fuera de --vt-type-*", () => {
      const tamanos = css.match(/font-size:\s*([^;]+);/g) ?? [];
      expect(tamanos.length).toBeGreaterThan(0);
      for (const declaracion of tamanos) {
        expect(declaracion, `${declaracion} no sale de la escala`).toContain("--vt-type-");
      }
    });

    it("ningún espaciado en píxeles: se escribe por nombre", () => {
      // CLAUDE.md: «el espaciado se escribe por nombre, nunca 16px».
      // Sin expresión regular compleja: se parte por `;` y se mira cada
      // declaración. Una regex con alternancia y cuantificadores anidados sobre
      // texto de entrada es justo lo que el linter de seguridad rechaza, y aquí
      // no hace falta ninguna.
      const espaciados = declaraciones
        .split(";")
        .map((d) => d.trim())
        .filter((d) => ["padding", "margin", "gap"].some((p) => d.startsWith(p)));

      expect(espaciados.length).toBeGreaterThan(0);
      for (const d of espaciados) {
        // La regla es «nunca 16px», no «todo margen es un token»: `margin: 0` y
        // `margin-left: auto` son palabras clave de maquetación, no medidas. Lo
        // que no puede aparecer es una cifra con unidad escrita a mano.
        const valor = d.slice(d.indexOf(":") + 1).trim();
        if (!/\d/.test(valor)) continue;
        if (valor === "0") continue;
        expect(d, `${d} debería usar --vt-space-*`).toMatch(/var\(--vt-/);
      }
    });

    it("el tema lo ponen los tokens semánticos, así que funciona en los dos", () => {
      // Claro y oscuro salen de `[data-vt-theme]` en tokens.css, que
      // `check:contrast` ya mide para los dos. La condición que hay que cumplir
      // aquí es no tener ningún color propio que se escape de ese sistema —lo
      // de arriba— y usar pares semánticos de feedback, que es lo que se mide.
      expect(css).toContain("--vt-sem-fb-danger-surface");
      expect(css).toContain("--vt-sem-fb-danger-text");
      expect(css).toContain("--vt-sem-fb-danger-border");
      expect(css).toContain("--vt-sem-fb-danger-solid");
    });
  });

  // ── Punto 4 del DoD: responsive declarado ───────────────────────────────

  describe("responsive 1440 / 1024 / 390", () => {
    it("el ancho se mide en caracteres, no en píxeles de pantalla", () => {
      expect(css).toContain("max-width: var(--vt-measure-help)");
    });

    it("a 390 las dos filas bajan a una columna y las acciones se apilan", () => {
      const movil = css.slice(css.indexOf("@media (max-width: 767px)"));
      expect(movil).toContain("grid-template-columns: minmax(0, 1fr)");
      expect(movil).toContain("flex-direction: column");
    });

    it("no se fija ninguna altura ni anchura en píxeles", () => {
      expect(css).not.toMatch(/(?<!max-)(?<!min-)(width|height):\s*\d+px/);
    });
  });

  // ── Punto 5 del DoD: teclado y axe ──────────────────────────────────────

  describe("teclado y axe", () => {
    it("el recorrido por teclado llega a las dos acciones en el orden visual", async () => {
      const primaria = vi.fn();
      render(
        <ErrorPanel
          {...CONTEXTO_REVOCADO}
          occurredAt="14:32"
          actions={
            <>
              <Button variant="primary" onClick={primaria}>
                Elegir otro contexto
              </Button>
              <Button variant="secondary" onClick={vi.fn()}>
                Seguir en UnACh
              </Button>
            </>
          }
        />,
      );

      await userEvent.tab();
      expect(screen.getByRole("button", { name: "Elegir otro contexto" })).toHaveFocus();
      await userEvent.tab();
      expect(screen.getByRole("button", { name: "Seguir en UnACh" })).toHaveFocus();

      // Y se activa con el teclado, no sólo con el ratón.
      await userEvent.tab({ shift: true });
      await userEvent.keyboard("{Enter}");
      expect(primaria).toHaveBeenCalledTimes(1);
    });

    it("nada que no sea interactivo recibe tabindex", () => {
      expect(tsx).not.toContain("tabIndex");
    });

    it("axe no encuentra violaciones", async () => {
      const { container } = render(
        <ErrorPanel
          {...CONTEXTO_REVOCADO}
          occurredAt="14:32"
          actions={
            <Button variant="primary" onClick={vi.fn()}>
              Elegir otro contexto
            </Button>
          }
        />,
      );
      expect(await axe(container)).toHaveNoViolations();
    });

    it("axe tampoco en compact ni sin acciones", async () => {
      const { container } = render(<ErrorPanel {...CONTEXTO_REVOCADO} size="compact" />);
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  // ── El color no es el único portador de significado ─────────────────────

  it("el estado se sostiene sin color: barra lateral, icono y etiquetas", () => {
    // CLAUDE.md: «el color nunca es el único portador de significado».
    expect(css).toMatch(/border-left:\s*var\(--vt-border-thick\)/);
    const { container } = render(<ErrorPanel {...CONTEXTO_REVOCADO} />);
    expect(container.querySelector("svg")).toBeInTheDocument();
    expect(screen.getByText("Qué pasó")).toBeInTheDocument();
  });

  it("el icono es un SVG de Lucide, no un glifo de la fuente del sistema", () => {
    const { container } = render(<ErrorPanel {...CONTEXTO_REVOCADO} />);
    expect(container.querySelector("svg")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/[⚠✕✓ℹ]/);
    expect(css).not.toMatch(/\.icon\s*\{[^}]*font-size/);
  });

  it("acepta ref al elemento del panel", () => {
    const ref = React.createRef<HTMLDivElement>();
    render(<ErrorPanel ref={ref} {...CONTEXTO_REVOCADO} />);
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
  });

  // ── Punto 6 del DoD: la regla de uso está escrita ───────────────────────

  it("trae escrita su regla de uso", () => {
    expect(tsx).toContain("ÚSALO CUANDO");
    expect(tsx).toContain("NO LO USES PARA");
  });
});
