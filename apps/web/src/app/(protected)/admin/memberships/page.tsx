/**
 * Admin Memberships Page — R-2
 * Administración de membresías de la organización del contexto activo
 * Solo accesible para gestor_institucional | gestor_regional
 */

'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Alert } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { canManageMemberships } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import {
  listMemberships,
  createMembership,
  revokeMembership,
  reactivateMembership,
  type AdminMembership,
} from '@/services/memberships';
import { MembershipsTable } from '@/components/memberships/MembershipsTable';
import { AddMembershipModal } from '@/components/memberships/AddMembershipModal';
import { RevokeConfirmModal } from '@/components/memberships/RevokeConfirmModal';
import pageStyles from './page.module.css';

export default function AdminMembershipsPage() {
  const router = useRouter();
  const { session, loading, activateContext } = useSession();
  const [memberships, setMemberships] = useState<AdminMembership[]>([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [assigningSelf, setAssigningSelf] = useState(false);

  // Modal states
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [revokeModalOpen, setRevokeModalOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [revoking, setRevoking] = useState(false);

  const org = workingOrganization(session);
  const bootstrapActAs = Boolean(
    session?.platformAdmin && session.actingOrganization && !session.activeContext,
  );

  async function assignSelfRepresentante() {
    if (!session?.identityId) return;
    setAssigningSelf(true);
    setError(null);
    try {
      const row = await createMembership(
        session.identityId,
        'representante_empresarial',
      );
      await loadMemberships();
      await activateContext(row.membershipId);
      router.push('/needs/new');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo asignar la membresía. Inténtalo de nuevo.',
      );
    } finally {
      setAssigningSelf(false);
    }
  }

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
    return <div className="vt-admin-loading">Cargando…</div>;
  }

  if (!session) {
    return (
      <div className="vt-admin-page">
        <h1 className="vt-admin-title">Sesión requerida</h1>
        <p className="vt-admin-subtitle">No se pudo iniciar sesión.</p>
      </div>
    );
  }

  if (!org) {
    return (
      <div className="vt-admin-page">
        <h1 className="vt-admin-title">Administración de membresías</h1>
        <p className="vt-admin-subtitle">
          Elige un contexto con el botón «Elegir contexto» de la barra superior
          para administrar membresías.
        </p>
      </div>
    );
  }

  const allowed = canManageMemberships(org.role || undefined, session?.platformAdmin);

  if (!allowed) {
    return (
      <div className="vt-admin-page">
        <h1 className="vt-admin-title">Acceso denegado</h1>
        <p className="vt-admin-subtitle">
          Solo quien administra la organización (gestor institucional o regional)
          o quien administra la plataforma en act-as puede asignar membresías.
          Actuar no inventa un rol. Guardar no publica.
        </p>
      </div>
    );
  }

  return (
    <div className="vt-admin-page">
      <div className="vt-admin-header">
        <p className="vt-admin-breadcrumb">{org.organizationName} · Membresías</p>
        <h1 className="vt-admin-title">Administración de membresías</h1>
        <p className={pageStyles.subtitle}>
          Asigna un rol del catálogo. Actuar no inventa representante: hay que
          asignar la membresía y luego activar contexto. Guardar no publica.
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
        {bootstrapActAs ? (
          <Button
            type="button"
            loading={assigningSelf}
            onClick={() => void assignSelfRepresentante()}
          >
            Asignarme representante empresarial
          </Button>
        ) : null}
        <Button type="button" variant="secondary" onClick={() => setAddModalOpen(true)}>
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
