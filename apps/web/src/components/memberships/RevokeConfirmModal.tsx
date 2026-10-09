/**
 * RevokeConfirmModal — confirmar que se revoca una membresía.
 *
 * Lo usan las dos pantallas de membresías (`/memberships` y
 * `/admin/memberships`). Hasta #255 sólo la segunda confirmaba; la primera
 * revocaba al primer clic, sin aviso.
 *
 * QUÉ PROMETE ESTE TEXTO, Y POR QUÉ ASÍ (#255). Decía a la vez «Esta acción no
 * se puede deshacer» y «Solo otro administrador puede reactivar la membresía».
 * Las dos frases eran falsas, y además se contradecían. Lo que hace el API
 * (`admin-memberships.controller.ts`, `revokeMembership` y
 * `reactivateMembership`):
 *
 *  · Revocar deja la fila en `revoked` y retira las invitaciones por correo
 *    pendientes al mismo puesto. No borra nada.
 *  · Reactivar lo puede hacer quien tenga `membership.manage` en la
 *    organización, incluida la misma persona que revocó. No hay ninguna regla
 *    de «otro administrador». Desde #342 (decisión del dueño L-196) eso es la
 *    administración de la plataforma con una membresía ahí que es su contexto,
 *    y NINGÚN rol de la organización: la frase se armaba con
 *    `ROLES_QUE_ADMINISTRAN_MEMBRESIAS`, que quedó vacía, y decía «cualquier
 *    persona con rol de  en …». Ahora nombra a quien es.
 *  · La persona afectada NO puede deshacerlo: pierde el contexto, y con él el
 *    acceso a esta pantalla.
 *
 * Así que es irreversible PARA ELLA, no para la organización, y eso es lo que
 * se dice.
 *
 * Es un modal y no otra cosa porque es exactamente el caso para el que el
 * sistema admite uno: confirmar lo que la persona afectada no puede deshacer.
 */

'use client';

import { useId } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Dialog, Button } from '@vt/ui';
import styles from './RevokeConfirmModal.module.css';

interface RevokeConfirmModalProps {
  open: boolean;
  personName: string;
  organizationName?: string;
  loading?: boolean;
  /**
   * Si la pantalla ofrece «Sustituir». Sólo entonces se sugiere: nombrar un
   * botón que la pantalla no tiene sería mandar a buscar algo que no existe.
   */
  ofreceSustituir?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function RevokeConfirmModal({
  open,
  personName,
  organizationName = 'esta organización',
  loading = false,
  ofreceSustituir = false,
  onConfirm,
  onCancel,
}: RevokeConfirmModalProps) {
  const base = useId();
  const titleId = `${base}-titulo`;
  const descId = `${base}-descripcion`;

  return (
    <Dialog
      open={open}
      onClose={onCancel}
      titleId={titleId}
      descriptionId={descId}
      size="default"
    >
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          ¿Revocar la membresía de {personName}?
        </h2>
      </div>

      <div className={styles.content}>
        <p id={descId} className={styles.message}>
          <strong>{personName}</strong> perderá el acceso a {organizationName} en
          cuanto confirmes, y se retirarán las invitaciones por correo pendientes
          para ese mismo puesto. Esa persona no puede deshacerlo por su cuenta.
        </p>

        <div className={styles.warning}>
          <TriangleAlert className={styles.icon} aria-hidden="true" focusable="false" />
          <p className={styles.warningText}>
            Se puede reactivar después desde esta pantalla: lo puede hacer la
            administración de la plataforma con membresía en {organizationName},
            también tú.
            {ofreceSustituir &&
              ' Si lo que buscas es pasarle el puesto a otra persona, usa «Sustituir» en lugar de revocar.'}
          </p>
        </div>
      </div>

      <div className={styles.actions}>
        <Button
          type="button"
          variant="secondary"
          onClick={onCancel}
          disabled={loading}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          variant="danger"
          onClick={onConfirm}
          disabled={loading}
          loading={loading}
        >
          {loading ? 'Revocando…' : 'Revocar membresía'}
        </Button>
      </div>
    </Dialog>
  );
}
