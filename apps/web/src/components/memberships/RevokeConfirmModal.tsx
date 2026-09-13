/**
 * RevokeConfirmModal — R-2 Modal de confirmación para revocar membresía
 */

'use client';

import { useRef } from 'react';
import { Dialog, Button } from '@vt/ui';
import styles from './RevokeConfirmModal.module.css';

/*
 * Sin `membershipId`. Llegaba de origin/main y este modal no lo usaba: sólo
 * pinta un nombre y avisa a quien lo abrió. Quien sabe A QUIÉN se revoca es la
 * página, que guarda `revokeTarget` y llama a `revokeMembership(revokeTarget.id)`
 * dentro de `onConfirm`.
 *
 * Se retira en vez de renombrarlo a `_membershipId`: un identificador que un
 * modal de confirmación recibe y no mira invita a creer que la confirmación va
 * atada a esa fila, y no lo está.
 */
interface RevokeConfirmModalProps {
  open: boolean;
  personName: string;
  organizationName?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function RevokeConfirmModal({
  open,
  personName,
  organizationName = 'esta organización',
  loading = false,
  onConfirm,
  onCancel,
}: RevokeConfirmModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = 'revoke-confirm-title';
  const descId = 'revoke-confirm-desc';

  return (
    <Dialog
      ref={dialogRef}
      open={open}
      onClose={onCancel}
      titleId={titleId}
      descriptionId={descId}
      size="default"
    >
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          Confirmar revocación
        </h2>
      </div>

      <div className={styles.content}>
        <p id={descId} className={styles.message}>
          ¿Estás seguro de que deseas revocar la membresía de <strong>{personName}</strong>?
          {' '}Perderá acceso a {organizationName}.
        </p>

        <div className={styles.warning}>
          <svg
            className={styles.icon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
          </svg>
          <span className={styles.warningText}>
            Esta acción no se puede deshacer. Solo otro administrador puede reactivar la membresía.
          </span>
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
          variant="primary"
          onClick={onConfirm}
          disabled={loading}
          loading={loading}
        >
          Revocar membresía
        </Button>
      </div>
    </Dialog>
  );
}
