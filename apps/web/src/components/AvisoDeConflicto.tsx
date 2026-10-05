/**
 * El aviso de «otra persona guardó mientras editabas» (#316, B-06).
 *
 * Úsalo cuando un guardado con `expectedVersion` fue rechazado porque la
 * versión guardada ya es otra (ver `lib/conflicto-de-version.ts`). No lo uses
 * para otros 409 —el recurso dejó de ser borrador, un nombre repetido—: esos
 * no son «otra persona guardó» y decirlo sería mentir.
 *
 * Qué dice y por qué:
 *
 *  · QUÉ PASÓ y QUÉ HACER, sin códigos ni identificadores (CLAUDE.md § Reglas
 *    de producto).
 *  · Lo escrito NO se toca: el aviso no recarga nada por su cuenta. Los campos
 *    siguen con el texto de la persona hasta que ella decida.
 *  · UNA sola salida, y su rótulo dice el precio: «Descartar lo que escribí y
 *    ver la versión actual». No hay «guardar de todos modos» —sería volver a
 *    pisar sin versión, que es el defecto— ni fusión de campos.
 *  · Sin modal. El modal es para confirmar lo irreversible, y aquí la
 *    confirmación ya está en el propio acto: el botón nombra lo que se pierde y
 *    el texto dice que se copie antes lo que se quiera conservar. Un diálogo
 *    encima repetiría la misma frase.
 *
 * El foco lo pone quien lo pinta (`useAlertaALaVista`): por eso `tabIndex={-1}`
 * y la ref. Sólo tokens semánticos; cero literales.
 */
import { forwardRef } from 'react';
import { Button } from '@vt/ui';
import styles from './AvisoDeConflicto.module.css';

interface Props {
  /** «esta necesidad», «este desafío»: con su demostrativo, para concordar. */
  recurso: string;
  /** «la» o «lo»: «mientras la editabas» / «mientras lo editabas». */
  pronombre: 'la' | 'lo';
  /** Relee del servidor. Descarta lo que hay sin guardar en los campos. */
  onVerVersionActual: () => void;
  recargando?: boolean;
}

export const AvisoDeConflicto = forwardRef<HTMLDivElement, Props>(function AvisoDeConflicto(
  { recurso, pronombre, onVerVersionActual, recargando = false },
  ref,
) {
  return (
    <div ref={ref} className={styles.aviso} role="alert" tabIndex={-1}>
      <p className={styles.titulo}>
        Otra persona guardó cambios en {recurso} mientras {pronombre} editabas.
      </p>
      <p className={styles.texto}>
        Tus cambios no se han guardado, y lo que escribiste sigue en los campos. Para no borrar
        lo que guardó la otra persona, no se puede guardar encima. Copia lo que quieras
        conservar, mira la versión actual y vuelve a escribir tus cambios sobre ella.
      </p>
      <div>
        <Button type="button" variant="secondary" loading={recargando} onClick={onVerVersionActual}>
          Descartar lo que escribí y ver la versión actual
        </Button>
      </div>
    </div>
  );
});
