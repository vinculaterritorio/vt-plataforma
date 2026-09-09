/**
 * Lista de desafíos — S-007. Fila accionable = enlace real al título.
 */

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { listChallenges, type Challenge } from '@/services/challenges';
import { challengeStatusLabel, visibilityLabel } from '@/services/labels';
import { useSession } from '@/contexts/SessionContext';
import { Badge } from './Badge';
import styles from './NeedsList.module.css';

export function ChallengesList() {
  const { session } = useSession();
  const membershipId = session?.activeContext?.membershipId ?? '';
  const [rows, setRows] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setRows(await listChallenges());
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudieron cargar los desafíos. Revisa tu conexión e intenta de nuevo.',
        );
        setRows([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [membershipId]);

  if (loading) {
    return <div className={styles.loading}>Cargando desafíos…</div>;
  }

  if (error) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className={styles.empty}>
        <p>No hay desafíos en esta organización</p>
        <p className={styles.emptyHint}>
          Un desafío nace al convertir una necesidad, o queda en borrador. Guardar
          no publica.
        </p>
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
            <th scope="col">Creado</th>
            <th scope="col">Quién puede verlo</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((ch) => (
            <tr key={ch.id}>
              <td data-label="Título">
                <Link href={`/challenges/${ch.id}`} className={styles.titleLink}>
                  {ch.title || 'Sin título'}
                </Link>
              </td>
              <td data-label="Estado">
                <Badge status={ch.status === 'draft' ? 'draft' : 'converted'}>
                  {challengeStatusLabel(ch.status)}
                </Badge>
              </td>
              <td data-label="Creado" className={styles.date}>
                {new Date(ch.createdAt).toLocaleDateString('es-CL', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
              </td>
              <td data-label="Quién puede verlo" className={styles.visibility}>
                {visibilityLabel(ch.visibility)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
