/**
 * Financiamiento de un proyecto — M13 dentro de la ficha de M05 (RF-011).
 *
 * Los dos P0 del módulo se cumplen aquí también, y no por repetición: una
 * interfaz puede respetar el servidor y romper la DISTINCIÓN. Si una estimación
 * y un resultado oficial se pintan iguales, quien mira no sabe cuál de los dos
 * puede citar en una reunión.
 *
 * Van en dos bloques separados, con etiquetas distintas, y sólo el oficial lleva
 * enlace a SU publicación. Ésa es la diferencia visible entre las dos cosas: una
 * se puede comprobar.
 *
 * ─── Lo que este ciclo añadió, y por qué ────────────────────────────────────
 *
 * 1. RF-008/RF-010/RF-011 tienen interfaz. Antes la sección era de SÓLO LECTURA:
 *    `services/funding.ts` exportaba `createApplication`, `submitApplication` y
 *    `recordResult`, y no las llamaba ningún componente. La única forma de
 *    registrar una entrega o un resultado era hablarle al API a mano.
 *
 * 2. RF-002/RF-003 se muestran. El API ya mandaba el instrumento, y desde este
 *    ciclo manda también la dirección oficial de la convocatoria: la pantalla
 *    los tiraba. El requisito se cumplía guardando y se incumplía mostrando.
 *
 * 3. Las fechas ya no se corren un día. Ver `formatDay` en services/funding.ts.
 *
 * ─── Dónde NO se puso un enlace, a propósito ────────────────────────────────
 *
 * La fila de una estimación sigue SIN ningún enlace, ni siquiera a la
 * convocatoria. Un enlace se lee como «esto se puede comprobar», y una
 * estimación no lo es: es justo lo que el P0 separa. La dirección oficial de la
 * convocatoria se enseña en la postulación —que sí es un hecho— y en /funding.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Input, RequiredLegend, Select } from '@vt/ui';
import {
  listPrescreens,
  listCriteria,
  listApplications,
  listCalls,
  createApplication,
  submitApplication,
  recordResult,
  formatDay,
  type FundingPrescreen,
  type PrescreenCriterion,
  type FundingApplication,
  type FundingCall,
} from '@/services/funding';
import {
  prescreenOutcomeLabel,
  prescreenOriginLabel,
  criterionStatusLabel,
  officialResultLabel,
  applicationStatusLabel,
} from '@/services/labels';
import { Badge } from './Badge';
import { FundingChecklist } from './FundingChecklist';
import { FundingParties } from './FundingParties';
import { FundingPrescreenForm } from './FundingPrescreenForm';
import { AltaDesplegable } from './AltaDesplegable';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';

/**
 * RF-011. El vocabulario oficial, y SÓLO el oficial. Que esta lista esté escrita
 * a mano aquí y no se derive de nada es deliberado: si alguien quisiera añadir
 * «aprobado» tendría que escribirlo, verlo, y toparse con el 400 del API que le
 * explica que ésa es la palabra de una decisión y no la de una estimación.
 */
const RESULTADOS_OFICIALES = [
  { value: 'adjudicado', label: 'Adjudicado' },
  { value: 'no_adjudicado', label: 'No adjudicado' },
  { value: 'desistido', label: 'Desistido' },
];

const hoy = () => {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${String(d.getDate()).padStart(2, '0')}`;
};

export function ProjectFunding({ projectId }: { projectId: string }) {
  const [preevaluaciones, setPreevaluaciones] = useState<FundingPrescreen[]>([]);
  /** Por estimación. `null` = no se pudieron leer, que no es «sin criterios». */
  const [criterios, setCriterios] = useState<Record<string, PrescreenCriterion[] | null>>({});
  const [postulaciones, setPostulaciones] = useState<FundingApplication[]>([]);
  /**
   * El catálogo de convocatorias abiertas. `null` = no se pudo leer (#310): con
   * `[]` la sección decía «No hay convocatorias abiertas en el catálogo», que
   * es una afirmación sobre el catálogo y no sobre la consulta.
   */
  const [convocatorias, setConvocatorias] = useState<FundingCall[] | null>([]);
  /** La carga de la sección falló: ni filas ni vacío. */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  /** Qué formulario está abierto: 'nueva' | `entrega:<id>` | `resultado:<id>`. */
  const [abierto, setAbierto] = useState<string | null>(null);

  const [callId, setCallId] = useState('');
  const [titulo, setTitulo] = useState('');
  const [fechaEntrega, setFechaEntrega] = useState(hoy());
  const [folio, setFolio] = useState('');
  const [resultado, setResultado] = useState('adjudicado');
  const [fuenteResultado, setFuenteResultado] = useState('');
  const [fechaVerificacion, setFechaVerificacion] = useState(hoy());

  const recargar = useCallback(async () => {
    const [pre, apps] = await Promise.all([
      listPrescreens('project', projectId),
      listApplications(projectId),
    ]);
    setPreevaluaciones(pre);
    setPostulaciones(apps);

    const pares = await Promise.all(
      pre.map(async (p) => [p.id, await listCriteria(p.id).catch(() => null)] as const),
    );
    setCriterios(Object.fromEntries(pares));
  }, [projectId]);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await recargar();
      // El catálogo es común y de lectura para todos. Si esta llamada falla,
      // la sección sigue sirviendo para todo lo demás y sólo se pierde «abrir
      // postulación»: no se tumba la pantalla por eso. Pero se RECUERDA que
      // falló, para no decir que el catálogo está vacío.
      setConvocatorias(
        await listCalls(undefined, true)
          .then((r) => r.convocatorias)
          .catch(() => null),
      );
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
  }, [recargar]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const accion = async (fn: () => Promise<unknown>, exito: string) => {
    setError(null);
    setAviso(null);
    setGuardando(true);
    try {
      await fn();
      await recargar();
      setAbierto(null);
      setAviso(exito);
    } catch (err) {
      // El mensaje del API explica la REGLA —«un resultado oficial necesita la
      // dirección donde se publicó»— mejor de lo que puede hacerlo esta
      // pantalla, así que se muestra tal cual y no se resume a «error».
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    } finally {
      setGuardando(false);
    }
  };

  if (loading) return <Cargando>Cargando financiamiento…</Cargando>;

  // Sin poder leer lo que ya hay no se ofrece dar de alta encima: la persona
  // no puede ver si lo que va a registrar ya existe.
  if (fallo) {
    return (
      <FalloDeCarga
        que="No se pudo cargar el financiamiento de este proyecto."
        detalle={fallo.detalle}
        onReintentar={() => void cargar()}
      />
    );
  }

  const convocatoriasLeidas = convocatorias ?? [];

  /*
   * #229: el alta de postulación se comporta como las demás de la ficha
   * (AltaDesplegable): foco al primer campo al abrir, de vuelta al botón al
   * cancelar o guardar, y el error del API dentro del formulario, que no se
   * cierra. Antes el botón desaparecía al abrir y el foco caía a `BODY`.
   */
  const nuevaPostulacion = (
    <div>
      <AltaDesplegable
        id="alta-postulacion"
        abrir="Abrir postulación"
        enviar="Guardar postulación"
        exito="Postulación abierta. Se prepara aquí y se presenta fuera."
        abrirDeshabilitado={convocatoriasLeidas.length === 0}
        enviarDeshabilitado={!callId || !titulo.trim()}
        disposicion="columna"
        onEnviar={async () => {
          await createApplication(callId, { title: titulo.trim(), projectId });
          setCallId('');
          setTitulo('');
          setError(null);
          setAviso(null);
          try {
            await recargar();
          } catch {
            setError('Se guardó, pero no se pudo volver a cargar la lista. Recarga la página para verla.');
          }
        }}
      >
          <Select
            id="nueva-postulacion-convocatoria"
            label="Convocatoria"
            value={callId}
            onChange={(e) => setCallId(e.target.value)}
            required
            options={[
              { value: '', label: 'Elige una convocatoria abierta' },
              ...convocatoriasLeidas.map((c) => ({
                value: c.id,
                label: `${c.name}${c.sourceName ? ` · ${c.sourceName}` : ''}`,
              })),
            ]}
          />
          <Input
            id="nueva-postulacion-titulo"
            label="Título de la postulación"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            required
          />
      </AltaDesplegable>
      {convocatorias === null ? (
        <FalloDeCarga
          tono="nota"
          que="No se pudo cargar el catálogo de convocatorias, así que ahora no se puede abrir una postulación ni registrar una estimación."
          onReintentar={() => void cargar()}
        />
      ) : (
        convocatorias.length === 0 && (
          <p className={propio.meta}>
            No hay convocatorias abiertas en el catálogo. Lo mantiene la Secretaría
            Técnica regional.
          </p>
        )
      )}
    </div>
  );

  /**
   * RF-005. El formulario de pre-evaluación va JUNTO al de abrir postulación y
   * no dentro de la lista de estimaciones: estimar no es una acción sobre
   * ninguna de las filas de arriba. Y va en los dos estados de la sección —con
   * filas y sin ellas—, porque el proyecto que más necesita una estimación es
   * justamente el que todavía no tiene ninguna.
   */
  const bloqueDeAcciones = (
    <>
      {nuevaPostulacion}
      <FundingPrescreenForm
        subjectType="project"
        subjectId={projectId}
        calls={convocatoriasLeidas}
        catalogoSinLeer={convocatorias === null}
        onRegistered={recargar}
      />
    </>
  );

  const avisos = (
    <>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      {aviso && (
        <p className={propio.aviso} role="status">
          {aviso}
        </p>
      )}
    </>
  );

  const vacio = preevaluaciones.length === 0 && postulaciones.length === 0;

  /*
   * UN solo árbol, con las altas siempre en el mismo sitio (#229, QA en
   * Chrome). Antes había dos `return` —uno para la sección vacía y otro con
   * filas— y el primer alta de un proyecto pasaba de uno a otro: React
   * desmontaba las AltaDesplegable y con ellas su aviso y su foco, que caía a
   * BODY aunque el API hubiera respondido 201. Lo que cambia (vacío o lista)
   * es un hermano condicional; `bloqueDeAcciones` no se mueve.
   */
  return (
    <div>
      {avisos}

      {vacio ? (
        <div className={styles.empty}>
          <p>Todavía no hay financiamiento asociado a este proyecto</p>
          <p className={styles.emptyHint}>
            Una pre-evaluación estima si encaja con una convocatoria; no decide nada.
            La postulación se presenta fuera de aquí y su resultado se registra con
            la dirección donde se publicó.
          </p>
        </div>
      ) : (
        <>
      {preevaluaciones.length > 0 && (
        <>
          <p className={propio.aviso}>
            {/* Dicho una vez arriba y otra en cada fila: quien llega por un
                enlace directo a media pantalla también tiene que leerlo. */}
            Estimaciones. <strong>No vinculan a nadie</strong> y no sustituyen la
            evaluación de quien financia.
          </p>
          <ul className={propio.lista}>
            {preevaluaciones.map((p) => (
              <li key={p.id} className={propio.fila} data-testid={`pre-${p.id}`}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>{p.callName}</span>
                  <span className={propio.fundamento}>{p.rationale}</span>
                  <span className={propio.meta}>
                    {prescreenOriginLabel(p.origin)} · {formatDay(p.createdAt.slice(0, 10))}
                    {criterios[p.id] === null && ' · No se pudieron leer sus criterios'}
                    {(criterios[p.id] ?? []).length > 0 &&
                      ` · ${(criterios[p.id] ?? [])
                        .map((c) => `${c.label}: ${criterionStatusLabel(c.status)}`)
                        .join(' · ')}`}
                  </span>
                </span>
                <span className={propio.acciones}>
                  <Badge status="draft">{prescreenOutcomeLabel(p.outcome)}</Badge>
                  {/* La etiqueta va en la fila, no sólo en la cabecera. */}
                  <span className={propio.meta}>No vinculante</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {postulaciones.length > 0 && (
        <ul className={propio.lista}>
          {postulaciones.map((a) => (
            <li key={a.id} className={propio.fila} data-testid={`app-${a.id}`}>
              <span className={propio.texto}>
                <span className={propio.titulo}>
                  {a.title} · {a.callName}
                </span>
                {/* RF-002. El instrumento es la figura permanente y la
                    convocatoria una apertura suya: sin el primero, «postulamos
                    al Voucher» no dice a cuál de las cinco aperturas. Salía del
                    API y esta pantalla lo tiraba. */}
                {a.instrumentName && (
                  <span className={propio.meta}>Instrumento: {a.instrumentName}</span>
                )}
                {/* El estado va en la insignia de la derecha, no aquí: decirlo
                    dos veces en la misma fila hace que se lea ninguna. */}
                <span className={propio.meta}>
                  {a.submittedOn ? `Entregada el ${formatDay(a.submittedOn)}` : 'Aún sin entregar'}
                  {a.submissionRef ? ` · folio ${a.submissionRef}` : ''}
                  {a.callCloseOn ? ` · la convocatoria cierra el ${formatDay(a.callCloseOn)}` : ''}
                </span>
                {/* RF-003. De dónde salió la convocatoria y cuándo se comprobó.
                    Sin esto es un rumor, y quien prepara la postulación no
                    tiene a dónde ir a mirar las bases. */}
                {a.callOfficialUrl && (
                  <span className={propio.meta}>
                    <a
                      href={a.callOfficialUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.titleLink}
                    >
                      Bases de la convocatoria
                    </a>
                    {a.callVerifiedOn ? ` · comprobadas el ${formatDay(a.callVerifiedOn)}` : ''}
                  </span>
                )}

                {/* RF-010. La presentación ocurre FUERA; esto registra que
                    ocurrió y con qué folio. */}
                {a.status === 'preparacion' && abierto === `entrega:${a.id}` && (
                  <form
                    className={propio.formulario}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void accion(
                        () => submitApplication(a.id, fechaEntrega, folio.trim() || undefined),
                        'Entrega registrada. La postulación se presentó fuera de aquí.',
                      );
                    }}
                  >
                    <RequiredLegend />
                    <Input
                      id={`entrega-fecha-${a.id}`}
                      label="Fecha en que se presentó"
                      type="date"
                      value={fechaEntrega}
                      onChange={(e) => setFechaEntrega(e.target.value)}
                      required
                    />
                    <Input
                      id={`entrega-folio-${a.id}`}
                      label="Folio o número de ingreso (si lo hay)"
                      value={folio}
                      onChange={(e) => setFolio(e.target.value)}
                    />
                    <div className={propio.acciones}>
                      <Button type="submit" disabled={guardando}>
                        Registrar entrega
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => setAbierto(null)}>
                        Cancelar
                      </Button>
                    </div>
                  </form>
                )}

                {/* RF-011 y la otra mitad del P0: fuente y fecha, o no hay
                    resultado. Ni el formulario ni el API dejan guardar sin las
                    dos. */}
                {a.status === 'presentada' && abierto === `resultado:${a.id}` && (
                  <form
                    className={propio.formulario}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void accion(
                        () =>
                          recordResult(a.id, resultado, fuenteResultado.trim(), fechaVerificacion),
                        'Resultado oficial registrado con su fuente.',
                      );
                    }}
                  >
                    <p className={propio.meta}>
                      Un resultado oficial se copia de donde se publicó. Una estimación
                      no puede rellenar esto.
                    </p>
                    <RequiredLegend />
                    <Select
                      id={`resultado-tipo-${a.id}`}
                      label="Resultado publicado"
                      value={resultado}
                      onChange={(e) => setResultado(e.target.value)}
                      options={RESULTADOS_OFICIALES}
                    />
                    <Input
                      id={`resultado-fuente-${a.id}`}
                      label="Dirección donde se publicó"
                      type="url"
                      placeholder="https://…"
                      value={fuenteResultado}
                      onChange={(e) => setFuenteResultado(e.target.value)}
                      required
                    />
                    <Input
                      id={`resultado-fecha-${a.id}`}
                      label="Fecha en que se comprobó"
                      type="date"
                      value={fechaVerificacion}
                      onChange={(e) => setFechaVerificacion(e.target.value)}
                      required
                    />
                    <div className={propio.acciones}>
                      <Button type="submit" disabled={guardando || !fuenteResultado.trim()}>
                        Registrar resultado oficial
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => setAbierto(null)}>
                        Cancelar
                      </Button>
                    </div>
                  </form>
                )}
                {/* RF-009 y RF-013. Van DENTRO de la fila de su postulación
                    porque son trabajo de esa postulación y de ninguna otra: un
                    bloque suelto abajo obligaría a recordar de cuál de las tres
                    se está hablando. La checklist primero —es lo que se mira a
                    diario— y quién participa después. */}
                <FundingChecklist applicationId={a.id} />
                <FundingParties applicationId={a.id} />
              </span>

              <span className={propio.acciones}>
                {a.officialResult ? (
                  <>
                    <Badge status={a.officialResult === 'adjudicado' ? 'converted' : 'draft'}>
                      {officialResultLabel(a.officialResult)}
                    </Badge>
                    {/* El resultado oficial lleva enlace a SU publicación: es lo
                        que se puede comprobar, y es lo que lo distingue de una
                        estimación. */}
                    {a.resultSourceUrl && (
                      <a
                        href={a.resultSourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.titleLink}
                      >
                        Resultado oficial ({formatDay(a.resultVerifiedOn)})
                      </a>
                    )}
                  </>
                ) : (
                  <>
                    <Badge status="draft">{applicationStatusLabel(a.status)}</Badge>
                    {a.status === 'preparacion' && abierto !== `entrega:${a.id}` && (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setAbierto(`entrega:${a.id}`);
                          setFechaEntrega(hoy());
                          setFolio('');
                        }}
                      >
                        Registrar entrega
                      </Button>
                    )}
                    {a.status === 'presentada' && abierto !== `resultado:${a.id}` && (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setAbierto(`resultado:${a.id}`);
                          setResultado('adjudicado');
                          setFuenteResultado('');
                          setFechaVerificacion(hoy());
                        }}
                      >
                        Registrar resultado oficial
                      </Button>
                    )}
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
        </>
      )}

      {bloqueDeAcciones}
    </div>
  );
}
