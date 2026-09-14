/**
 * El layout de la portada monta AppearanceProvider — y esto se prueba por el
 * EFECTO, no leyendo el fichero.
 *
 * Por qué existe esta prueba: es el defecto #103 exacto, y ya pasó una vez.
 * `packages/ui` exportaba `AppearanceProvider`, `APPEARANCE_BOOT_SCRIPT` y
 * `useAppearance`, y NINGÚN fichero de la aplicación los importaba. El producto
 * sólo sabía pintar uno de los cuatro cruces tema×densidad, `check:contrast`
 * seguía en verde —mide el fichero de tokens, que sí trae los valores oscuros—
 * y nadie se enteró. La máquina estaba construida y desconectada.
 *
 * Sacar la portada a su propia aplicación la obliga a tener su propio layout, o
 * sea a REPETIR ese cableado. Sin esta prueba, olvidarlo se vería exactamente
 * igual que hacerlo bien: una portada en claro, bonita, y sorda al tema.
 *
 * `useAppearance` lanza fuera del proveedor («useAppearance debe usarse dentro
 * de AppearanceProvider»), así que una sonda que lo llame distingue los dos
 * casos sin ambigüedad.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useAppearance } from '@vt/ui';
import RootLayout from './layout';

function Sonda() {
  const { theme, density } = useAppearance();
  return <span data-testid="sonda">{`${theme}/${density}`}</span>;
}

describe('layout de la portada', () => {
  it('monta AppearanceProvider: una sonda puede leer tema y densidad', () => {
    render(
      <RootLayout>
        <Sonda />
      </RootLayout>,
    );

    expect(screen.getByTestId('sonda').textContent).toMatch(
      /^(light|dark)\/(comfortable|compact)$/,
    );
  });

  it('emite el script que fija el tema antes de pintar', () => {
    /*
     * El script va en el <head> a propósito. Si se aplicara al hidratar, la
     * primera pintura saldría en claro y quien tiene el tema oscuro vería un
     * fogonazo blanco en CADA carga.
     *
     * Se busca en el DOCUMENTO y no en el contenedor de `render()`: React 19
     * iza `<script>`, `<meta>` y `<link>` al head real, así que consultar el
     * contenedor devuelve cero y la prueba fallaría midiendo dónde mira, no si
     * el script está. Comprobado quitando el script del layout: con esta
     * consulta se pone roja, que es lo que la hace valer.
     */
    render(
      <RootLayout>
        <span />
      </RootLayout>,
    );

    const guiones = Array.from(document.querySelectorAll('script'));
    expect(
      guiones.some((s) => (s.innerHTML ?? '').includes('data-vt-theme')),
    ).toBe(true);
  });
});
