/**
 * Confirmar la firma de la fórmula de un indicador (#314 G4c, I-31).
 *
 * Es un modal por la única razón que el sistema admite uno (CLAUDE.md):
 * confirmar lo irreversible. El acta del 15-10-2026 lo pide así («con el modal
 * que el CLAUDE.md permite para lo irreversible»).
 *
 * QUÉ PROMETE ESTE TEXTO, contrastado el 19-10-2026 con
 * `apps/api/src/modules/indicators/indicator.service.ts` (`firmarDefinicion`)
 * y con la 0114 (`indicator_definition_firmada_es_inmutable`):
 *  · firma la identidad de la sesión (`signed_by = ctx.identityId`), sin
 *    organización: la definición no es de ninguna;
 *  · queda un evento `IndicatorDefinitionSigned` en la bitácora de plataforma,
 *    con la identidad y el código, en la misma transacción;
 *  · una firma escrita no cambia en ningún estado (ni quién ni cuándo);
 *  · firmada congela numerador, denominador, exclusiones, ventana, frescura,
 *    unidad y ámbito; su única salida es retirarla, y la retirada es final.
 * NO promete lo que no existe: ninguna pantalla retira ni edita una definición
 * hoy, así que no se ofrece ni se dice «podrás corregir…».
 *
 * Foco: al abrir, en «Cancelar» (lo que no hace daño). Mientras se firma los
 * dos botones se deshabilitan y el foco va al título (`tabIndex={-1}`), igual
 * que `ConfirmarCierreDeProyecto`: Chrome suelta el foco de un control que se
 * deshabilita.
 */
'use client';

import { useEffect, useId, useRef } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button, Dialog } from '@vt/ui';
import {
  PIEZAS_DE_LA_FIRMA,
  type IndicatorDefinition,
} from '@/services/indicator-catalog';
import css from './ConfirmarFirmaDeIndicador.module.css';

export interface ConfirmarFirmaDeIndicadorProps {
  open: boolean;
  definicion: IndicatorDefinition;
  /** Quién firma: el nombre de la persona de la sesión. */
  firmante: string;
  firmando?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}

/** «24 horas», «1 hora». La frescura viaja en horas (`freshnessHours`). */
export function enHoras(horas: number | null): string {
  if (horas === null || !Number.isFinite(horas)) return '';
  return horas === 1 ? '1 hora' : `${horas} horas`;
}

/** El valor de una pieza, en texto, tal como se va a firmar. */
function valorDe(def: IndicatorDefinition, campo: (typeof PIEZAS_DE_LA_FIRMA)[number]['campo']) {
  if (campo === 'freshnessHours') return enHoras(def.freshnessHours);
  return String(def[campo] ?? '');
}

export function ConfirmarFirmaDeIndicador({
  open,
  definicion,
  firmante,
  firmando = false,
  onConfirmar,
  onCancelar,
}: ConfirmarFirmaDeIndicadorProps) {
  const base = useId();
  const titleId = `${base}-titulo`;
  const descId = `${base}-descripcion`;
  const cancelar = useRef<HTMLButtonElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const dialogo = useRef<HTMLDialogElement>(null);

  // El efecto del hijo (`Dialog` → `showModal`) corre antes que éste.
  useEffect(() => {
    if (open) cancelar.current?.focus();
  }, [open]);

  useEffect(() => {
    if (open && firmando) titulo.current?.focus();
  }, [open, firmando]);

  /*
   * Sincronía con el `<dialog>` nativo (mismo arreglo que el cierre de
   * proyecto, #229): si el navegador lo cierra por su cuenta mientras se
   * firma, se reabre —la petición ya salió—; en cualquier otro momento cuenta
   * como «Cancelar».
   */
  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    const alCerrarseSolo = () => {
      if (!open) return;
      if (firmando) {
        if (!d.open) d.showModal();
        titulo.current?.focus();
        return;
      }
      onCancelar();
    };
    d.addEventListener('close', alCerrarseSolo);
    return () => d.removeEventListener('close', alCerrarseSolo);
  }, [open, firmando, onCancelar]);

  return (
    <Dialog
      ref={dialogo}
      open={open}
      onClose={firmando ? () => {} : onCancelar}
      titleId={titleId}
      descriptionId={descId}
      size="tall"
    >
      <div className={css.cabecera}>
        <h2 id={titleId} ref={titulo} tabIndex={-1} className={css.titulo}>
          ¿Firmar la fórmula de «{definicion.name}»?
        </h2>
      </div>

      <div className={css.contenido}>
        <p id={descId} className={css.mensaje}>
          Firmas tú, {firmante}, con la identidad de esta sesión. La firma no
          lleva organización: la fórmula queda acordada para todo el ecosistema,
          y la firma queda anotada en la bitácora de la plataforma.
        </p>

        <div>
          <p className={css.subtitulo}>Queda fijo lo que ves aquí:</p>
          <dl className={css.piezas}>
            <div className={css.pieza}>
              <dt>Código</dt>
              <dd>{definicion.code}</dd>
            </div>
            {PIEZAS_DE_LA_FIRMA.map((p) => (
              <div key={p.campo} className={css.pieza}>
                <dt>{p.rotulo}</dt>
                <dd>{valorDe(definicion, p.campo)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className={css.advertencia}>
          <TriangleAlert className={css.icono} aria-hidden="true" focusable="false" />
          <ul className={css.lista}>
            <li>Una firma no se rehace ni se borra: tu nombre y la fecha quedan en la definición.</li>
            <li>
              El numerador, el denominador, las exclusiones, la ventana, la frescura, la
              unidad y el ámbito ya no se pueden cambiar.
            </li>
            <li>
              Si la fórmula deja de servir, sólo se podrá retirar, y una definición retirada
              no se vuelve a firmar.
            </li>
          </ul>
        </div>
      </div>

      <div className={css.acciones}>
        <Button ref={cancelar} type="button" variant="secondary" onClick={onCancelar} disabled={firmando}>
          Cancelar
        </Button>
        <Button type="button" variant="primary" onClick={onConfirmar} loading={firmando}>
          {firmando ? 'Firmando…' : 'Sí, firmar la fórmula'}
        </Button>
      </div>
    </Dialog>
  );
}
