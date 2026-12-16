/**
 * Resumen numérico de prácticas (M07).
 * Solo totales del tenant; con fewer de 5 filas no se desglosa por organización.
 */

'use client';

import styles from './InternshipsList.module.css';

export interface InternshipsDashboardProps {
  oportunidadesPublicadas: number;
  postulacionesPendientes: number;
  practicasEnCurso: number;
  informesPendientes: number;
  ancladasADesafioOProyecto: number;
  /**
   * Total de filas relevantes del tenant (oportunidades + asignaciones, etc.).
   * Si es menor a 5 no se sugiere desglose por organización (small-N).
   */
  totalTenant?: number;
}

export function InternshipsDashboard({
  oportunidadesPublicadas,
  postulacionesPendientes,
  practicasEnCurso,
  informesPendientes,
  ancladasADesafioOProyecto,
  totalTenant,
}: InternshipsDashboardProps) {
  const tarjetas = [
    { valor: oportunidadesPublicadas, rotulo: 'Oportunidades publicadas' },
    { valor: postulacionesPendientes, rotulo: 'Postulaciones por revisar' },
    { valor: practicasEnCurso, rotulo: 'Prácticas en curso' },
    { valor: informesPendientes, rotulo: 'Informes por firmar o recibir' },
    { valor: ancladasADesafioOProyecto, rotulo: 'Ancladas a un desafío o proyecto' },
  ];

  const sinDesglose =
    totalTenant !== undefined && totalTenant >= 0 && totalTenant < 5;

  return (
    <section aria-label="Resumen de prácticas y tesis" data-testid="practicas-dashboard">
      <div className={styles.dashboard}>
        {tarjetas.map((t) => (
          <div key={t.rotulo} className={styles.tarjeta}>
            <span className={styles.tarjetaValor}>{t.valor}</span>
            <span className={styles.tarjetaRotulo}>{t.rotulo}</span>
          </div>
        ))}
      </div>
      {sinDesglose && (
        <p className={styles.dashboardAviso}>
          Con pocos registros se muestran solo los totales de tu organización.
        </p>
      )}
    </section>
  );
}
