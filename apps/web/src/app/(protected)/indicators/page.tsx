/**
 * Indicadores del contexto — C-17. Snapshot operacional, no M10.
 */

'use client';

import { useEffect, useState } from 'react';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import {
  getIndicatorSnapshot,
  indicatorTitle,
  type IndicatorSnapshot,
} from '@/services/indicators';
import styles from '../needs/page.module.css';
import listStyles from '@/components/NeedsList.module.css';
import formStyles from '../needs/[id]/page.module.css';

function formatValue(row: IndicatorSnapshot['indicators'][number]): string {
  if (row.id === 'M-05' && row.denominador != null) {
    return `${row.numerador} de ${row.denominador}`;
  }
  if (row.id === 'M-06') {
    return row.nCelda === 0 ? 'Sin pares en el mes' : `${row.numerador} días`;
  }
  return String(row.numerador);
}

export default function IndicatorsPage() {
  const { session, loading: sessionLoading } = useSession();
  const org = workingOrganization(session);
  const [data, setData] = useState<IndicatorSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!org) {
      setLoading(false);
      return;
    }
    (async () => {
      try {
        setLoading(true);
        setData(await getIndicatorSnapshot());
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudieron cargar los indicadores.',
        );
        setData(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [org?.organizationId]);

  if (sessionLoading) {
    return <div className={styles.loading}>Cargando…</div>;
  }

  if (!org) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Cifras de operación</h1>
        <p className={styles.subtitle}>
          Elige un contexto. Los números son de esa organización, no del
          ecosistema.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{`${org.organizationName} · Cifras de operación`}</p>
        <h1 className={styles.title}>Cifras de operación</h1>
        <p className={formStyles.caption}>
          {data?.aviso ??
            'Lectura de operación. No es warehouse ni resultado atribuible.'}
        </p>
      </div>

      {error && (
        <div className={listStyles.error} role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className={listStyles.loading}>Cargando indicadores…</div>
      ) : (
        <div className={listStyles.list}>
          <table className={listStyles.table}>
            <thead>
              <tr>
                <th scope="col">Indicador</th>
                <th scope="col">Valor</th>
                <th scope="col">n de celda</th>
                <th scope="col">Qué se contó</th>
              </tr>
            </thead>
            <tbody>
              {(data?.indicators ?? []).map((row) => (
                <tr key={row.id} style={row.propuesta ? { opacity: 0.6 } : {}}>
                  <td data-label="Indicador">
                    <strong>{row.id}</strong> · {indicatorTitle(row.id)}
                    {row.propuesta && (
                      <div style={{ fontSize: '0.85em', color: '#666', marginTop: '0.25rem' }}>
                        ⚠️ PROPUESTA (aprobación P-03 pendiente)
                      </div>
                    )}
                  </td>
                  <td data-label="Valor">
                    {row.propuesta ? 'N/D (propuesta)' : formatValue(row)}
                  </td>
                  <td data-label="n de celda">
                    {row.propuesta ? '—' : row.nCelda}
                  </td>
                  <td data-label="Qué se contó">
                    {row.propuesta ? row.predicado + ' (no implementado)' : row.predicado}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
