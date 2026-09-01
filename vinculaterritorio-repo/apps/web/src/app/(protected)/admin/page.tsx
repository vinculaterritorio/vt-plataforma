/**
 * Administración de plataforma (C-16). No es un rol de membresía.
 */

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { listOrganizations, type PlatformOrganization } from '@/services/platform';
import styles from '../needs/page.module.css';
import listStyles from '@/components/NeedsList.module.css';
import formStyles from '../needs/[id]/page.module.css';

export default function PlatformAdminPage() {
  const { session, loading, actAsOrganization } = useSession();
  const [orgs, setOrgs] = useState<PlatformOrganization[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!session?.platformAdmin) return;
    listOrganizations()
      .then((rows) => {
        setOrgs(rows);
        setError(null);
      })
      .catch((err) => {
        setError(
          err instanceof Error ? err.message : 'No se pudieron cargar las organizaciones.',
        );
      });
  }, [session?.platformAdmin]);

  if (loading) {
    return <div className={styles.loading}>Cargando…</div>;
  }

  if (!session?.platformAdmin) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Plataforma</h1>
        <p className={styles.subtitle}>
          Esta pantalla es de quien administra la plataforma. Si el puesto está
          libre, reclámalo desde Inicio.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Plataforma</h1>
        <p className={formStyles.caption}>
          Capacidad de operación del SaaS, no un cuarto rol territorial. Actuar
          en una organización no inventa membresía. Guardar no publica.
        </p>
      </div>

      <p className={styles.subtitle}>
        <Link href="/admin/users">Ir al mantenedor de personas</Link>
        {' · '}
        <Link href="/memberships">Membresías del contexto activo</Link>
      </p>

      {error && (
        <div className={listStyles.error} role="alert">
          {error}
        </div>
      )}

      <div className={listStyles.list}>
        <table className={listStyles.table}>
          <thead>
            <tr>
              <th scope="col">Organización</th>
              <th scope="col">Tipo</th>
              <th scope="col">Acción</th>
            </tr>
          </thead>
          <tbody>
            {orgs.map((o) => (
              <tr key={o.organizationId}>
                <td data-label="Organización">{o.organizationName}</td>
                <td data-label="Tipo">{o.kind}</td>
                <td data-label="Acción">
                  <Button
                    type="button"
                    variant="secondary"
                    size="compact"
                    loading={busy === o.organizationId}
                    onClick={async () => {
                      setBusy(o.organizationId);
                      setError(null);
                      try {
                        await actAsOrganization(o.organizationId);
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : 'No se pudo actuar en esa organización.',
                        );
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    Actuar aquí
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
