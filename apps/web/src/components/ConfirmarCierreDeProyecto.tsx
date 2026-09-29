/**
 * Confirmar el cierre de un proyecto (#229).
 *
 * Es un modal porque es exactamente el caso para el que el sistema admite uno
 * (CLAUDE.md): confirmar lo irreversible. La nota se escribe antes, en el alta
 * desplegable de la sección «Estado»; aquí sólo se confirma.
 *
 * QUÉ PROMETE ESTE TEXTO, contrastado con `apps/api/src/modules/projects/
 * project.service.ts` el 29-09-2026:
 *  · `cerrarProyecto` fija `closed_at = now()` y la nota, y rechaza un segundo
 *    cierre («Ese proyecto ya está cerrado»). No hay ruta que cambie la nota.
 *  · `cambiarEstado` rechaza desde un proyecto cerrado todo destino que no sea
 *    `evaluacion` («Un proyecto cerrado sólo puede pasar a evaluación»): no
 *    hay reapertura.
 *  · «NO se impide añadir hijos a un proyecto cerrado»: hitos, entregables y
 *    riesgos se pueden seguir registrando. Decirlo evita que alguien retrase
 *    el cierre por miedo a perder eso.
 *
 * Foco: al abrir, en «Cancelar» (lo que no hace daño). Al cancelar, quien lo
 * abrió devuelve el foco al botón que lo abrió; el `<dialog>` nativo no lo
 * garantiza si ese botón cambió.
 */
'use client';

import { useEffect, useId, useRef } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button, Dialog } from '@vt/ui';
import css from './ConfirmarCierreDeProyecto.module.css';

export interface ConfirmarCierreDeProyectoProps {
  open: boolean;
  tituloDelProyecto: string;
  cerrando?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}

export function ConfirmarCierreDeProyecto({
  open,
  tituloDelProyecto,
  cerrando = false,
  onConfirmar,
  onCancelar,
}: ConfirmarCierreDeProyectoProps) {
  const base = useId();
  const titleId = `${base}-titulo`;
  const descId = `${base}-descripcion`;
  const cancelar = useRef<HTMLButtonElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const dialogo = useRef<HTMLDialogElement>(null);

  // El efecto del hijo (`Dialog` → `showModal`) corre antes que éste: cuando
  // se llega aquí el diálogo ya es modal y el foco se puede fijar.
  useEffect(() => {
    if (open) cancelar.current?.focus();
  }, [open]);

  /*
   * Mientras se cierra el proyecto los dos botones están deshabilitados, y
   * Chrome saca el foco de un control que se deshabilita: QA lo vio caer a
   * BODY (#229). El foco va al título del diálogo, que lleva `tabIndex={-1}`:
   * se enfoca por programa y NO entra en el orden de tabulación (mismo patrón
   * que los avisos de membresías, #255).
   */
  useEffect(() => {
    if (open && cerrando) titulo.current?.focus();
  }, [open, cerrando]);

  /*
   * Sincronía con el `<dialog>` nativo. Chrome cierra el diálogo por su cuenta
   * a la tercera Escape aunque `cancel` se prevenga (lo midió QA): React lo
   * creía abierto, la página dejaba de ser inerte y se podía seguir tocando
   * mientras el API cerraba el proyecto.
   *  - Si se cierra solo MIENTRAS se cierra el proyecto, se vuelve a abrir
   *    modal: la petición ya salió y no se puede cancelar.
   *  - Si se cierra solo en cualquier otro momento, cuenta como «Cancelar».
   * Cuando lo cierra React (`open` pasa a false) el evento llega después y
   * se ignora.
   */
  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    const alCerrarseSolo = () => {
      if (!open) return;
      if (cerrando) {
        if (!d.open) d.showModal();
        titulo.current?.focus();
        return;
      }
      onCancelar();
    };
    d.addEventListener('close', alCerrarseSolo);
    return () => d.removeEventListener('close', alCerrarseSolo);
  }, [open, cerrando, onCancelar]);

  return (
    <Dialog
      ref={dialogo}
      open={open}
      onClose={cerrando ? () => {} : onCancelar}
      titleId={titleId}
      descriptionId={descId}
    >
      <div className={css.cabecera}>
        <h2 id={titleId} ref={titulo} tabIndex={-1} className={css.titulo}>
          ¿Cerrar el proyecto «{tituloDelProyecto}»?
        </h2>
      </div>

      <div className={css.contenido}>
        <p id={descId} className={css.mensaje}>
          Al confirmar, el proyecto queda cerrado con la fecha de hoy y con la nota
          que escribiste.
        </p>
        <div className={css.advertencia}>
          <TriangleAlert className={css.icono} aria-hidden="true" focusable="false" />
          <ul className={css.lista}>
            <li>No se puede reabrir: después sólo podrá pasar a «En evaluación».</li>
            <li>La nota de cierre no se podrá cambiar.</li>
          </ul>
        </div>
        <p className={css.mensaje}>
          Hitos, entregables y riesgos se podrán seguir registrando.
        </p>
      </div>

      <div className={css.acciones}>
        <Button ref={cancelar} type="button" variant="secondary" onClick={onCancelar} disabled={cerrando}>
          Cancelar
        </Button>
        <Button type="button" variant="danger" onClick={onConfirmar} loading={cerrando}>
          {cerrando ? 'Cerrando…' : 'Sí, cerrar el proyecto'}
        </Button>
      </div>
    </Dialog>
  );
}
