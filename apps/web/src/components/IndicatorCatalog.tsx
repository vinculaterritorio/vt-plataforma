/**
 * Catálogo de indicadores — M10 RF-005.
 *
 * Dos obligaciones que ninguna otra pantalla del sistema tiene:
 *
 * 1. **Una fórmula propuesta se rotula como propuesta.** Las trece del catálogo
 *    esperan la firma del dueño de analítica (P-03, `data/metricas.md`). Una
 *    cifra que alguien cita en una reunión sin saber que su fórmula no está
 *    acordada es peor que no dar la cifra: la discusión se vuelve sobre el
 *    número en vez de sobre cómo se calculó.
 *
 * 2. **Las negativas de agregación se leen como explicaciones.** «Esto no se
 *    puede sumar porque son medianas» es información útil, y pintarla como un
 *    fallo enseña a la gente a ignorarla. El API responde 200 con el motivo
 *    precisamente para eso.
 *
 * Y una regla de presentación que viene de `data/dimensiones.md` §2 regla 6:
 * ningún agregado se rotula como «resultado». Hasta que exista metodología de
 * atribución (M-15, [VACÍO]) lo único honesto es decir qué se contó.
 */

'use client';

import { useEffect, useState } from 'react';
import {
  listDefinitions,
  getAggregate,
  getSeries,
  type IndicatorDefinition,
  type IndicatorMeasurement,
  type Aggregate,
  registrarMedicion,
} from '@/services/indicator-catalog';
import { Badge } from './Badge';
import { MIN_FUENTE_MEDICION } from '@vt/contracts';
import { NotaDelMinimo, avisoDelMinimo, esCorto } from './NotaDelMinimo';
import styles from './NeedsList.module.css';
import { Button, Input, RequiredLegend, Select } from '@vt/ui';
import propio from './IndicatorCatalog.module.css';
import { Cargando } from './Cargando';

/** Un valor ausente no es 0: 0 sería una medición que nadie hizo. */
function textoDeLaSerie(valor: number | null): string {
  if (valor === null) return 'sin dato';
  return Number(valor).toLocaleString('es-CL');
}

/** Formatea según la unidad. Una tasa sin su denominador no se puede juzgar. */
function cifra(a: Aggregate | undefined): { texto: string; apoyo: string | null } {
  if (!a || !a.ok) return { texto: '—', apoyo: null };
  if (a.unit === 'tasa' || a.unit === 'porcentaje') {
    const pct = (Number(a.value) * 100).toLocaleString('es-CL', {
      maximumFractionDigits: 1,
    });
    return {
      texto: `${pct} %`,
      // 1 de 10 y 1000 de 10 000 dan el mismo porcentaje y no merecen la misma
      // confianza. El denominador va siempre a la vista.
      apoyo: a.denominator == null ? null : `sobre ${Number(a.denominator).toLocaleString('es-CL')}`,
    };
  }
  return {
    texto: Number(a.value).toLocaleString('es-CL'),
    apoyo: a.parts && a.parts > 1 ? `${a.parts} mediciones` : null,
  };
}

export function IndicatorCatalog() {
  const [defs, setDefs] = useState<IndicatorDefinition[]>([]);
  const [agregados, setAgregados] = useState<Record<string, Aggregate>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /*
   * EL FORMULARIO DE MEDICIÓN — M10 RF-002/RF-003.
   *
   * `POST /indicators/measurements` existía desde M10 y NINGUNA pantalla lo
   * alcanzaba: este catálogo ENSEÑABA los indicadores y no había manera de
   * alimentarlos. Un tablero que sólo se rellena con `curl` es un tablero que se
   * queda vacío, y entonces las cifras que enseña son todas «sin datos».
   */
  const [codigo, setCodigo] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [valor, setValor] = useState('');
  const [fuente, setFuente] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [serie, setSerie] = useState<IndicatorMeasurement[] | null>(null);
  const [serieFallo, setSerieFallo] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const lista = await listDefinitions();
        setDefs(lista);
        setError(null);

        // Cada agregado por separado y tolerante: que uno falle no puede dejar
        // el tablero entero en blanco.
        const pares = await Promise.all(
          lista.map(async (d) => {
            try {
              return [d.code, await getAggregate(d.code)] as const;
            } catch {
              return [d.code, { ok: false, reason: 'No se pudo calcular.' }] as const;
            }
          }),
        );
        setAgregados(Object.fromEntries(pares));
      } catch (err) {
        // Esto SÍ es un error: el catálogo no se pudo leer.
        setError(err instanceof Error ? err.message : 'No se pudo cargar el catálogo.');
        setDefs([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const alimentables = defs.filter((d) => d.status !== 'retirada' && d.scopeLevel !== 'plataforma');
  const codigoElegido = alimentables.some((d) => d.code === codigo)
    ? codigo
    : (alimentables[0]?.code ?? '');

  useEffect(() => {
    if (!codigoElegido) return;
    let vigente = true;
    setSerie(null);
    setSerieFallo(null);
    getSeries(codigoElegido)
      .then((filas) => {
        if (vigente) setSerie(filas);
      })
      .catch((err: unknown) => {
        if (!vigente) return;
        setSerie(null);
        setSerieFallo(err instanceof Error ? err.message : 'No se pudo cargar la serie.');
      });
    return () => {
      vigente = false;
    };
  }, [codigoElegido]);

  if (loading) return <Cargando>Cargando indicadores…</Cargando>;

  if (error) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (defs.length === 0) {
    return (
      <div className={styles.empty}>
        <p>No hay indicadores en el catálogo</p>
        <p className={styles.emptyHint}>
          Las definiciones se cargan desde el catálogo acordado. Mientras esté
          vacío no hay nada que medir.
        </p>
      </div>
    );
  }

  const firmadas = defs.filter((d) => d.status === 'firmada').length;

  return (
    <>
      {/* Se CUENTA, no se afirma. La página traía esta frase escrita a mano con
          un «ninguna fórmula está firmada» fijo: el día que se firme la primera,
          el texto seguiría diciendo lo contrario de lo que muestran las
          tarjetas, y ésta es justo la pantalla que no se lo puede permitir. */}
      <p className={propio.resumenFirmas}>
        {firmadas === 0
          ? `Ninguna de las ${defs.length} fórmulas está firmada: hasta que lo estén, estas cifras sirven para discutir el cálculo, no para citarlas.`
          : `${firmadas} de ${defs.length} fórmulas están acordadas. Las demás siguen siendo propuestas: sus cifras sirven para discutir el cálculo, no para citarlas.`}
      </p>
      <ul className={propio.rejilla}>
      {defs.map((d) => {
        const a = agregados[d.code];
        const { texto, apoyo } = cifra(a);
        const sinFirmar = d.status === 'propuesta';
        const retirada = d.status === 'retirada';

        return (
          <li key={d.code} className={propio.tarjeta} data-testid={`ind-${d.code}`}>
            <div className={propio.cabecera}>
              <span className={propio.codigo}>{d.code}</span>
              {retirada ? (
                // Retirada es final (0114): ni propuesta ni acordada. Sus cifras
                // no se citan.
                <Badge status="archived">Fórmula retirada</Badge>
              ) : sinFirmar ? (
                // No es decoración: es lo que impide que la cifra se cite como
                // acordada. Ver la cabecera del archivo.
                <Badge status="draft">Fórmula propuesta, sin firmar</Badge>
              ) : (
                // Y la acordada lo dice EN POSITIVO. Distinguir por la AUSENCIA
                // de un aviso obliga a tener las dos tarjetas delante: con una
                // sola a la vista no se sabe si está acordada o si el aviso no
                // llegó a pintarse.
                <Badge status="success">
                  Fórmula acordada
                  {d.signedAt ? `, ${new Date(d.signedAt).toLocaleDateString('es-CL')}` : ''}
                </Badge>
              )}
            </div>

            <h3 className={propio.nombre}>{d.name}</h3>

            <p className={propio.valor}>
              {texto}
              {apoyo && <span className={propio.apoyo}> · {apoyo}</span>}
            </p>

            {/* La negativa va aquí, en el sitio del número, y con el mismo tono
                que el resto: es una explicación, no un fallo. */}
            {a && !a.ok && <p className={propio.motivo}>{a.reason}</p>}

            {d.description && <p className={propio.formula}>{d.description}</p>}
            {(d.formulaNumerator || d.sourceRef) && (
              <details className={propio.detalle}>
                <summary>Detalle del cálculo y fuente</summary>
                {d.formulaNumerator && (
              <p className={propio.formula}>
                {d.formulaNumerator}
                {d.formulaDenominator ? ` ÷ ${d.formulaDenominator}` : ''}
              </p>
                )}
                {d.sourceRef && <p className={propio.pie}>{d.sourceRef}</p>}
              </details>
            )}

            <p className={propio.pie}>
              {d.windowLabel}
            </p>
          </li>
        );
      })}
      </ul>

      {codigoElegido ? (
        <section className={propio.serie} aria-labelledby="serie-titulo">
          <h3 id="serie-titulo" className={propio.nombre}>
            Serie de tu organización · {codigoElegido}
          </h3>
          <p className={propio.pie}>
            Son las mediciones de tu organización. Esta pantalla no compara con las demás.
          </p>
          {serieFallo ? (
            <p className={propio.motivo} role="alert">
              No se pudo cargar la serie. {serieFallo}
            </p>
          ) : serie === null ? (
            <p className={propio.pie}>Cargando la serie…</p>
          ) : serie.length === 0 ? (
            <p className={propio.pie}>Todavía no hay mediciones de tu organización para este indicador.</p>
          ) : (
            <ul className={propio.serieLista}>
              {serie.map((fila) => (
                <li key={fila.id}>
                  {fila.periodStart} a {fila.periodEnd}: {textoDeLaSerie(fila.value)}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {/*
        SÓLO LOS QUE SE PUEDEN ALIMENTAR DE VERDAD.

        Un indicador `retirada` no admite mediciones nuevas, y uno de nivel
        `plataforma` lo calcula un proceso por lotes: publicarlo desde una sesión
        con contexto dejaría que cualquier institución pusiera una cifra a nombre de
        todas. Las dos cosas las rechaza el servidor con su motivo; ofrecerlas aquí
        sería un desplegable lleno de opciones que van a fallar.
      */}
      {alimentables.length > 0 ? (
        <form
          className={propio.medicion}
          onSubmit={async (e) => {
            e.preventDefault();
            // Una medición a la vez: el envío puede llegar sin pasar por el botón (#338).
            if (guardando) return;
            setAviso(null);
            if (esCorto(fuente, MIN_FUENTE_MEDICION)) {
              setFallo(avisoDelMinimo('De dónde sale la cifra', MIN_FUENTE_MEDICION));
              return;
            }
            // Reparo de QA (29-09): `Number('')` es 0 y el API lo acepta, así que
            // un valor en blanco se guardaba como un cero que nadie midió.
            if (valor.trim() === '' || !Number.isFinite(Number(valor))) {
              setFallo('Escribe el valor de la medición. En blanco se guardaría un cero que nadie midió.');
              return;
            }
            setGuardando(true);
            setFallo(null);
            try {
              await registrarMedicion({
                code: codigoElegido,
                periodStart: desde,
                periodEnd: hasta,
                value: Number(valor),
                source: fuente,
              });
              setAviso(`Medición de ${codigoElegido} registrada. La cifra del tablero se recalcula al recargar.`);
              setValor('');
              setFuente('');
            } catch (err) {
              setFallo(err instanceof Error ? err.message : 'No se pudo registrar la medición.');
            } finally {
              setGuardando(false);
            }
          }}
        >
          <h3 className={propio.nombre}>Registrar una medición</h3>
          <RequiredLegend />

          <Select
            id="med-codigo"
            label="Indicador"
            value={codigoElegido}
            onChange={(e) => setCodigo(e.target.value)}
            options={alimentables.map((d) => ({ value: d.code, label: `${d.code} · ${d.name}` }))}
          />
          <Input
            id="med-desde"
            label="Desde"
            type="date"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            required
          />
          <Input
            id="med-hasta"
            label="Hasta"
            type="date"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            required
          />
          <Input
            id="med-valor"
            label="Valor"
            type="number"
            step="any"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            required
          />
          {/*
            La fuente es OBLIGATORIA y el servidor la exige con su motivo: «una
            cifra sin fuente no se puede auditar ni rehacer». Se dice aquí para que
            no parezca burocracia cuando el servidor la rechace.
          */}
          <Input
            id="med-fuente"
            label="De dónde sale"
            value={fuente}
            onChange={(e) => setFuente(e.target.value)}
            required
            // #280: el mínimo sale del contrato (`MIN_FUENTE_MEDICION`), no de un
            // `minLength` con el tres escrito a mano, que no se anunciaba ni se medía recortado.
            aria-describedby={esCorto(fuente, MIN_FUENTE_MEDICION) ? 'med-fuente-motivo' : undefined}
          />
          {esCorto(fuente, MIN_FUENTE_MEDICION) && (
            <NotaDelMinimo
              id="med-fuente-motivo"
              minimo={MIN_FUENTE_MEDICION}
              para="registrar la medición"
            />
          )}
          <p className={propio.pie}>
            Una cifra sin decir de dónde sale no se puede auditar ni rehacer, así que
            no se guarda sin ello.
          </p>

          {fallo && (
            <p className={propio.motivo} role="alert">
              {fallo}
            </p>
          )}
          {aviso && (
            <p className={propio.pie} role="status">
              {aviso}
            </p>
          )}

          <Button
            type="submit"
            loading={guardando}
            disabled={esCorto(fuente, MIN_FUENTE_MEDICION)}
            aria-describedby={esCorto(fuente, MIN_FUENTE_MEDICION) ? 'med-fuente-motivo' : undefined}
          >
            Registrar medición
          </Button>
        </form>
      ) : null}
    </>
  );
}
