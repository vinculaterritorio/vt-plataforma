/**
 * Confirmar el rechazo de una invitación a colaborar (#343).
 *
 * Es un modal porque es el caso para el que el sistema admite uno (CLAUDE.md):
 * confirmar lo que no se deshace. Aceptar NO pasa por aquí.
 *
 * Úsalo cuando la organización INVITADA va a rechazar una invitación que
 * recibió: es lo único que monta `InvitacionesRecibidas`. No lo uses para
 * aceptar (es un clic, y se puede leer después), ni para la respuesta que
 * anota quien INVITA en `ChallengeMatching` (ésa es su propia fila y no le
 * quita nada), ni como confirmación genérica: el texto promete cosas concretas
 * de este acto, que son las de abajo.
 *
 * Teclado: al abrir, el foco entra en «Cancelar», lo que no hace daño; Tab va
 * a «Sí, rechazar la invitación»; Escape cancela; al cerrar, el foco vuelve a
 * «Rechazar…». Bajo 768 px los dos botones se apilan a todo el ancho.
 * Pruebas: `ConfirmarRechazoDeInvitacion.test.tsx` (axe y teclado). El foco
 * que entra y el fondo inerte del `<dialog>` nativo sólo los ve un navegador
 * (`e2e/dialogo.spec.ts` y `e2e/m04-invitada.spec.ts`): jsdom no los emula.
 *
 * QUÉ PROMETE ESTE TEXTO, contrastado con `responderInvitacion` de
 * `apps/api/src/modules/matching/match.service.ts` y con el contrato
 * (`ReceivedInvitation`, `getChallenge`, `respondCollaborationInvitation`) el
 * 09-10-2026 y otra vez el 13-10-2026:
 *  · la invitada sólo responde una invitación `enviada`. Una vez rechazada DEJA
 *    DE LEERLA, así que un segundo intento suyo recibe **404**, con el mismo
 *    cuerpo que una invitación inventada; no 409, como decía este comentario
 *    hasta el 13-10 (C-9). El 409 es de la que ACEPTÓ, que sí sigue leyendo.
 *    No hay ruta para deshacer el rechazo, ni —del otro lado— para retirar una
 *    invitación: lo único que la corta es que venza o que se cierre el desafío;
 *  · una invitación rechazada deja de ser vigente y deja de abrirle el desafío
 *    a la invitada (404), salvo que tenga OTRA invitación vigente al mismo
 *    desafío. Por eso el texto dice «si no tiene otra»;
 *  · la RESPUESTA llega a la organización que invita: es el
 *    `invitationStatus` de su lista de candidatos, y su pantalla lo pinta;
 *  · la NOTA queda en la invitación, que es una fila de la organización que
 *    invita: PUEDE LEERLA, en la descarga de los datos de su organización
 *    (Q-1 del CONTRA, 13-10-2026), aunque ninguna ruta se la entrega a su
 *    pantalla del desafío (`MatchCandidate` no trae `responseNote`). Y la
 *    invitada deja de leerla al rechazar, porque una rechazada ya no es
 *    vigente. Este texto tuvo los dos errores: «verá… junto con la nota que
 *    escribiste» (no ocurre en su pantalla) y, al corregirlo, «nadie leerá en
 *    pantalla la nota» (cierto de las pantallas, pero callaba que la nota
 *    cruza). Ver QUIÉN LEE LA NOTA en `InvitacionesRecibidas.tsx`.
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
  /** Si se escribió una nota: el texto dice dónde queda y quién deja de leerla. */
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
          Al confirmar, {invita} verá en su desafío que {organizacion} rechazó su
          invitación.
        </p>
        <div className={css.advertencia}>
          <TriangleAlert className={css.icono} aria-hidden="true" focusable="false" />
          <ul className={css.lista}>
            <li>No se puede deshacer desde aquí: sólo {invita} puede invitar de nuevo.</li>
            <li>
              Si {organizacion} no tiene otra invitación vigente a este desafío,
              dejará de leerlo.
            </li>
            {/* H-05 de ui-ux: la respuesta primero —quién puede leer la nota—,
                y después dónde, quién deja de verla y qué hacer.
                Q-1 del CONTRA: la puede leer la otra organización. Hasta el
                13-10-2026 decía «Nadie leerá en pantalla la nota». */}
            {conNota && (
              <li>
                {invita} podrá leer la nota que escribiste: queda guardada con
                la invitación y sale en la descarga de los datos de su
                organización, aunque su pantalla del desafío todavía no la
                muestra. {organizacion} deja de verla al rechazar. Si necesitas
                que la lean pronto, escríbeles también por otro medio.
              </li>
            )}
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
