/**
 * Admin Memberships Page — R-2
 * Membresías de la organización del contexto activo.
 * Desde #342 (decisión del dueño L-196) las ADMINISTRA sólo la administración
 * de la plataforma con una membresía ahí que es su contexto; gestor_institucional
 * y gestor_regional las VEN, en sólo lectura.
 *
 * #255 — lo que QA midió aquí y cómo queda:
 *  · El éxito se anunciaba como `alert` (interrumpe): ahora `status`.
 *  · Tras un error de revocar, el modal seguía abierto con el error DETRÁS,
 *    inerte e invisible: ahora se cierra y el foco va al error.
 *  · Al cerrar el modal el foco caía a `BODY`: vuelve al botón que lo abrió o,
 *    si ya no existe, a «Agregar membresía».
 *  · Tras revocar o reactivar, el aviso quedaba fuera de la vista y la tabla
 *    entera se desmontaba (se cambiaba por «Cargando…»), llevándose el foco:
 *    ahora la tabla se queda mientras se recarga y el foco va al aviso.
 *  · Los errores pintaban `err.message` tal cual; con un 500 eso era «Error
 *    interno del servidor.». Ahora dicen qué pasó y qué hacer
 *    (`mensajeDeErrorDeMembresia`).
 */

'use client';

import { useEffect, useRef, useState } from 'react';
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
import {
  getRoleLabel,
  rolesQueSePuedenDar,
  canViewMemberships,
  ROLES_QUE_VEN_MEMBRESIAS,
} from '@/services/roles';
import { conPunto } from '@/services/labels';
import { mensajeDeErrorDeMembresia } from '@/services/errores-membresia';
import { useAvisoConFoco, devolverFoco } from '@/components/memberships/useAvisoConFoco';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';

export default function AdminMembershipsPage() {
  const { session, loading } = useSession();
  const [memberships, setMemberships] = useState<AdminMembership[]>([]);
  /**
   * Sólo la PRIMERA carga pinta «Cargando…». Las recargas tras una acción
   * dejan la tabla donde está: desmontarla se llevaba el foco a `BODY` (#255).
   */
  const [cargandoPrimeraVez, setCargandoPrimeraVez] = useState(false);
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

  const { avisoRef, enfocarAviso } = useAvisoConFoco();
  /** El botón que abrió la confirmación, para devolverle el foco al cancelar. */
  const disparadorRef = useRef<HTMLElement | null>(null);
  /** Respaldo estable si ese botón ya no existe. */
  const agregarRef = useRef<HTMLButtonElement | null>(null);
  /** Qué hacer con el foco cuando el modal termine de cerrarse. */
  const alCerrarRevocar = useRef<(() => void) | null>(null);

  const org = workingOrganization(session);
  const orgName = org?.organizationName ?? 'esta organización';

  /**
   * La PRIMERA carga falló: no hay tabla que pintar. Es una rama, no un aviso
   * encima (#310): antes se guardaba `[]` y, bajo el aviso de error, la tabla
   * decía «No hay membresías en esta organización» —que es falso si no se pudo
   * preguntar—. Un fallo al RECARGAR tras una acción sigue yendo al aviso: la
   * tabla que ya estaba en pantalla sigue siendo lo último que se supo.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);

  // Cargar membresías
  const loadMemberships = async (primeraVez = false) => {
    if (primeraVez) setCargandoPrimeraVez(true);
    try {
      const data = await listMemberships();
      setMemberships(data);
      setFallo(null);
    } catch (err) {
      if (primeraVez) setFallo({ detalle: detalleDelFallo(err) });
      else setError(mensajeDeErrorDeMembresia(err, 'cargar'));
    } finally {
      if (primeraVez) setCargandoPrimeraVez(false);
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
    if (session && org && canViewMemberships(org.role, session.platformAdmin)) {
      void loadMemberships(true);
    }
    // loadMemberships se redefine en cada render; depender de ella recargaría
    // sin fin. Lo que decide si hay que cargar es la sesión y el contexto.
  }, [session, org]);

  /*
   * El foco se mueve DESPUÉS de que el `<dialog>` se haya cerrado: el efecto
   * del Dialog (hijo) corre antes que éste (padre). Mientras el modal está
   * abierto, todo lo de fuera es inerte y un `focus()` no haría nada.
   */
  useEffect(() => {
    if (revokeModalOpen) return;
    const accion = alCerrarRevocar.current;
    alCerrarRevocar.current = null;
    accion?.();
  }, [revokeModalOpen]);

  function cerrarRevocar(despues: () => void) {
    alCerrarRevocar.current = despues;
    setRevokeModalOpen(false);
    setRevokeTarget(null);
  }

  // Manejar revocación
  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;

    setRevoking(true);
    setError(null);
    setSuccessMsg(null);

    try {
      await revokeMembership(revokeTarget.id);
      await loadMemberships();
      setSuccessMsg(
        `Membresía de ${revokeTarget.name} revocada correctamente. Ya no puede elegir ${orgName} como contexto; se puede reactivar desde esta tabla.`,
      );
    } catch (err) {
      /*
       * El modal se CIERRA también cuando falla. Antes se quedaba abierto y el
       * error se pintaba detrás, en la página, que un modal deja inerte: la
       * persona veía el mismo diálogo sin ningún cambio.
       */
      setError(mensajeDeErrorDeMembresia(err, 'revocar'));
    } finally {
      setRevoking(false);
    }
    cerrarRevocar(enfocarAviso);
  };

  // Manejar reactivación
  const handleReactivate = async (id: string, name: string) => {
    setError(null);
    setSuccessMsg(null);

    try {
      await reactivateMembership(id);
      await loadMemberships();
      setSuccessMsg(
        `Membresía de ${name} reactivada correctamente. Puede volver a elegir ${orgName} como contexto.`,
      );
    } catch (err) {
      setError(mensajeDeErrorDeMembresia(err, 'reactivar'));
    }
    enfocarAviso();
  };

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando />;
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
          para ver las membresías de esa organización.
        </p>
      </div>
    );
  }

  // Verificar permisos (L-196): sólo platformAdmin administra; roles gestores ven en sólo lectura
  const canManage = Boolean(session?.platformAdmin);
  const canView = canViewMemberships(org.role, session?.platformAdmin);

  if (!canView) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Acceso denegado</h1>
        {/*
         * Los roles se nombran en castellano con `getRoleLabel`, que es el único
         * mapa permitido (T-02).
         *
         * Ver y administrar van en dos frases (#342). Juntas —«ver o administrar
         * membresías es de gestor institucional o gestor regional o…»— se leía
         * que un gestor administra, y desde L-196 no lo hace ninguno.
         */}
        <p className={styles.subtitle}>
          Ver las membresías es de{' '}
          {ROLES_QUE_VEN_MEMBRESIAS.map(getRoleLabel).join(' o ')}; administrarlas,
          sólo de la administración de la plataforma. Tu rol en{' '}
          {org.organizationName} es {getRoleLabel(org.role || '')}.
        </p>
        <OtroContextoLoPermite
          rolesQuePermiten={ROLES_QUE_VEN_MEMBRESIAS}
          accion="ver membresías"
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
          {canManage
            ? `${
                rolesQueSePuedenDar(org.organizationKind).length > 0
                  ? `Da el rol que corresponde a ${org.organizationName} (${rolesQueSePuedenDar(org.organizationKind)
                      .map((r) => r.label)
                      .join(', ')})`
                  : 'Da membresías'
              } y revoca o reactiva membresías de ${conPunto(org.organizationName)} La tabla lista las activas y las revocadas; cada fila dice su estado. Estos cambios los ven quienes administran membresías aquí y la persona afectada; no se publica nada. No puedes revocar la membresía con la que estás trabajando ahora.`
            : `Las membresías de ${conPunto(org.organizationName)} las administra la plataforma. Para dar, cambiar o revocar una membresía, pídeselo a la administración de VinculaTerritorio. La tabla lista las personas que integran la organización y su estado actual en sólo lectura.`}
        </p>
      </div>

      {/*
        * Un contenedor SIEMPRE presente, con `tabIndex={-1}`, al que se lleva
        * el foco tras cada acción (`useAvisoConFoco`). Así el aviso nunca queda
        * fuera de la vista.
        */}
      <div
        ref={avisoRef}
        tabIndex={-1}
        className={pageStyles.avisos}
        data-testid="avisos-membresias"
      >
        {successMsg && (
          <Alert
            variant="success"
            role="status"
            headingLevel={2}
            title="Hecho"
            dismissible
            onDismiss={() => setSuccessMsg(null)}
          >
            {successMsg}
          </Alert>
        )}

        {error && (
          <Alert
            variant="danger"
            headingLevel={2}
            title="No se completó"
            dismissible
            onDismiss={() => setError(null)}
          >
            {error}
          </Alert>
        )}
      </div>

      {canManage && (
        <div className={pageStyles.actions}>
          <Button ref={agregarRef} onClick={() => setAddModalOpen(true)}>
            Agregar membresía
          </Button>
        </div>
      )}

      {fallo ? (
        <FalloDeCarga
          que={`No se pudieron cargar las membresías de ${conPunto(orgName)}`}
          detalle={fallo.detalle}
          onReintentar={() => void loadMemberships(true)}
        />
      ) : (
      <MembershipsTable
        memberships={memberships}
        loading={cargandoPrimeraVez && memberships.length === 0}
        canManage={canManage}
        ownMembershipId={org.membershipId}
        onRevoke={(id, name, disparador) => {
          disparadorRef.current = disparador;
          setRevokeTarget({ id, name });
          setRevokeModalOpen(true);
        }}
        onReactivate={(id, name) => void handleReactivate(id, name)}
      />
      )}

      {canManage && (
        <AddMembershipModal
          open={addModalOpen}
          // #333: el rol que se ofrece es el del tipo de ESTA organización.
          organizationKind={org.organizationKind}
          onClose={() => setAddModalOpen(false)}
          onSuccess={() => {
            setError(null);
            setSuccessMsg(
              `Membresía creada correctamente. La persona podrá elegir ${org.organizationName} como contexto; no se publica nada.`,
            );
            void loadMemberships();
            enfocarAviso();
          }}
          onError={() => {
            /* El modal de alta enseña el error DENTRO de sí mismo y sigue
               abierto para corregir. Repetirlo detrás, en la página que el
               modal deja inerte, no lo ve nadie y se queda colgado al cerrar. */
          }}
        />
      )}

      {canManage && (
        <RevokeConfirmModal
          open={revokeModalOpen}
          personName={revokeTarget?.name || ''}
          organizationName={org.organizationName}
          loading={revoking}
          onConfirm={handleConfirmRevoke}
          onCancel={() =>
            cerrarRevocar(() => devolverFoco(disparadorRef.current, agregarRef.current))
          }
        />
      )}
    </div>
  );
}
