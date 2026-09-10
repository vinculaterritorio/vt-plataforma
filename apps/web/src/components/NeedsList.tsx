/**
 * NeedsList — S-004. Una fila = un enlace real al detalle (nunca onclick en tr).
 * En viewport estrecho la tabla se apila; no se duplica el título en tarjetas (TQA-F2).
 */

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { listNeeds } from '@/services/needs';
import type { Need } from '@/services/needs';
import { needStatusLabel, visibilityLabel } from '@/services/labels';
import { useSession } from '@/contexts/SessionContext';
import { Badge } from './Badge';
import styles from './NeedsList.module.css';

interface NeedsListProps {
  status?: 'draft' | 'structured' | 'converted' | 'archived';
  canRegister?: boolean;
}

export function NeedsList({ status, canRegister = false }: NeedsListProps) {
  const { session } = useSession();
  const membershipId = session?.activeContext?.membershipId ?? '';
  const [needs, setNeeds] = useState<Need[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const data = await listNeeds(status);
        setNeeds(data);
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudieron cargar las necesidades. Revisa tu conexión e intenta de nuevo.',
        );
        setNeeds([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [status, membershipId]);

  if (loading) {
    return <div className={styles.loading}>Cargando necesidades…</div>;
  }

  if (error) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (needs.length === 0) {
    return (
      <div className={styles.empty}>
        <p>No hay necesidades aún</p>
        {canRegister ? (
          <Link href="/needs/new" className={styles.cta}>
            Registrar primera necesidad
          </Link>
        ) : (
          <p className={styles.emptyHint}>
            El ingreso lo hace un representante empresarial de una empresa del territorio.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={styles.list}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Título</th>
            <th scope="col">Estado</th>
            <th scope="col">Actualizado</th>
            <th scope="col">Quién puede verlo</th>
          </tr>
        </thead>
        <tbody>
          {needs.map((need) => (
            <tr key={need.id}>
              <td data-label="Título">
                <Link href={`/needs/${need.id}`} className={styles.titleLink}>
                  {need.title || 'Sin título'}
                </Link>
              </td>
              <td data-label="Estado">
                <Badge status={(need.status as 'draft' | 'structured' | 'converted') || 'draft'}>
                  {needStatusLabel(need.status)}
                </Badge>
              </td>
              <td data-label="Actualizado" className={styles.date}>
                {new Date(need.updatedAt).toLocaleDateString('es-CL', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
              </td>
              <td data-label="Quién puede verlo" className={styles.visibility}>
                {visibilityLabel(need.visibility)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
