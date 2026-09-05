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
import { Button, Input, Textarea } from '@vt/ui';
import {
  listMeetings,
  createMeeting,
  listParticipants,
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

/** Abierto y con la fecha pasada. Lo que hay que mirar. */
const vencido = (a: MeetingAgreement): boolean =>
  a.status === 'abierto' && a.dueOn !== null && new Date(a.dueOn) < new Date();

interface Detalle {
  participantes: MeetingParticipant[];
  acuerdos: MeetingAgreement[];
  actas: MeetingMinutes[];
}

export function ProjectMeetings({ projectId }: { projectId: string }) {
  const [reuniones, setReuniones] = useState<Meeting[]>([]);
  const [detalle, setDetalle] = useState<Record<string, Detalle>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [cuando, setCuando] = useState('');
  const [acuerdoDe, setAcuerdoDe] = useState<string | null>(null);
  const [textoAcuerdo, setTextoAcuerdo] = useState('');
  const [actaDe, setActaDe] = useState<string | null>(null);
  const [textoActa, setTextoActa] = useState('');

  const recargar = useCallback(async () => {
    const lista = await listMeetings('project', projectId);
    // Por la fecha del HECHO. Ver la cabecera.
    lista.sort((a, b) => new Date(b.heldAt).getTime() - new Date(a.heldAt).getTime());
    setReuniones(lista);

    const pares = await Promise.all(
      lista.map(async (m) => {
        // Cada bloque tolera su propio fallo: que no se puedan leer los acuerdos
        // de una reunión no debe esconder las demás.
        const [ps, ags, ms] = await Promise.all([
          listParticipants(m.id).catch(() => []),
          listAgreements(m.id).catch(() => []),
          listMinutes(m.id).catch(() => []),
        ]);
        return [m.id, { participantes: ps, acuerdos: ags, actas: ms }] as const;
      }),
    );
    setDetalle(Object.fromEntries(pares));
  }, [projectId]);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await recargar();
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudieron cargar las reuniones.');
        setReuniones([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [recargar]);

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await recargar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  if (loading) return <div className={styles.loading}>Cargando reuniones…</div>;

  return (
    <div>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      {reuniones.length === 0 ? (
        <div className={styles.empty}>
          <p>Todavía no hay reuniones registradas</p>
          <p className={styles.emptyHint}>
            Una reunión con su acta y sus acuerdos es lo que permite a un proyecto
            demostrar lo que dice que hizo.
          </p>
        </div>
      ) : (
        <ul className={propio.lista}>
          {reuniones.map((m) => {
            const d = detalle[m.id] ?? { participantes: [], acuerdos: [], actas: [] };
            return (
              <li key={m.id} className={propio.fila} data-testid={`mt-${m.id}`}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>
                    {m.title} · {fecha(m.heldAt)}
                  </span>

                  {d.participantes.length > 0 && (
                    <span className={propio.meta}>
                      {d.participantes.map(participante).join(' · ')}
                    </span>
                  )}

                  {d.acuerdos.map((a) => (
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
                  {d.actas.map((a) => (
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
                      {d.actas.length === 0 ? 'Redactar acta' : 'Emitir nueva versión'}
                    </Button>
                  </span>

                  {acuerdoDe === m.id && (
                    <span className={propio.formulario}>
                      <Textarea
                        id={`acuerdo-${m.id}`}
                        label="A qué se comprometió alguien"
                        rows={2}
                        value={textoAcuerdo}
                        onChange={(e) => setTextoAcuerdo(e.target.value)}
                      />
                      <Button
                        variant="secondary"
                        onClick={() =>
                          accion(async () => {
                            await createAgreement(m.id, { description: textoAcuerdo });
                            setAcuerdoDe(null);
                          })
                        }
                      >
                        Registrar acuerdo
                      </Button>
                    </span>
                  )}

                  {actaDe === m.id && (
                    <span className={propio.formulario}>
                      <Textarea
                        id={`acta-${m.id}`}
                        label={
                          d.actas.length === 0
                            ? 'Acta de la reunión'
                            : `Nueva versión (la ${d.actas.length + 1}); las anteriores se conservan`
                        }
                        rows={4}
                        value={textoActa}
                        onChange={(e) => setTextoActa(e.target.value)}
                      />
                      <Button
                        variant="secondary"
                        onClick={() =>
                          accion(async () => {
                            await issueMinutes(m.id, textoActa);
                            setActaDe(null);
                          })
                        }
                      >
                        Emitir
                      </Button>
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className={propio.buscador}>
        <Input
          id="reunion-titulo"
          label="Nueva reunión"
          size="compact"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <Input
          id="reunion-fecha"
          label="Cuándo se celebró"
          type="date"
          size="compact"
          value={cuando}
          onChange={(e) => setCuando(e.target.value)}
        />
        <Button
          variant="secondary"
          disabled={!titulo || !cuando}
          onClick={() =>
            accion(async () => {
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
            })
          }
        >
          Registrar reunión
        </Button>
      </div>
    </div>
  );
}
