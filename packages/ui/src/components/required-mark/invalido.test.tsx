/**
 * `aria-invalid` en los campos de @vt/ui: una sola regla para los seis.
 *
 * Hasta el 02-10-2026 cada campo hacía una cosa según dónde cayera el
 * `{...props}`:
 *   · Checkbox, Radio, Textarea y Select ponían `aria-invalid` ANTES de repartir
 *     las props: quien pasara `aria-invalid={false}` apagaba la marca con el
 *     mensaje de error a la vista.
 *   · Input y Combobox lo ponían DESPUÉS: quien pasara `aria-invalid` sin
 *     `error` (la pantalla valida por su cuenta y pinta su propio aviso) lo
 *     perdía, y el lector de pantalla no anunciaba el campo como inválido.
 *
 * La regla, la misma que `describedBy` aplica a `aria-describedby`: se UNE. El
 * campo es inválido si el componente tiene error O si quien lo usa lo dice.
 * Nadie puede apagar la marca de un error que se está mostrando.
 */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { Checkbox } from "../checkbox/checkbox";
import { Combobox } from "../combobox/combobox";
import { Input } from "../input/input";
import { Radio } from "../radio/radio";
import { Select } from "../select/select";
import { Textarea } from "../textarea/textarea";
import { invalido } from "./invalido";

type Extra = { error?: string; "aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling" };

const OPCIONES = [{ value: "a", label: "A" }];

const CAMPOS: Array<{ nombre: string; selector: string; pinta: (p: Extra) => ReactElement }> = [
  { nombre: "Input", selector: "input", pinta: (p) => <Input id="c" label="Campo" {...p} /> },
  { nombre: "Textarea", selector: "textarea", pinta: (p) => <Textarea id="c" label="Campo" {...p} /> },
  {
    nombre: "Select",
    selector: "select",
    pinta: (p) => <Select id="c" label="Campo" options={OPCIONES} {...p} />,
  },
  { nombre: "Checkbox", selector: "input", pinta: (p) => <Checkbox id="c" label="Campo" {...p} /> },
  { nombre: "Radio", selector: "input", pinta: (p) => <Radio id="c" label="Campo" {...p} /> },
  {
    nombre: "Combobox",
    selector: "input",
    pinta: (p) => <Combobox id="c" label="Campo" options={OPCIONES} {...p} />,
  },
];

const marca = (el: ReactElement, selector: string) =>
  render(el).container.querySelector(selector)!.getAttribute("aria-invalid");

describe.each(CAMPOS)("$nombre · aria-invalid", ({ selector, pinta }) => {
  it("sin error y sin que nadie lo diga: no es inválido", () => {
    expect(marca(pinta({}), selector)).toBe("false");
  });

  it("con error: inválido", () => {
    expect(marca(pinta({ error: "Falta." }), selector)).toBe("true");
  });

  it("con error, quien lo usa NO puede apagar la marca", () => {
    expect(marca(pinta({ error: "Falta.", "aria-invalid": false }), selector)).toBe("true");
    expect(marca(pinta({ error: "Falta.", "aria-invalid": "false" }), selector)).toBe("true");
  });

  it("sin error, quien lo usa SÍ puede marcarlo (valida por su cuenta)", () => {
    expect(marca(pinta({ "aria-invalid": true }), selector)).toBe("true");
    expect(marca(pinta({ "aria-invalid": "true" }), selector)).toBe("true");
  });

  it("sin error, un `false` de quien lo usa sigue siendo «no inválido»", () => {
    expect(marca(pinta({ "aria-invalid": false }), selector)).toBe("false");
  });
});

describe("invalido()", () => {
  it("une el error del componente con lo que dice quien lo usa", () => {
    expect(invalido(false, undefined)).toBe(false);
    expect(invalido(false, false)).toBe(false);
    expect(invalido(false, "false")).toBe(false);
    expect(invalido(true, undefined)).toBe(true);
    expect(invalido(true, false)).toBe(true);
    expect(invalido(true, "false")).toBe(true);
    expect(invalido(false, true)).toBe(true);
    expect(invalido(false, "true")).toBe(true);
  });

  it("conserva el matiz `grammar` / `spelling` de quien lo usa, salvo que haya error", () => {
    expect(invalido(false, "spelling")).toBe("spelling");
    expect(invalido(false, "grammar")).toBe("grammar");
    // El error del componente es el caso general: manda `true`.
    expect(invalido(true, "spelling")).toBe(true);
  });
});
