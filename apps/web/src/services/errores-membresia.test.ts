/**
 * Los errores de membresías dicen qué pasó y qué hacer — #255.
 *
 * QA midió en #252 que un 500 al revocar pintaba «Error interno del servidor.»
 * y nada más. Estas pruebas fijan que ese texto no vuelve a llegar solo a una
 * persona, y que lo que el API ya redacta bien se aprovecha.
 */
import { describe, it, expect } from 'vitest';
import { mensajeDeErrorDeMembresia } from './errores-membresia';

/** Lo que `apiClient` lanza: un Error con `status` y `code` colgados. */
function errorDelApi(status: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { status, code });
}

describe('mensajeDeErrorDeMembresia', () => {
  it('un 500 no enseña «Error interno del servidor.»: dice qué se intentó y qué hacer', () => {
    const m = mensajeDeErrorDeMembresia(
      errorDelApi(500, 'VT_INTERNAL', 'Error interno del servidor.'),
      'revocar',
    );
    expect(m).not.toContain('Error interno del servidor');
    expect(m).toMatch(/^No se pudo revocar la membresía/);
    expect(m).toMatch(/Recarga la página/);
    // Honesto: no afirma que no pasó nada, porque no lo sabe.
    expect(m).toMatch(/no está confirmado/);
  });

  it('sin respuesta legible (red caída, cuerpo que no es JSON) tampoco enseña el error técnico', () => {
    const m = mensajeDeErrorDeMembresia(
      new SyntaxError('Unexpected token < in JSON at position 0'),
      'reactivar',
    );
    expect(m).not.toMatch(/Unexpected token|JSON/);
    expect(m).toMatch(/^No se pudo reactivar la membresía/);
    expect(m).toMatch(/Comprueba tu conexión|Recarga/);
  });

  it('un 409 del API se aprovecha, y si no dice qué hacer se le añade', () => {
    const m = mensajeDeErrorDeMembresia(
      errorDelApi(409, 'VT_CONFLICT', 'La membresía ya está revocada.'),
      'revocar',
    );
    expect(m).toBe('La membresía ya está revocada. Recarga la página para ver el estado actual.');
  });

  it('un 409 que ya dice qué hacer no se repite', () => {
    const texto =
      'No puedes revocar la membresía de tu propio contexto activo: te quedarías sin acceso. Pide a otra persona administradora que lo haga.';
    expect(
      mensajeDeErrorDeMembresia(errorDelApi(409, 'VT_CONFLICT', texto), 'revocar'),
    ).toBe(texto);
  });

  it('403 y 404 dicen cómo salir, no un código', () => {
    const prohibido = mensajeDeErrorDeMembresia(
      errorDelApi(403, 'VT_CONTEXT_INVALID', 'Contexto inválido'),
      'reactivar',
    );
    expect(prohibido).not.toContain('VT_');
    // #342 (L-196): ningún rol de organización administra membresías. El texto
    // mandaba a «elegir un contexto donde tengas rol de gestor institucional o
    // gestor regional», que es un contexto que ya no existe.
    expect(prohibido).not.toMatch(/gestor/i);
    expect(prohibido).toMatch(/administración de la plataforma/);
    // Y dice qué hacer, a quien administra y a quien no.
    expect(prohibido).toMatch(/vuelve a elegir el contexto de esta organización/);
    expect(prohibido).toMatch(/pídeselo a la administración de VinculaTerritorio/);

    const noEsta = mensajeDeErrorDeMembresia(
      errorDelApi(404, 'VT_NOT_FOUND', 'La membresía no existe o no está disponible.'),
      'revocar',
    );
    expect(noEsta).toMatch(/Recarga la página/);
  });

  it('ningún mensaje filtra el código interno', () => {
    for (const [status, code] of [
      [400, 'VT_VALIDATION_FAILED'],
      [401, 'VT_UNAUTHENTICATED'],
      [418, 'VT_RARO'],
      [429, 'VT_RATE_LIMITED'],
      [503, 'VT_UNAVAILABLE'],
    ] as const) {
      const m = mensajeDeErrorDeMembresia(errorDelApi(status, code, ''), 'otorgar');
      expect(m, `status ${status}`).not.toContain('VT_');
      expect(m.length, `status ${status}`).toBeGreaterThan(20);
    }
  });
});
