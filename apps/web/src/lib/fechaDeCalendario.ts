/**
 * Una FECHA DE CALENDARIO del API (`AAAA-MM-DD`) pintada como `DD-MM-AAAA`.
 *
 * Desde #285 los convenios, las prácticas, la formación y los indicadores
 * mandan sus columnas `date` como día (`"2026-12-01"`), igual que proyectos,
 * financiamiento y reuniones. Antes salían como instante
 * (`"2026-12-01T03:00:00.000Z"`) y las pantallas hacían
 * `new Date(iso).toLocaleDateString('es-CL')`.
 *
 * Con un día, eso ya no sirve: `new Date('2026-12-01')` es medianoche UTC, y en
 * Chile se pinta «30-11-2026». Por eso aquí NO se pasa por `new Date`: se parte
 * la cadena y se reordena, como `fechaSola` de la ficha de proyecto.
 *
 * Tolera todavía el instante viejo (toma sus diez primeros caracteres), por si
 * la web llega a producción antes que el API: en ese caso el día es el UTC, que
 * para el API desplegado en UTC es el día guardado.
 */
export function fechaDeCalendario(valor: string | null | undefined): string {
  if (!valor) return '';
  const [anio, mes, dia] = valor.slice(0, 10).split('-');
  return anio && mes && dia ? `${dia}-${mes}-${anio}` : valor;
}
