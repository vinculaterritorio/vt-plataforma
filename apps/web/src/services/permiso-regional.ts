/**
 * ¿Puede esta sesión pedir rutas de observación regional
 * (`regional.analytics.view` / by-region / regional-observation)?
 *
 * El guard del API sólo admite organismo del Estado o administración de
 * plataforma (#332). Pedir sin eso es un 403 esperado que ensucia la
 * consola; las pantallas no llaman si esto es falso.
 */
export function puedePedirObservacionRegional(session: {
  platformAdmin?: boolean;
  activeContext?: { organizationKind?: string | null } | null;
} | null): boolean {
  if (!session) return false;
  if (session.platformAdmin === true) return true;
  return session.activeContext?.organizationKind === 'estado';
}
