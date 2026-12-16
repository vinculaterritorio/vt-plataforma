/**
 * Resumen numérico de prácticas (M07).
 * Delega en ResumenCifras — mismo estándar que el resto de la plataforma.
 */

'use client';

import { ResumenCifras } from './ResumenCifras';
import type { InternshipsDashboardProps } from './InternshipsDashboard.types';

export type { InternshipsDashboardProps } from './InternshipsDashboard.types';

export function InternshipsDashboard({
  oportunidadesPublicadas,
  postulacionesPendientes,
  practicasEnCurso,
  informesPendientes,
  ancladasADesafioOProyecto,
  totalTenant,
}: InternshipsDashboardProps) {
  return (
    <ResumenCifras
      etiqueta="Resumen de prácticas y tesis"
      testId="practicas-dashboard"
      totalTenant={totalTenant}
      tarjetas={[
        { valor: oportunidadesPublicadas, rotulo: 'Oportunidades publicadas' },
        { valor: postulacionesPendientes, rotulo: 'Postulaciones por revisar' },
        { valor: practicasEnCurso, rotulo: 'Prácticas en curso' },
        { valor: informesPendientes, rotulo: 'Informes por firmar o recibir' },
        { valor: ancladasADesafioOProyecto, rotulo: 'Ancladas a un desafío o proyecto' },
      ]}
    />
  );
}
