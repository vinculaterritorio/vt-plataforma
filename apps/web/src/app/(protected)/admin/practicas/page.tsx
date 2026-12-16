/**
 * Políticas M07 (#477) — interruptores de canal para quien administra la plataforma.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSession } from '@/contexts/SessionContext';
import { Button } from '@vt/ui';
import { Cargando } from '@/components/Cargando';
import { apiClient } from '@/services/api';
import styles from '../../needs/page.module.css';
import formStyles from '../../needs/[id]/page.module.css';

type Politicas = {
  allowUniversityApply: boolean;
  allowCompanyRegister: boolean;
  allowStudentApply: boolean;
  openMarketWithoutFramework: boolean;
  requireFrameworkForDirectedSlots: boolean;
  updatedAt: string | null;
};

const FLAGS: { key: keyof Omit<Politicas, 'updatedAt'>; label: string; help: string }[] = [
  {
    key: 'allowUniversityApply',
    label: 'Universidad postula (canal B)',
    help: 'El gestor institucional registra postulaciones con inscripción y consentimiento.',
  },
  {
    key: 'allowCompanyRegister',
    label: 'Empresa registra alumno (canal C)',
    help: 'La empresa da de alta a quien ya tomó, para assignment e informe.',
  },
  {
    key: 'allowStudentApply',
    label: 'Estudiante solicita (canal A)',
    help: 'Postulación directa del alumno. Por defecto apagado.',
  },
  {
    key: 'openMarketWithoutFramework',
    label: 'Mercado abierto sin convenio',
    help: 'Empresas registradas sin marco de prácticas siguen visibles.',
  },
  {
    key: 'requireFrameworkForDirectedSlots',
    label: 'Cupos dirigidos exigen marco',
    help: 'Los cupos regulares dirigidos requieren convenio univ↔empresa.',
  },
];

export default function AdminPracticasPage() {
  const { session, loading } = useSession();
  const [politicas, setPoliticas] = useState<Politicas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    setError(null);
    try {
      const p = await apiClient.get<Politicas>('/admin/practicas/politicas');
      setPoliticas(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las políticas.');
    }
  }, []);

  useEffect(() => {
    if (session?.platformAdmin) void cargar();
  }, [session?.platformAdmin, cargar]);

  if (loading && !session) return <Cargando />;

  if (!session?.platformAdmin) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Prácticas</h1>
        <p className={styles.subtitle}>
          Esta pantalla es de quien administra la plataforma. Si necesitas ese acceso,
          pídeselo a quien la administra.
        </p>
      </div>
    );
  }

  const toggle = async (key: keyof Omit<Politicas, 'updatedAt'>, value: boolean) => {
    if (!politicas) return;
    setGuardando(true);
    setError(null);
    try {
      const next = await apiClient.patch<Politicas>('/admin/practicas/politicas', { [key]: value });
      setPoliticas(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Políticas de prácticas</h1>
        <p className={formStyles.caption}>
          Interruptores M07 (canales A/B/C y mercado). El API los lee en cada postulación
          o alta. <Link href="/admin">Volver a plataforma</Link>
        </p>
      </div>

      {error && (
        <p role="alert" className={styles.subtitle}>
          {error}
        </p>
      )}

      {!politicas ? (
        <Cargando />
      ) : (
        <ul className={formStyles.form} aria-label="Políticas M07">
          {FLAGS.map((f) => (
            <li key={f.key} style={{ listStyle: 'none', marginBottom: '1.25rem' }}>
              <label style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                <input
                  type="checkbox"
                  checked={Boolean(politicas[f.key])}
                  disabled={guardando}
                  onChange={(e) => void toggle(f.key, e.target.checked)}
                />
                <span>
                  <strong>{f.label}</strong>
                  <br />
                  <span className={formStyles.caption}>{f.help}</span>
                </span>
              </label>
            </li>
          ))}
          {politicas.updatedAt && (
            <li style={{ listStyle: 'none' }}>
              <p className={formStyles.caption}>
                Último cambio: {new Date(politicas.updatedAt).toLocaleString('es-CL')}
              </p>
            </li>
          )}
        </ul>
      )}

      <p className={styles.subtitle}>
        <Button type="button" variant="tertiary" onClick={() => void cargar()} disabled={guardando}>
          Recargar
        </Button>
      </p>
    </div>
  );
}
