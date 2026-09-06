/**
 * Membresías — NO IMPLEMENTADO EN VS-01
 * Esta página no existe en el scope de VS-01.
 * Los endpoint /admin/memberships son API-only.
 * Placeholder solo para evitar errores de Turbopack.
 */

'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function MembershipsPage() {
  const router = useRouter();

  useEffect(() => {
    // Redirigir a home si alguien intenta acceder
    router.replace('/');
  }, [router]);

  return null;
}
