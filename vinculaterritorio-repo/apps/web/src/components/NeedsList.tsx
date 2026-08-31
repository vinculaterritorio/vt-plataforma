/**
 * NeedsList — list of needs for Mi trabajo view (S-004)
 * Respects multi-tenancy (RLS); distinguishes save ≠ publish
 */

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { listNeeds } from '@/services/needs';
import type { Need } from '@/services/needs';
import { Badge } from './Badge';
import styles from './NeedsList.module.css';

interface NeedsListProps {
  status?: 'draft' | 'structured' | 'converted' | 'archived';
}

export function NeedsList({ status }: NeedsListProps) {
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
        setError(err instanceof Error ? err.message : 'Failed to load needs');
        setNeeds([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [status]);

  if (loading) {
    return <div className={styles.loading}>Cargando necesidades...</div>;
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
        <Link href="/needs/new" className={styles.cta}>
          Registrar primera necesidad
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.list}>
      <table className={styles.table} role="grid">
        <thead>
          <tr role="row">
            <th role="columnheader">Título</th>
            <th role="columnheader">Estado</th>
            <th role="columnheader">Actualizado</th>
            <th role="columnheader">Visibilidad</th>
          </tr>
        </thead>
        <tbody>
          {needs.map((need) => (
            <tr key={need.id} role="row">
              <td role="gridcell">
                <Link href={`/needs/${need.id}`} className={styles.titleLink}>
                  {need.title}
                </Link>
              </td>
              <td role="gridcell">
                <Badge status={(need.status as 'draft' | 'structured' | 'converted') || 'draft'}>{need.status}</Badge>
              </td>
              <td role="gridcell" className={styles.date}>
                {new Date(need.updatedAt).toLocaleDateString('es-ES', {
                  month: '2-digit',
                  day: '2-digit',
                  year: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </td>
              <td role="gridcell" className={styles.visibility}>
                {need.visibility === 'private' && 'Solo tu organización'}
                {need.visibility === 'ecosystem' && 'Ecosistema'}
                {need.visibility === 'public' && 'Público'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Mobile card view */}
      <div className={styles.cards}>
        {needs.map((need) => (
          <article key={need.id} className={styles.card}>
            <Link href={`/needs/${need.id}`} className={styles.cardTitle}>
              {need.title}
            </Link>
            <p className={styles.cardMeta}>
              <Badge status={(need.status as 'draft' | 'structured' | 'converted') || 'draft'}>{need.status}</Badge>
              {need.visibility === 'private' && 'Solo tu organización'}
              {need.visibility === 'ecosystem' && 'Ecosistema'}
              {need.visibility === 'public' && 'Público'}
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}
