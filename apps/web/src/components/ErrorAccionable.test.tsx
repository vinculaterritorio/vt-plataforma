/**
 * Lo que se prueba aquí no es que la pantalla se pinte: es que NO filtre.
 *
 * Antes del 14-09-2026 no existía ni un `error.tsx` en las 32 rutas, así que
 * cualquier excepción la pintaba la pantalla por defecto de Next —mensaje crudo
 * y traza en desarrollo—. Al escribir la primera, el riesgo cambia de sitio: ya
 * no es que no haya pantalla, es que alguien pase `error.message` «sólo para
 * depurar» y se quede. El mensaje de una excepción de servidor suele traer el
 * nombre del servicio, la consulta o el valor que la rompió, y a veces datos de
 * otra organización.
 *
 * Por eso la prueba usa un mensaje que contiene TODO lo que no puede salir, y
 * comprueba el texto de la pantalla entera.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorAccionable } from './ErrorAccionable';
import ErrorDeRuta from '../app/error';
import NoEncontrado from '../app/not-found';

vi.mock('next/link', () => ({
  default: ({ href, children, ...resto }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...resto}>
      {children}
    </a>
  ),
}));

/** Un mensaje de servidor realista: servicio, consulta, id y datos ajenos. */
const FUGA = Object.assign(
  new Error(
    'PostgresError: relation "need" violates RLS policy need_tenant_isolation ' +
      'for organization_id=00000000-0000-4000-8000-000000000005 at vt-api/need.service.ts:214',
  ),
  { digest: '2847193047' },
);

describe('la pantalla de error no filtra lo que el servidor dijo', () => {
  it('no pinta el mensaje, ni el servicio, ni la consulta, ni el digest', () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<ErrorDeRuta error={FUGA} reset={() => undefined} />);

    const texto = document.body.textContent ?? '';
    for (const prohibido of [
      'PostgresError',
      'need_tenant_isolation',
      'need.service.ts',
      'vt-api',
      '00000000-0000-4000-8000-000000000005',
      '2847193047',
      'relation',
    ]) {
      expect(texto, `se filtró «${prohibido}» a la pantalla`).not.toContain(prohibido);
    }

    // Sí va a la consola: ahí lo ve quien depura y no quien usa el producto.
    expect(consola).toHaveBeenCalled();
    consola.mockRestore();
  });

  it('dice qué pasó y qué hacer, que es lo que CLAUDE.md exige de un error', () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<ErrorDeRuta error={FUGA} reset={() => undefined} />);
    expect(screen.getByText('Qué pasó')).toBeTruthy();
    expect(screen.getByText('Qué hacer')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
    consola.mockRestore();
  });

  it('es una región de alerta, no un párrafo suelto', () => {
    // Sin `role="alert"` quien usa lector de pantalla no se entera de que la
    // pantalla cambió: se queda esperando contenido que ya no va a llegar.
    render(
      <ErrorAccionable titulo="Algo falló" quePaso="Esto." queHacer="Aquello." />,
    );
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('la hora se enseña para soporte, y no es un identificador interno', () => {
    render(<ErrorAccionable titulo="Algo falló" quePaso="Esto." queHacer="Aquello." />);
    // Formato local sin segundos: es lo que alguien puede decir por teléfono.
    expect(screen.getByText(/Si se repite, escribe a soporte con la hora/)).toBeTruthy();
    expect(document.body.textContent).toMatch(/\d{1,2}:\d{2}/);
  });
});

describe('«aquí no hay nada» no distingue inexistente de ajeno', () => {
  it('no dice «no tienes permiso»: eso confirmaría que existe', () => {
    /*
     * La API contesta 404 a la necesidad de otra organización precisamente para
     * no confirmar que existe (B3 §33). Si esta pantalla dijera «no tienes
     * permiso», desharía esa decisión en la última línea del recorrido.
     */
    render(<NoEncontrado />);
    const texto = document.body.textContent ?? '';
    expect(texto).not.toMatch(/no tienes permiso|sin permiso|no autorizado|prohibido/i);
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});
