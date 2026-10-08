import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('#344 · la cabecera puede crecer con sus controles', () => {
  it('no recorta filas ni fija la fila del shell a una sola altura', () => {
    const barra = readFileSync(resolve('src/components/TopBar.module.css'), 'utf8');
    const shell = readFileSync(resolve('src/components/Shell.module.css'), 'utf8');
    expect(barra.match(/\.topBar\s*\{([^}]+)\}/)?.[1]).not.toMatch(/overflow:\s*hidden|max-height:|\bheight:\s*56px/);
    expect(shell).toMatch(/grid-template-rows:\s*auto minmax\(0,\s*1fr\)/);
  });
});
