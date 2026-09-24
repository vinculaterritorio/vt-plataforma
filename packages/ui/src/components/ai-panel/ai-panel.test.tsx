import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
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
    const user = userEvent.setup({ delay: null }); // Accelerate for testing
    render(<AiPanel {...defaultProps} />);

    // Use async findByDisplayValue to ensure element is present
    const textarea = await screen.findByDisplayValue("Texto mejorado por IA");
    expect(screen.queryByText("Editado")).not.toBeInTheDocument();

    await user.clear(textarea);
    await user.type(textarea, "Texto editado por usuario");

    // Wrap expectation in waitFor with explicit timeout
    await waitFor(() => {
      expect(screen.getByText("Editado")).toBeInTheDocument();
    }, { timeout: 3000 });
  }, { timeout: 10000 });

  it("calls onApply with edited text and wasEdited flag", async () => {
    const user = userEvent.setup({ delay: null });
    const onApply = vi.fn();
    render(<AiPanel {...defaultProps} onApply={onApply} />);

    const textarea = await screen.findByDisplayValue("Texto mejorado por IA");
    await user.clear(textarea);
    await user.type(textarea, "Texto modificado");

    const applyButton = await screen.findByRole("button", { name: /Aplicar/i });
    await user.click(applyButton);

    // Wrap spy expectation in waitFor to ensure async operations complete
    await waitFor(() => {
      expect(onApply).toHaveBeenCalledWith("Texto modificado", true);
    }, { timeout: 3000 });
  }, { timeout: 10000 });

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

    const buttons = screen.getAllByRole("button");
    buttons.forEach((button) => {
      expect(button).toBeDisabled();
    });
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

    const textarea = screen.getByLabelText("Texto sugerido (editable)") as HTMLTextAreaElement;
    await user.click(textarea);

    expect(textarea).toHaveFocus();

    await user.type(textarea, " más texto");
    expect(textarea.value).toContain("más texto");
  });

  it("has proper ARIA labels and roles", () => {
    render(<AiPanel {...defaultProps} label="Test Label" />);

    const panel = screen.getByRole("region", { name: "Test Label" });
    expect(panel).toHaveAttribute("aria-live", "polite");

    const textarea = screen.getByLabelText("Texto sugerido (editable)");
    expect(textarea).toBeInTheDocument();
  });
});
