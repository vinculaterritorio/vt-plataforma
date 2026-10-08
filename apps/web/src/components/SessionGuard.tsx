/**
 * SessionGuard — protege rutas que exigen sesión (S-001).
 *
 * Si no hay sesión, manda a la puerta única. Distingue cierre voluntario
 * (candado de `marcarCierreVoluntario`) de ausencia real: sin el candado, un
 * `router.push('/login')` pelado competía con el logoutUrl y con el 401 del
 * apiClient, y el usuario veía «Tu sesión caducó» o un /login sin motivo que
 * rebotaba a Google.
 */

'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useSession } from '@/contexts/SessionContext';
import { hayCierreVoluntarioEnCurso } from '@/services/api';
import { Cargando } from './Cargando';
import { TopBar } from './TopBar';
import styles from './SessionGuard.module.css';

interface SessionGuardProps {
  children: React.ReactNode;
}

export function SessionGuard({ children }: SessionGuardProps) {
  const pathname = usePathname();
  const { session, loading, error } = useSession();

  useEffect(() => {
    if (loading || session) return;
    if (hayCierreVoluntarioEnCurso()) return;

    const destino = new URL('/login', window.location.origin);
    destino.searchParams.set('reason', 'expirada');
    const ruta = `${pathname ?? ''}${window.location.search ?? ''}`;
    if (ruta && ruta !== '/login') {
      destino.searchParams.set('redirect_to', ruta);
    }
    window.location.replace(destino.toString());
  }, [session, loading, pathname]);

  // Sólo la PRIMERA carga tapa la pantalla. Cada mutación que pasa por
  // SessionContext —«actuar aquí», activar contexto— vuelve a poner `loading`
  // en true, y tapar entonces DESMONTA a los hijos: la pantalla vuelve montada
  // de cero y el `setError` del catch se pierde por el camino. Medido: «Actuar
  // aquí» responde 403 con su mensaje y quien lo pulsa no ve absolutamente
  // nada. Con la sesión ya cargada, refrescar no debe tapar nada.
  //
  // Y lo que pinta es el MARCO, no un texto suelto en mitad de la ventana
  // (#311): la barra con la marca —`TopBar` sin sesión es exactamente eso— y la
  // carga dentro de `<main>`. Así la primera pantalla y la siguiente comparten
  // la barra y lo único que cambia es el contenido.
  if (loading && !session) {
    return (
      <div className={styles.marco}>
        <TopBar />
        <main className={styles.frame}>
          <h1 className={styles.oculto}>VinculaTerritorio</h1>
          <Cargando>Cargando tu sesión…</Cargando>
        </main>
      </div>
    );
  }

  if (error && !session) {
    return (
      <div className={styles.danger} role="alert">
        No se pudo cargar la sesión. Vuelve a ingresar e intenta de nuevo.
      </div>
    );
  }

  if (!session) {
    return null;
  }

  return <>{children}</>;
}
