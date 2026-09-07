/**
 * Mi Trabajo — Ruta alias para /(protected)
 * Mejora UX con URL más clara
 */

import { redirect } from 'next/navigation';

export default function MiTrabajoPage() {
  redirect('/(protected)');
}
