/**
 * Las cifras del territorio — #332 pieza D (I-11, I-35).
 *
 * Pinta lo que entrega `GET /regional-observation/indicators` (0117): M-03,
 * M-04 y M-05 por región del catálogo y mes. Una TABLA por métrica, región ×
 * mes, y no un gráfico: lo que se lee aquí son celdas con small-N, y una barra
 * no sabe decir «esta no se publica». La tabla lleva `caption`, cabeceras de
 * columna (los meses) y de fila (las regiones), así que un lector de pantalla
 * anuncia «Ñuble, oct 2026: 7» y no un número suelto.
 *
 * ─────────────────────────────────────────────── LA CELDA SIN NÚMERO
 *
 * El servidor manda `valor: null` y `suprimida: true` en tres casos que iguala
 * A PROPÓSITO: menos de k organizaciones o de k casos, escondida por
 * complemento (para que la vecina no se deduzca por resta), o sin ningún caso.
 * Aquí tampoco se distinguen: las tres se pintan «—» con el texto accesible
 * «no se publica» y una leyenda que dice las tres razones juntas. Pintar un 0
 * sería publicar un número que la base se negó a dar; dejarla en blanco se
 * leería como «no cargó». Un 0,0 % que el servidor SÍ publica es un dato y se
 * enseña como 0,0 %: `0` no es `null`.
 *
 * ─────────────────────────────────────────────── QUIÉN LA VE
 *
 * Lo decide el servidor (`regional.analytics.view`): el gobierno regional con
 * relación de observación vigente y la plataforma. Esta pantalla no lo
 * deduce: pide, y si el API responde 403 enseña su frase, que ya dice a quién
 * pedírselo. La lectura se repite al cambiar de contexto
 * (`useClaveDeContexto`): un permiso no se arrastra de una organización a otra.
 *
 * Úsalo para la vista del agregado territorial. Las cifras de la propia
 * organización siguen en `/indicators`. La comparación entre organizaciones
 * es otro bloque, debajo de las tablas: no las sustituye.
 */

'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import { Eye, LogIn, MapPinned } from 'lucide-react';
import { Badge, EmptyState, Skeleton, buttonLinkProps } from '@vt/ui';
import {
  obtenerCifrasDelTerritorio,
  type TerritorialIndicatorCell,
  type TerritorialIndicators,
} from '@/services/cifrasDelTerritorio';
import { getComparison, type Comparison } from '@/services/indicator-catalog';
import { useClaveDeContexto } from '@/contexts/clave-de-contexto';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import styles from './CifrasDelTerritorio.module.css';

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'fallo'; detalle: string | null }
  | { tipo: 'sin_sesion' }
  | { tipo: 'sin_contexto' }
  | { tipo: 'no_observa'; mensaje: string | null }
  | { tipo: 'listo'; datos: TerritorialIndicators };

/** Lo que dice la pantalla cuando el servidor no mandó su propia frase. */
const NO_OBSERVA_POR_DEFECTO =
  'Esta vista es del gobierno regional que observa su región. Si tu organización debería tenerla, pídeselo a la administración de la plataforma.';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** `2026-10` → `oct 2026`. Si no tiene la forma esperada, se enseña tal cual. */
export function rotuloDeMes(mes: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(mes);
  if (!m) return mes;
  const indice = Number(m[2]) - 1;
  return indice >= 0 && indice < 12 ? `${MESES[indice]} ${m[1]}` : mes;
}

/** Los meses de la ventana, del más antiguo al más reciente. `null` si no se pueden derivar. */
function mesesDeLaVentana(desde: string, hasta: string, cuantos: number): string[] | null {
  const d = /^(\d{4})-(\d{2})$/.exec(desde);
  const h = /^(\d{4})-(\d{2})$/.exec(hasta);
  if (!d || !h) return null;
  const inicio = Number(d[1]) * 12 + Number(d[2]) - 1;
  const fin = Number(h[1]) * 12 + Number(h[2]) - 1;
  if (fin < inicio || fin - inicio + 1 !== cuantos) return null;
  const meses: string[] = [];
  for (let i = inicio; i <= fin; i += 1) {
    meses.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
  }
  return meses;
}

/** Espacio que no se parte: «12,5 %» no se separa del signo al envolver. */
const ESPACIO_DURO = String.fromCharCode(0xa0);

const RECUENTO = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 });
const PORCENTAJE = new Intl.NumberFormat('es-CL', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** M-03 y M-04 son recuentos; M-05 es un porcentaje con un decimal: `0` → «0,0 %». */
export function cifraLegible(valor: number, unidad: string): string {
  return unidad === 'porcentaje' ? `${PORCENTAJE.format(valor)}${ESPACIO_DURO}%` : RECUENTO.format(valor);
}

const claveDeRegion = (c: TerritorialIndicatorCell) => c.regionCodigo ?? 'sin-ubicar';

interface Matriz {
  regiones: { clave: string; nombre: string; sinUbicar: boolean }[];
  meses: string[];
  celda: (region: string, mes: string) => TerritorialIndicatorCell | undefined;
}

/**
 * Las celdas de una métrica, puestas en región × mes. Las regiones, en el
 * orden en que las manda el servidor (norte a sur); «Sin ubicar», al final
 * aunque llegara antes. Los meses, los de la ventana; si la ventana no cuadra,
 * los de las celdas, en su orden.
 */
function matrizDe(celdas: TerritorialIndicatorCell[], ventana: TerritorialIndicators['ventana']): Matriz {
  const regiones: Matriz['regiones'] = [];
  const vistas = new Set<string>();
  const mesesDeCeldas: string[] = [];
  const mesesVistos = new Set<string>();
  const indice = new Map<string, TerritorialIndicatorCell>();
  for (const c of celdas) {
    const clave = claveDeRegion(c);
    if (!vistas.has(clave)) {
      vistas.add(clave);
      regiones.push({ clave, nombre: c.region, sinUbicar: c.regionCodigo === null });
    }
    if (!mesesVistos.has(c.mes)) {
      mesesVistos.add(c.mes);
      mesesDeCeldas.push(c.mes);
    }
    indice.set(`${clave}|${c.mes}`, c);
  }
  regiones.sort((a, b) => Number(a.sinUbicar) - Number(b.sinUbicar));
  const meses = mesesDeLaVentana(ventana.desde, ventana.hasta, ventana.meses) ?? mesesDeCeldas;
  return { regiones, meses, celda: (r, m) => indice.get(`${r}|${m}`) };
}

function Celda({
  celda,
  unidad,
}: {
  celda: TerritorialIndicatorCell | undefined;
  unidad: string;
}) {
  if (!celda || celda.valor === null) {
    return (
      <td className={styles.suprimida}>
        <span aria-hidden="true">—</span>
        <span className={styles.oculto}>no se publica</span>
      </td>
    );
  }
  return <td className={styles.cifra}>{cifraLegible(celda.valor, unidad)}</td>;
}

function TablaDeMetrica({
  metrica,
  celdas,
  ventana,
  idLeyenda,
}: {
  metrica: TerritorialIndicators['metricas'][number];
  celdas: TerritorialIndicatorCell[];
  ventana: TerritorialIndicators['ventana'];
  idLeyenda: string;
}) {
  const base = useId();
  const idTitulo = `${base}-titulo`;
  const { regiones, meses, celda } = matrizDe(celdas, ventana);
  const unidad =
    metrica.unidad === 'porcentaje' ? 'porcentaje' : metrica.unidad === 'desafios' ? 'desafíos' : 'necesidades';

  return (
    // Sin `aria-labelledby`: la región con nombre es el contenedor de la
    // tabla, que es el que recibe el foco. Dos regiones con el mismo nombre,
    // una dentro de otra, se anunciarían dos veces.
    <section className={styles.metrica}>
      <h2 id={idTitulo} className={styles.tituloMetrica}>
        {metrica.id} · {metrica.nombre}
      </h2>
      <p className={styles.definicion}>{metrica.definicion}</p>
      {regiones.length === 0 ? (
        <p className={styles.definicion}>Sin celdas para esta métrica en la ventana.</p>
      ) : (
        /*
         * La tabla se desplaza en su propio contenedor (en 390 no caben doce
         * meses). Un contenedor que se desplaza tiene que poder recibir el foco
         * para moverlo con las flechas, y por eso lleva `tabIndex` y nombre;
         * `vt-focus-inset` dibuja el anillo sin que el `overflow` lo corte.
         */
        <div
          className={`${styles.desplazable} vt-focus-inset`}
          tabIndex={0}
          role="region"
          aria-labelledby={idTitulo}
        >
          <table className={styles.tabla} aria-describedby={idLeyenda}>
            <caption className={styles.caption}>
              {metrica.nombre} por región y mes, en {unidad}
            </caption>
            <thead>
              <tr>
                <th scope="col">Región</th>
                {meses.map((m) => (
                  <th scope="col" key={m}>
                    {rotuloDeMes(m)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {regiones.map((r) => (
                <tr key={r.clave}>
                  <th scope="row">{r.nombre}</th>
                  {meses.map((m) => (
                    <Celda key={m} celda={celda(r.clave, m)} unidad={metrica.unidad} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Cuerpo({ datos }: { datos: TerritorialIndicators }) {
  const idLeyenda = useId();
  const k = datos.umbralSmallN;
  const hayCifra = datos.celdas.some((c) => c.valor !== null);
  const haySinUbicar = datos.celdas.some((c) => c.regionCodigo === null);

  return (
    <>
      <div className={styles.encabezado}>
        <p className={styles.rotulo}>
          <Badge tone="warning">PROPUESTA</Badge>
          <span>{datos.aviso}</span>
        </p>
        <dl className={styles.ficha}>
          <div>
            <dt>Ámbito</dt>
            <dd>
              {datos.ambito.tipo === 'observacion'
                ? `Región que observa tu organización: ${datos.ambito.region}`
                : 'Todas las regiones (administración de la plataforma)'}
            </dd>
          </div>
          <div>
            <dt>Ventana</dt>
            <dd>
              Últimos {datos.ventana.meses} meses, de {rotuloDeMes(datos.ventana.desde)} a{' '}
              {rotuloDeMes(datos.ventana.hasta)} (meses calendario en hora UTC; el mes en curso
              incluido, todavía abierto)
            </dd>
          </div>
          <div>
            <dt>Mínimo para publicar</dt>
            <dd>
              {k} organizaciones y {k} casos por celda
            </dd>
          </div>
        </dl>
      </div>

      <div id={idLeyenda} className={styles.leyenda}>
        <p>
          «—» es una celda que no se publica: tiene menos de {k} organizaciones o menos de {k}{' '}
          casos, se oculta para que otra no se deduzca por resta, o no tiene ningún caso. Las tres
          se muestran igual a propósito. No es cero.
        </p>
        {haySinUbicar && (
          <p>
            «Sin ubicar» reúne las necesidades sin comuna del catálogo y los desafíos que no nacen de
            una necesidad: no se pueden asignar a una región.
          </p>
        )}
        <p>
          Sólo cuentan necesidades y desafíos de empresas. No hay nombres de organizaciones en esta
          vista. Sólo lectura.
        </p>
      </div>

      {hayCifra ? (
        datos.metricas.map((m) => (
          <TablaDeMetrica
            key={m.id}
            metrica={m}
            celdas={datos.celdas.filter((c) => c.metrica === m.id)}
            ventana={datos.ventana}
            idLeyenda={idLeyenda}
          />
        ))
      ) : (
        <EmptyState
          icon={<MapPinned aria-hidden="true" focusable="false" />}
          headingLevel={2}
          title="Todavía no hay cifras que se puedan publicar"
          description={`En esta ventana ninguna celda llega al mínimo de ${k} organizaciones y ${k} casos, o no hay casos. Las cifras aparecerán cuando lo alcancen.`}
        />
      )}
      {datos.metricas[0] ? (
        <ComparacionDelTerritorio codigo={datos.metricas[0].id} ventana={datos.ventana} />
      ) : null}
    </>
  );
}

/** Primer día del mes de inicio y último día del mes de cierre, en calendario. */
function periodoDe(ventana: TerritorialIndicators['ventana']): { from: string; to: string } {
  const [anioHasta, mesHasta] = ventana.hasta.split('-');
  const ultimo = new Date(Date.UTC(Number(anioHasta), Number(mesHasta), 0)).getUTCDate();
  return {
    from: `${ventana.desde}-01`,
    to: `${ventana.hasta}-${String(ultimo).padStart(2, '0')}`,
  };
}

function textoDeComparacion(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return 'sin dato';
  return Number(valor).toLocaleString('es-CL');
}

function textoDelPeriodo(desde: string | undefined, hasta: string | undefined): string {
  if (!desde) return '';
  return hasta && hasta !== desde ? ` · ${desde} a ${hasta}` : ` · ${desde}`;
}

function textoDeOcultas(n: number): string {
  return n === 1
    ? '1 medición no se publica: no llega al mínimo.'
    : `${n} mediciones no se publican: no llegan al mínimo.`;
}

type EstadoComparacion =
  | { tipo: 'cargando' }
  | { tipo: 'sin_contexto' }
  | { tipo: 'no_observa' }
  | { tipo: 'fallo'; detalle: string | null }
  | { tipo: 'listo'; datos: Comparison };

function ComparacionDelTerritorio({
  codigo,
  ventana,
}: {
  codigo: string;
  ventana: TerritorialIndicators['ventana'];
}) {
  const [estado, setEstado] = useState<EstadoComparacion>({ tipo: 'cargando' });
  const { from, to } = periodoDe(ventana);

  useEffect(() => {
    let vigente = true;
    setEstado({ tipo: 'cargando' });
    getComparison(codigo, from, to)
      .then((datos) => {
        if (vigente) setEstado({ tipo: 'listo', datos });
      })
      .catch((err: unknown) => {
        if (!vigente) return;
        const e = err as { status?: number; code?: string } | null;
        if (e?.status === 403 && e.code === 'VT_CONTEXT_INVALID') {
          setEstado({ tipo: 'sin_contexto' });
        } else if (e?.status === 403) {
          setEstado({ tipo: 'no_observa' });
        } else {
          setEstado({ tipo: 'fallo', detalle: detalleDelFallo(err) });
        }
      });
    return () => {
      vigente = false;
    };
  }, [codigo, from, to]);

  let cuerpo: ReactNode;
  if (estado.tipo === 'cargando') {
    cuerpo = <p className={styles.definicion}>Cargando la comparación…</p>;
  } else if (estado.tipo === 'sin_contexto') {
    cuerpo = (
      <p className={styles.definicion}>
        Elige un contexto de trabajo para comparar organizaciones. Sin él no se muestran cifras.
      </p>
    );
  } else if (estado.tipo === 'no_observa') {
    cuerpo = <p className={styles.definicion}>{NO_OBSERVA_POR_DEFECTO}</p>;
  } else if (estado.tipo === 'fallo') {
    cuerpo = (
      <p className={styles.definicion} role="alert">
        No se pudo cargar la comparación.{estado.detalle ? ` ${estado.detalle}` : ''}
      </p>
    );
  } else if (estado.datos.rows.length === 0) {
    cuerpo = (
      <p className={styles.definicion}>
        No hay mediciones que se puedan mostrar en este periodo.
        {estado.datos.hiddenBySmallN > 0 ? ` ${textoDeOcultas(estado.datos.hiddenBySmallN)}` : ''}
      </p>
    );
  } else {
    cuerpo = (
      <ul className={styles.comparacion}>
        {/* Una fila por medición: la organización se repite, una vez por periodo. */}
        {estado.datos.rows.map((fila, i) => (
          <li key={`${fila.organizationId}|${fila.periodStart ?? ''}|${i}`}>
            {fila.organizationName}
            {textoDelPeriodo(fila.periodStart, fila.periodEnd)}: {textoDeComparacion(fila.value)}
          </li>
        ))}
        {estado.datos.hiddenBySmallN > 0 ? <li>{textoDeOcultas(estado.datos.hiddenBySmallN)}</li> : null}
      </ul>
    );
  }

  // CONTRA de la integración (27-10-2026). Decía «cada fila es una organización
  // del territorio», y no lo es por dos razones: el API devuelve una fila por
  // medición, y RF-007 no está implementado —la consulta corre con la RLS del
  // contexto y sólo ve las mediciones de su organización (lo congela
  // indicadores-m10-http.test.ts)—. Al gobierno regional le llegaba una lista
  // vacía que se leía «nadie midió».
  return (
    <section>
      <h2 className={styles.tituloMetrica}>
        Comparación entre organizaciones · {codigo}
      </h2>
      <p className={styles.definicion}>
        Cada fila es una medición, con su periodo. Por ahora sólo se ven las de la organización
        del contexto de trabajo: cruzar organizaciones todavía no está habilitado, así que una
        lista vacía no quiere decir que nadie haya medido. Tampoco es cero.
      </p>
      {cuerpo}
    </section>
  );
}

function Esqueleto() {
  return (
    <div className={styles.esqueleto}>
      <Cargando>Cargando las cifras del territorio…</Cargando>
      {/* Decorativo: el estado lo dice el texto de arriba, una sola vez. */}
      <div aria-hidden="true" className={styles.barras}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} role="presentation" aria-label={undefined} height="1.5rem" />
        ))}
      </div>
    </div>
  );
}

export function CifrasDelTerritorio() {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const claveDeContexto = useClaveDeContexto();

  const leer = useCallback(async () => {
    setEstado({ tipo: 'cargando' });
    try {
      setEstado({ tipo: 'listo', datos: await obtenerCifrasDelTerritorio() });
    } catch (err) {
      const e = err as { status?: number; code?: string } | null;
      if (e?.status === 401) {
        setEstado({ tipo: 'sin_sesion' });
      } else if (e?.status === 403 && e.code === 'VT_CONTEXT_INVALID') {
        setEstado({ tipo: 'sin_contexto' });
      } else if (e?.status === 403) {
        setEstado({ tipo: 'no_observa', mensaje: detalleDelFallo(err) });
      } else {
        setEstado({ tipo: 'fallo', detalle: detalleDelFallo(err) });
      }
    }
  }, []);

  useEffect(() => {
    void leer();
  }, [leer, claveDeContexto]);

  let cuerpo: ReactNode;
  switch (estado.tipo) {
    case 'cargando':
      cuerpo = <Esqueleto />;
      break;
    case 'fallo':
      cuerpo = (
        <FalloDeCarga
          que="No se pudieron cargar las cifras del territorio."
          detalle={estado.detalle}
          onReintentar={() => void leer()}
        />
      );
      break;
    case 'sin_sesion':
      cuerpo = (
        <EmptyState
          icon={<LogIn aria-hidden="true" focusable="false" />}
          headingLevel={2}
          title="Tu sesión terminó"
          description="Vuelve a entrar para ver las cifras del territorio."
        >
          <Link href="/login" {...buttonLinkProps({ variant: 'primary' })}>
            Entrar de nuevo
          </Link>
        </EmptyState>
      );
      break;
    case 'sin_contexto':
      cuerpo = (
        <EmptyState
          icon={<Eye aria-hidden="true" focusable="false" />}
          headingLevel={2}
          title="Elige con qué organización entras"
          description="Las cifras del territorio se leen con el contexto del gobierno regional. Elige ese contexto y vuelve a esta pantalla."
        >
          <Link href="/contexto" {...buttonLinkProps({ variant: 'primary' })}>
            Elegir contexto
          </Link>
        </EmptyState>
      );
      break;
    case 'no_observa':
      cuerpo = (
        <EmptyState
          icon={<Eye aria-hidden="true" focusable="false" />}
          headingLevel={2}
          title="Esta organización no ve las cifras del territorio"
          description={estado.mensaje ?? NO_OBSERVA_POR_DEFECTO}
        >
          <Link href="/indicators" {...buttonLinkProps({ variant: 'secondary' })}>
            Ver los indicadores de tu organización
          </Link>
        </EmptyState>
      );
      break;
    default:
      cuerpo = <Cuerpo datos={estado.datos} />;
  }

  return <div className={styles.contenedor}>{cuerpo}</div>;
}
