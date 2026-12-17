/**
 * Políticas M07 (#477) — interruptores de canal para quien administra la plataforma.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSession } from '@/contexts/SessionContext';
import { Button, Checkbox } from '@vt/ui';
import { Cargando } from '@/components/Cargando';
import { PageHeader } from '@/components/PageHeader';
import { apiClient } from '@/services/api';
import styles from '../../needs/page.module.css';
import formStyles from '../../needs/[id]/page.module.css';
import lista from '@/components/NeedsList.module.css';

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
    label: 'La universidad postula en nombre del estudiante',
    help: 'El gestor institucional registra postulaciones con inscripción y consentimiento.',
  },
  {
    key: 'allowCompanyRegister',
    label: 'La empresa registra al estudiante que ya tomó',
    help: 'La empresa da de alta a quien ya empezó, para la asignación y el informe.',
  },
  {
    key: 'allowStudentApply',
    label: 'El estudiante postula por su cuenta',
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
    help: 'Los cupos regulares dirigidos requieren un convenio entre la universidad y la empresa.',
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
        <PageHeader
          titulo="Políticas de prácticas"
          bajada="Esta pantalla es de quien administra la plataforma. Si necesitas ese acceso, pídeselo a quien la administra."
        />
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

  const orgNombre = session.activeContext?.organizationName;

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={orgNombre}
        titulo="Políticas de prácticas"
        bajada={
          <>
            Quién puede postular o registrar una práctica, y si el mercado exige
            convenio. Cada cambio vale de inmediato en las altas y postulaciones.{' '}
            <Link href="/admin">Volver a plataforma</Link>
          </>
        }
      />

      {error && (
        <p role="alert" className={styles.subtitle}>
          {error}
        </p>
      )}

      {!politicas ? (
        <Cargando />
      ) : (
        <ul className={lista.listaPlana} aria-label="Políticas de prácticas">
          {FLAGS.map((f) => (
            <li key={f.key} className={lista.filaPolitica}>
              <Checkbox
                id={`pol-${f.key}`}
                label={f.label}
                checked={Boolean(politicas[f.key])}
                disabled={guardando}
                onChange={(e) => void toggle(f.key, e.target.checked)}
              />
              <p className={formStyles.caption}>{f.help}</p>
            </li>
          ))}
          {politicas.updatedAt && (
            <li className={lista.filaPolitica}>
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
