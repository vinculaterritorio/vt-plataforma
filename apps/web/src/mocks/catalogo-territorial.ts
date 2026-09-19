/**
 * El catálogo territorial, PARA PRUEBAS.
 *
 * Esto NO es la fuente: la fuente es la tabla `region` (migración 0057) y el API
 * que la sirve, y su corrección la vigilan `scripts/check-territorio.mjs` y las
 * pruebas HTTP de `territorio-http.test.ts`. Aquí sólo hace falta *un* catálogo
 * con la forma correcta para que los componentes tengan qué pintar en jsdom,
 * donde no hay API que preguntar.
 *
 * Que exista aquí no reintroduce el problema que se acaba de quitar: el producto
 * ya no lleva las regiones escritas a mano —las pide—, y un fixture de prueba no
 * se despliega. Si el país cambia, lo que tiene que cambiar es la migración; esto
 * cambiará porque una prueba se pondrá roja, que es para lo que está.
 */
import type { RegionDelCatalogo } from '@/services/territorio';

export const CATALOGO_REGIONES: RegionDelCatalogo[] = [
  { codigo: '15', nombre: 'Arica y Parinacota', nombreCorto: 'Arica y Parinacota', orden: 1 },
  { codigo: '01', nombre: 'Tarapacá', nombreCorto: 'Tarapacá', orden: 2 },
  { codigo: '02', nombre: 'Antofagasta', nombreCorto: 'Antofagasta', orden: 3 },
  { codigo: '03', nombre: 'Atacama', nombreCorto: 'Atacama', orden: 4 },
  { codigo: '04', nombre: 'Coquimbo', nombreCorto: 'Coquimbo', orden: 5 },
  { codigo: '05', nombre: 'Valparaíso', nombreCorto: 'Valparaíso', orden: 6 },
  { codigo: '13', nombre: 'Metropolitana de Santiago', nombreCorto: 'Metropolitana', orden: 7 },
  {
    codigo: '06',
    nombre: "Libertador General Bernardo O'Higgins",
    nombreCorto: "O'Higgins",
    orden: 8,
  },
  { codigo: '07', nombre: 'Maule', nombreCorto: 'Maule', orden: 9 },
  { codigo: '16', nombre: 'Ñuble', nombreCorto: 'Ñuble', orden: 10 },
  { codigo: '08', nombre: 'Biobío', nombreCorto: 'Biobío', orden: 11 },
  { codigo: '09', nombre: 'La Araucanía', nombreCorto: 'La Araucanía', orden: 12 },
  { codigo: '14', nombre: 'Los Ríos', nombreCorto: 'Los Ríos', orden: 13 },
  { codigo: '10', nombre: 'Los Lagos', nombreCorto: 'Los Lagos', orden: 14 },
  {
    codigo: '11',
    nombre: 'Aysén del General Carlos Ibáñez del Campo',
    nombreCorto: 'Aysén',
    orden: 15,
  },
  {
    codigo: '12',
    nombre: 'Magallanes y de la Antártica Chilena',
    nombreCorto: 'Magallanes',
    orden: 16,
  },
];
