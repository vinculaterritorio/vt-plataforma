/**
 * Retorno del acceso — S-001, WF-01. Referencia de diseño: 26-callback.html.
 *
 * A esta pantalla llega una redirección del BFF, que ya dejó puesta la cookie de
 * sesión. Aquí no se canjea nada ni se lee ningún token: sólo se muestra el estado y
 * se continúa. Los tres estados del diseño son cargando, correcto y error.
 */

'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useSession } from '@/contexts/SessionContext';
import styles from './page.module.css';

/**
 * Espejo de los mensajes del BFF (auth.service.ts). Dicen qué pasó y qué hacer, sin
 * nombrar servicios ni códigos internos a la persona.
 *
 * La vinculación y el acceso se piden a la administración de la PLATAFORMA: desde
 * L-196 (decisión del dueño, 07-10-2026) ningún rol de organización los da (N4
 * del CONTRA de #337). Lo vigila `__tests__/quien-da-acceso.test.ts`.
 */
const MENSAJES: Record<string, string> = {
  VT_AUTH_STATE_INVALID:
    'El enlace de acceso caducó o ya se usó. Vuelve a la pantalla de acceso e inténtalo otra vez.',
  VT_AUTH_FAILED:
    'No pudimos verificar tus credenciales. Vuelve a la pantalla de acceso e inténtalo otra vez.',
  VT_AUTH_LINK_PENDING:
    'Tu cuenta coincide con una identidad existente y necesita revisión de un administrador. Escribe a quien administra la plataforma para completar la vinculación.',
  VT_AUTH_NO_MEMBERSHIP:
    'Tu cuenta es válida pero todavía no pertenece a ninguna organización de la plataforma. Pide a quien administra la plataforma que te dé acceso.',
  VT_AUTH_PROVIDER_ERROR:
    'El acceso no se completó. Vuelve a la pantalla de acceso e inténtalo otra vez.',
};

const MENSAJE_POR_DEFECTO =
  'El acceso no se completó. Vuelve a la pantalla de acceso e inténtalo otra vez.';

function Callback() {
  const parametros = useSearchParams();
  const router = useRouter();
  const { refreshSession } = useSession();
  const [fallo, setFallo] = useState<string | null>(null);

  const estado = parametros.get('status');
  const codigo = parametros.get('code');
  const siguiente = parametros.get('next');

  useEffect(() => {
    if (estado !== 'ok') {
      setFallo(codigo ? (MENSAJES[codigo] ?? MENSAJE_POR_DEFECTO) : MENSAJE_POR_DEFECTO);
      return;
    }

    // El destino llega ya validado por el servidor; aquí se vuelve a exigir que sea
    // una ruta interna, porque un parámetro de la URL no es autoridad de nada.
    // El destino por defecto es /mi-trabajo, no '/': con la OPCION 1 del merge la
    // raiz es la landing publica, y quien acaba de entrar caeria en la pagina de
    // marketing en vez de en su trabajo.
    const destino = siguiente && siguiente.startsWith('/') && !siguiente.startsWith('//')
      ? siguiente
      : '/mi-trabajo';

    // Entrar identifica; elegir contexto es el segundo paso del portal (S-003).
    // Sin contexto activo no hay nada que mostrar en el destino, así que se pasa
    // primero por la pantalla de contexto llevándose el destino puesto.
    refreshSession()
      .then((sesion) => {
        if (!sesion) {
          setFallo(MENSAJE_POR_DEFECTO);
          return;
        }
        if (!sesion.activeContext) {
          router.replace(`/contexto?next=${encodeURIComponent(destino)}`);
          return;
        }
        router.replace(destino);
      })
      .catch(() => setFallo(MENSAJE_POR_DEFECTO));
  }, [estado, codigo, siguiente, refreshSession, router]);

  if (fallo) {
    return (
      <main className={styles.pagina}>
        <div className={styles.tarjeta}>
          <h1 className={styles.titulo}>No pudimos completar el acceso</h1>
          <p className={styles.error} role="alert">
            {fallo}
          </p>
          <Link href="/login" className={styles.boton}>
            Volver a la pantalla de acceso
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.pagina}>
      <div className={styles.tarjeta}>
        <h1 className={styles.titulo}>Verificando tu acceso</h1>
        {/* Sin animación de entrada: es contenido de estado, no decoración. */}
        <p className={styles.estado} role="status" aria-live="polite">
          Un momento.
        </p>
      </div>
    </main>
  );
}

export default function CallbackPage() {
  return (
    <Suspense
      fallback={
        <main className={styles.pagina}>
          <div className={styles.tarjeta}>
            <p className={styles.estado} role="status">
              Un momento.
            </p>
          </div>
        </main>
      }
    >
      <Callback />
    </Suspense>
  );
}
