/**
 * Context Switcher — modal to switch memberships (S-003)
 * Native <dialog>: Escape cierra, focus trap del user agent, click en backdrop.
 */


'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession } from '@/contexts/SessionContext';
import { getContexts } from '@/services/session';
import type { ContextOption } from '@/services/session';
import { getRoleLabel } from '@/services/roles';
import { listOrganizations, type PlatformOrganization } from '@/services/platform';
import styles from './ContextSwitcher.module.css';
import { X } from 'lucide-react';
import { Button } from '@vt/ui';

interface ContextSwitcherProps {
  onClose: () => void;
}

export function ContextSwitcher({ onClose }: ContextSwitcherProps) {
  const { session, activateContext, actAsOrganization, loading } = useSession();
  const [contexts, setContexts] = useState<ContextOption[]>([]);
  const [orgs, setOrgs] = useState<PlatformOrganization[]>([]);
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

  useEffect(() => {
    previouslyFocused.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    closeBtnRef.current?.focus();

    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => {
      dialog.removeEventListener('cancel', onCancel);
      previouslyFocused.current?.focus();
    };
  }, [onClose]);

  useEffect(() => {
    (async () => {
      try {
        const data = await getContexts();
        setContexts(data);
        if (session?.platformAdmin) {
          setOrgs(await listOrganizations());
        }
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
  }, [session?.platformAdmin]);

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

  const handleActAs = async (organizationId: string) => {
    try {
      await actAsOrganization(organizationId);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo actuar en esa organización.',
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
        {cargados && contexts.length === 0 && !session?.platformAdmin && !error && (
          <p className={styles.emptyHint}>
            No tienes organizaciones asignadas. Un gestor institucional debe
            darte una membresía en el mantenedor de su organización. Si
            administras la plataforma, reclama el puesto en Inicio.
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
            aria-label={`${ctx.organizationName}, ${getRoleLabel(ctx.role)}`}
            aria-pressed={
              session?.activeContext?.membershipId === ctx.membershipId
            }
          >
            <div className={styles.optionContent}>
              <div className={styles.optionName}>
                {ctx.organizationName}
              </div>
              <div className={styles.optionRole}>{getRoleLabel(ctx.role)}</div>
              {ctx.ecosystemName && (
                <div className={styles.optionEcosystem}>
                  {ctx.ecosystemName}
                </div>
              )}
            </div>
          </button>
        ))}
        {session?.platformAdmin && orgs.length > 0 && (
          <>
            <p className={styles.emptyHint}>
              Administración de plataforma: actuar en una organización no
              inventa un rol de membresía.
            </p>
            {orgs.map((org) => (
              <button
                key={org.organizationId}
                type="button"
                className={`${styles.option} ${
                  session.actingOrganization?.organizationId === org.organizationId
                    ? styles.active
                    : ''
                }`}
                onClick={() => handleActAs(org.organizationId)}
                disabled={loading}
                aria-label={`${org.organizationName}, administración de plataforma`}
                aria-pressed={
                  session.actingOrganization?.organizationId === org.organizationId
                }
              >
                <div className={styles.optionContent}>
                  <div className={styles.optionName}>{org.organizationName}</div>
                  <div className={styles.optionRole}>Actuar como administración</div>
                </div>
              </button>
            ))}
          </>
        )}
      </div>
    </dialog>
  );
}
