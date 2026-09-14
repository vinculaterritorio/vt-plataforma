/**
 * Admin Dashboard — Ciclo 2
 * Pantalla de administración de plataforma con métricas, organizaciones y membresías.
 * Acceso: PLATFORM_ADMIN solamente
 *
 * Estructura:
 * - Header con breadcrumb
 * - 4 métrica cards (Total Needs, Challenges, Users, Organizations)
 * - Tabla de organizaciones (nombre, tipo, miembros, necesidades)
 * - Tabla de membresías (org, usuario, rol, estado, acciones)
 * - Filtros: por rol, por organización, rango de fechas
 * - Responsive: 1440 / 1024 / 768 / 390
 */

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Badge, Select } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import {
  getMetrics,
  listOrganizationsAudit,
  listMembershipsAudit,
  type PlatformMetrics,
  type AdminOrganization,
  type AdminMembership,
} from '@/services/platform';
import styles from './page.module.css';

export default function AdminDashboardPage() {
  const { session, loading } = useSession();
  const [metrics, setMetrics] = useState<PlatformMetrics | null>(null);
  const [organizations, setOrganizations] = useState<AdminOrganization[]>([]);
  const [memberships, setMemberships] = useState<AdminMembership[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dataLoading, setDataLoading] = useState(true);

  // Filtros
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [orgFilter, setOrgFilter] = useState<string>('');

  useEffect(() => {
    if (!session?.platformAdmin) return;

    const loadData = async () => {
      setDataLoading(true);
      setError(null);
      try {
        const [metricsData, orgsData, membershipsData] = await Promise.all([
          getMetrics(),
          listOrganizationsAudit(),
          listMembershipsAudit(),
        ]);

        setMetrics(metricsData);
        setOrganizations(orgsData.data);
        setMemberships(membershipsData.data);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudieron cargar los datos del dashboard.'
        );
      } finally {
        setDataLoading(false);
      }
    };

    loadData();
  }, [session?.platformAdmin]);

  // Filtrar membresías
  const filteredMemberships = memberships.filter((m) => {
    if (roleFilter && m.role !== roleFilter) return false;
    if (orgFilter && m.organizationId !== orgFilter) return false;
    return true;
  });

  if (loading) {
    return (
      <div className={styles.page}>
        <div className={styles.skeleton}>Cargando…</div>
      </div>
    );
  }

  if (!session?.platformAdmin) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <Link href="/needs">Inicio</Link>
            <span>Admin</span>
          </nav>
          <h1>Admin Dashboard</h1>
        </div>
        <p>No tienes acceso a esta pantalla.</p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {/* Header */}
      <div className={styles.header}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <Link href="/needs">Inicio</Link>
          <span>Admin Dashboard</span>
        </nav>
        <h1>Admin Dashboard</h1>
        <p className={styles.subtitle}>Administración global de la plataforma</p>
      </div>

      {/* Error State */}
      {error && (
        <div className={styles.alert} role="alert">
          <strong>Error:</strong> {error}
        </div>
      )}

      {/* Metric Cards */}
      {!dataLoading && metrics && (
        <div className={styles.metricsGrid}>
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h3>Total Necesidades</h3>
            </div>
            <div className={styles.cardValue}>{metrics.totalNeeds}</div>
            <div className={styles.cardCaption}>necesidades registradas</div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h3>Total Desafíos</h3>
            </div>
            <div className={styles.cardValue}>{metrics.totalChallenges}</div>
            <div className={styles.cardCaption}>desafíos en plataforma</div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h3>Usuarios Activos</h3>
            </div>
            <div className={styles.cardValue}>{metrics.totalUsers}</div>
            <div className={styles.cardCaption}>usuarios con membresías</div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h3>Organizaciones</h3>
            </div>
            <div className={styles.cardValue}>{metrics.totalOrganizations}</div>
            <div className={styles.cardCaption}>tenants registrados</div>
          </div>
        </div>
      )}

      {/* Organizations Table */}
      <div className={styles.section}>
        <h2>Organizaciones</h2>
        {dataLoading ? (
          <div className={styles.skeleton}>Cargando organizaciones…</div>
        ) : (
          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Miembros</th>
                  <th scope="col">Necesidades</th>
                </tr>
              </thead>
              <tbody>
                {organizations.length === 0 ? (
                  <tr>
                    <td colSpan={4} className={styles.empty}>
                      No hay organizaciones registradas
                    </td>
                  </tr>
                ) : (
                  organizations.map((org) => (
                    <tr key={org.organizationId}>
                      <td data-label="Nombre">
                        {/* No existe page `/admin/organizations/[id]` en main (L-109).
                            La ficha viva es `/organizations/[id]` (financiamiento / sujeto). */}
                        <Link href={`/organizations/${org.organizationId}`}>
                          {org.organizationName}
                        </Link>
                      </td>
                      <td data-label="Tipo">{org.kind}</td>
                      <td data-label="Miembros" className={styles.number}>
                        {org.totalMembers || 0}
                      </td>
                      <td data-label="Necesidades" className={styles.number}>
                        {org.totalNeeds || 0}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Memberships Table with Filters */}
      <div className={styles.section}>
        <h2>Membresías</h2>

        {/*
          * Filtros con el Select de `@vt/ui`, no con dos `<select>` a mano.
          *
          * Eran los DOS ULTIMOS controles nativos del producto, y estaban justo
          * al lado de un `Button` del sistema: la misma barra mezclaba un boton
          * VT con dos desplegables del navegador. Su CSS local (`.select`)
          * escribia `border: 1px` y `outline: 2px/2px` en vez de
          * `--vt-border-hair`, `--vt-ring-width` y `--vt-ring-offset`; no tenia
          * estado deshabilitado ni de error; no respondia a la densidad —padding
          * fijo, sin `--vt-density-control`—; no llevaba chevron, asi que la
          * flecha la dibujaba el navegador y cambiaba de forma en cada sistema
          * operativo; y animaba con `transition: all`, que incluye la geometria.
          *
          * El Select del sistema trae los cinco estados, las dos densidades, el
          * chevron Lucide y su etiqueta propia. Los rotulos pierden los dos
          * puntos porque ahora son `label` del componente y no texto suelto.
          */}
        <div className={styles.filterBar}>
          <div className={styles.filterGroup}>
            <Select
              id="filter-role"
              label="Rol"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              options={[
                { value: '', label: 'Todos' },
                { value: 'gestor_institucional', label: 'Gestor institucional' },
                { value: 'gestor_regional', label: 'Gestor regional' },
                { value: 'representante_empresarial', label: 'Representante empresarial' },
              ]}
            />
          </div>

          <div className={styles.filterGroup}>
            <Select
              id="filter-org"
              label="Organización"
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
              options={[
                { value: '', label: 'Todas' },
                ...organizations.map((org) => ({
                  value: org.organizationId,
                  label: org.organizationName,
                })),
              ]}
            />
          </div>

          {(roleFilter || orgFilter) && (
            <Button
              variant="tertiary"
              size="compact"
              onClick={() => {
                setRoleFilter('');
                setOrgFilter('');
              }}
            >
              Limpiar filtros
            </Button>
          )}
        </div>

        {/* Memberships Table */}
        {dataLoading ? (
          <div className={styles.skeleton}>Cargando membresías…</div>
        ) : (
          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Usuario</th>
                  <th scope="col">Organización</th>
                  <th scope="col">Rol</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Desde</th>
                </tr>
              </thead>
              <tbody>
                {filteredMemberships.length === 0 ? (
                  <tr>
                    <td colSpan={5} className={styles.empty}>
                      {roleFilter || orgFilter
                        ? 'No hay membresías que coincidan con los filtros'
                        : 'No hay membresías registradas'}
                    </td>
                  </tr>
                ) : (
                  filteredMemberships.map((m) => (
                    <tr key={m.membershipId}>
                      <td data-label="Usuario">{m.fullName}</td>
                      <td data-label="Organización">{m.organizationName}</td>
                      <td data-label="Rol">{m.role}</td>
                      <td data-label="Estado">
                        <Badge tone={m.status === 'active' ? 'success' : 'danger'}>
                          {m.status === 'active' ? 'Activo' : 'Revocado'}
                        </Badge>
                      </td>
                      <td data-label="Desde" className={styles.date}>
                        {new Date(m.validFrom).toLocaleDateString('es-CL')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Summary */}
      <div className={styles.summary}>
        <p>
          Total de membresías mostradas: <strong>{filteredMemberships.length}</strong>
        </p>
      </div>
    </div>
  );
}
