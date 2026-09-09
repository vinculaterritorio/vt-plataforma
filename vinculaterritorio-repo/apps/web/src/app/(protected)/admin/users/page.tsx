/**
 * Mantenedor de personas — habilitar / deshabilitar una cuenta (C-16).
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import {
  deactivatePerson,
  listPersonDirectory,
  reactivatePerson,
  type PlatformPerson,
} from '@/services/platform';
import styles from '../page.module.css';

export default function PlatformUsersPage() {
  const { session, loading: sessionLoading } = useSession();
  const [rows, setRows] = useState<PlatformPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setRows(await listPersonDirectory());
  }, []);

  useEffect(() => {
    if (!session?.platformAdmin) {
      setLoading(false);
      return;
    }
    (async () => {
      try {
        setLoading(true);
        await reload();
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudieron cargar las personas.',
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [session?.platformAdmin, reload]);

  async function onToggle(p: PlatformPerson) {
    setError(null);
    setNotice(null);
    try {
      if (p.deactivated) {
        await reactivatePerson(p.personId);
        setNotice(`${p.fullName} vuelve a poder ingresar.`);
      } else {
        await deactivatePerson(p.personId);
        setNotice(
          `${p.fullName} queda deshabilitada: no podrá ingresar hasta que la habilites de nuevo.`,
        );
      }
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    }
  }

  if (sessionLoading) {
    return <div className={styles.loading}>Cargando…</div>;
  }

  if (!session?.platformAdmin) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Personas</h1>
        <p className={styles.subtitle}>
          Solo quien administra la plataforma habilita o deshabilita una cuenta.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>Plataforma</p>
        <h1 className={styles.title}>Personas</h1>
        <p className={styles.caption}>
          Una persona deshabilitada no inicia sesión. No puedes deshabilitarte a
          ti mismo. El nombre es visible solo aquí. Guardar no publica.
        </p>
      </div>

      {error ? (
        <div className={styles.error} role="alert">
          {error}
        </div>
      ) : null}
      {notice ? (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      ) : null}

      {loading ? (
        <div className={styles.loading}>Cargando personas…</div>
      ) : rows.length === 0 ? (
        <p className={styles.empty}>No hay personas en el directorio.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Persona</th>
                <th scope="col">Estado</th>
                <th scope="col">Acción</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.personId}>
                  <td data-label="Persona">{p.fullName}</td>
                  <td data-label="Estado">
                    {p.deactivated ? 'Deshabilitada' : 'Habilitada'}
                  </td>
                  <td data-label="Acción">
                    <Button
                      type="button"
                      variant="secondary"
                      size="compact"
                      onClick={() => onToggle(p)}
                    >
                      {p.deactivated ? 'Habilitar' : 'Deshabilitar'}
                    </Button>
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
