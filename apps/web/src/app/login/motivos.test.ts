/**
 * Los motivos de `/login` — S-001, WF-01, ADR-070.
 *
 * Esta tabla es la mitad web de un contrato cuya otra mitad vive en la API
 * (`MotivoDeIngreso`, `apps/api/src/modules/auth/auth.controller.ts`). El
 * 16-09-2026 los once caminos de fallo del callback dejaron de salir como
 * envelope JSON y pasaron a volver aquí; lo que esta prueba vigila es que
 * «volver aquí» signifique de verdad que la persona lee algo.
 */
import { describe, it, expect } from 'vitest';
import { MOTIVOS, avisoDe } from './motivos';

/**
 * Copiada a mano del tipo `MotivoDeIngreso` de la API. No se importa: cruzar de
 * `apps/web` a `apps/api` rompe las fronteras del ADR-001, y este fichero mide
 * si la copia se quedó corta, que es exactamente el despiste que se teme.
 */
const MOTIVOS_QUE_EMITE_LA_API = [
  'VT_AUTH_PROVIDER_ERROR',
  'VT_AUTH_STATE_INVALID',
  'VT_AUTH_FAILED',
  'VT_AUTH_NO_MEMBERSHIP',
  'VT_AUTH_CUENTA_DESHABILITADA',
  'VT_AUTH_SERVICIO_NO_DISPONIBLE',
  'VT_AUTH_ERROR_INESPERADO',
] as const;

describe('motivos de acceso fallido', () => {
  it.each(MOTIVOS_QUE_EMITE_LA_API)('%s tiene texto propio, no el genérico', (motivo) => {
    const aviso = avisoDe(motivo);
    expect(aviso, `la API emite ${motivo} y esta pantalla no lo pinta`).toBeDefined();
    expect(MOTIVOS[motivo], `${motivo} cae en el respaldo en vez de tener texto propio`)
      .toBeDefined();
  });

  it('un motivo nuevo de la API no deja la pantalla muda', () => {
    // El caso que motiva el respaldo: alguien añade un motivo en la API y se
    // olvida de esta tabla. Antes daba `undefined` y no se pintaba la banda: el
    // ingreso fallaba y la pantalla se comportaba como si no hubiera pasado nada.
    const aviso = avisoDe('VT_AUTH_MOTIVO_QUE_TODAVIA_NO_EXISTE');
    expect(aviso).toBeDefined();
    expect(aviso!.titulo).toBe('El acceso no se completó');
  });

  it('sin motivo no se avisa de nada: entrar no es un error', () => {
    expect(avisoDe(undefined)).toBeUndefined();
    expect(avisoDe('')).toBeUndefined();
  });

  it('un reason inventado desde la URL no pinta nada', () => {
    // `reason` llega en la URL y cualquiera puede escribir ahí lo que quiera.
    // Que no tenga forma de motivo nuestro es lo que impide usar esa URL para
    // colgar un texto ajeno de nuestra pantalla de acceso.
    for (const basura of ['cualquier-cosa', 'VT_OTRA_FAMILIA', 'vt_auth_minusculas', '<script>']) {
      expect(avisoDe(basura), `«${basura}» no debería pintar aviso`).toBeUndefined();
    }
  });

  it('ningún texto enseña el código interno ni un identificador', () => {
    // CLAUDE.md: los errores dicen qué pasó y qué hacer. Nunca un código sin
    // traducir, ni un correlationId, ni el nombre de un servicio. Es el defecto
    // literal que se corrigió el 16-09-2026.
    for (const [clave, { titulo, mensaje }] of Object.entries(MOTIVOS)) {
      const texto = `${titulo} ${mensaje}`;
      expect(texto, `${clave} enseña su propio código`).not.toContain('VT_');
      expect(texto.toLowerCase(), `${clave} menciona correlationId`).not.toContain('correlation');
      expect(texto, `${clave} nombra un servicio`).not.toMatch(/Auth0|OIDC|Postgres|Railway/i);
    }
  });

  /*
   * L-196 (decisión del dueño, 07-10-2026): ningún rol de organización da
   * membresías ni resuelve vinculaciones; sólo la administración de la
   * plataforma. Estos dos motivos mandaban a quien administraba la institución
   * (N4 del CONTRA de #337). El barrido de todo el árbol está en
   * `__tests__/quien-da-acceso.test.ts`; aquí se afirma a quién SÍ se manda.
   */
  it.each(['VT_AUTH_NO_MEMBERSHIP', 'VT_AUTH_LINK_PENDING'])(
    '%s manda a la administración de la plataforma, que es quien da acceso (L-196)',
    (motivo) => {
      const aviso = avisoDe(motivo);
      expect(aviso).toBeDefined();
      expect(aviso!.mensaje).toContain('quien administra la plataforma');
      expect(aviso!.mensaje).not.toMatch(/tu instituci[oó]n|gestor/i);
    },
  );

  it('cada motivo dice qué hacer, no sólo qué pasó', () => {
    for (const [clave, { titulo, mensaje }] of Object.entries(MOTIVOS)) {
      expect(titulo.length, `${clave} sin título`).toBeGreaterThan(0);
      /*
       * El título dice qué pasó; el mensaje tiene que decir qué hacer, y un
       * «Vuelve a intentarlo.» a secas no lo dice: deja sin salida a quien lo
       * ve dos veces. El umbral es un proxy tosco de eso —cuatro palabras no
       * caben ni en «vuelve a intentarlo» más una salida— y cazó un caso real
       * al escribirse: `VT_AUTH_PROVIDER_ERROR`, el más frecuente de los siete,
       * tenía exactamente esas tres palabras.
       */
      expect(mensaje.trim().split(/\s+/).length, `${clave} no dice qué hacer`).toBeGreaterThan(4);
    }
  });
});
