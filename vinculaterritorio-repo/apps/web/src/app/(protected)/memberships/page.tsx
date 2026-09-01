/**
 * Mantenedor de membresías — R-2. Org = contexto activo (ADR-026).
 */

'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Button, Input, Select } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { canManageMemberships, getRoleLabel } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import {
  changeMembershipRole,
  createMembership,
  listMemberships,
  reactivateMembership,
  revokeMembership,
  searchPersons,
  type AdminMembership,
  type PersonOption,
} from '@/services/memberships';
import { membershipStatusLabel } from '@/services/labels';
import styles from '../needs/page.module.css';
import listStyles from '@/components/NeedsList.module.css';
import formStyles from '../needs/[id]/page.module.css';

const ROLE_OPTIONS = [
  { value: 'gestor_institucional', label: getRoleLabel('gestor_institucional') },
  { value: 'gestor_regional', label: getRoleLabel('gestor_regional') },
  { value: 'representante_empresarial', label: getRoleLabel('representante_empresarial') },
];

export default function MembershipsPage() {
  const { session, loading: sessionLoading } = useSession();
  const org = workingOrganization(session);
  const role = org?.role;
  const orgName = org?.organizationName ?? 'tu organización';
  const allowed = canManageMemberships(role, session?.platformAdmin);

  const [rows, setRows] = useState<AdminMembership[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PersonOption[]>([]);
  const [picked, setPicked] = useState<PersonOption | null>(null);
  const [newRole, setNewRole] = useState('representante_empresarial');
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    setRows(await listMemberships());
  }, []);

  useEffect(() => {
    if (!allowed) {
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
          err instanceof Error
            ? err.message
            : 'No se pudieron cargar las membresías.',
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [allowed, reload]);

  async function onSearch(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      setHits(await searchPersons(q.trim()));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo buscar personas.',
      );
      setHits([]);
    }
  }

  async function onGrant(e: FormEvent) {
    e.preventDefault();
    if (!picked) {
      setError('Busca y elige a la persona antes de otorgar la membresía.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await createMembership(picked.vtIdentityId, newRole);
      await reload();
      setNotice(
        `Membresía otorgada en ${orgName}. La persona debe elegir ese contexto; no se publican datos.`,
      );
      setPicked(null);
      setHits([]);
      setQ('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo otorgar la membresía.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function onRevoke(id: string) {
    setError(null);
    setNotice(null);
    try {
      await revokeMembership(id);
      await reload();
      setNotice('Membresía revocada. La persona pierde este contexto.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo revocar.');
    }
  }

  async function onChangeRole(id: string, nextRole: string) {
    setError(null);
    setNotice(null);
    try {
      await changeMembershipRole(id, nextRole);
      await reload();
      setNotice('Rol actualizado. El catálogo sigue siendo de tres roles; no se inventan GORE ni CORFO.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el rol.');
    }
  }

  async function onReactivate(id: string) {
    setError(null);
    setNotice(null);
    try {
      await reactivateMembership(id);
      await reload();
      setNotice('Membresía reactivada. La persona puede volver a elegir este contexto.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo reactivar.');
    }
  }

  if (sessionLoading) {
    return <div className={styles.loading}>Cargando…</div>;
  }

  if (!org) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Membresías</h1>
        <p className={styles.subtitle}>
          Elige un contexto para administrar las membresías de esa organización.
        </p>
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Membresías</h1>
        <p className={styles.subtitle}>
          Tu rol no permite administrar membresías. Pídeselo a un gestor de{' '}
          {orgName}.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={formStyles.breadcrumb}>{`${orgName} · Membresías`}</p>
        <h1 className={styles.title}>Membresías</h1>
        <p className={formStyles.caption}>
          Solo de {orgName}. No puedes otorgarte ni revocarte a ti mismo. GORE,
          CORFO y SERCOTEC no se dan de alta aquí (P-26).
        </p>
      </div>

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

      <form className={formStyles.form} onSubmit={onSearch}>
        <Input
          id="person-q"
          label="Buscar persona (mínimo 2 caracteres del nombre)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>

      {hits.length > 0 && (
        <ul className={listStyles.list}>
          {hits.map((p) => (
            <li key={p.vtIdentityId}>
              <Button
                type="button"
                variant={picked?.vtIdentityId === p.vtIdentityId ? 'primary' : 'tertiary'}
                onClick={() => setPicked(p)}
              >
                {p.fullName}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <form className={formStyles.form} onSubmit={onGrant}>
        <Select
          id="grant-role"
          label="Rol a otorgar"
          value={newRole}
          options={ROLE_OPTIONS}
          onChange={(e) => setNewRole(e.target.value)}
        />
        <Button type="submit" loading={saving} disabled={!picked}>
          {picked
            ? `Otorgar a ${picked.fullName}`
            : 'Elige una persona de la búsqueda'}
        </Button>
      </form>

      {loading ? (
        <div className={listStyles.loading}>Cargando membresías…</div>
      ) : (
        <div className={listStyles.list}>
          <table className={listStyles.table}>
            <thead>
              <tr>
                <th scope="col">Persona</th>
                <th scope="col">Rol</th>
                <th scope="col">Estado</th>
                <th scope="col">Acción</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.membershipId}>
                  <td data-label="Persona">{m.fullName}</td>
                  <td data-label="Rol">
                    <Select
                      id={`role-${m.membershipId}`}
                      label="Rol"
                      size="compact"
                      value={m.role}
                      options={ROLE_OPTIONS}
                      onChange={(e) => onChangeRole(m.membershipId, e.target.value)}
                    />
                  </td>
                  <td data-label="Estado">{membershipStatusLabel(m.status)}</td>
                  <td data-label="Acción">
                    {m.status === 'revoked' ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="compact"
                        onClick={() => onReactivate(m.membershipId)}
                      >
                        Reactivar
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        size="compact"
                        onClick={() => onRevoke(m.membershipId)}
                      >
                        Revocar
                      </Button>
                    )}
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
