/**
 * Reuniones de un proyecto — M09 dentro de la ficha de M05.
 *
 * Tres decisiones que no son estéticas:
 *
 * 1. Se ordena por `heldAt`, la fecha del hecho, y no por `createdAt`. Una
 *    reunión se minuta días después; ordenar por el registro pondría el acta
 *    tardía después de cosas que ocurrieron más tarde que la reunión.
 *
 * 2. Un participante de otra institución se nombra por su institución, **sin
 *    hueco**. `fullName: null` no es un dato que falte: es el recorte de
 *    privacidad del servicio, y un «—» invitaría a alguien a «arreglarlo».
 *
 * 3. Las versiones anteriores del acta siguen a la vista. Si al emitir la v2
 *    desapareciera la v1, la pantalla contaría la misma mentira que un UPDATE:
 *    que sólo existe la última. La base no deja reescribir un acta; esta
 *    pantalla tampoco puede aparentar que se puede.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { Button, Input, Select, Textarea } from '@vt/ui';
import { AltaDesplegable } from './AltaDesplegable';
import { listCandidateMembers, type MemberCandidate } from '@/services/projects';
import { getRoleLabel } from '@/services/roles';
import {
  listMeetings,
  createMeeting,
  listParticipants,
  addParticipant,
  listAgreements,
  createAgreement,
  closeAgreement,
  listMinutes,
  issueMinutes,
  type Meeting,
  type MeetingParticipant,
  type MeetingAgreement,
  type MeetingMinutes,
} from '@/services/meetings';
import { Badge } from './Badge';
import { MIN_ACTA, MIN_ACUERDO } from '@vt/contracts';
import { NotaDelMinimo, avisoDelMinimo, esCorto } from './NotaDelMinimo';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-CL') : '';

/** Cómo se nombra a quien asistió, con el recorte de privacidad dentro. */
function participante(p: MeetingParticipant): string {
  if (p.fullName) return p.fullName;
  // De otra institución: el sistema no revela su nombre, pero el acta sí tiene
  // que poder decir de dónde venía.
  if (p.organizationName) return `Participante de ${p.organizationName}`;
  return p.externalLabel ?? 'Participante sin identificar';
}

/**
 * ------------------------------------------------------ EL DÍA ES EL DE CHILE
 *
 * `dueOn` es un DÍA («2026-09-15»), no un instante, y comparar días con
 * instantes se equivoca dos veces:
 *
 *  · `new Date('2026-09-15')` es medianoche UTC, o sea las 21:00 del 14 en
 *    Chile. Contra `new Date()` eso daba «Vencido» desde la noche anterior.
 *  · y aun con la zona bien, `<` cuenta el día del plazo como pasado. Un
 *    acuerdo que vence «el 15» se puede cumplir el 15: es la misma regla que
 *    M06 dejó escrita en `estadoEfectivo` y por el mismo motivo.
 *
 * La zona es del dominio y no del navegador: la institución es chilena y sus
 * plazos vencen a la medianoche de Chile aunque alguien mire desde Madrid. Por
 * eso `Intl` con la zona fija y no la del equipo, y por eso `formatToParts` y
 * no `format()`: el formato de `en-CA` es ISO hoy, pero depende de los datos de
 * la ICU y un «05/09/2026» silencioso rompería la comparación sin dar error.
 */
const ZONA_HORARIA = 'America/Santiago';

const PARTES_DEL_DIA = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_HORARIA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** El día de calendario que es en Chile en ese instante, como «AAAA-MM-DD». */
export const diaEnChile = (instante: Date): string => {
  const p = Object.fromEntries(
    PARTES_DEL_DIA.formatToParts(instante).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
};

/**
 * Abierto y con el plazo ya pasado. Lo que hay que mirar.
 *
 * `>` y no `>=`: el día del plazo todavía cuenta. El reloj entra por argumento
 * para que una prueba pueda pinchar la franja de la noche, que es donde el
 * defecto vivía.
 */
export const vencido = (a: MeetingAgreement, ahora: Date = new Date()): boolean => {
  if (a.status !== 'abierto' || !a.dueOn) return false;
  return diaEnChile(ahora) > a.dueOn.slice(0, 10);
};

/**
 * Lo que cuelga de una reunión. Cada lista es `null` cuando NO SE PUDO LEER,
 * que no es lo mismo que vacía (#310): hasta el 01-10-2026 el fallo guardaba
 * `[]` y la fila decía, sin saberlo, que la reunión no tenía acuerdos ni acta
 * —y ofrecía «Redactar acta» sobre una reunión que quizá ya tenía tres—.
 */
interface Detalle {
  participantes: MeetingParticipant[] | null;
  acuerdos: MeetingAgreement[] | null;
  actas: MeetingMinutes[] | null;
}

/** Qué partes del detalle no se pudieron leer, dichas para una persona. */
const sinLeer = (d: Detalle): string | null => {
  const partes = [
    d.participantes === null ? 'quién participó' : null,
    d.acuerdos === null ? 'los acuerdos' : null,
    d.actas === null ? 'las actas' : null,
  ].filter((x): x is string => x !== null);
  if (partes.length === 0) return null;
  const lista =
    partes.length === 1
      ? partes[0]
      : `${partes.slice(0, -1).join(', ')} ni ${partes[partes.length - 1]}`;
  return `No se pudo leer ${lista} de esta reunión.`;
};

/**
 * `puedeGestionar` es `meeting.manage`. Cualquier membresía con contexto lo
 * tiene; sin él no se ofrece sumar a nadie. El selector son membresías, no un
 * nombre escrito.
 */
export function ProjectMeetings({
  projectId,
  puedeGestionar = false,
}: {
  projectId: string;
  puedeGestionar?: boolean;
}) {
  const [reuniones, setReuniones] = useState<Meeting[]>([]);
  /** La carga falló: ni lista ni vacío, se dice que no se pudo leer. */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  /** Cuantas hay en total. `null` es «no lo se», y no es cero. */
  const [totalReuniones, setTotalReuniones] = useState<number | null>(null);
  const [detalle, setDetalle] = useState<Record<string, Detalle>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [cuando, setCuando] = useState('');
  const [acuerdoDe, setAcuerdoDe] = useState<string | null>(null);
  const [textoAcuerdo, setTextoAcuerdo] = useState('');
  const [actaDe, setActaDe] = useState<string | null>(null);
  const [textoActa, setTextoActa] = useState('');
  const [miembros, setMiembros] = useState<MemberCandidate[]>([]);
  // Que no se pudiera leer a quién sumar no es que no haya nadie (#428, CONTRA).
  const [miembrosSinLeer, setMiembrosSinLeer] = useState(false);
  // Uno por reunión: elegir en una no debe verse elegido en las demás.
  const [elegidos, setElegidos] = useState<Record<string, string>>({});

  const recargar = useCallback(async () => {
    const { reuniones: lista, total } = await listMeetings('project', projectId);
    setTotalReuniones(total);
    // Por la fecha del HECHO. Ver la cabecera.
    lista.sort((a, b) => new Date(b.heldAt).getTime() - new Date(a.heldAt).getTime());
    setReuniones(lista);

    const pares = await Promise.all(
      lista.map(async (m) => {
        // Cada bloque tolera su propio fallo: que no se puedan leer los acuerdos
        // de una reunión no debe esconder las demás.
        const [ps, ags, ms] = await Promise.all([
          listParticipants(m.id).catch(() => null),
          listAgreements(m.id).catch(() => null),
          listMinutes(m.id).catch(() => null),
        ]);
        return [m.id, { participantes: ps, acuerdos: ags, actas: ms }] as const;
      }),
    );
    setDetalle(Object.fromEntries(pares));
  }, [projectId]);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await recargar();
      setError(null);
      setFallo(null);
    } catch (err) {
      // «No se pudo preguntar» no es «no hay reuniones»: se recuerda el fallo
      // y la pantalla pinta eso, no el texto de vacío.
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
  }, [recargar]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!puedeGestionar) return;
    let vivo = true;
    listCandidateMembers(projectId)
      .then((filas) => {
        if (!vivo) return;
        setMiembros(filas);
        setMiembrosSinLeer(false);
      })
      .catch(() => {
        if (!vivo) return;
        setMiembros([]);
        setMiembrosSinLeer(true);
      });
    return () => {
      vivo = false;
    };
  }, [puedeGestionar, projectId]);

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await recargar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  if (loading) return <Cargando>Cargando reuniones…</Cargando>;

  return (
    <div>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      {fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar las reuniones."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      ) : reuniones.length === 0 ? (
        <div className={styles.empty}>
          <p>Todavía no hay reuniones registradas</p>
          <p className={styles.emptyHint}>
            Una reunión con su acta y sus acuerdos es lo que permite a un proyecto
            demostrar lo que dice que hizo.
          </p>
        </div>
      ) : (
        <>
          <ul className={propio.lista}>
          {reuniones.map((m) => {
            const d = detalle[m.id] ?? { participantes: [], acuerdos: [], actas: [] };
            const noLeido = sinLeer(d);
            const participantes = d.participantes ?? [];
            const acuerdos = d.acuerdos ?? [];
            const actas = d.actas ?? [];
            const elegido = elegidos[m.id] ?? '';
            return (
              <li key={m.id} className={propio.fila} data-testid={`mt-${m.id}`}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>
                    {m.title} · {fecha(m.heldAt)}
                  </span>

                  {participantes.length > 0 && (
                    <span className={propio.meta}>
                      {participantes.map(participante).join(' · ')}
                    </span>
                  )}
                  {puedeGestionar && (
                    <form
                      className={propio.formulario}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!elegido) return;
                        void (async () => {
                          setError(null);
                          try {
                            const lista = await addParticipant(m.id, { membershipId: elegido });
                            setDetalle((prev) => ({
                              ...prev,
                              [m.id]: {
                                participantes: lista,
                                // `null` es «no se pudo leer» y se conserva:
                                // sumar a alguien no lee acuerdos ni actas.
                                acuerdos: prev[m.id]?.acuerdos ?? null,
                                actas: prev[m.id]?.actas ?? null,
                              },
                            }));
                            setElegidos((prev) => ({ ...prev, [m.id]: '' }));
                          } catch (err) {
                            setError(
                              err instanceof Error ? err.message : 'No se pudo sumar a la persona.',
                            );
                          }
                        })();
                      }}
                    >
                      <Select
                        id={`sumar-${m.id}`}
                        label="Persona de la organización"
                        value={elegido}
                        onChange={(e) => {
                          const valor = e.target.value;
                          setElegidos((prev) => ({ ...prev, [m.id]: valor }));
                        }}
                        options={[
                          { value: '', label: 'Elige a alguien' },
                          ...miembros.map((c) => ({
                            value: c.membershipId,
                            label: `${c.fullName} · ${getRoleLabel(c.membershipRole)}`,
                          })),
                        ]}
                      />
                      <Button type="submit" variant="secondary" disabled={!elegido}>
                        Sumar a la reunión
                      </Button>
                      {miembrosSinLeer && (
                        <FalloDeCarga tono="nota" que="No se pudo leer a quién se puede sumar a la reunión." />
                      )}
                    </form>
                  )}

                  {noLeido && (
                    <FalloDeCarga
                      tono="nota"
                      que={noLeido}
                      onReintentar={() => void cargar()}
                    />
                  )}

                  {acuerdos.map((a) => (
                    <span key={a.id} className={propio.fundamento}>
                      {a.description}{' '}
                      <Badge status={a.status === 'cumplido' ? 'converted' : 'draft'}>
                        {vencido(a) ? 'Vencido' : a.status}
                      </Badge>
                      {a.status === 'abierto' && (
                        <Button
                          variant="tertiary"
                          onClick={() => accion(() => closeAgreement(a.id, 'cumplido'))}
                        >
                          Marcar cumplido
                        </Button>
                      )}
                    </span>
                  ))}

                  {/* Todas las versiones, la más nueva primero. Ninguna se
                      esconde: la base no deja reescribir un acta y esta
                      pantalla no puede aparentar que sí. */}
                  {actas.map((a) => (
                    <span key={a.id} className={propio.meta}>
                      Acta, versión {a.version} · {fecha(a.createdAt)} — {a.content}
                    </span>
                  ))}

                  <span className={propio.acciones}>
                    <Button
                      variant="tertiary"
                      onClick={() => {
                        setAcuerdoDe(m.id);
                        setTextoAcuerdo('');
                      }}
                    >
                      Añadir acuerdo
                    </Button>
                    <Button
                      variant="tertiary"
                      onClick={() => {
                        setActaDe(m.id);
                        setTextoActa('');
                      }}
                    >
                      {/* Sin haber podido leer las actas no se afirma que sea
                          la primera ni que haya anteriores. */}
                      {d.actas === null
                        ? 'Emitir acta'
                        : actas.length === 0
                          ? 'Redactar acta'
                          : 'Emitir nueva versión'}
                    </Button>
                  </span>

                  {/* #280: el API pide `MIN_ACUERDO` y `MIN_ACTA` (10) y los
                      dos botones se encendían con el campo vacío. */}
                  {acuerdoDe === m.id && (
                    <form
                      className={propio.formulario}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (esCorto(textoAcuerdo, MIN_ACUERDO)) {
                          setError(avisoDelMinimo('El acuerdo', MIN_ACUERDO));
                          return;
                        }
                        void accion(async () => {
                          await createAgreement(m.id, { description: textoAcuerdo });
                          setAcuerdoDe(null);
                        });
                      }}
                    >
                      <Textarea
                        id={`acuerdo-${m.id}`}
                        required
                        label="A qué se comprometió alguien"
                        rows={2}
                        value={textoAcuerdo}
                        onChange={(e) => setTextoAcuerdo(e.target.value)}
                        aria-describedby={
                          esCorto(textoAcuerdo, MIN_ACUERDO) ? `acuerdo-${m.id}-motivo` : undefined
                        }
                      />
                      {esCorto(textoAcuerdo, MIN_ACUERDO) && (
                        <NotaDelMinimo
                          id={`acuerdo-${m.id}-motivo`}
                          minimo={MIN_ACUERDO}
                          para="registrar el acuerdo"
                        />
                      )}
                      <Button
                        type="submit"
                        variant="secondary"
                        disabled={esCorto(textoAcuerdo, MIN_ACUERDO)}
                        aria-describedby={
                          esCorto(textoAcuerdo, MIN_ACUERDO) ? `acuerdo-${m.id}-motivo` : undefined
                        }
                      >
                        Registrar acuerdo
                      </Button>
                    </form>
                  )}

                  {actaDe === m.id && (
                    <form
                      className={propio.formulario}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (esCorto(textoActa, MIN_ACTA)) {
                          setError(avisoDelMinimo('El acta', MIN_ACTA));
                          return;
                        }
                        void accion(async () => {
                          await issueMinutes(m.id, textoActa);
                          setActaDe(null);
                        });
                      }}
                    >
                      <Textarea
                        id={`acta-${m.id}`}
                        required
                        label={
                          d.actas === null || actas.length === 0
                            ? 'Acta de la reunión'
                            : `Nueva versión (la ${actas.length + 1}); las anteriores se conservan`
                        }
                        rows={4}
                        value={textoActa}
                        onChange={(e) => setTextoActa(e.target.value)}
                        aria-describedby={
                          esCorto(textoActa, MIN_ACTA) ? `acta-${m.id}-motivo` : undefined
                        }
                      />
                      {esCorto(textoActa, MIN_ACTA) && (
                        <NotaDelMinimo
                          id={`acta-${m.id}-motivo`}
                          minimo={MIN_ACTA}
                          para="emitir el acta"
                        />
                      )}
                      <Button
                        type="submit"
                        variant="secondary"
                        disabled={esCorto(textoActa, MIN_ACTA)}
                        aria-describedby={
                          esCorto(textoActa, MIN_ACTA) ? `acta-${m.id}-motivo` : undefined
                        }
                      >
                        Emitir
                      </Button>
                    </form>
                  )}
                </span>
              </li>
            );
          })}
          </ul>
          <ListaCortada
            mostradas={reuniones.length}
            total={totalReuniones}
            tope={TOPE_DEL_LISTADO}
            sugerencia="Las mas recientes primero."
          />
        </>
      )}

      {/* #229: plegada como las demás altas de la ficha de proyecto. El
          fallo lo lanza `onEnviar` y lo pinta el propio formulario, que no se
          cierra; por eso no pasa por `accion`, que lo dejaría arriba. */}
      <AltaDesplegable
        id="alta-reunion"
        abrir="Registrar reunión"
        enviar="Guardar reunión"
        exito="Reunión registrada."
        enviarDeshabilitado={!titulo || !cuando}
        onEnviar={async () => {
          await createMeeting({
            title: titulo,
            // El campo de fecha da un día; se registra a mediodía para que
            // el desfase horario no la mueva al día anterior.
            heldAt: new Date(`${cuando}T12:00:00`).toISOString(),
            subjectType: 'project',
            subjectId: projectId,
          });
          setTitulo('');
          setCuando('');
          setError(null);
          try {
            await recargar();
          } catch {
            setError('Se guardó, pero no se pudo volver a cargar la lista. Recarga la página para verla.');
          }
        }}
      >
        <Input
          id="reunion-titulo"
          required
          label="Nueva reunión"
          size="compact"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <Input
          id="reunion-fecha"
          required
          label="Cuándo se celebró"
          type="date"
          size="compact"
          value={cuando}
          onChange={(e) => setCuando(e.target.value)}
        />
      </AltaDesplegable>
    </div>
  );
}
