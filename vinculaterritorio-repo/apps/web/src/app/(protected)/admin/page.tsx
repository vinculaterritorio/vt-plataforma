/**
 * Administración de plataforma (C-16). No es un rol de membresía.
 */

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Input, Select } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import {
  createOrganization,
  listOrganizations,
  type PlatformOrganization,
} from '@/services/platform';
import styles from '../needs/page.module.css';
import listStyles from '@/components/NeedsList.module.css';
import formStyles from '../needs/[id]/page.module.css';

export default function PlatformAdminPage() {
  const { session, loading, actAsOrganization } = useSession();
  const [orgs, setOrgs] = useState<PlatformOrganization[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'universidad' | 'empresa' | 'estado' | 'operador'>('empresa');
  const [abbreviation, setAbbreviation] = useState('');
  const [region, setRegion] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const reloadOrgs = () =>
    listOrganizations().then((listed) => {
      setOrgs(listed.organizations);
      setError(null);
      return listed;
    });

  useEffect(() => {
    if (!session?.platformAdmin) return;
    reloadOrgs().catch((err) => {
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
          en una organización no inventa membresía. El alta de tenant no siembra
          GORE, CORFO ni SERCOTEC. Guardar no publica.
        </p>
      </div>

      <p className={styles.subtitle}>
        <Link href="/admin/users">Ir al mantenedor de personas</Link>
      </p>

      {error && (
        <div className={listStyles.error} role="alert">
          {error}
        </div>
      )}
      {notice && (
        <p className={formStyles.notice} role="status">
          {notice}
        </p>
      )}

      <form
        className={formStyles.form}
        onSubmit={async (e) => {
          e.preventDefault();
          setCreating(true);
          setError(null);
          setNotice(null);
          try {
            await createOrganization({
              name,
              kind,
              abbreviation: abbreviation.trim().toUpperCase(),
              region,
              description: description.trim() || undefined,
            });
            const listed = await reloadOrgs();
            setName('');
            setAbbreviation('');
            setRegion('');
            setDescription('');
            setNotice(
              `${listed.organizations.find((o) => o.name === name)?.name ?? 'La organización'} quedó dada de alta. Actúa en ella y asigna membresías. No se publica nada.`,
            );
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : 'No se pudo dar de alta la organización.',
            );
          } finally {
            setCreating(false);
          }
        }}
      >
        <Input
          id="org-name"
          label="Nombre legal"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={255}
          required
        />
        <Select
          id="org-kind"
          label="Tipo"
          value={kind}
          onChange={(e) =>
            setKind(e.target.value as 'universidad' | 'empresa' | 'estado' | 'operador')
          }
          options={[
            { value: 'universidad', label: 'Universidad' },
            { value: 'empresa', label: 'Empresa' },
            { value: 'estado', label: 'Estado' },
            { value: 'operador', label: 'Operador' },
          ]}
        />
        <Input
          id="org-abbreviation"
          label="Abreviatura"
          value={abbreviation}
          onChange={(e) => setAbbreviation(e.target.value.toUpperCase())}
          maxLength={4}
          required
        />
        <Input
          id="org-region"
          label="Región de operación"
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          required
        />
        <Input
          id="org-description"
          label="Descripción (opcional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={1000}
        />
        <div className={formStyles.actions}>
          <Button type="submit" loading={creating}>
            Dar de alta organización
          </Button>
        </div>
      </form>

      {orgs.length === 0 ? (
        <p className={styles.subtitle}>
          No hay organizaciones. Da de alta la primera para poder actuar en un
          tenant.
        </p>
      ) : null}

      <div className={listStyles.list}>
        <table className={listStyles.table}>
          <thead>
            <tr>
              <th scope="col">Organización</th>
              <th scope="col">Tipo</th>
              <th scope="col">Abreviatura</th>
              <th scope="col">Región</th>
              <th scope="col">Acción</th>
            </tr>
          </thead>
          <tbody>
            {orgs.map((o) => (
              <tr key={o.id}>
                <td data-label="Organización">{o.name}</td>
                <td data-label="Tipo">{o.kind}</td>
                <td data-label="Abreviatura">{o.abbreviation || '—'}</td>
                <td data-label="Región">{o.region || '—'}</td>
                <td data-label="Acción">
                  <Button
                    type="button"
                    variant="secondary"
                    size="compact"
                    loading={busy === o.id}
                    onClick={async () => {
                      setBusy(o.id);
                      setError(null);
                      try {
                        await actAsOrganization(o.id);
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
