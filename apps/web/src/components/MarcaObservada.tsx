/**
 * «Observada · sólo lectura» — #355 (interina I-29).
 *
 * El gobierno regional, con la relación de observación vigente, lee las
 * necesidades convertidas de las empresas de su región en una ficha MÍNIMA:
 * título, estado y región. Esta marca lo dice donde aparece una de ellas.
 *
 * Úsalo cuando el SERVIDOR dijo `observada: true` de una necesidad
 * (`esObservada` de `lib/propiedad.ts`). No lo uses para otra necesidad ajena
 * —ésa lleva «Otra organización · sólo lectura»— ni lo deduzcas del tipo de la
 * organización activa: lo único que lo decide es la propiedad del servidor.
 *
 * Texto y forma, no sólo color: un icono de ojo (Lucide, oculto al lector de
 * pantalla, que ya lee el texto) y un contorno. Sin animación.
 */
import { Eye } from 'lucide-react';
import styles from './MarcaObservada.module.css';

export const TEXTO_DE_LA_MARCA = 'Observada · sólo lectura';

export function MarcaObservada() {
  return (
    <span className={styles.marca}>
      <Eye aria-hidden="true" focusable="false" className={styles.icono} />
      {TEXTO_DE_LA_MARCA}
    </span>
  );
}
