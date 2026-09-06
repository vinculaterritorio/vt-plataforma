import { oidcListo } from '../_oidc';

export const dynamic = 'force-dynamic';

export function GET() {
  const disponible = oidcListo();
  return Response.json({
    mode: disponible ? 'google' : 'none',
    disponible,
    jitProvisioning: false,
    mecanismos: disponible
      ? [{ id: 'google', etiqueta: 'Continuar con Google', ruta: '/api/v1/auth/login' }]
      : [],
  });
}
