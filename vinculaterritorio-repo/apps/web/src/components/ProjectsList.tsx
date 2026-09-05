/**
 * Lista de proyectos — M05. Fila accionable = enlace real al título.
 *
 * Reutiliza `NeedsList.module.css` a propósito: la tabla de necesidades, la de
 * desafíos y ésta son la misma tabla con otras columnas, y duplicar la hoja
 * garantizaría que se separen en cuanto alguien toque una.
 */

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { listProjects, type Project } from '@/services/projects';
import { projectStatusLabel } from '@/services/labels';
import { Badge } from './Badge';
import styles from './NeedsList.module.css';

/** Los estados en los que un proyecto está vivo; el resto se pinta apagado. */
const EN_MARCHA = new Set(['ejecucion', 'formulacion', 'aprobacion']);

export function ProjectsList() {
  const [rows, setRows] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setRows(await listProjects());
        setError(null);
      } catch (err) {
        // «No pudimos preguntarlo» no es «no tienes ninguno». Confundirlas hace
        // que alguien cree un proyecto que ya existía.
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudieron cargar los proyectos. Revisa tu conexión e intenta de nuevo.',
        );
        setRows([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return <div className={styles.loading}>Cargando proyectos…</div>;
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
        <p>No hay proyectos en esta organización</p>
        <p className={styles.emptyHint}>
          Un proyecto nace de un desafío o se crea directamente. Empieza en
          revisión y avanza por el flujo hasta el cierre.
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
            <th scope="col">Última actividad</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td data-label="Título">
                <Link href={`/projects/${p.id}`} className={styles.titleLink}>
                  {p.title || 'Sin título'}
                </Link>
              </td>
              <td data-label="Estado">
                <Badge status={EN_MARCHA.has(p.status) ? 'converted' : 'draft'}>
                  {projectStatusLabel(p.status)}
                </Badge>
              </td>
              <td data-label="Última actividad" className={styles.date}>
                {new Date(p.updatedAt).toLocaleDateString('es-CL', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
