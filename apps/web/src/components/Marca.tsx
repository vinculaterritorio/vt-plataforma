/**
 * La marca de VinculaTerritorio: isotipo + wordmark, la MISMA que la landing.
 *
 * Réplica de `components/BrandMark.tsx` de vt-landing (01-10-2026, orden del
 * dueño: la plataforma tiene que reconocerse como la misma marca que
 * vinculaterritorio.cl). Dos diferencias, las dos a propósito:
 *
 * - Los colores salen de tokens y no de hexadecimales: «Vincula» va en
 *   `--vt-sem-text-primary` y «Territorio» en `--vt-sem-text-link`, que en
 *   claro son la tinta y el azul #0052CC y en oscuro se aclaran solos. No es el
 *   #0066FF de la landing por contraste sobre el lienzo: ver Marca.module.css.
 * - El isotipo es el ARCHIVO del dueño (`/brand/vt-isotipo.webp`, el mismo que
 *   publica la landing), no un redibujo. Sustituye al cuadro sólido provisional
 *   que había en la barra y en el acceso desde la dirección 40.
 *
 * ÚSALO CUANDO haya que decir «esto es VinculaTerritorio»: la barra superior y
 * la pantalla de acceso. NO LO USES como enlace a inicio ni como adorno de
 * pantallas de datos.
 *
 * `alt=""` en el isotipo porque el nombre ya va escrito al lado: leerlo dos
 * veces sería ruido para quien usa lector de pantalla.
 */

import Image from 'next/image';
import styles from './Marca.module.css';

/** Proporción del isotipo recortado (269×180, la de la landing). */
const DIMENSIONES = {
  barra: { width: 36, height: 24 },
  acceso: { width: 48, height: 32 },
} as const;

interface MarcaProps {
  /** `barra`: la superior del shell. `acceso`: la pantalla de entrar. */
  tamano?: keyof typeof DIMENSIONES;
  className?: string;
}

export function Marca({ tamano = 'barra', className }: MarcaProps) {
  const { width, height } = DIMENSIONES[tamano];
  return (
    <span className={[styles.marca, styles[tamano], className].filter(Boolean).join(' ')}>
      <Image
        src="/brand/vt-isotipo.webp"
        alt=""
        width={width}
        height={height}
        className={styles.isotipo}
      />
      <span className={styles.wordmark}>
        <span className={styles.vincula}>Vincula</span>
        <span className={styles.territorio}>Territorio</span>
      </span>
    </span>
  );
}
