/**
 * Alta desplegable: un botón «Añadir X» que revela en su sitio el formulario de
 * alta, y lo vuelve a esconder al guardar o cancelar (#229).
 *
 * Por qué existe: la ficha de proyecto intercalaba formularios siempre
 * abiertos con lo que se lee (hitos, entregables, riesgos, organizaciones,
 * equipo, nota de cierre, reuniones). Leer la ficha obligaba a saltar campos
 * vacíos.
 *
 * Por qué es un despliegue en sitio y no un modal ni un drawer:
 *  - CLAUDE.md prohíbe «modales para todo»: el modal es SÓLO para confirmar lo
 *    irreversible. Añadir un hito no lo es. (Cerrar el proyecto sí: la nota se
 *    escribe aquí y la confirmación final va en un `Dialog`; ver
 *    `ConfirmarCierreDeProyecto`.)
 *  - El drawer del sistema (`specs/001-vs01-ui/design/08-superficies.html`) está
 *    reservado al cambio de contexto, y `@vt/ui` no lo tiene construido.
 *  - El movimiento del sistema ya prevé «150ms despliegue en sitio». Aquí no se
 *    anima nada: es contenido de datos.
 *
 * Comportamiento, que es lo que las pruebas fijan:
 *  - Cerrado por defecto. El disparador es un botón de verdad con
 *    `aria-expanded` y `aria-controls`.
 *  - Al abrir, el foco va al primer campo.
 *  - Escape o «Cancelar» cierran y devuelven el foco al disparador.
 *  - Guardar bien cierra, devuelve el foco al disparador y deja un aviso en una
 *    región `role="status"` junto a él, que existe siempre para que el lector
 *    de pantalla lo anuncie.
 *  - Guardar mal NO cierra: el mensaje queda dentro del formulario, encima de
 *    los botones, a la vista y con `role="alert"`.
 *  - Si `onEnviar` devuelve `false`, el guardado lo sigue otro paso (una
 *    confirmación): el alta queda abierta, sin aviso y sin mover el foco.
 *
 * Úsalo cuando: un alta vive al pie de la lista que alimenta, en una pantalla
 * de lectura.
 * No lo uses para: confirmar algo irreversible (eso es `Dialog`), ni para
 * editar un valor ya existente en su sitio.
 */
'use client';

import { FormEvent, KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { Plus, type LucideIcon } from 'lucide-react';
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
   * Devolver `false` deja el alta abierta para un paso de confirmación.
   */
  onEnviar: () => Promise<void | boolean>;
  /** Deshabilita «guardar» mientras falte una elección que el API exige. */
  enviarDeshabilitado?: boolean;
  /** Deshabilita el disparador (p. ej. sin catálogo contra el que dar de alta). */
  abrirDeshabilitado?: boolean;
  /** Se llama al cancelar (Escape, «Cancelar» o el disparador). */
  onCancelar?: () => void;
  /**
   * Un error que llega de fuera del formulario —el de un paso de confirmación
   * que ya se cerró—. Se pinta en el mismo sitio que los propios.
   */
  error?: string | null;
  /** Si el formulario lleva campos obligatorios, pinta la leyenda del asterisco. */
  conObligatorios?: boolean;
  /** `columna` apila los campos: para altas largas, con párrafos y grupos. */
  disposicion?: 'fila' | 'columna';
  /** `data-testid` del formulario, para quien ya lo localizaba así. */
  formTestId?: string;
  /**
   * Icono del disparador. «+» sólo cuando se AÑADE algo; «Cerrar proyecto» no
   * añade nada y un «+» delante lo contradice. `null` quita el icono.
   */
  icono?: LucideIcon | null;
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
  abrirDeshabilitado = false,
  onCancelar,
  error: errorDeFuera = null,
  conObligatorios = true,
  disposicion = 'fila',
  formTestId,
  icono = Plus,
  children,
}: AltaDesplegableProps) {
  const [abierto, setAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorPropio, setErrorPropio] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const disparador = useRef<HTMLButtonElement>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const error = errorPropio ?? errorDeFuera;

  // Sólo al pasar a abierto: si dependiera de más cosas, cada tecla que
  // re-renderiza devolvería el foco al primer campo.
  const enfocarPrimerCampo = () =>
    formulario.current?.querySelector<HTMLElement>(PRIMER_CAMPO)?.focus();

  useEffect(() => {
    if (abierto) enfocarPrimerCampo();
  }, [abierto]);

  const cerrar = () => {
    setAbierto(false);
    setErrorPropio(null);
    onCancelar?.();
    disparador.current?.focus();
  };

  const alternar = () => {
    if (abierto) {
      cerrar();
      return;
    }
    setAviso('');
    setErrorPropio(null);
    setAbierto(true);
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setErrorPropio(null);
    setGuardando(true);
    try {
      const seguir = await onEnviar();
      if (seguir === false) return;
      setAbierto(false);
      setAviso(exito);
      disparador.current?.focus();
    } catch (err) {
      setErrorPropio(
        err instanceof Error && err.message
          ? err.message
          : 'No se pudo guardar. Revisa los campos y vuelve a intentarlo.',
      );
      // El botón de guardar está deshabilitado mientras se guarda, y Chrome
      // saca el foco de un control que se deshabilita: medido por QA (#229),
      // tras un error el foco caía a BODY en las nueve altas. Se lleva al
      // primer campo, que es lo que hay que corregir; el mensaje (role=alert)
      // queda justo encima de los botones.
      enfocarPrimerCampo();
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
          iconStart={icono ?? undefined}
          aria-expanded={abierto}
          aria-controls={panel}
          disabled={abrirDeshabilitado}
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
          data-testid={formTestId}
          onSubmit={guardar}
          onKeyDown={alTeclear}
          noValidate
        >
          {conObligatorios && <RequiredLegend />}
          <div className={disposicion === 'columna' ? css.camposEnColumna : css.campos}>{children}</div>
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
