/**
 * Admin Memberships Page — R-2
 * Administración de membresías de la organización del contexto activo
 * Solo accesible para gestor_institucional | gestor_regional
 */

'use client';

import { useEffect, useState } from 'react';
import { Button, Alert } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { canManageMemberships } from '@/services/roles';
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

  // Cargar al montar
  useEffect(() => {
    if (session && org) {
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

  const allowed = canManageMemberships(org.role || undefined, session?.platformAdmin);

  if (!allowed) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Acceso denegado</h1>
        <p className={styles.subtitle}>
          Solo quien administra la organización (gestor institucional o regional)
          o quien administra la plataforma en act-as puede asignar membresías.
          Actuar no inventa un rol. Guardar no publica.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{org.organizationName} · Membresías</p>
        <h1 className={styles.title}>Administración de membresías</h1>
        <p className={pageStyles.subtitle}>
          Asigna un rol del catálogo (gestor institucional, gestor regional o
          representante empresarial). Revocar o reactivar no publica nada. Si
          te asignaste un rol en act-as, después elige contexto: actuar no finge
          representante y no permite registrar necesidades.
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
        onRefresh={loadMemberships}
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
        membershipId={revokeTarget?.id || ''}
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
