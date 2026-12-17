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
