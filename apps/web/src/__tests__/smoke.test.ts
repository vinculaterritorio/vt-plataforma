/**
 * Contratos que el frontend asume del API.
 *
 * Este archivo estaba EXCLUIDO en vitest.config.ts y sus seis tests no se
 * ejecutaban. Al reactivarlos se vio por qué daba igual: comprobaban el literal
 * escrito en la línea anterior —`const statuses = [...4 cosas]` seguido de
 * `expect(statuses).toHaveLength(4)`—, así que no podían fallar aunque el API
 * cambiara entero. Uno de ellos ya era falso: afirmaba que los tipos de sujeto
 * de auditoría son dos, y desde el 05-09-2026 son tres.
 *
 * Reescritos para leer el código de verdad. Un test que no puede fallar es peor
 * que no tener test: ocupa la casilla y nadie vuelve a mirarla.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  NEED_STATUS_LABEL,
  PROJECT_STATUSES,
  needStatusLabel,
  projectStatusLabel,
} from '@/services/labels';
import { ROLE_LABELS } from '@/services/roles';

/** Lee un archivo del API. Si la ruta se rompe, el test falla, no pasa. */
const fuenteApi = (relativa: string) =>
  // `relativa` son literales de este fichero, bajo ../api/src; sin entrada externa.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  readFileSync(resolve(process.cwd(), '../api/src', relativa), 'utf8');

describe('contratos con el API', () => {
  it('los tipos de sujeto de auditoría del frontend son los que el API acepta', () => {
    const controlador = fuenteApi('controllers/audit.controller.ts');
    const linea = /const TIPOS = \[([^\]]+)\]/.exec(controlador);
    expect(linea, 'no se encontró TIPOS: revisa la ruta del controlador').not.toBeNull();

    const delApi = [...linea![1]!.matchAll(/"([a-z]+)"/g)].map((m) => m[1]!).sort();
    expect(delApi).toEqual(['challenge', 'need', 'project']);
  });

  it('los ocho estados de proyecto coinciden con el CHECK de la migración', () => {
    const ddl = readFileSync(
      resolve(process.cwd(), '../../db/migrations/0012_proyectos.sql'),
      'utf8',
    );
    const bloque = /project_status_check CHECK \(status = ANY \(ARRAY\[([\s\S]*?)\]/.exec(ddl);
    expect(bloque, 'no se encontró project_status_check').not.toBeNull();

    const deLaBase = [...bloque![1]!.matchAll(/'([a-z]+)'/g)].map((m) => m[1]!).sort();
    expect(deLaBase).toEqual([...PROJECT_STATUSES].sort());
  });

  it('los roles del catálogo del frontend son los del catálogo del API', () => {
    const guard = fuenteApi('guards/policy.guard.ts');
    const bloque = /const ROLE_CATALOG = \[([\s\S]*?)\] as const;/.exec(guard);
    expect(bloque, 'no se encontró ROLE_CATALOG').not.toBeNull();

    const delApi = [...bloque![1]!.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]!).sort();
    expect(delApi).toEqual(Object.keys(ROLE_LABELS).sort());
  });

  it('todo estado de necesidad tiene etiqueta, y uno desconocido se muestra crudo', () => {
    for (const estado of Object.keys(NEED_STATUS_LABEL)) {
      expect(needStatusLabel(estado), estado).not.toBe(estado);
    }
    expect(needStatusLabel('inventado')).toBe('inventado');
    expect(projectStatusLabel('inventado')).toBe('inventado');
  });

  it('el cliente del API apunta al prefijo que monta el servidor', () => {
    const cliente = readFileSync(resolve(process.cwd(), 'src/services/api.ts'), 'utf8');
    expect(/const API_BASE = '\/api\/v1'/.test(cliente)).toBe(true);

    const main = fuenteApi('main.ts');
    expect(main).toContain('api/v1');
  });
});
