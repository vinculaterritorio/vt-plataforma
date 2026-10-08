/**
 * RevokeConfirmModal — quién puede reactivar, dicho entero (#342).
 *
 * El aviso construía la frase con `ROLES_QUE_ADMINISTRAN_MEMBRESIAS`. Desde la
 * decisión del dueño del 07-10-2026 (L-196) esa lista está VACÍA —ningún rol de
 * organización administra membresías—, y la frase quedó «lo puede hacer
 * cualquier persona con rol de  en la Universidad…»: un hueco donde iba el
 * sujeto, justo en el diálogo que confirma algo que la persona afectada no
 * puede deshacer. Lo encontró el recorrido en navegador, no una prueba.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RevokeConfirmModal } from './RevokeConfirmModal';

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

function montar(ofreceSustituir = false) {
  render(
    <RevokeConfirmModal
      open
      personName="Juan Pérez"
      organizationName="Universidad Adventista de Chile"
      ofreceSustituir={ofreceSustituir}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  return screen.getByRole('dialog', { hidden: true }).textContent ?? '';
}

describe('RevokeConfirmModal · quién puede reactivar', () => {
  it('lo dice: la administración de la plataforma, en esa organización', () => {
    const texto = montar();
    expect(texto).toMatch(/Se puede reactivar después desde esta pantalla/);
    expect(texto).toMatch(/la administración de la plataforma/);
    expect(texto).toContain('Universidad Adventista de Chile');
  });

  it('la frase no tiene un hueco donde iba el rol', () => {
    const texto = montar();
    expect(texto).not.toMatch(/con rol de\s+en /);
    expect(texto).not.toMatch(/\s{2,}en Universidad/);
  });

  it('no nombra a ningún rol de la organización como quien administra', () => {
    const texto = montar();
    expect(texto).not.toMatch(/gestor institucional|gestor regional|representante/i);
  });

  it('sigue sugiriendo «Sustituir» sólo si la pantalla lo ofrece', () => {
    expect(montar(false)).not.toMatch(/Sustituir/);
  });

  it('y cuando lo ofrece, lo sugiere', () => {
    expect(montar(true)).toMatch(/usa «Sustituir» en lugar de revocar/);
  });
});
