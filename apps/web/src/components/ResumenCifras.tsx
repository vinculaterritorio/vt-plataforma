/**
 * Strip compacto de totales — estándar de presentación (ESTANDAR_PRESENTACION.md).
 *
 * Úsalo cuando una pantalla de trabajo necesita un resumen numérico breve
 * antes de filtros y lista. No lo uses como dashboard de página completa ni
 * para desgloses inter-org bajo el umbral small-N.
 */

'use client';

import styles from './ResumenCifras.module.css';

export interface ResumenCifra {
  /** Número o «—» cuando la cifra no se muestra (muestra truncada, etc.). */
  valor: number | string;
  rotulo: string;
}

export interface ResumenCifrasProps {
  /** Accesible: «Resumen de …» */
  etiqueta: string;
  tarjetas: readonly ResumenCifra[];
  /**
   * Total de filas del tenant usadas para decidir small-N.
   * Si es menor que 5, se muestra el aviso y no se sugiere desglose.
   */
  totalTenant?: number;
  testId?: string;
}

export function ResumenCifras({
  etiqueta,
  tarjetas,
  totalTenant,
  testId,
}: ResumenCifrasProps) {
  const sinDesglose =
    totalTenant !== undefined && totalTenant >= 0 && totalTenant < 5;

  return (
    <section role="region" aria-label={etiqueta} data-testid={testId}>
      <div className={styles.rejilla}>
        {tarjetas.map((t) => (
          <div key={t.rotulo} className={styles.tarjeta}>
            <span className={styles.valor}>{t.valor}</span>
            <span className={styles.rotulo}>{t.rotulo}</span>
          </div>
        ))}
      </div>
      {sinDesglose && (
        <p className={styles.aviso}>
          Con pocos registros se muestran solo los totales de tu organización.
        </p>
      )}
    </section>
  );
}
