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

/** Clases de `platform-admin.css` (layout). No es CSS module: HMR no deja `styles` huérfano. */
const styles = {
  page: 'vt-admin-page',
  loading: 'vt-admin-loading',
  header: 'vt-admin-header',
  breadcrumb: 'vt-admin-breadcrumb',
  title: 'vt-admin-title',
  caption: 'vt-admin-caption',
  links: 'vt-admin-links',
  error: 'vt-admin-error',
  notice: 'vt-admin-notice',
  split: 'vt-admin-split',
  panel: 'vt-admin-panel',
  panelTitle: 'vt-admin-panel-title',
  form: 'vt-admin-form',
  actions: 'vt-admin-actions',
  empty: 'vt-admin-empty',
  tableWrap: 'vt-admin-table-wrap',
  table: 'vt-admin-table',
} as const;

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
        <p className={styles.caption}>
          Esta pantalla es de quien administra la plataforma. Si el puesto está
          libre, reclámalo en Elegir contexto.
        </p>
        <p className={styles.links}>
          <Link href="/contexto">Ir a elegir contexto</Link>
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>Plataforma</p>
        <h1 className={styles.title}>Organizaciones</h1>
        <p className={styles.caption}>
          Capacidad de operación del SaaS, no un cuarto rol territorial. Actuar
          no inventa membresía. El alta no siembra GORE, CORFO ni SERCOTEC.
          Guardar no publica.
        </p>
      </div>

      <p className={styles.links}>
        <Link href="/admin/users">Personas</Link>
        {session.actingOrganization ? (
          <Link href="/admin/memberships">
            Membresías de {session.actingOrganization.organizationName}
          </Link>
        ) : null}
      </p>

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

      <div className={styles.split}>
        <section className={styles.panel} aria-labelledby="alta-org">
          <h2 id="alta-org" className={styles.panelTitle}>
            Dar de alta
          </h2>
          <form
            className={styles.form}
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
                  `${listed.organizations.find((o) => o.name === name)?.name ?? 'La organización'} quedó dada de alta. Actúa en ella, asígnate una membresía y luego elige contexto. Actuar no inventa un rol. No se publica nada.`,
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
            <div className={styles.actions}>
              <Button type="submit" loading={creating}>
                Dar de alta organización
              </Button>
            </div>
          </form>
        </section>

        <section aria-labelledby="lista-org">
          <h2 id="lista-org" className={styles.panelTitle}>
            Tenants
          </h2>
          {orgs.length === 0 ? (
            <p className={styles.empty}>
              No hay organizaciones. Da de alta la primera para poder actuar en un
              tenant.
            </p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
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
                          loading={busy === o.id}
                          onClick={async () => {
                            setBusy(o.id);
                            setError(null);
                            try {
                              await actAsOrganization(o.id);
                              window.location.assign("/admin/memberships");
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
          )}
        </section>
      </div>
    </div>
  );
}
