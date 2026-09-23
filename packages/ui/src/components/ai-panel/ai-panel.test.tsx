import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AiPanel } from "./ai-panel";

describe("AiPanel", () => {
  const defaultProps = {
    originalText: "Texto original sin editar",
    suggestedText: "Texto mejorado por IA",
  };

  it("renders original and suggested text", () => {
    render(<AiPanel {...defaultProps} />);
    expect(screen.getByText("Texto original sin editar")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Texto mejorado por IA")).toBeInTheDocument();
  });

  it("shows 'Editado' badge when text is modified", async () => {
    const user = userEvent.setup();
    render(<AiPanel {...defaultProps} />);

    const textarea = screen.getByDisplayValue("Texto mejorado por IA");
    expect(screen.queryByText("Editado")).not.toBeInTheDocument();

    await user.clear(textarea);
    await user.type(textarea, "Texto editado por usuario");

    expect(screen.getByText("Editado")).toBeInTheDocument();
  });

  it("calls onApply with edited text and wasEdited flag", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<AiPanel {...defaultProps} onApply={onApply} />);

    const textarea = screen.getByDisplayValue("Texto mejorado por IA");
    await user.clear(textarea);
    await user.type(textarea, "Texto modificado");

    const applyButton = screen.getByRole("button", { name: /Aplicar/i });
    await user.click(applyButton);

    expect(onApply).toHaveBeenCalledWith("Texto modificado", true);
  });

  it("calls onApply with wasEdited=false if text unchanged", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<AiPanel {...defaultProps} onApply={onApply} />);

    const applyButton = screen.getByRole("button", { name: /Aplicar/i });
    await user.click(applyButton);

    expect(onApply).toHaveBeenCalledWith("Texto mejorado por IA", false);
  });

  it("calls onDiscard and resets text", async () => {
    const user = userEvent.setup();
    const onDiscard = vi.fn();
    render(<AiPanel {...defaultProps} onDiscard={onDiscard} />);

    const textarea = screen.getByDisplayValue("Texto mejorado por IA");
    await user.clear(textarea);
    await user.type(textarea, "Editado");

    const discardButton = screen.getByRole("button", { name: /Descartar/i });
    await user.click(discardButton);

    expect(onDiscard).toHaveBeenCalled();
    expect(screen.getByDisplayValue("Texto mejorado por IA")).toBeInTheDocument();
  });

  it("disables buttons when loading", () => {
    render(<AiPanel {...defaultProps} loading={true} />);

    const applyButton = screen.getByRole("button", { name: /Aplicando/i });
    const discardButton = screen.getByRole("button", { name: /Descartar/i });

    expect(applyButton).toBeDisabled();
    expect(discardButton).toBeDisabled();
  });

  it("supports custom label", () => {
    render(<AiPanel {...defaultProps} label="Mejora de contenido" />);
    expect(screen.getByText("Mejora de contenido")).toBeInTheDocument();
  });

  it("supports density prop", () => {
    const { rerender } = render(<AiPanel {...defaultProps} density="comfortable" />);
    expect(screen.getByRole("region")).toHaveClass("density-comfortable");

    rerender(<AiPanel {...defaultProps} density="compact" />);
    expect(screen.getByRole("region")).toHaveClass("density-compact");
  });

  it("textarea is keyboard accessible and focusable", async () => {
    const user = userEvent.setup();
    render(<AiPanel {...defaultProps} />);

    const textarea = screen.getByDisplayValue("Texto mejorado por IA");
    textarea.focus();

    expect(textarea).toHaveFocus();

    await user.keyboard("Test");
    expect(textarea).toHaveValue("Texto mejorado por IATest");
  });

  it("has proper ARIA labels and roles", () => {
    render(<AiPanel {...defaultProps} label="Test Label" />);

    const panel = screen.getByRole("region", { name: "Test Label" });
    expect(panel).toHaveAttribute("aria-live", "polite");

    const textarea = screen.getByLabelText("Texto sugerido (editable)");
    expect(textarea).toBeInTheDocument();
  });
});
