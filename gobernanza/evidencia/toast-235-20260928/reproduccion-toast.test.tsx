// Issue #235 — reproducción determinista del fallo intermitente.
//
// No forma parte de la suite: vive en la evidencia y se copia a
// packages/ui/src/components/toast/ sólo para ejecutarla (ver README.md).
//
// Simula lo que hace la carga paralela con la suite web: que el hilo de la
// prueba quede congelado ~350 ms justo después de arrancar `waitFor`. Al
// despertar, libuv ejecuta los temporizadores vencidos en orden de vencimiento:
//   1. el intervalo de 50 ms de waitFor comprueba (onDismiss aún no llamado)
//      y se reprograma a «ahora + 50»;
//   2. el temporizador de 100 ms del Toast llama a onDismiss (no toca el DOM,
//      así que el MutationObserver de waitFor no vuelve a comprobar);
//   3. el tope de 300 ms de waitFor vence y rechaza sin comprobar otra vez.
import React from "react";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toast } from "./toast";

// Reloj de proceso. En Vitest 3, vi.useFakeTimers() sin opciones falsea
// también Date, performance y process.hrtime: la espera no terminaría nunca.
// Por eso el caso DESPUÉS limita `toFake` a los temporizadores.
function congelar(ms: number) {
  const fin = process.hrtime.bigint() + BigInt(ms) * 1_000_000n;
  while (process.hrtime.bigint() < fin) {
    /* espera activa: nada más corre en este hilo */
  }
}

describe("#235 reproducción", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ANTES (temporizadores reales + waitFor 300 ms): falla si el hilo se congela", async () => {
    const onDismiss = vi.fn();
    render(
      <Toast id="test-1" title="Auto dismiss" duration={100} onDismiss={onDismiss} />,
    );
    let primera = true;
    await waitFor(
      () => {
        if (primera) {
          primera = false;
          congelar(350);
        }
        expect(onDismiss).toHaveBeenCalledWith("test-1");
      },
      { timeout: 300 },
    );
  });

  it("DESPUÉS (temporizadores falsos): la misma congelación no altera el resultado", () => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
    });
    const onDismiss = vi.fn();
    render(
      <Toast id="test-1" title="Auto dismiss" duration={100} onDismiss={onDismiss} />,
    );
    congelar(350);
    act(() => {
      vi.advanceTimersByTime(99);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledWith("test-1");
  });
});
