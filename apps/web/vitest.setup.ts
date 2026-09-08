/** Limpia el DOM entre tests: sin esto, dos renders del mismo componente
 *  conviven y `getByText` encuentra dos coincidencias donde deberia haber una. */
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => cleanup());
