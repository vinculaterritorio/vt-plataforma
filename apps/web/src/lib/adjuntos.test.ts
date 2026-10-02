import { describe, it, expect, beforeEach } from 'vitest';
import {
  MAX_BYTES_ADJUNTO,
  conTipoDeclarado,
  pesoLegible,
  recogerAdjuntosFallidos,
  recordarAdjuntosFallidos,
  revisarAdjunto,
  tipoDeAdjunto,
} from './adjuntos';

const archivo = (name: string, type: string, size = 1200) => ({ name, type, size });

describe('adjuntos · la regla se dice al elegir el archivo, no después de guardar', () => {
  it('EL LADO QUE DEBE PASAR: los cinco tipos admitidos entran', () => {
    for (const [nombre, tipo] of [
      ['informe.pdf', 'application/pdf'],
      ['notas.txt', 'text/plain'],
      ['antecedentes.md', 'text/markdown'],
      ['foto.png', 'image/png'],
      ['foto.JPG', 'image/jpeg'],
    ]) {
      expect(revisarAdjunto(archivo(nombre, tipo)), nombre).toBeNull();
    }
  });

  it('un Word se rechaza con su nombre y con lo que hay que hacer', () => {
    const motivo = revisarAdjunto(
      archivo(
        'carta.docx',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ),
    );
    expect(motivo).toContain('«carta.docx»');
    expect(motivo).toContain('Word');
    expect(motivo).toMatch(/PDF/);
  });

  it('un Excel y un PowerPoint, lo mismo, cada uno con su programa', () => {
    expect(revisarAdjunto(archivo('costos.xlsx', ''))).toContain('Excel');
    expect(revisarAdjunto(archivo('presentacion.pptx', ''))).toContain('PowerPoint');
  });

  it('un tipo desconocido dice qué se admite', () => {
    const motivo = revisarAdjunto(archivo('datos.zip', 'application/zip'));
    expect(motivo).toContain('«datos.zip»');
    expect(motivo).toContain('PDF');
  });

  it('sobre el tope dice cuánto pesa y cuál es el máximo', () => {
    const motivo = revisarAdjunto(archivo('plano.pdf', 'application/pdf', 12.5 * 1024 * 1024));
    expect(motivo).toContain('«plano.pdf»');
    expect(motivo).toContain('12,5 MB');
    expect(motivo).toContain('10 MB');
  });

  it('justo en el tope entra; vacío no', () => {
    expect(revisarAdjunto(archivo('justo.pdf', 'application/pdf', MAX_BYTES_ADJUNTO))).toBeNull();
    expect(revisarAdjunto(archivo('vacio.pdf', 'application/pdf', 0))).toContain('vacío');
  });

  it('una extensión admitida no blanquea un tipo que el navegador declara distinto', () => {
    expect(tipoDeAdjunto(archivo('programa.pdf', 'application/x-msdownload'))).toBeNull();
  });
});

describe('adjuntos · el tipo que el navegador no declara', () => {
  it('un .md sin tipo (Chrome en Windows) se manda como text/markdown', () => {
    const original = new File(['# Antecedentes'], 'antecedentes.md', { type: '' });
    expect(tipoDeAdjunto(original)).toBe('text/markdown');
    const corregido = conTipoDeclarado(original);
    expect(corregido.type).toBe('text/markdown');
    expect(corregido.name).toBe('antecedentes.md');
    expect(corregido.size).toBe(original.size);
  });

  it('el que ya declara su tipo viaja tal cual', () => {
    const original = new File(['%PDF-1.4'], 'ficha.pdf', { type: 'application/pdf' });
    expect(conTipoDeclarado(original)).toBe(original);
  });
});

describe('adjuntos · el peso se lee', () => {
  it('megas con coma, kilobytes sin decimales', () => {
    expect(pesoLegible(9437379)).toBe('9,0 MB');
    expect(pesoLegible(348160)).toBe('340 KB');
    expect(pesoLegible(193)).toBe('193 bytes');
  });
});

describe('adjuntos · lo que falló viaja a la ficha una sola vez', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('se recoge lo recordado y recargar no lo repite', () => {
    const fallidos = [{ nombre: 'carta.pdf', motivo: 'Ese PDF lleva acciones automáticas.' }];
    recordarAdjuntosFallidos('n-1', fallidos);
    expect(recogerAdjuntosFallidos('n-1')).toEqual(fallidos);
    expect(recogerAdjuntosFallidos('n-1')).toEqual([]);
  });

  it('lo de una necesidad no aparece en otra, y basura guardada no rompe la ficha', () => {
    recordarAdjuntosFallidos('n-1', [{ nombre: 'a.pdf', motivo: 'x' }]);
    expect(recogerAdjuntosFallidos('n-2')).toEqual([]);
    window.sessionStorage.setItem('vt:adjuntos-fallidos:n-3', '{no es json');
    expect(recogerAdjuntosFallidos('n-3')).toEqual([]);
  });
});
