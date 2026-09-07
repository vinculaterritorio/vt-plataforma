/**
 * Mi Trabajo — Ruta alias para /(protected)
 * Mejora UX con URL más clara
 *
 * Fix: usar useRouter client-side en lugar de redirect() server-side
 * para evitar conflictos de performance.measure() en Turbopack (N-16.3.4)
 */

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function MiTrabajoPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/needs');
  }, [router]);

  return null; // página vacía durante redirect
}
