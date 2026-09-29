/**
 * Orden de columnas compartido por las listas de necesidades, desafíos y
 * proyectos (#225, VT-11).
 *
 * UNA implementación y no tres. Hasta el 29-09-2026 sólo `NeedsList` ordenaba,
 * con su propio `useState` y su propio `sort`, y ni siquiera ahí se decía el
 * orden a quien usa lector de pantalla: no había `aria-sort` en ninguna parte.
 * Copiarla a desafíos y proyectos habría dado tres comportamientos que se
 * separan en cuanto alguien toque uno.
 *
 * El patrón es el de la tabla ordenable de WAI-ARIA APG:
 *   · el control es un `<button>` real DENTRO del `<th>` —nunca `onClick` sobre
 *     la cabecera—, así que se alcanza con Tab y se activa con Intro o Espacio;
 *   · `aria-sort` va en el `<th>` de la columna que manda, y SÓLO en ésa;
 *   · el sentido se ve por la FORMA del icono (flecha arriba, flecha abajo, o
 *     doble flecha si la columna se puede ordenar pero no manda), no por color.
 *
 * LO QUE NO HACE, y se dice: ordena las filas que ya llegaron. Las tres listas
 * piden una página al API con su tope, y cuando la lista viene cortada
 * `ListaCortada` ya lo avisa. El orden POR DEFECTO de cada lista es el mismo
 * que el `ORDER BY` del servicio del API, de modo que lo que se ve al entrar es
 * exactamente la primera página del servidor; el orden por otra columna se
 * aplica a lo mostrado. Ordenar en el servidor es otra issue.
 */

'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import styles from './TablaOrdenable.module.css';

export type Direccion = 'asc' | 'desc';

/** Lo que se compara. `null`/`undefined`/'' es «no hay dato» y va al final. */
export type ValorOrdenable = string | number | null | undefined;

export interface ColumnaOrdenable<T> {
  /** El valor de la fila para esta columna. */
  valor: (fila: T) => ValorOrdenable;
  /**
   * Sentido con el que arranca la columna al elegirla. El texto se lee A→Z;
   * una fecha se mira de la más reciente hacia atrás. Arrancar «Título» en Z→A,
   * como hacía `NeedsList`, obligaba a pulsar dos veces para lo evidente.
   */
  primera?: Direccion;
}

export interface Orden<K extends string> {
  clave: K;
  direccion: Direccion;
}

/**
 * Castellano, sin distinguir mayúsculas ni tildes («Ñuble» junto a «nuble»), y
 * con los números dentro del texto en orden numérico («Lote 2» antes de «Lote 10»).
 */
const COLADOR = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

/**
 * Puesto de un estado dentro de su ciclo de vida, para ordenar por ESTADO en el
 * orden en que se recorre y no por abecedario. Un valor que no está en el ciclo
 * devuelve `null` —no tiene puesto— y va al final.
 */
export function puestoEnCiclo(
  ciclo: readonly string[],
  valor: string | null | undefined,
): number | null {
  const i = ciclo.indexOf(valor ?? '');
  return i === -1 ? null : i;
}

const vacio = (v: ValorOrdenable): boolean =>
  v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

function comparar(a: ValorOrdenable, b: ValorOrdenable): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return COLADOR.compare(String(a), String(b));
}

export interface UsoDeOrden<T, K extends string> {
  filas: T[];
  orden: Orden<K>;
  alternar: (clave: K) => void;
}

/**
 * Ordena `filas` por la columna elegida. Pulsar la columna que ya manda invierte
 * el sentido; pulsar otra la pone a mandar con su sentido `primera`.
 *
 * Las filas sin dato van SIEMPRE al final, en los dos sentidos: invertir el
 * orden de «Territorio» no tiene por qué subir arriba las que no lo indicaron.
 * El `sort` de JavaScript es estable, así que a igualdad de valor se conserva el
 * orden en que las entregó el servidor.
 */
export function useOrden<T, K extends string>(
  filas: T[],
  columnas: Record<K, ColumnaOrdenable<T>>,
  inicial: Orden<NoInfer<K>>,
): UsoDeOrden<T, K> {
  const [orden, setOrden] = useState<Orden<K>>(inicial);

  const ordenadas = useMemo(() => {
    const columna = columnas[orden.clave];
    const signo = orden.direccion === 'asc' ? 1 : -1;
    return [...filas].sort((fa, fb) => {
      const a = columna.valor(fa);
      const b = columna.valor(fb);
      const va = vacio(a);
      const vb = vacio(b);
      if (va || vb) return va === vb ? 0 : va ? 1 : -1;
      return signo * comparar(a, b);
    });
    // `columnas` es una constante de módulo en cada lista; si alguien la
    // declara dentro del componente, sólo se recalcula de más.
  }, [filas, columnas, orden]);

  const alternar = (clave: K) => {
    setOrden((actual) =>
      actual.clave === clave
        ? { clave, direccion: actual.direccion === 'asc' ? 'desc' : 'asc' }
        : { clave, direccion: columnas[clave].primera ?? 'asc' },
    );
  };

  return { filas: ordenadas, orden, alternar };
}

interface CabeceraOrdenableProps<K extends string> {
  clave: K;
  /** El rótulo visible, que es también el nombre accesible del botón. */
  children: string;
  orden: Orden<K>;
  alternar: (clave: K) => void;
}

const ARIA_SORT: Record<Direccion, 'ascending' | 'descending'> = {
  asc: 'ascending',
  desc: 'descending',
};

/**
 * La cabecera de una columna ordenable.
 *
 * El nombre del botón es el rótulo y nada más: el sentido lo anuncia el lector
 * a partir del `aria-sort` del `<th>` («Título, encabezado de columna, orden
 * ascendente»). Meter «ascendente» en el texto del botón lo diría dos veces y
 * cambiaría el nombre de la cabecera cada vez que se pulsa.
 *
 * `data-ordenable` existe para la hoja: en móvil la tabla se apila, y las
 * cabeceras ordenables siguen visibles como una fila de controles mientras las
 * demás se esconden. Sin eso, bajo 768 px no se podría ordenar.
 */
export function CabeceraOrdenable<K extends string>({
  clave,
  children,
  orden,
  alternar,
}: CabeceraOrdenableProps<K>) {
  const manda = orden.clave === clave;
  const Icono = !manda ? ArrowUpDown : orden.direccion === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={manda ? ARIA_SORT[orden.direccion] : undefined} data-ordenable="">
      <button
        type="button"
        className={styles.boton}
        data-manda={manda ? '' : undefined}
        onClick={() => alternar(clave)}
      >
        {children}
        <Icono
          className={styles.icono}
          aria-hidden="true"
          focusable="false"
          data-direccion={manda ? orden.direccion : 'ninguna'}
        />
      </button>
    </th>
  );
}
