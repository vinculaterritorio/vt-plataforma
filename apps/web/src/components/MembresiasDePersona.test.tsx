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

  it('con cuatro, enseña UNA y resume el resto en «+3 más» (QA 29-09: con dos no se leían)', () => {
    render(<MembresiasDePersona membresias={CUATRO} persona="Juan Pérez" />);
    const lista = screen.getByRole('list', { name: 'Membresías de Juan Pérez' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(1);
    const boton = screen.getByRole('button', { name: /\+3 más/ });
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
    const boton = screen.getByRole('button', { name: /\+3 más/ });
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
    await user.click(screen.getByRole('button', { name: /\+3 más/ }));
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

  describe('QA del 29-09: desborde, 390 px, recorte y pastilla', () => {
    const bloque = (sel: string) => {
      const i = css.indexOf(`\n${sel} {`);
      return i < 0 ? '' : css.slice(i, css.indexOf('}', i));
    };

    it('la celda no aporta ancho mínimo a la tabla y la columna lleva el suyo', () => {
      // jsdom no calcula tablas: esto fija la decisión; la medida real está en
      // e2e/admin-users-ancho.spec.ts (scrollWidth a 1440/1024/390).
      expect(bloque('.celda')).toMatch(/width:\s*0;/);
      expect(bloque('.celda')).toMatch(/min-width:\s*100%/);
      expect(bloque('.columna')).toMatch(/width:\s*45%/);
    });

    it('bajo 768 px las pastillas se apilan y el texto parte línea', () => {
      const movil = css.slice(css.indexOf('@media (max-width: 767px)'));
      expect(movil).toMatch(/\.pastillas\s*\{[^}]*flex-direction:\s*column/);
      expect(movil).toMatch(/white-space:\s*normal/);
      // El nombre ya no cede antes que el rol.
      expect(bloque('.org')).toMatch(/flex:\s*1 1 auto/);
    });

    it('con una sola membresía recortada aparece «Ver completa» y despliega el nombre entero', async () => {
      const sw = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth');
      const cw = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
      Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get: () => 300 });
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 120 });
      try {
        const user = userEvent.setup();
        render(
          <MembresiasDePersona
            membresias={[m(1, { organizationName: 'Gobierno Regional de Ñuble, División de Fomento' })]}
            persona="Juan Pérez"
          />,
        );
        const boton = await screen.findByRole('button', { name: /Ver completa/ });
        await user.click(boton);
        const panel = document.getElementById(boton.getAttribute('aria-controls')!)!;
        expect(panel.hidden).toBe(false);
        expect(within(panel).getByText('Gobierno Regional de Ñuble, División de Fomento')).toBeDefined();
      } finally {
        // En jsdom viven en Element.prototype: sin descriptor propio, se borra
        // la sombra y vuelve a mandar el de Element.
        const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
        if (sw) Object.defineProperty(HTMLElement.prototype, 'scrollWidth', sw);
        else delete proto.scrollWidth;
        if (cw) Object.defineProperty(HTMLElement.prototype, 'clientWidth', cw);
        else delete proto.clientWidth;
      }
    });

    it('sin recorte y con una sola, no hay botón', () => {
      render(<MembresiasDePersona membresias={[m(1)]} persona="Juan Pérez" />);
      expect(screen.queryByRole('button')).toBeNull();
    });

    it('no es el Badge de estado: sin mayúsculas ni glifo, y el lector oye «, » entre organización y rol', () => {
      const { container } = render(<MembresiasDePersona membresias={[m(1)]} persona="Juan Pérez" />);
      expect(container.textContent).not.toContain('◌');
      expect(css).not.toMatch(/text-transform:\s*uppercase/);
      const item = within(screen.getByRole('list')).getByRole('listitem');
      // El «·» visible está oculto; lo que se lee lleva coma.
      const leido = [...item.querySelectorAll('span')]
        .filter((s) => s.getAttribute('aria-hidden') !== 'true' && s.children.length === 0)
        .map((s) => s.textContent)
        .join('');
      expect(leido).toBe('Organización número 1, Gestor institucional');
    });
  });
});
