import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import {
  APPEARANCE_BOOT_SCRIPT,
  APPEARANCE_STORAGE_DENSITY,
  APPEARANCE_STORAGE_THEME,
  applyAppearance,
  DEFAULT_DENSITY,
  DEFAULT_THEME,
  parseDensity,
  parseTheme,
} from "./appearance";
import { AppearanceProvider, useAppearance } from "./appearance-provider";

function Probe() {
  const { theme, density, setTheme, setDensity } = useAppearance();
  return (
    <div>
      <span data-testid="theme">{theme}</span>
      <span data-testid="density">{density}</span>
      <button type="button" onClick={() => setTheme("dark")}>
        oscuro
      </button>
      <button type="button" onClick={() => setDensity("compact")}>
        compacta
      </button>
    </div>
  );
}

describe("appearance (Tanda 0)", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-vt-theme");
    document.documentElement.removeAttribute("data-vt-density");
  });

  it("parsea solo valores del sistema, no inventa", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("system")).toBeNull();
    expect(parseDensity("compact")).toBe("compact");
    expect(parseDensity("cozy")).toBeNull();
  });

  it("aplica atributos en el documento", () => {
    applyAppearance("dark", "compact");
    expect(document.documentElement.getAttribute("data-vt-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-vt-density")).toBe(
      "compact"
    );
  });

  it("parte de defaults provisionales (P-17/P-18 abiertas)", () => {
    render(
      <AppearanceProvider>
        <Probe />
      </AppearanceProvider>
    );
    expect(screen.getByTestId("theme").textContent).toBe(DEFAULT_THEME);
    expect(screen.getByTestId("density").textContent).toBe(DEFAULT_DENSITY);
  });

  it("persiste tema y densidad en el dispositivo, no en el perfil", async () => {
    const user = userEvent.setup();
    render(
      <AppearanceProvider>
        <Probe />
      </AppearanceProvider>
    );

    await user.click(screen.getByRole("button", { name: "oscuro" }));
    await user.click(screen.getByRole("button", { name: "compacta" }));

    expect(document.documentElement.getAttribute("data-vt-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-vt-density")).toBe(
      "compact"
    );
    expect(localStorage.getItem(APPEARANCE_STORAGE_THEME)).toBe("dark");
    expect(localStorage.getItem(APPEARANCE_STORAGE_DENSITY)).toBe("compact");
  });

  it("el boot aplica el allowlist y ignora valores inventados", () => {
    document.documentElement.setAttribute("data-vt-theme", "light");
    document.documentElement.setAttribute("data-vt-density", "comfortable");
    localStorage.setItem(APPEARANCE_STORAGE_THEME, "dark");
    localStorage.setItem(APPEARANCE_STORAGE_DENSITY, "cozy");
    new Function(APPEARANCE_BOOT_SCRIPT)();
    expect(document.documentElement.getAttribute("data-vt-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-vt-density")).toBe(
      "comfortable"
    );
  });

  it("cambiar el tema no pisa una densidad compact ya sellada en el DOM", async () => {
    document.documentElement.setAttribute("data-vt-theme", "light");
    document.documentElement.setAttribute("data-vt-density", "compact");
    localStorage.setItem(APPEARANCE_STORAGE_THEME, "light");
    localStorage.setItem(APPEARANCE_STORAGE_DENSITY, "compact");

    const user = userEvent.setup();
    render(
      <AppearanceProvider>
        <Probe />
      </AppearanceProvider>
    );

    await user.click(screen.getByRole("button", { name: "oscuro" }));
    expect(document.documentElement.getAttribute("data-vt-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-vt-density")).toBe(
      "compact"
    );
  });
});
