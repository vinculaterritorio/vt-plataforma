/**
 * Need detail page — shows need, IA panel, audit trail (S-005/S-006/S-008)
 */

'use client';

import { use, useEffect, useState } from 'react';
import { Shell } from '@/components/Shell';
import { Badge } from '@/components/Badge';
import { getNeed } from '@/services/needs';
import { getAuditLog as getAuditEvents } from '@/services/audit';
import type { Need } from '@/services/needs';
import type { AuditEvent } from '@/services/audit';
import styles from './page.module.css';

interface NeedDetailPageProps {
  // Next 15: los parámetros de ruta llegan como Promise y se desenvuelven con use().
  params: Promise<{ id: string }>;
}

export default function NeedDetailPage({ params }: NeedDetailPageProps) {
  const { id } = use(params);
  const [need, setNeed] = useState<Need | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const needData = await getNeed(id);
        setNeed(needData);

        const auditEvents = await getAuditEvents('need', id);
        setEvents(auditEvents);

        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Error al cargar la necesidad'
        );
        setNeed(null);
        setEvents([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  if (loading) {
    return (
      <Shell>
        <div className={styles.loading}>Cargando detalle...</div>
      </Shell>
    );
  }

  if (error || !need) {
    return (
      <Shell>
        <div className={styles.error} role="alert">
          {error || 'No se encontró la necesidad'}
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>{need.title}</h1>
          <div className={styles.meta}>
            <Badge status={need.status}>{need.status}</Badge>
            <span className={styles.visibility}>
              {need.visibility === 'private' && 'Solo tu organización'}
              {need.visibility === 'ecosystem' && 'Ecosistema'}
              {need.visibility === 'public' && 'Público'}
            </span>
          </div>
        </div>

        <div className={styles.grid}>
          <div className={styles.content}>
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>Descripción</h2>
              {need.description ? (
                <p className={styles.text}>{need.description}</p>
              ) : (
                <p className={styles.empty}>Sin descripción aún</p>
              )}
            </section>

            {need.originalText && (
              <section className={styles.section}>
                <h2 className={styles.sectionTitle}>Texto original</h2>
                <p className={styles.text}>{need.originalText}</p>
              </section>
            )}
          </div>

          <aside className={styles.sidebar}>
            <section className={styles.section}>
              <h3 className={styles.sectionTitle}>Información</h3>
              <dl className={styles.details}>
                <dt>Creado</dt>
                <dd>{new Date(need.createdAt).toLocaleDateString('es-ES')}</dd>
                <dt>Actualizado</dt>
                <dd>{new Date(need.updatedAt).toLocaleDateString('es-ES')}</dd>
                {need.territory && (
                  <>
                    <dt>Territorio</dt>
                    <dd>{need.territory}</dd>
                  </>
                )}
              </dl>
            </section>

            {events.length > 0 && (
              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>Historial</h3>
                <ul className={styles.timeline}>
                  {events.map((event, idx) => (
                    <li key={idx} className={styles.timelineItem}>
                      <span className={styles.timelineEvent}>
                        {event.eventType}
                      </span>
                      <span className={styles.timelineDate}>
                        {new Date(event.occurredAt).toLocaleDateString('es-ES')}
                      </span>
                      {event.performedByAi && (
                        <span className={styles.aiMarker}>IA</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
      </div>
    </Shell>
  );
}
