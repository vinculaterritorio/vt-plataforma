/**
 * Quita service workers ajenos en localhost (otro proyecto en :3000).
 * VinculaTerritorio no registra SW; uno viejo intercepta CSS de Turbopack
 * («cross-world service worker resource mismatch») y deja /admin sin estilos.
 */

'use client';

import { useEffect } from 'react';

export function UnregisterStaleWorkers() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    if (!('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) void reg.unregister();
    });
  }, []);
  return null;
}
