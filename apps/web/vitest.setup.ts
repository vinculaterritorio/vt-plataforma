import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// Misma razón que `testTimeout: 15000` en vitest.config.ts: bajo contención de CPU en suite completa,
// el default de 1000ms de Testing Library causa timeouts espurios en waitFor/findBy.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => cleanup());
