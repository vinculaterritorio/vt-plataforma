/**
 * Context Switcher — modal to switch memberships (S-003)
 * Native <dialog>: Escape cierra, focus trap del user agent, click en backdrop.
 */

/* eslint-disable no-undef */
'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession } from '@/contexts/SessionContext';
import { getContexts } from '@/services/session';
import type { ContextOption } from '@/services/session';
import { getRoleLabel } from '@/services/roles';
import { listOrganizations, type PlatformOrganization } from '@/services/platform';
import styles from './ContextSwitcher.module.css';

interface ContextSwitcherProps {
  onClose: () => void;
}

export function ContextSwitcher({ onClose }: ContextSwitcherProps) {
  const { session, activateContext, actAsOrganization, loading } = useSession();
  const [contexts, setContexts] = useState<ContextOption[]>([]);
  const [orgs, setOrgs] = useState<PlatformOrganization[]>([]);
  const [error, setError] = useState<string | null>(null);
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
          const listed = await listOrganizations();
          setOrgs(listed.organizations);
        }
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudieron cargar los contextos. Cierra e inténtalo de nuevo.',
        );
      }
    })();
  }, [session?.platformAdmin]);

  const handleActivate = async (membershipId: string) => {
    try {
      await activateContext(membershipId);
      onClose();
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? String((err as { code: string }).code) : '';
      setError(
        code === 'VT_CONTEXT_INVALID'
          ? 'Ese contexto ya no está disponible para ti. Elige otro.'
          : err instanceof Error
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
        <button
          ref={closeBtnRef}
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label="Cerrar"
        >
          ×
        </button>
      </div>

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <div className={styles.options}>
        {contexts.length === 0 && !session?.platformAdmin && !error && (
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
                key={org.id}
                type="button"
                className={`${styles.option} ${
                  session.actingOrganization?.organizationId === org.id
                    ? styles.active
                    : ''
                }`}
                onClick={() => handleActAs(org.id)}
                disabled={loading}
                aria-label={`${org.name}, administración de plataforma`}
                aria-pressed={
                  session.actingOrganization?.organizationId === org.id
                }
              >
                <div className={styles.optionContent}>
                  <div className={styles.optionName}>{org.name}</div>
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
