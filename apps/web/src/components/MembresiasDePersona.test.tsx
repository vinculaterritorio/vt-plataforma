/**
 * #230 (VT-16) — las membresías de una persona caben en UNA línea.
 *
 * Lo que se mide: que plegada nunca enseñe más de `max`, que lo que sobra se
 * pueda ver entero con el teclado (botón de verdad, `aria-expanded`), que el
 * despliegue diga también el tipo, y que la hoja no deje saltar de línea.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MembresiasDePersona } from './MembresiasDePersona';
import type { PlatformPersonMembership } from '@/services/platform';

const css = readFileSync(resolve(import.meta.dirname, 'MembresiasDePersona.module.css'), 'utf8');

const m = (i: number, over: Partial<PlatformPersonMembership> = {}): PlatformPersonMembership => ({
  membershipId: `m-${i}`,
  organizationId: `org-${i}`,
  organizationName: `Organización número ${i}`,
  organizationKind: 'universidad',
  role: 'gestor_institucional',
  ...over,
});

const CUATRO = [
  m(1),
  m(2, { organizationKind: 'empresa', role: 'representante_empresarial' }),
  m(3, { organizationKind: 'estado', role: 'gestor_regional' }),
  m(4),
];

describe('MembresiasDePersona', () => {
  it('con una sola, una pastilla con organización y rol, y ningún botón', () => {
    render(<MembresiasDePersona membresias={[m(1)]} persona="Juan Pérez" />);
    const lista = screen.getByRole('list', { name: 'Membresías de Juan Pérez' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(1);
    expect(within(lista).getByText('Organización número 1')).toBeDefined();
    expect(within(lista).getByText('Gestor institucional')).toBeDefined();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('con cuatro, enseña dos y resume el resto en «+2 más»', () => {
    render(<MembresiasDePersona membresias={CUATRO} persona="Juan Pérez" />);
    const lista = screen.getByRole('list', { name: 'Membresías de Juan Pérez' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
    const boton = screen.getByRole('button', { name: /\+2 más/ });
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    // El nombre accesible dice de quién son, no sólo «+2 más».
    expect(boton.textContent).toContain('membresías de Juan Pérez');
    // Plegado, el detalle no está a la vista ni en el árbol accesible.
    const panel = document.getElementById(boton.getAttribute('aria-controls')!)!;
    expect(panel.hidden).toBe(true);
  });

  it('por teclado: Tab llega al botón, Intro despliega todas con su tipo, Espacio las pliega', async () => {
    const user = userEvent.setup();
    render(<MembresiasDePersona membresias={CUATRO} persona="Juan Pérez" />);
    await user.tab();
    const boton = screen.getByRole('button', { name: /\+2 más/ });
    expect(document.activeElement).toBe(boton);

    await user.keyboard('{Enter}');
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    expect(boton.textContent).toContain('Ver menos');
    const panel = document.getElementById(boton.getAttribute('aria-controls')!)!;
    expect(panel.hidden).toBe(false);
    const filas = within(panel).getAllByRole('listitem');
    expect(filas).toHaveLength(4);
    expect(filas[1]!.textContent).toBe('Organización número 2 — Empresa · Representante empresarial');
    expect(filas[2]!.textContent).toBe('Organización número 3 — Estado · Gestor regional');

    await user.keyboard(' ');
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);
  });

  it('sin violaciones de axe, plegada y desplegada', async () => {
    const user = userEvent.setup();
    const { container } = render(<MembresiasDePersona membresias={CUATRO} persona="Juan Pérez" />);
    expect((await axe(container)).violations).toEqual([]);
    await user.click(screen.getByRole('button', { name: /\+2 más/ }));
    expect((await axe(container)).violations).toEqual([]);
  });

  it('la línea no salta: pastillas y botón en una fila, el texto se recorta', () => {
    // jsdom no aplica CSS Modules: se afirma sobre la hoja, que es la decisión.
    const bloque = (sel: string) => {
      const i = css.indexOf(`\n${sel} {`);
      return i < 0 ? '' : css.slice(i, css.indexOf('}', i));
    };
    expect(bloque('.linea')).toMatch(/flex-wrap:\s*nowrap/);
    expect(bloque('.pastillas')).toMatch(/flex-wrap:\s*nowrap/);
    expect(bloque('.pastillas')).toMatch(/min-width:\s*0/);
    expect(bloque('.pastilla')).toMatch(/overflow:\s*hidden/);
    expect(css).toMatch(/text-overflow:\s*ellipsis/);
    expect(bloque('.mas')).toMatch(/flex:\s*none/);
    // Contenido de datos: no se anima (CLAUDE.md §Movimiento).
    const reglas = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(reglas).not.toMatch(/transition|animation/);
    expect(reglas).not.toMatch(/#[0-9a-f]{3,8}\b|--vt-p-|rgba?\(/i);
  });
});
