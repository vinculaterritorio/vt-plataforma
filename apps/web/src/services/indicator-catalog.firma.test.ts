// @vitest-environment node
/**
 * La firma de un indicador, del lado del servicio web (#314 G4c, I-31).
 *
 * Las piezas que la pantalla cuenta son LAS MISMAS que el API exige: se lee
 * `PIEZAS_DE_LA_FIRMA` de `indicator.service.ts` y la descripción del 400 en
 * `openapi.yaml`, y se comparan con las de aquí. Si el API añade o quita una
 * pieza y la web no, esto se pone en rojo antes de que la pantalla ofrezca
 * firmar algo que el servidor va a rechazar.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('./api', () => ({ apiClient: { post, get: vi.fn() } }));

import {
  PIEZAS_DE_LA_FIRMA,
  enumerarPiezas,
  firmarDefinicion,
  piezasDelRechazo,
  piezasQueFaltan,
  type IndicatorDefinition,
} from './indicator-catalog';

// Sólo se leen fuentes del propio repositorio, con rutas literales.
const leer = (ruta: string) =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  readFileSync(ruta, 'utf8');

const def = (over: Partial<IndicatorDefinition> = {}): IndicatorDefinition => ({
  code: 'M-05',
  name: 'Conversión',
  description: null,
  formulaNumerator: 'n',
  formulaDenominator: 'd',
  exclusions: 'e',
  windowLabel: 'mes',
  freshnessHours: 24,
  unit: 'porcentaje',
  scopeLevel: 'organizacion',
  sourceRef: 'fuente',
  status: 'propuesta',
  signedAt: null,
  ...over,
});

beforeEach(() => post.mockReset());

describe('las piezas son las del API', () => {
  it('mismos campos y mismo orden que PIEZAS_DE_LA_FIRMA de indicator.service.ts', () => {
    const fuente = leer(
      resolve(__dirname, '../../../api/src/modules/indicators/indicator.service.ts'),
    );
    const bloque = fuente.slice(fuente.indexOf('const PIEZAS_DE_LA_FIRMA'));
    const delApi = [...bloque.slice(0, bloque.indexOf('] as const')).matchAll(/campo: "([a-zA-Z]+)"/g)].map(
      (m) => m[1],
    );
    expect(delApi).toEqual(PIEZAS_DE_LA_FIRMA.map((p) => p.campo));
    // Y los nombres que la persona lee son los mismos que el mensaje del API.
    const nombresDelApi = [...bloque.slice(0, bloque.indexOf('] as const')).matchAll(/nombre: "([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(nombresDelApi).toEqual(PIEZAS_DE_LA_FIRMA.map((p) => p.nombre));
  });

  it('el contrato nombra las seis en la respuesta 400 de la firma', () => {
    const contrato = leer(resolve(__dirname, '../../../../specs/001-vs01/contracts/openapi.yaml'));
    const ruta = contrato.slice(contrato.indexOf('/indicators/definitions/{code}/actions/sign:'));
    const cuatrocientos = ruta.slice(ruta.indexOf('"400":'), ruta.indexOf('"401":'));
    for (const p of PIEZAS_DE_LA_FIRMA) expect(cuatrocientos).toContain(p.campo);
  });
});

describe('piezasQueFaltan', () => {
  it('completa → ninguna', () => {
    expect(piezasQueFaltan(def())).toEqual([]);
  });

  it('null, vacío y sólo espacios cuentan como ausentes; un 0 de frescura no', () => {
    const faltan = piezasQueFaltan(
      def({ formulaDenominator: '  ', exclusions: '', sourceRef: null, freshnessHours: 0 }),
    );
    expect(faltan.map((p) => p.campo)).toEqual(['formulaDenominator', 'exclusions', 'sourceRef']);
  });

  it('frescura nula falta', () => {
    expect(piezasQueFaltan(def({ freshnessHours: null })).map((p) => p.campo)).toEqual([
      'freshnessHours',
    ]);
  });
});

describe('piezasDelRechazo', () => {
  it('traduce details[].field y descarta lo que no conoce', () => {
    const piezas = piezasDelRechazo([{ field: 'sourceRef' }, { field: 'otro' }, { field: 'exclusions' }]);
    // En el orden del API, no en el de la respuesta.
    expect(piezas.map((p) => p.campo)).toEqual(['exclusions', 'sourceRef']);
  });

  it('nada legible → lista vacía', () => {
    expect(piezasDelRechazo(undefined)).toEqual([]);
    expect(piezasDelRechazo([null, 3, { campo: 'x' }])).toEqual([]);
  });
});

describe('enumerarPiezas', () => {
  it('«a», «a y b», «a, b y c»', () => {
    const [a, b, c] = PIEZAS_DE_LA_FIRMA;
    expect(enumerarPiezas([a])).toBe('el numerador');
    expect(enumerarPiezas([a, b])).toBe('el numerador y el denominador');
    expect(enumerarPiezas([a, b, c])).toBe('el numerador, el denominador y las exclusiones');
    expect(enumerarPiezas([])).toBe('');
  });
});

describe('firmarDefinicion', () => {
  it('POST a la ruta del contrato, sin cuerpo y con el código escapado', async () => {
    post.mockResolvedValue(def({ status: 'firmada' }));
    await firmarDefinicion('M-05');
    expect(post).toHaveBeenCalledWith('/indicators/definitions/M-05/actions/sign');
    await firmarDefinicion('A/B');
    expect(post).toHaveBeenLastCalledWith('/indicators/definitions/A%2FB/actions/sign');
  });
});
