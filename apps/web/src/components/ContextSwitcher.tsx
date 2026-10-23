/**
 * Context Switcher — modal to switch memberships (S-003)
 * Native <dialog>: Escape cierra, focus trap del user agent, click en backdrop.
 */


'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from '@/contexts/SessionContext';
import { getContexts } from '@/services/session';
import type { ContextOption } from '@/services/session';
import { getRoleWithKindLabel } from '@/services/roles';
import styles from './ContextSwitcher.module.css';
import { X } from 'lucide-react';
import { Button } from '@vt/ui';

interface ContextSwitcherProps {
  onClose: () => void;
}

export function ContextSwitcher({ onClose }: ContextSwitcherProps) {
  const { session, activateContext, loading } = useSession();
  const [contexts, setContexts] = useState<ContextOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  /*
   * «Todavía no sé» no es «no tienes». Sin esto, mientras `GET /contexts` estaba
   * en vuelo la lista vacía de arranque se leía como respuesta, y a una persona
   * con tres membresías se le decía «No tienes organizaciones asignadas» y que
   * pidiera una a un gestor. Medido el 29-09-2026 en #234: más de cinco segundos
   * con ese texto delante de María antes de que llegaran sus contextos.
   */
  const [cargados, setCargados] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  /*
   * ABRIR Y DEVOLVER EL FOCO — un efecto que no depende de nada (#321).
   *
   * Hasta el 05-10-2026 esto iba en el mismo efecto que escucha `cancel`, que
   * depende de `onClose`. Cada vez que ese efecto se repetía con el modal ya
   * abierto pasaban dos cosas, medidas en Chrome:
   *
   *   1. su limpieza intentaba devolver el foco a quien abrió —el chip de la
   *      barra—, que tras un modal es INERTE: `focus()` no hace nada;
   *   2. al volver a correr apuntaba como «quien abrió» a `document.activeElement`,
   *      que ya era un botón de DENTRO del diálogo.
   *
   * Al cerrar, el foco se «devolvía» a un nodo que se acababa de desmontar y
   * caía a <body>. Se repetía por dos caminos: StrictMode invoca cada efecto dos
   * veces al montar (desarrollo y e2e), y `onClose` cambiaba de identidad cada
   * vez que el `Shell` se repintaba, que desde #321 es cada cambio de sesión
   * (también en producción). jsdom no lo veía: no hace inerte lo de detrás.
   *
   * Ahora «quien abrió» se apunta UNA vez —el ref sobrevive a la doble
   * invocación— y nunca puede ser un nodo de dentro del diálogo. Y la limpieza
   * cierra el modal ANTES de devolver el foco: mientras siga abierto, lo de
   * fuera es inerte.
   */
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const activo = document.activeElement;
    if (
      previouslyFocused.current === null &&
      activo instanceof HTMLElement &&
      activo !== document.body &&
      !dialog.contains(activo)
    ) {
      previouslyFocused.current = activo;
    }
    if (!dialog.open) dialog.showModal();
    closeBtnRef.current?.focus();

    return () => {
      if (dialog.open) dialog.close();
      const quienAbrio = previouslyFocused.current;
      // Si ya no está en el documento no hay adónde volver: el `Shell` lleva
      // el foco a <main> (ver su efecto de cierre). Nunca se queda en <body>.
      if (quienAbrio?.isConnected) quienAbrio.focus();
    };
  }, []);

  // Escape: aparte, porque éste sí depende de `onClose` y puede repetirse sin
  // tocar el foco.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => dialog.removeEventListener('cancel', onCancel);
  }, [onClose]);

  useEffect(() => {
    (async () => {
      try {
        const data = await getContexts();
        setContexts(data);
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudieron cargar los contextos. Cierra e inténtalo de nuevo.',
        );
      } finally {
        setCargados(true);
      }
    })();
  }, []);

  const handleActivate = async (membershipId: string) => {
    try {
      await activateContext(membershipId);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo activar el contexto. Revisa tu conexión e inténtalo de nuevo.',
      );
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.modal}
      aria-labelledby="context-title"
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className={styles.header}>
        <h2 id="context-title" className={styles.title}>
          Cambiar contexto
        </h2>
        {/*
          * El Button del sistema, no un botón a mano con una «×» dentro.
          *
          * Tres cosas se arreglan de una: el glifo era el signo de
          * multiplicación U+00D7 —dibujado por la fuente, distinto en cada
          * plataforma, el mismo defecto que el «▼» del Select—; medía 32 px,
          * por debajo de los 44 px que la regla exige bajo 768 px; y repetía a
          * mano el hover, el foco y la transición que el sistema ya define.
          *
          * Es un botón SÓLO de icono, así que `aria-label` no es opcional: sin
          * él, quien usa lector de pantalla oye «botón» y nada más. El propio
          * Button avisa en desarrollo si falta.
          *
          * `ref` sigue llegando: Button lo reenvía, y de ese ref depende que el
          * foco entre al diálogo al abrirlo.
          */}
        <Button
          ref={closeBtnRef}
          variant="tertiary"
          iconStart={X}
          onClick={onClose}
          aria-label="Cerrar"
        />
      </div>

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <div className={styles.options}>
        {!cargados && !error && (
          <p className={styles.emptyHint} role="status">
            Cargando tus contextos…
          </p>
        )}
        {/*
          * Quién da las membresías: la administración de la plataforma, y nadie
          * más (L-196, decisión del dueño del 07-10-2026). Aquí se mandaba a
          * pedírsela a «un gestor institucional» en «el mantenedor de su
          * organización», que ya no puede darla.
          */}
        {cargados && contexts.length === 0 && !session?.platformAdmin && !error && (
          <p className={styles.emptyHint}>
            No tienes organizaciones asignadas. Las membresías las da la
            administración de la plataforma: pídele acceso a la organización
            con la que trabajas.
          </p>
        )}
        {contexts.map((ctx) => (
          <button
            key={ctx.membershipId}
            type="button"
            className={`${styles.option} ${
              session?.activeContext?.membershipId === ctx.membershipId
                ? styles.active
                : ''
            }`}
            onClick={() => handleActivate(ctx.membershipId)}
            disabled={loading}
            aria-label={`${ctx.organizationName}, ${getRoleWithKindLabel(ctx.role, ctx.organizationKind)}`}
            aria-pressed={
              session?.activeContext?.membershipId === ctx.membershipId
            }
          >
            <div className={styles.optionContent}>
              <div className={styles.optionName}>
                {ctx.organizationName}
              </div>
              <div className={styles.optionRole}>
                {getRoleWithKindLabel(ctx.role, ctx.organizationKind)}
              </div>
              {ctx.ecosystemName && (
                <div className={styles.optionEcosystem}>
                  {ctx.ecosystemName}
                </div>
              )}
            </div>
          </button>
        ))}
        {/*
          Aquí hubo un botón «Actuar como administración» por cada organización.
          Llamaba a `act-as`, que el API deniega SIEMPRE y a propósito: el modo
          soporte exige cinco garantías (VT-US-0017) y dos no existen todavía
          (decisión del dueño, 05-09-2026). Ofrecer una acción que no puede
          salir bien es peor que no ofrecerla: se dice qué hacer en su lugar.
        */}
        {session?.platformAdmin && (
          <p className={styles.emptyHint}>
            Como administración de plataforma no necesitas cambiar de contexto
            para las pantallas de Administración. Para trabajar dentro de una
            organización hace falta una membresía en ella: asígnala desde el{' '}
            <Link href="/admin/users" onClick={onClose}>
              directorio de personas
            </Link>
            .
          </p>
        )}
      </div>
    </dialog>
  );
}
