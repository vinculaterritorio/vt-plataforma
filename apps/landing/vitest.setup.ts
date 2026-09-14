/** Limpia el DOM entre tests, igual que en @vt/web: sin esto dos renders del
 *  mismo componente conviven y una consulta encuentra dos coincidencias. */
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => cleanup());
