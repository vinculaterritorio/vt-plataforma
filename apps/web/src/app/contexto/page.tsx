/**
 * Elegir contexto de trabajo — S-003, WF-02.
 *
 * Segundo y último paso de la entrada al portal. Entrar identifica a la persona;
 * elegir contexto decide **con qué organización trabaja**, y de ahí sale el
 * `organizationId` que el servidor usa para todo (ADR-026). El cliente nunca lo
 * propone: aquí sólo se manda un `membershipId`, que el servidor revalida.
 *
 * Con una sola membresía no se pregunta: se activa y se sigue. Preguntar algo que
 * tiene una única respuesta posible es hacer perder un clic.
 */

'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from '@/contexts/SessionContext';
import { getContexts, type ContextOption } from '@/services/session';
import { conPunto } from '@/services/labels';
import { getRoleLabel } from '@/services/roles';
import styles from './page.module.css';

// El respaldo es /mi-trabajo, no '/': con la OPCION 1 del merge '/' es la landing
// publica del remoto. La validacion de ruta interna NO cambia -sigue exigiendo que
// empiece por '/' y rechazando '//', las contrabarras y /contexto-; lo unico que
// cambia es a donde se cae cuando el parametro no sirve.
function rutaInterna(destino: string | null): string {
  if (!destino || !destino.startsWith('/') || destino.startsWith('//')) return '/mi-trabajo';
  if (destino.includes('\\') || destino.startsWith('/contexto')) return '/mi-trabajo';
  return destino;
}

function Contexto() {
  const parametros = useSearchParams();
  const router = useRouter();
  const { activateContext } = useSession();

  const [contextos, setContextos] = useState<ContextOption[] | null>(null);
  const [activando, setActivando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Evita que un segundo render dispare dos veces la autoselección.
  const autoseleccionado = useRef(false);

  const destino = rutaInterna(parametros.get('next'));

  const activar = useCallback(
    async (membershipId: string) => {
      setActivando(membershipId);
      setError(null);
      try {
        await activateContext(membershipId);
        router.replace(destino);
      } catch (err) {
        setActivando(null);
        const codigo = (err as { code?: string }).code;
        setError(
          codigo === 'VT_CONTEXT_INVALID'
            ? 'Ese contexto ya no está disponible para ti. Elige otro.'
            : 'No pudimos activar ese contexto. Inténtalo de nuevo.',
        );
        // La lista pudo cambiar bajo los pies: se vuelve a pedir.
        getContexts().then(setContextos).catch(() => undefined);
      }
    },
    [activateContext, destino, router],
  );

  useEffect(() => {
    let vigente = true;
    getContexts()
      .then((lista) => {
        if (!vigente) return;
        setContextos(lista);
        if (lista.length === 1 && lista[0] && !autoseleccionado.current) {
          autoseleccionado.current = true;
          void activar(lista[0].membershipId);
        }
      })
      .catch(() => {
        if (vigente) setError('No pudimos cargar tus contextos. Recarga la página.');
      });
    return () => {
      vigente = false;
    };
  }, [activar]);

  if (contextos === null) {
    return (
      <main className={styles.pagina}>
        <div className={styles.tarjeta}>
          <p className={styles.estado} role="status">
            Cargando tus contextos.
          </p>
        </div>
      </main>
    );
  }

  if (contextos.length === 0) {
    return (
      <main className={styles.pagina}>
        <div className={styles.tarjeta}>
          <h1 className={styles.titulo}>Todavía no perteneces a ninguna organización</h1>
          {/*
            * «A quien administra la plataforma», no «tu institución» (L-196,
            * decisión del dueño del 07-10-2026): ningún rol de organización da
            * membresías, así que mandar a pedírsela a la institución era mandar
            * a alguien que ya no puede darla.
            */}
          <p className={styles.lead}>
            Tu cuenta es válida, pero nadie te ha dado acceso a una organización todavía.
            Pídeselo a quien administra la plataforma; en cuanto la membresía exista,
            aparecerá aquí.
          </p>
        </div>
      </main>
    );
  }

  // Con una sola membresía la pantalla no llega a verse: se activa y se sigue.
  const autoseleccionando = contextos.length === 1;

  return (
    <main className={styles.pagina}>
      <div className={styles.tarjeta}>
        <h1 className={styles.titulo}>Elige tu contexto de trabajo</h1>
        <p className={styles.lead}>
          Seleccionar activa permisos ya autorizados; no otorga nuevos. Sólo verás lo de
          la organización que elijas.
        </p>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        {autoseleccionando ? (
          <p className={styles.estado} role="status">
            Entrando a {conPunto(contextos[0]?.organizationName ?? '')}
          </p>
        ) : (
          <ul className={styles.lista}>
            {contextos.map((contexto) => (
              <li key={contexto.membershipId}>
                <button
                  type="button"
                  className={styles.opcion}
                  onClick={() => activar(contexto.membershipId)}
                  disabled={activando !== null}
                >
                  <span className={styles.org}>{contexto.organizationName}</span>
                  {/*
                    * La ETIQUETA del catálogo, no el identificador (#337). Esto
                    * pintaba `contexto.role` a pelo: «representante_empresarial».
                    * Es el mismo defecto que ya se corrigió en el chip de la
                    * barra (`TopBar`) y en el selector, y aquí pesa más: quien
                    * tiene dos membresías en la misma organización sólo las
                    * distingue por el rol, y ésta es la pantalla donde elige.
                    */}
                  <span className={styles.rol}>
                    {getRoleLabel(contexto.role)}
                    {contexto.ecosystemName ? ` · ${contexto.ecosystemName}` : ''}
                  </span>
                  {activando === contexto.membershipId && (
                    <span className={styles.estadoOpcion}>Activando…</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className={styles.nota}>
          Si falta una organización que esperabas, es porque esa membresía ya no está
          vigente. Una membresía revocada no aparece aquí y no otorga permisos.
        </p>
      </div>
    </main>
  );
}

export default function ContextoPage() {
  return (
    <Suspense
      fallback={
        <main className={styles.pagina}>
          <div className={styles.tarjeta}>
            <p className={styles.estado} role="status">
              Cargando tus contextos.
            </p>
          </div>
        </main>
      }
    >
      <Contexto />
    </Suspense>
  );
}
