/**
 * Confirmar el rechazo de una invitación a colaborar (#343).
 *
 * Es un modal porque es el caso para el que el sistema admite uno (CLAUDE.md):
 * confirmar lo que no se deshace. Aceptar NO pasa por aquí.
 *
 * QUÉ PROMETE ESTE TEXTO, contrastado con `responderInvitacion` de
 * `apps/api/src/modules/matching/match.service.ts` y con el contrato
 * (`ReceivedInvitation`, `getChallenge`) el 09-10-2026:
 *  · la invitada sólo responde una invitación `enviada`; una vez rechazada, un
 *    segundo intento da 409 «ya no está pendiente»: no hay ruta para retirar el
 *    rechazo;
 *  · una invitación rechazada deja de ser vigente y deja de abrirle el desafío
 *    a la invitada (404), salvo que tenga OTRA invitación vigente al mismo
 *    desafío. Por eso el texto dice «si no tiene otra»;
 *  · la respuesta y la nota quedan en la invitación, que es de la organización
 *    que invita: ésa las lee.
 *
 * Misma construcción y misma hoja que `ConfirmarCierreDeProyecto` (#229): foco
 * en «Cancelar» al abrir, en el título mientras se envía, y sincronía con el
 * `<dialog>` nativo, que Chrome cierra por su cuenta a la tercera Escape.
 */
'use client';

import { useEffect, useId, useRef } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button, Dialog } from '@vt/ui';
import css from './ConfirmarCierreDeProyecto.module.css';

export interface ConfirmarRechazoDeInvitacionProps {
  open: boolean;
  tituloDelDesafio: string;
  /** La organización que invita: quien verá la respuesta. */
  invita: string;
  /** La organización activa, a nombre de la cual se responde. */
  organizacion: string;
  /** Si se escribió una nota: el texto dice que también se envía. */
  conNota: boolean;
  enviando?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}

export function ConfirmarRechazoDeInvitacion({
  open,
  tituloDelDesafio,
  invita,
  organizacion,
  conNota,
  enviando = false,
  onConfirmar,
  onCancelar,
}: ConfirmarRechazoDeInvitacionProps) {
  const base = useId();
  const titleId = `${base}-titulo`;
  const descId = `${base}-descripcion`;
  const cancelar = useRef<HTMLButtonElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const dialogo = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) cancelar.current?.focus();
  }, [open]);

  // Los botones se deshabilitan mientras se envía y Chrome suelta el foco de un
  // control deshabilitado: va al título, que no entra en la tabulación.
  useEffect(() => {
    if (open && enviando) titulo.current?.focus();
  }, [open, enviando]);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    const alCerrarseSolo = () => {
      if (!open) return;
      if (enviando) {
        // La petición ya salió: no se puede cancelar cerrando el diálogo.
        if (!d.open) d.showModal();
        titulo.current?.focus();
        return;
      }
      onCancelar();
    };
    d.addEventListener('close', alCerrarseSolo);
    return () => d.removeEventListener('close', alCerrarseSolo);
  }, [open, enviando, onCancelar]);

  return (
    <Dialog
      ref={dialogo}
      open={open}
      onClose={enviando ? () => {} : onCancelar}
      titleId={titleId}
      descriptionId={descId}
    >
      <div className={css.cabecera}>
        <h2 id={titleId} ref={titulo} tabIndex={-1} className={css.titulo}>
          ¿Rechazar la invitación a «{tituloDelDesafio}»?
        </h2>
      </div>

      <div className={css.contenido}>
        <p id={descId} className={css.mensaje}>
          Al confirmar, {invita} verá que {organizacion} rechazó su invitación
          {conNota ? ', junto con la nota que escribiste' : ''}.
        </p>
        <div className={css.advertencia}>
          <TriangleAlert className={css.icono} aria-hidden="true" focusable="false" />
          <ul className={css.lista}>
            <li>No se puede deshacer desde aquí: sólo {invita} puede invitar de nuevo.</li>
            <li>
              Si {organizacion} no tiene otra invitación vigente a este desafío,
              dejará de leerlo.
            </li>
          </ul>
        </div>
      </div>

      <div className={css.acciones}>
        <Button ref={cancelar} type="button" variant="secondary" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </Button>
        <Button type="button" variant="danger" onClick={onConfirmar} loading={enviando}>
          {enviando ? 'Enviando…' : 'Sí, rechazar la invitación'}
        </Button>
      </div>
    </Dialog>
  );
}
