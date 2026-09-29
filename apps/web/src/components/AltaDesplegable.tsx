/**
 * Alta desplegable: un botón «Añadir X» que revela en su sitio el formulario de
 * alta, y lo vuelve a esconder al guardar o cancelar (#229).
 *
 * Por qué existe: la ficha de proyecto intercalaba seis formularios siempre
 * abiertos con lo que se lee (hitos, entregables, riesgos, organizaciones,
 * equipo, nota de cierre). Leer la ficha obligaba a saltar campos vacíos.
 *
 * Por qué es un despliegue en sitio y no un modal ni un drawer:
 *  - CLAUDE.md prohíbe «modales para todo»: el modal es SÓLO para confirmar lo
 *    irreversible. Añadir un hito no lo es.
 *  - El drawer del sistema (`specs/001-vs01-ui/design/08-superficies.html`) está
 *    reservado al cambio de contexto, y `@vt/ui` no lo tiene construido.
 *  - El movimiento del sistema ya prevé «150ms despliegue en sitio», y la misma
 *    ficha lo usa en Financiamiento («Abrir postulación» → formulario →
 *    «Cancelar»). Aquí no se anima nada: es contenido de datos.
 *
 * Comportamiento, que es lo que las pruebas fijan:
 *  - Cerrado por defecto. El disparador es un botón de verdad con
 *    `aria-expanded` y `aria-controls`.
 *  - Al abrir, el foco va al primer campo.
 *  - Escape o «Cancelar» cierran y devuelven el foco al disparador. Lo escrito
 *    se conserva: cancelar esconde, no borra.
 *  - Guardar bien cierra, devuelve el foco al disparador y deja un aviso en una
 *    región `role="status"` junto a él, que existe siempre para que el lector
 *    de pantalla lo anuncie.
 *  - Guardar mal NO cierra: el mensaje del API queda dentro del formulario,
 *    encima de los botones, a la vista y con `role="alert"`.
 *
 * Úsalo cuando: un alta de uno a cuatro campos vive al pie de la lista que
 * alimenta, en una pantalla de lectura.
 * No lo uses para: confirmar algo irreversible (eso es `Dialog`), ni para
 * editar un valor ya existente en su sitio.
 */
'use client';

import { FormEvent, KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, RequiredLegend } from '@vt/ui';
import css from './AltaDesplegable.module.css';

export interface AltaDesplegableProps {
  /** Base de los `id` del panel; único en la página. */
  id: string;
  /** Rótulo del botón que abre: «Añadir hito». */
  abrir: string;
  /** Rótulo del botón que guarda: «Guardar hito». */
  enviar: string;
  /** Lo que se anuncia al guardar bien. */
  exito: string;
  /**
   * Hace el trabajo. Si falla, lanza un `Error` con un mensaje para personas
   * (el del API ya lo es); el formulario lo muestra y se queda abierto.
   */
  onEnviar: () => Promise<void>;
  /** Deshabilita «guardar» mientras falte una elección que el API exige. */
  enviarDeshabilitado?: boolean;
  /** Si el formulario lleva campos obligatorios, pinta la leyenda del asterisco. */
  conObligatorios?: boolean;
  children: ReactNode;
}

const PRIMER_CAMPO = 'input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

export function AltaDesplegable({
  id,
  abrir,
  enviar,
  exito,
  onEnviar,
  enviarDeshabilitado = false,
  conObligatorios = true,
  children,
}: AltaDesplegableProps) {
  const [abierto, setAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const disparador = useRef<HTMLButtonElement>(null);
  const formulario = useRef<HTMLFormElement>(null);

  // Sólo al pasar a abierto: si dependiera de más cosas, cada tecla que
  // re-renderiza devolvería el foco al primer campo.
  useEffect(() => {
    if (abierto) {
      formulario.current?.querySelector<HTMLElement>(PRIMER_CAMPO)?.focus();
    }
  }, [abierto]);

  const cerrar = () => {
    setAbierto(false);
    setError(null);
    disparador.current?.focus();
  };

  const alternar = () => {
    if (abierto) {
      cerrar();
      return;
    }
    setAviso('');
    setError(null);
    setAbierto(true);
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      await onEnviar();
      setAbierto(false);
      setAviso(exito);
      disparador.current?.focus();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'No se pudo guardar. Revisa los campos y vuelve a intentarlo.',
      );
    } finally {
      setGuardando(false);
    }
  };

  const alTeclear = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cerrar();
    }
  };

  const panel = `${id}-panel`;

  return (
    <div className={css.bloque}>
      <div className={css.pie}>
        <Button
          ref={disparador}
          variant="secondary"
          iconStart={Plus}
          aria-expanded={abierto}
          aria-controls={panel}
          onClick={alternar}
        >
          {abrir}
        </Button>
        <p role="status" className={aviso ? css.aviso : css.avisoVacio}>
          {aviso}
        </p>
      </div>

      {abierto && (
        <form
          id={panel}
          ref={formulario}
          className={css.formulario}
          onSubmit={guardar}
          onKeyDown={alTeclear}
          noValidate
        >
          {conObligatorios && <RequiredLegend />}
          <div className={css.campos}>{children}</div>
          {error && (
            <p role="alert" className={css.error}>
              {error}
            </p>
          )}
          <div className={css.acciones}>
            <Button type="submit" loading={guardando} disabled={enviarDeshabilitado || guardando}>
              {enviar}
            </Button>
            <Button type="button" variant="tertiary" onClick={cerrar}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
