/**
 * MembershipsTable — R-2 Tabla de administración de membresías
 * Columnas: Nombre, Rol, Estado, Desde, Acciones
 * RLS filtrado en servidor; UI solo muestra a gestor_*
 */

'use client';

import type { MouseEvent } from 'react';
import { Button } from '@vt/ui';
import type { AdminMembership } from '@/services/memberships';
import { getRoleLabel } from '@/services/roles';
import styles from './MembershipsTable.module.css';
import { Cargando } from '../Cargando';
import { Badge } from '../Badge';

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
  canManage?: boolean;
  /**
   * El botón que se pulsó va con la llamada: la página lo necesita para
   * devolverle el foco al cancelar la confirmación (#255). Sin él, cerrar el
   * modal dejaba el foco en `BODY`.
   */
  onRevoke?: (id: string, name: string, disparador: HTMLElement) => void;
  onReactivate?: (id: string, name: string, disparador: HTMLElement) => void;
  /**
   * La membresía con la que trabaja quien mira: la del contexto activo. El API
   * rechaza revocarla con 409 (`revokeMembership`, «te quedarías sin acceso»),
   * así que ofrecer el botón era prometer algo que el servidor niega (#255).
   */
  ownMembershipId?: string | null;
}

/** Mapeo al Badge local (mismo que Necesidades): converted/draft/archived. */
const statusBadgeStatus = (
  status: string,
): 'converted' | 'draft' | 'archived' | 'warning' => {
  switch (status) {
    case 'active':
      return 'converted';
    case 'suspended':
      return 'warning';
    case 'revoked':
      return 'archived';
    default:
      return 'draft';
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

export function MembershipsTable({
  memberships,
  loading = false,
  canManage = true,
  onRevoke,
  onReactivate,
  ownMembershipId = null,
}: MembershipsTableProps) {
  if (loading) {
    return <Cargando>Cargando membresías…</Cargando>;
  }

  if (memberships.length === 0) {
    return (
      <div className={styles.empty}>
        <p>No hay membresías en esta organización</p>
      </div>
    );
  }

  return (
    <div
      className={styles.container}
      tabIndex={0}
      role="region"
      aria-label="Membresías"
    >
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Nombre</th>
            <th scope="col">Rol</th>
            <th scope="col">Estado</th>
            <th scope="col">Desde</th>
            {canManage && <th scope="col">Acciones</th>}
          </tr>
        </thead>
        <tbody>
          {memberships.map((m) => (
            <tr key={m.membershipId} className={m.status === 'revoked' ? styles.revoked : ''}>
              <td data-label="Nombre" className={styles.name}>
                {m.fullName}
              </td>
              <td data-label="Rol" className={styles.role}>
                {getRoleLabel(m.role)}
              </td>
              <td data-label="Estado" className={styles.status}>
                <Badge status={statusBadgeStatus(m.status)}>
                  {statusLabel(m.status)}
                </Badge>
              </td>
              <td data-label="Desde" className={styles.date}>
                {formatDate(m.validFrom)}
              </td>
              {canManage && (
                <td data-label="Acciones" className={styles.actions}>
                  {/*
                    * Las dos acciones eran el MISMO `.actionBtn`, y esa copia
                    * local tenía un defecto que el sistema no tiene: al pasar el
                    * ratón se ponía roja de peligro en los dos casos. Revocar lo
                    * es; reactivar a alguien no destruye nada. Aquí cada una toma
                    * su variante y el color vuelve a significar algo.
                    */}
                  {m.status === 'active' && m.membershipId === ownMembershipId && (
                    <span className={styles.noAction}>Tu membresía en este contexto</span>
                  )}
                  {/*
                    * Aquí había un `revoking`/`reactivating` local que se ponía y
                    * se quitaba en el mismo clic, antes de que React pintara: el
                    * «Revocando…» no se veía nunca. La espera real la enseña el
                    * modal de confirmación.
                    */}
                  {m.status === 'active' && m.membershipId !== ownMembershipId && (
                    <Button
                      variant="danger"
                      size="compact"
                      onClick={(e: MouseEvent<HTMLButtonElement>) =>
                        onRevoke?.(m.membershipId, m.fullName, e.currentTarget)
                      }
                      aria-label={`Revocar membresía de ${m.fullName}`}
                    >
                      Revocar
                    </Button>
                  )}
                  {m.status === 'revoked' && (
                    <Button
                      variant="secondary"
                      size="compact"
                      onClick={(e: MouseEvent<HTMLButtonElement>) =>
                        onReactivate?.(m.membershipId, m.fullName, e.currentTarget)
                      }
                      aria-label={`Reactivar membresía de ${m.fullName}`}
                    >
                      Reactivar
                    </Button>
                  )}
                  {m.status === 'suspended' && (
                    <span className={styles.noAction}>—</span>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
