/**
 * Admin Memberships Page — R-2
 * Administración de membresías de la organización del contexto activo
 * Solo accesible para gestor_institucional | gestor_regional
 */

'use client';

import { useEffect, useState } from 'react';
import { Button, Alert } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import {
  listMemberships,
  revokeMembership,
  reactivateMembership,
  type AdminMembership,
} from '@/services/memberships';
import { MembershipsTable } from '@/components/memberships/MembershipsTable';
import { AddMembershipModal } from '@/components/memberships/AddMembershipModal';
import { RevokeConfirmModal } from '@/components/memberships/RevokeConfirmModal';
import styles from '../page.module.css';
import pageStyles from './page.module.css';
import { OtroContextoLoPermite } from '@/components/OtroContextoLoPermite';
import { getRoleLabel } from '@/services/roles';

/** Los del catálogo que pueden administrar membresías (`data/roles.md`). */
const ROLES_QUE_ADMINISTRAN = ['gestor_institucional', 'gestor_regional'] as const;

/** Una sola definición: el efecto de carga y la compuerta de la pantalla tienen
 * que decidir igual, o se pide lo que no se puede enseñar. */
function puedeAdministrar(role: string | undefined | null): boolean {
  return (ROLES_QUE_ADMINISTRAN as readonly string[]).includes(role ?? '');
}

export default function AdminMembershipsPage() {
  const { session, loading } = useSession();
  const [memberships, setMemberships] = useState<AdminMembership[]>([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal states
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [revokeModalOpen, setRevokeModalOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [revoking, setRevoking] = useState(false);

  const org = workingOrganization(session);

  // Cargar membresías
  const loadMemberships = async () => {
    setTableLoading(true);
    setError(null);
    try {
      const data = await listMemberships();
      setMemberships(data);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Error cargando membresías';
      setError(msg);
      setMemberships([]);
    } finally {
      setTableLoading(false);
    }
  };

  /*
   * Cargar al montar, PERO SOLO SI SE PUEDE.
   *
   * Aquí faltaba la condición del rol y se veía: la pantalla pintaba «Acceso
   * denegado» y a la vez pedía `/admin/memberships`, que respondía 403 y dejaba
   * un error rojo en la consola del navegador en cada visita. Ninguna persona lo
   * notaba y por eso llevaba ahí: era una petición que nunca podía servir para
   * nada, y un 403 de rutina en el log del servidor enseña a no mirar los 403.
   */
  useEffect(() => {
    if (session && org && puedeAdministrar(org.role)) {
      loadMemberships();
    }
  }, [session, org]);

  // Manejar revocación
  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;

    setRevoking(true);
    setError(null);

    try {
      await revokeMembership(revokeTarget.id);
      setSuccessMsg(`Membresía de ${revokeTarget.name} revocada correctamente`);
      setRevokeModalOpen(false);
      setRevokeTarget(null);
      await loadMemberships();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Error revocando membresía';
      setError(msg);
    } finally {
      setRevoking(false);
    }
  };

  // Manejar reactivación
  const handleReactivate = async (id: string, name: string) => {
    setError(null);
    setTableLoading(true);

    try {
      await reactivateMembership(id);
      setSuccessMsg(`Membresía de ${name} reactivada correctamente`);
      await loadMemberships();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Error reactivando membresía';
      setError(msg);
    } finally {
      setTableLoading(false);
    }
  };

  if (loading) {
    return <div className={styles.loading}>Cargando…</div>;
  }

  if (!session) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Sesión requerida</h1>
        <p className={styles.subtitle}>No se pudo iniciar sesión.</p>
      </div>
    );
  }

  if (!org) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Administración de membresías</h1>
        <p className={styles.subtitle}>
          Elige un contexto con el botón «Elegir contexto» de la barra superior
          para administrar membresías.
        </p>
      </div>
    );
  }

  // Verificar permisos
  const canManageMemberships = puedeAdministrar(org.role);

  if (!canManageMemberships) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Acceso denegado</h1>
        {/*
         * Los roles se nombran en castellano con `getRoleLabel`, que es el único
         * mapa permitido (T-02). Aquí se pintaban los identificadores de la base
         * —`gestor_institucional`, con guion bajo— a una persona.
         */}
        <p className={styles.subtitle}>
          Administrar membresías es de{' '}
          {ROLES_QUE_ADMINISTRAN.map(getRoleLabel).join(' o ')}, y tu rol en{' '}
          {org.organizationName} es {getRoleLabel(org.role || '')}.
        </p>
        <OtroContextoLoPermite
          rolesQuePermiten={ROLES_QUE_ADMINISTRAN}
          accion="administrar membresías"
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{org.organizationName} · Membresías</p>
        <h1 className={styles.title}>Administración de membresías</h1>
        <p className={pageStyles.subtitle}>
          Asigna roles ({['gestor_institucional', 'gestor_regional', 'representante_empresarial']
            .map(getRoleLabel)
            .join(', ')}
          ) y revoca o reactiva membresías según sea necesario. Guardar no publica nada.
        </p>
      </div>

      {successMsg && (
        <Alert
          variant="success"
          title="Operación exitosa"
          dismissible
          onDismiss={() => setSuccessMsg(null)}
        >
          {successMsg}
        </Alert>
      )}

      {error && (
        <Alert
          variant="danger"
          title="Error"
          dismissible
          onDismiss={() => setError(null)}
        >
          {error}
        </Alert>
      )}

      <div className={pageStyles.actions}>
        <Button onClick={() => setAddModalOpen(true)}>
          Agregar membresía
        </Button>
      </div>

      <MembershipsTable
        memberships={memberships}
        loading={tableLoading}
        onRevoke={(id, name) => {
          setRevokeTarget({ id, name });
          setRevokeModalOpen(true);
        }}
        onReactivate={handleReactivate}
      />

      <AddMembershipModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onSuccess={() => {
          setSuccessMsg('Membresía creada correctamente');
          loadMemberships();
        }}
        onError={setError}
      />

      <RevokeConfirmModal
        open={revokeModalOpen}
        personName={revokeTarget?.name || ''}
        organizationName={org.organizationName}
        loading={revoking}
        onConfirm={handleConfirmRevoke}
        onCancel={() => {
          setRevokeModalOpen(false);
          setRevokeTarget(null);
        }}
      />
    </div>
  );
}
