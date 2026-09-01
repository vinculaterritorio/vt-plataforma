/**
 * Context Switcher — modal to switch memberships (S-003)
 * Disables revoked memberships; revalidates server-side
 */

'use client';

import { useEffect, useState } from 'react';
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
          err instanceof Error ? err.message : 'Failed to load contexts'
        );
      }
    })();
  }, [session?.platformAdmin]);

  const handleActivate = async (membershipId: string) => {
    try {
      await activateContext(membershipId);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to activate context'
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
    <div className={styles.overlay} onClick={onClose} role="presentation">
      <div
        className={styles.modal}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-labelledby="context-title"
        aria-modal="true"
      >
        <div className={styles.header}>
          <h2 id="context-title" className={styles.title}>
            Cambiar contexto
          </h2>
          <button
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
      </div>
    </div>
  );
}
