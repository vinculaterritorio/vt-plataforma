/**
 * Prácticas y tesis — M07.
 *
 * La regla de esta pantalla es una: **no ofrecer lo que el API va a rechazar**.
 * Descubrir una regla a base de errores es una forma mala de aprenderla, y en
 * M07 las reglas son sobre quién decide sobre quién.
 *
 *  - Publicar y seleccionar sólo se ofrecen a quien publicó la oportunidad. La
 *    institución que acompaña a la postulante la VE —eso es RF-009— y no elige
 *    por la empresa; ofrecerle el botón enseñaría lo contrario.
 *  - Una oportunidad con el plazo vencido se muestra cerrada y no ofrece
 *    postular. Aceptar tarde crea una expectativa que nadie va a cumplir, y
 *    ofrecerlo para luego rechazarlo es la peor de las dos opciones.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { Button, EmptyState, Input, Select, Textarea } from '@vt/ui';
import { Briefcase } from 'lucide-react';
import {
  listOpportunities,
  createOpportunity,
  publishOpportunity,
  listApplications,
  selectApplication,
  discardApplication,
  createAssignment,
  listAssignments,
  listCheckpoints,
  createCheckpoint,
  closeAssignment,
  type Opportunity,
  type Application,
  type Assignment,
  type Checkpoint,
} from '@/services/internships';
import {
  internshipKindLabel,
  internshipStatusLabel,
  applicationStatusM07Label,
} from '@/services/labels';
import { Badge } from './Badge';
import { BloqueAlta } from './BloqueAlta';
import {
  MIN_MOTIVO_DESCARTE_POSTULACION,
  MIN_NOTA_CIERRE_PRACTICA,
  MIN_RESUMEN_SEGUIMIENTO,
} from '@vt/contracts';
import { NotaDelMinimo, avisoDelMinimo, esCorto } from './NotaDelMinimo';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';
// El plazo es un DÍA (`AAAA-MM-DD`) desde #285: `new Date` lo correría a la
// víspera en Chile.
import { fechaDeCalendario } from '@/lib/fechaDeCalendario';
import { useAlertaALaVista } from '@/lib/useAlertaALaVista';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';

/** El plazo se compara por día: una práctica que cierra «el 15» admite el 15. */
const plazoCerrado = (o: Opportunity): boolean =>
  o.applicationsCloseOn !== null &&
  o.applicationsCloseOn.slice(0, 10) < new Date().toISOString().slice(0, 10);

const TIPOS_DE_HITO = [
  { value: 'seguimiento', label: 'Seguimiento' },
  { value: 'evaluacion_intermedia', label: 'Evaluación intermedia' },
  { value: 'evaluacion_final', label: 'Evaluación final' },
] as const;

const CIERRES = [
  { value: 'completada', label: 'Completada' },
  { value: 'interrumpida', label: 'Interrumpida' },
] as const;

const estadoDeAsignacion = (status: string): string =>
  CIERRES.find((c) => c.value === status)?.label ?? (status === 'en_curso' ? 'En curso' : status);

/**
 * `puedeGestionar` es `internship.manage`. Hoy cualquier membresía con contexto
 * lo tiene; quien sólo tiene `internship.view` ve asignaciones e hitos y no
 * asigna ni cierra. La página lo pasa en true porque el guard no distingue roles.
 */
export function InternshipsList({
  organizationId,
  puedeGestionar = true,
}: {
  organizationId: string;
  puedeGestionar?: boolean;
}) {
  const [oportunidades, setOportunidades] = useState<Opportunity[]>([]);
  /** Cuantos hay en total. `null` es «no lo se», y no es cero. */
  const [totalOportunidades, setTotalOportunidades] = useState<number | null>(null);
  /**
   * Postulaciones por oportunidad. El valor `null` significa «no se pudieron
   * leer», y NO es lo mismo que un array vacío, que significa «nadie postuló».
   * Confundirlos puede hacer que alguien cierre una oportunidad creyendo que
   * no interesó a nadie.
   */
  const [postulaciones, setPostulaciones] = useState<Record<string, Application[] | null>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useAlertaALaVista(error);
  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState('practica');
  const [publicando, setPublicando] = useState<string | null>(null);
  /*
   * El motivo por el que se descarta una postulación se pedía con
   * `window.prompt`: un cuadro del sistema operativo, sin tokens ni foco
   * gobernado, que además aceptaba una cadena vacía —«Descartar» sin motivo es
   * justo lo que la frase del cuadro decía que no debía pasar—. Se pide ahora
   * en la propia fila, como el plazo de publicación.
   */
  const [descartando, setDescartando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [plazo, setPlazo] = useState('');
  const [asignaciones, setAsignaciones] = useState<Assignment[] | null>(null);
  const [hitos, setHitos] = useState<Record<string, Checkpoint[] | null>>({});
  const [falloAsignaciones, setFalloAsignaciones] = useState<{ detalle: string | null } | null>(null);
  const [asignando, setAsignando] = useState<string | null>(null);
  const [inicio, setInicio] = useState('');
  const [fin, setFin] = useState('');
  const [tutor, setTutor] = useState('');
  const [hitoDe, setHitoDe] = useState<string | null>(null);
  const [fechaHito, setFechaHito] = useState('');
  const [tipoHito, setTipoHito] = useState('seguimiento');
  const [resumenHito, setResumenHito] = useState('');
  const [notaHito, setNotaHito] = useState('');
  const [cerrando, setCerrando] = useState<string | null>(null);
  const [estadoCierre, setEstadoCierre] = useState('completada');
  const [notaCierre, setNotaCierre] = useState('');
  const [confirmandoCierre, setConfirmandoCierre] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    const { oportunidades: lista, total } = await listOpportunities();
    setTotalOportunidades(total);
    setOportunidades(lista);
    const pares = await Promise.all(
      // Que no se puedan leer las postulaciones de una no debe esconder el resto,
      // y eso sigue siendo cierto. Lo que cambia es que el fallo se RECUERDA:
      // antes se guardaba un array vacío y la oportunidad se veía igual que una
      // a la que no postuló nadie.
      lista.map(async (o) => [o.id, await listApplications(o.id).catch(() => null)] as const),
    );
    setPostulaciones(Object.fromEntries(pares));
  }, []);

  /**
   * La carga falló. Es una RAMA, no un aviso encima de la lista (#310): antes
   * se pintaban a la vez el error y el texto de vacío, y el segundo afirmaba
   * «no hay» sobre algo que no se había podido leer.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);

  const cargarAsignaciones = useCallback(async () => {
    try {
      const lista = await listAssignments();
      setAsignaciones(lista);
      const pares = await Promise.all(
        lista.map(async (a) => [a.id, await listCheckpoints(a.id).catch(() => null)] as const),
      );
      setHitos(Object.fromEntries(pares));
      setFalloAsignaciones(null);
    } catch (err) {
      setAsignaciones(null);
      setFalloAsignaciones({ detalle: detalleDelFallo(err) });
    }
  }, []);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await recargar();
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    }
    await cargarAsignaciones();
    setLoading(false);
  }, [recargar, cargarAsignaciones]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await recargar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  if (loading) return <Cargando>Cargando oportunidades…</Cargando>;

  return (
    <div>
      {/* #289: enfocable y traída a la vista; el formulario que la provoca
          vive en una fila, muy por debajo. */}
      {error && (
        <div ref={errorRef} tabIndex={-1} className={styles.error} role="alert">
          {error}
        </div>
      )}

      {fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar las oportunidades de práctica y tesis."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      ) : oportunidades.length === 0 ? (
        <EmptyState
          headingLevel={2}
          icon={<Briefcase aria-hidden="true" focusable="false" />}
          title="No hay oportunidades de práctica ni tesis"
          description="Aquí se ven las tuyas y las que otras instituciones han publicado. La primera se crea en el bloque de abajo. La postulación todavía no está disponible en la plataforma."
        />
      ) : (
        <>
        <ListaCortada mostradas={oportunidades.length} total={totalOportunidades} tope={TOPE_DEL_LISTADO} />
        <ul className={propio.lista}>
          {oportunidades.map((o) => {
            // Quien publicó gobierna. Todo lo demás se deriva de esto.
            const esMia = o.organizationId === organizationId;
            const cerrada = plazoCerrado(o);
            // `undefined` mientras carga, `null` si falló, array si se leyó.
            const suyas = postulaciones[o.id];
            const noSePudieron = suyas === null;
            const leidas = suyas ?? [];

            return (
              <li key={o.id} className={propio.fila} data-testid={`op-${o.id}`}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>
                    {o.title} · {internshipKindLabel(o.kind)}
                  </span>
                  <span className={propio.meta}>
                    {o.organizationName}
                    {/* La linea lleva la FECHA; el estado vive en la insignia.
                        Decirlo dos veces en la misma fila hace que se lea
                        ninguna —el mismo error que ya cometi en M13—. */}
                    {o.applicationsCloseOn
                      ? cerrada
                        ? ` · cerró el ${fechaDeCalendario(o.applicationsCloseOn)}`
                        : ` · postulaciones hasta el ${fechaDeCalendario(o.applicationsCloseOn)}`
                      : ' · sin plazo definido'}
                    {o.vacancies > 1 ? ` · ${o.vacancies} vacantes` : ''}
                  </span>

                  {noSePudieron && (
                    <span className={propio.fundamento} role="status" data-testid={`post-fallo-${o.id}`}>
                      No se pudieron leer las postulaciones de esta oportunidad.
                    </span>
                  )}

                  {leidas.map((p) => (
                    <span key={p.id} className={propio.fundamento}>
                      {/* #314 g2 (I-30): quien publica no recibe el nombre (ni la
                          motivación) hasta seleccionar; el API manda null y
                          aquí se dice en texto por qué falta, no se deja un
                          hueco que empiece en «·». */}
                      {p.applicantName ?? 'El nombre se muestra al seleccionar'}
                      {p.applicantOrganizationName ? ` · ${p.applicantOrganizationName}` : ''}{' '}
                      <Badge status={p.status === 'seleccionada' ? 'converted' : 'draft'}>
                        {applicationStatusM07Label(p.status)}
                      </Badge>
                      {p.rejectedReason && ` — ${p.rejectedReason}`}
                      {/* Seleccionar y descartar SÓLO para quien publicó. */}
                      {esMia && p.status === 'postulada' && (
                        <>
                          <Button
                            variant="tertiary"
                            onClick={() => accion(() => selectApplication(p.id))}
                          >
                            Seleccionar
                          </Button>
                          <Button
                            variant="tertiary"
                            onClick={() => {
                              setDescartando(p.id);
                              setMotivo('');
                            }}
                          >
                            Descartar
                          </Button>
                        </>
                      )}
                      {/* #280: el mínimo es el del API
                          (`MIN_MOTIVO_DESCARTE_POSTULACION`, 10). Hasta el
                          29-09-2026 se encendía desde el tercer carácter. */}
                      {descartando === p.id && (
                        <form
                          className={propio.formulario}
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION)) {
                              setError(
                                avisoDelMinimo('El motivo del descarte', MIN_MOTIVO_DESCARTE_POSTULACION),
                              );
                              return;
                            }
                            void accion(async () => {
                              await discardApplication(p.id, motivo.trim());
                              setDescartando(null);
                              setMotivo('');
                            });
                          }}
                        >
                          <Input
                            id={`descarte-${p.id}`}
                            required
                            label="Por qué se descarta"
                            size="compact"
                            value={motivo}
                            onChange={(e) => setMotivo(e.target.value)}
                            aria-describedby={
                              esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION)
                                ? `descarte-${p.id}-motivo`
                                : undefined
                            }
                          />
                          {esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION) && (
                            <NotaDelMinimo
                              id={`descarte-${p.id}-motivo`}
                              minimo={MIN_MOTIVO_DESCARTE_POSTULACION}
                              para="descartar la postulación"
                            />
                          )}
                          <Button
                            type="submit"
                            variant="secondary"
                            disabled={esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION)}
                            aria-describedby={
                              esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION)
                                ? `descarte-${p.id}-motivo`
                                : undefined
                            }
                          >
                            Descartar esta postulación
                          </Button>
                          <Button
                            variant="tertiary"
                            onClick={() => {
                              setDescartando(null);
                              setMotivo('');
                            }}
                          >
                            Dejarla como está
                          </Button>
                        </form>
                      )}
                      {puedeGestionar && esMia && p.status === 'seleccionada' && (
                        asignando === p.id ? (
                          <form
                            className={propio.formulario}
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (!inicio) return;
                              void accion(async () => {
                                const respuesta = await createAssignment(p.id, inicio, {
                                  endsOn: fin || undefined,
                                  tutorMembershipId: tutor.trim() || undefined,
                                });
                                // El POST devuelve la fila de la asignación, sin
                                // nombre ni oportunidad (los trae sólo el listado):
                                // se completan con lo que la pantalla ya sabe.
                                const creada = {
                                  ...respuesta,
                                  applicantName: respuesta.applicantName ?? p.applicantName ?? null,
                                  opportunityTitle: respuesta.opportunityTitle ?? o.title,
                                };
                                setAsignaciones((prev) =>
                                  prev?.some((a) => a.id === creada.id) ? prev : [...(prev ?? []), creada],
                                );
                                setAsignando(null);
                                setInicio('');
                                setFin('');
                                setTutor('');
                              });
                            }}
                          >
                            <Input
                              id={`inicio-${p.id}`}
                              required
                              label="Desde cuándo"
                              type="date"
                              size="compact"
                              value={inicio}
                              onChange={(e) => setInicio(e.target.value)}
                            />
                            <Input
                              id={`fin-${p.id}`}
                              label="Hasta cuándo, si ya se sabe"
                              type="date"
                              size="compact"
                              value={fin}
                              onChange={(e) => setFin(e.target.value)}
                            />
                            <Input
                              id={`tutor-${p.id}`}
                              label="Membresía de quien tutoriza, si la hay"
                              size="compact"
                              value={tutor}
                              onChange={(e) => setTutor(e.target.value)}
                            />
                            <Button type="submit" variant="secondary" disabled={!inicio}>
                              Crear la asignación
                            </Button>
                          </form>
                        ) : (
                          <Button
                            variant="tertiary"
                            onClick={() => {
                              setAsignando(p.id);
                              setInicio('');
                              setFin('');
                              setTutor('');
                            }}
                          >
                            Asignar
                          </Button>
                        )
                      )}
                    </span>
                  ))}
                </span>

                <span className={propio.acciones}>
                  <Badge status={o.status === 'publicada' && !cerrada ? 'converted' : 'draft'}>
                    {cerrada ? 'Plazo cerrado' : internshipStatusLabel(o.status)}
                  </Badge>
                  {esMia && o.status === 'borrador' && (
                    <Button variant="secondary" onClick={() => setPublicando(o.id)}>
                      Publicar
                    </Button>
                  )}
                </span>

                {publicando === o.id && (
                  <span className={propio.formulario}>
                    <Input
                      id={`plazo-${o.id}`}
                      required
                      label="Hasta cuándo se puede postular"
                      type="date"
                      size="compact"
                      value={plazo}
                      onChange={(e) => setPlazo(e.target.value)}
                    />
                    <Button
                      variant="secondary"
                      disabled={!plazo}
                      onClick={() =>
                        accion(async () => {
                          await publishOpportunity(o.id, plazo);
                          setPublicando(null);
                          setPlazo('');
                        })
                      }
                    >
                      Publicar con ese plazo
                    </Button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        </>
      )}

      <section aria-labelledby="asignaciones-titulo">
        <h2 id="asignaciones-titulo" className={propio.titulo}>
          Asignaciones
        </h2>
        <p className={propio.meta}>
          Una asignación nace de una postulación seleccionada. Un hito se agrega y no se
          corrige. Cerrar deja constancia de cómo terminó y no se vuelve a abrir.
        </p>
        {falloAsignaciones ? (
          <FalloDeCarga
            que="No se pudieron cargar las asignaciones."
            detalle={falloAsignaciones.detalle}
            onReintentar={() => void cargarAsignaciones()}
          />
        ) : (asignaciones ?? []).length === 0 ? (
          <p>Todavía no hay asignaciones de práctica.</p>
        ) : (
          <ul className={propio.lista}>
            {(asignaciones ?? []).map((a) => {
              const suyos = hitos[a.id];
              const cerrada = a.status !== 'en_curso';
              return (
                <li key={a.id} className={propio.fila} data-testid={`asig-${a.id}`}>
                  <span className={propio.texto}>
                    <span className={propio.titulo}>
                      {a.applicantName ?? 'Postulación seleccionada'}
                      {a.opportunityTitle ? ` · ${a.opportunityTitle}` : ''}
                    </span>
                    <span className={propio.meta}>
                      {estadoDeAsignacion(a.status)}
                      {a.startsOn ? ` · desde ${a.startsOn}` : ''}
                      {a.endsOn ? ` · hasta ${a.endsOn}` : ''}
                    </span>
                    {a.closingNote && <span className={propio.fundamento}>{a.closingNote}</span>}
                    {cerrada && (
                      <span className={propio.fundamento}>
                        Esta asignación está cerrada. No se vuelve a abrir.
                      </span>
                    )}
                    {suyos === null ? (
                      <span className={propio.fundamento} role="status">
                        No se pudieron leer los hitos de esta asignación.
                      </span>
                    ) : (suyos ?? []).length === 0 ? (
                      <span className={propio.fundamento}>Todavía no hay hitos.</span>
                    ) : (
                      <ul>
                        {(suyos ?? []).map((h) => (
                          <li key={h.id}>
                            {h.occurredOn}: {h.summary}
                            {h.score != null ? ` · nota ${h.score}` : ''}
                          </li>
                        ))}
                      </ul>
                    )}
                    {puedeGestionar && !cerrada && hitoDe === a.id && (
                      <form
                        className={propio.formulario}
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (esCorto(resumenHito, MIN_RESUMEN_SEGUIMIENTO) || !fechaHito) {
                            setError(
                              avisoDelMinimo('El hito', MIN_RESUMEN_SEGUIMIENTO),
                            );
                            return;
                          }
                          const nota = notaHito.trim();
                          // El API acepta un entero del 1 al 7. `Number('5,8')`
                          // es NaN, JSON lo manda como null y el hito se
                          // guardaba sin nota y sin aviso (CONTRA de la
                          // integración): se dice antes de enviar.
                          if (nota && !/^[1-7]$/.test(nota)) {
                            setError('La nota es un número entero del 1 al 7, o se deja vacía.');
                            return;
                          }
                          void accion(async () => {
                            const creado = await createCheckpoint(a.id, {
                              occurredOn: fechaHito,
                              kind: tipoHito,
                              summary: resumenHito.trim(),
                              ...(nota ? { score: Number(nota) } : {}),
                            });
                            // `null` es «no se pudieron leer»: un hito nuevo no
                            // dice cuántos había, así que se vuelve a leer.
                            const releidos =
                              hitos[a.id] === null ? await listCheckpoints(a.id).catch(() => null) : undefined;
                            setHitos((prev) => {
                              if (releidos !== undefined) return { ...prev, [a.id]: releidos };
                              const actuales = prev[a.id];
                              if (actuales === null) return prev;
                              if (actuales?.some((h) => h.id === creado.id)) return prev;
                              return { ...prev, [a.id]: [...(actuales ?? []), creado] };
                            });
                            setHitoDe(null);
                            setResumenHito('');
                            setFechaHito('');
                            setNotaHito('');
                          });
                        }}
                      >
                        <Input
                          id={`hito-fecha-${a.id}`}
                          required
                          label="Fecha del hito"
                          type="date"
                          size="compact"
                          value={fechaHito}
                          onChange={(e) => setFechaHito(e.target.value)}
                        />
                        <Select
                          id={`hito-tipo-${a.id}`}
                          label="Tipo"
                          value={tipoHito}
                          onChange={(e) => setTipoHito(e.target.value)}
                          options={TIPOS_DE_HITO.map((t) => ({ value: t.value, label: t.label }))}
                        />
                        <Textarea
                          id={`hito-resumen-${a.id}`}
                          required
                          label="Qué se observó"
                          value={resumenHito}
                          onChange={(e) => setResumenHito(e.target.value)}
                        />
                        {esCorto(resumenHito, MIN_RESUMEN_SEGUIMIENTO) && (
                          <NotaDelMinimo
                            id={`hito-${a.id}-motivo`}
                            minimo={MIN_RESUMEN_SEGUIMIENTO}
                            para="registrar el hito"
                          />
                        )}
                        <Input
                          id={`hito-nota-${a.id}`}
                          label="Nota, si corresponde"
                          size="compact"
                          value={notaHito}
                          onChange={(e) => setNotaHito(e.target.value)}
                        />
                        <Button
                          type="submit"
                          variant="secondary"
                          disabled={esCorto(resumenHito, MIN_RESUMEN_SEGUIMIENTO) || !fechaHito}
                        >
                          Registrar hito
                        </Button>
                      </form>
                    )}
                    {puedeGestionar && !cerrada && confirmandoCierre === a.id && (
                      <div role="group" aria-labelledby={`cierre-${a.id}`}>
                        <p id={`cierre-${a.id}`}>
                          Cerrar deja la práctica como {estadoDeAsignacion(estadoCierre)} y no se
                          vuelve a abrir. La nota queda escrita.
                        </p>
                        <Button
                          variant="secondary"
                          onClick={() =>
                            void accion(async () => {
                              const cerradaAhora = await closeAssignment(a.id, {
                                status: estadoCierre,
                                note: notaCierre.trim(),
                              });
                              // La respuesta no trae nombre ni oportunidad: se
                              // conservan los de la fila (CONTRA de la integración).
                              setAsignaciones((prev) =>
                                (prev ?? []).map((fila) =>
                                  fila.id === cerradaAhora.id
                                    ? {
                                        ...fila,
                                        ...cerradaAhora,
                                        applicantName: cerradaAhora.applicantName ?? fila.applicantName,
                                        opportunityTitle: cerradaAhora.opportunityTitle ?? fila.opportunityTitle,
                                      }
                                    : fila,
                                ),
                              );
                              setConfirmandoCierre(null);
                              setCerrando(null);
                              setNotaCierre('');
                            })
                          }
                        >
                          Cerrar la asignación
                        </Button>
                        <Button variant="tertiary" onClick={() => setConfirmandoCierre(null)}>
                          Volver
                        </Button>
                      </div>
                    )}
                  </span>
                  {puedeGestionar && !cerrada && confirmandoCierre !== a.id && (
                    <span className={propio.acciones}>
                      {hitoDe !== a.id && (
                        <Button variant="tertiary" onClick={() => setHitoDe(a.id)}>
                          Anotar hito
                        </Button>
                      )}
                      {cerrando === a.id ? (
                        <form
                          className={propio.formulario}
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (esCorto(notaCierre, MIN_NOTA_CIERRE_PRACTICA)) return;
                            setConfirmandoCierre(a.id);
                          }}
                        >
                          <Select
                            id={`cierre-estado-${a.id}`}
                            label="Cómo terminó"
                            value={estadoCierre}
                            onChange={(e) => setEstadoCierre(e.target.value)}
                            options={CIERRES.map((c) => ({ value: c.value, label: c.label }))}
                          />
                          <Textarea
                            id={`cierre-nota-${a.id}`}
                            required
                            label="Cómo terminó, en una nota"
                            value={notaCierre}
                            onChange={(e) => setNotaCierre(e.target.value)}
                          />
                          {esCorto(notaCierre, MIN_NOTA_CIERRE_PRACTICA) && (
                            <NotaDelMinimo
                              id={`cierre-${a.id}-motivo`}
                              minimo={MIN_NOTA_CIERRE_PRACTICA}
                              para="cerrar la asignación"
                            />
                          )}
                          <Button
                            type="submit"
                            variant="secondary"
                            disabled={esCorto(notaCierre, MIN_NOTA_CIERRE_PRACTICA)}
                          >
                            Revisar el cierre
                          </Button>
                        </form>
                      ) : (
                        <Button variant="tertiary" onClick={() => setCerrando(a.id)}>
                          Cerrar
                        </Button>
                      )}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <BloqueAlta
        obligatorios
        titulo="Nueva oportunidad de práctica o tesis"
        descripcion="Nace en borrador y no la ve nadie fuera de tu institución. Publicarla pide una fecha límite para postular, y se hace desde su fila."
        onSubmit={(e) => {
          e.preventDefault();
          void accion(async () => {
            await createOpportunity({ kind: tipo, title: titulo.trim() });
            setTitulo('');
          });
        }}
        nota={
          !titulo.trim() && (
            <p id="op-crear-motivo">
              Escribe cómo se llama la oportunidad para poder guardarla.
            </p>
          )
        }
        acciones={
          <Button
            type="submit"
            variant="primary"
            disabled={!titulo.trim()}
            aria-describedby={!titulo.trim() ? 'op-crear-motivo' : undefined}
          >
            Guardar oportunidad
          </Button>
        }
      >
        <Input
          id="op-titulo"
          required
          label="Nombre de la oportunidad"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <Select
          id="op-tipo"
          label="Tipo"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          options={['practica', 'tesis', 'memoria', 'pasantia'].map((k) => ({
            value: k,
            label: internshipKindLabel(k),
          }))}
        />
      </BloqueAlta>
    </div>
  );
}
