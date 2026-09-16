/**
 * MembershipsTable — R-2 Tabla de administración de membresías
 * Columnas: Nombre, Email, Rol, Estado, Joined, Acciones
 * RLS filtrado en servidor; UI solo muestra a gestor_*
 */

'use client';

import { useState } from 'react';
import { Badge, Button } from '@vt/ui';
import type { AdminMembership } from '@/services/memberships';
import styles from './MembershipsTable.module.css';

/*
 * Aquí NO hay `onRefresh`. Llegaba de origin/main declarada en la interfaz y
 * pasada desde la página (`onRefresh={loadMemberships}`), pero este componente
 * no la llamaba ni una vez: un cable conectado por un solo extremo.
 *
 * No se rescata porque no falta: `handleConfirmRevoke` de la página ya hace
 * `await loadMemberships()` después de revocar. Llamarla también aquí pediría la
 * lista dos veces por la misma acción.
 */
interface MembershipsTableProps {
  memberships: AdminMembership[];
  loading?: boolean;
  onRevoke: (id: string, name: string) => void;
  onReactivate: (id: string, name: string) => void;
}

const statusBadgeTone = (status: string): 'success' | 'warning' | 'danger' => {
  switch (status) {
    case 'active':
      return 'success';
    case 'suspended':
      return 'warning';
    case 'revoked':
      return 'danger';
    default:
      return 'success';
  }
};

const statusLabel = (status: string): string => {
  switch (status) {
    case 'active':
      return 'Activa';
    case 'suspended':
      return 'Suspendida';
    case 'revoked':
      return 'Revocada';
    default:
      return status;
  }
};

const formatDate = (isoString: string): string => {
  try {
    const date = new Date(isoString);
    return date.toLocaleDateString('es-CL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return isoString;
  }
};

const roleLabel = (role: string): string => {
  switch (role) {
    case 'gestor_institucional':
      return 'Gestor Institucional';
    case 'gestor_regional':
      return 'Gestor Regional';
    case 'representante_empresarial':
      return 'Representante Empresarial';
    default:
      return role;
  }
};

export function MembershipsTable({
  memberships,
  loading = false,
  onRevoke,
  onReactivate,
}: MembershipsTableProps) {
  const [revoking, setRevoking] = useState<string | null>(null);
  const [reactivating, setReactivating] = useState<string | null>(null);

  if (loading) {
    return <div className={styles.loading}>Cargando membresías…</div>;
  }

  if (memberships.length === 0) {
    return (
      <div className={styles.empty}>
        <p>No hay membresías en esta organización</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Nombre</th>
            <th scope="col">Rol</th>
            <th scope="col">Estado</th>
            <th scope="col">Joined</th>
            <th scope="col">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {memberships.map((m) => (
            <tr key={m.membershipId} className={m.status === 'revoked' ? styles.revoked : ''}>
              <td data-label="Nombre" className={styles.name}>
                {m.fullName}
              </td>
              <td data-label="Rol" className={styles.role}>
                {roleLabel(m.role)}
              </td>
              <td data-label="Estado" className={styles.status}>
                <Badge tone={statusBadgeTone(m.status)}>
                  {statusLabel(m.status)}
                </Badge>
              </td>
              <td data-label="Joined" className={styles.date}>
                {formatDate(m.validFrom)}
              </td>
              <td data-label="Acciones" className={styles.actions}>
                {/*
                  * Las dos acciones eran el MISMO `.actionBtn`, y esa copia
                  * local tenía un defecto que el sistema no tiene: al pasar el
                  * ratón se ponía roja de peligro en los dos casos. Revocar lo
                  * es; reactivar a alguien no destruye nada. Aquí cada una toma
                  * su variante y el color vuelve a significar algo.
                  */}
                {m.status === 'active' && (
                  <Button
                    variant="danger"
                    size="compact"
                    onClick={() => {
                      setRevoking(m.membershipId);
                      onRevoke(m.membershipId, m.fullName);
                      setRevoking(null);
                    }}
                    loading={revoking === m.membershipId}
                    aria-label={`Revocar membresía de ${m.fullName}`}
                  >
                    {revoking === m.membershipId ? 'Revocando…' : 'Revocar'}
                  </Button>
                )}
                {m.status === 'revoked' && (
                  <Button
                    variant="secondary"
                    size="compact"
                    onClick={() => {
                      setReactivating(m.membershipId);
                      onReactivate(m.membershipId, m.fullName);
                      setReactivating(null);
                    }}
                    loading={reactivating === m.membershipId}
                    aria-label={`Reactivar membresía de ${m.fullName}`}
                  >
                    {reactivating === m.membershipId ? 'Reactivando…' : 'Reactivar'}
                  </Button>
                )}
                {m.status === 'suspended' && (
                  <span className={styles.noAction}>—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
