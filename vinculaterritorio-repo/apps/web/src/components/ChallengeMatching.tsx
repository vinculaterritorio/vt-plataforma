/**
 * Matching de un desafío — M04, dentro de la ficha del desafío porque es donde
 * la pregunta tiene sentido: «quién puede ayudarme con esto».
 *
 * RF-004 es el único P0 del módulo y **la interfaz también tiene que cumplirlo**.
 * Una pantalla puede respetar el requisito en el servidor y romperlo en la
 * práctica: basta con poner «Invitar» junto a un candidato recién sugerido por
 * la IA. El API lo rechazaría, pero el diseño ya habría comunicado que proponer
 * e invitar son un solo paso. Aquí son tres actos, cada uno con su clic y su
 * consecuencia visible:
 *
 *      propuesto  --(una persona decide)-->  en lista corta  --> invitado
 *
 * Y el origen se marca siempre: la IA propone, no decide.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Textarea } from '@vt/ui';
import {
  listCandidates,
  listCompatibleCapabilities,
  proposeCandidate,
  shortlistCandidate,
  discardCandidate,
  inviteCandidate,
  expireOverdueInvitations,
  type MatchCandidate,
  type CompatibleCapability,
} from '@/services/matching';
import {
  matchCandidateStatusLabel,
  matchOriginLabel,
  invitationStatusLabel,
} from '@/services/labels';
import { Badge } from './Badge';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-CL') : '';

export function ChallengeMatching({ challengeId }: { challengeId: string }) {
  const [candidatos, setCandidatos] = useState<MatchCandidate[]>([]);
  const [compatibles, setCompatibles] = useState<CompatibleCapability[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [proponiendo, setProponiendo] = useState<string | null>(null);
  const [fundamento, setFundamento] = useState('');

  const recargar = useCallback(async () => {
    setCandidatos(await listCandidates(challengeId));
  }, [challengeId]);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        // Antes de pintar: una invitación vencida hace semanas se mostraría como
        // «enviada» y alguien esperaría una respuesta que ya no puede llegar. Es
        // mantenimiento, así que si falla no se detiene nada.
        await expireOverdueInvitations().catch(() => undefined);
        await recargar();
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudieron cargar los candidatos.',
        );
        setCandidatos([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [recargar]);

  const accion = async (fn: () => Promise<unknown>, exito: string) => {
    setError(null);
    setAviso(null);
    try {
      await fn();
      await recargar();
      setAviso(exito);
    } catch (err) {
      // El mensaje del API explica la regla —«ponlo primero en la lista
      // corta»— mejor de lo que puede hacerlo esta pantalla.
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  const buscar = async () => {
    setError(null);
    try {
      setCompatibles(await listCompatibleCapabilities(challengeId, busqueda || undefined));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo buscar.');
    }
  };

  if (loading) return <div className={styles.loading}>Cargando candidatos…</div>;

  return (
    <div>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      {aviso && <p className={propio.aviso}>{aviso}</p>}

      {candidatos.length === 0 ? (
        <div className={styles.empty}>
          <p>Todavía no hay candidatos para este desafío</p>
          <p className={styles.emptyHint}>
            Busca capacidades abajo y propón las que puedan servir. Proponer no
            invita a nadie: después decides cuáles pasan a la lista corta.
          </p>
        </div>
      ) : (
        <ul className={propio.lista}>
          {candidatos.map((c) => (
            <li key={c.id} className={propio.fila} data-testid={`cand-${c.id}`}>
              <span className={propio.texto}>
                <span className={propio.titulo}>
                  {c.capabilityTitle}
                  {c.organizationName ? ` · ${c.organizationName}` : ''}
                </span>
                {/* El fundamento se muestra SIEMPRE: es lo que permite discutir
                    el match, y un match que no se puede discutir no se puede
                    rechazar con argumentos. */}
                <span className={propio.fundamento}>{c.rationale}</span>
                <span className={propio.meta}>
                  {matchOriginLabel(c.origin)}
                  {c.shortlistedAt ? ` · en lista corta desde ${fecha(c.shortlistedAt)}` : ''}
                  {c.discardedReason ? ` · ${c.discardedReason}` : ''}
                  {c.invitationStatus
                    ? ` · invitación ${invitationStatusLabel(c.invitationStatus)}`
                    : ''}
                </span>
              </span>

              <span className={propio.acciones}>
                <Badge status={c.status === 'en_shortlist' ? 'converted' : 'draft'}>
                  {matchCandidateStatusLabel(c.status)}
                </Badge>

                {c.status === 'propuesto' && (
                  <>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        accion(
                          () => shortlistCandidate(c.id),
                          'Candidato en la lista corta. Queda registrado que fuiste tú.',
                        )
                      }
                    >
                      Pasar a lista corta
                    </Button>
                    <Button
                      variant="tertiary"
                      onClick={() => {
                        const motivo = window.prompt(
                          'Por qué se descarta. Queda en el registro y permite revisarlo después.',
                        );
                        if (motivo) void accion(() => discardCandidate(c.id, motivo), 'Descartado.');
                      }}
                    >
                      Descartar
                    </Button>
                  </>
                )}

                {/* Invitar SÓLO desde la lista corta. Ofrecerlo antes convertiría
                    dos decisiones en un clic, que es justo lo que RF-004 prohíbe. */}
                {c.status === 'en_shortlist' && !c.invitationStatus && (
                  <Button
                    variant="secondary"
                    onClick={() =>
                      accion(() => inviteCandidate(c.id), 'Invitación enviada.')
                    }
                  >
                    Invitar a colaborar
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className={propio.buscador}>
        <Input
          id="match-buscar"
          label="Buscar capacidades para este desafío"
          type="search"
          size="compact"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <Button variant="secondary" onClick={() => void buscar()}>
          Buscar
        </Button>
      </div>

      {compatibles.length > 0 && (
        <ul className={propio.lista}>
          {compatibles.map((cap) => (
            <li key={cap.capabilityId} className={propio.fila}>
              <span className={propio.texto}>
                <span className={propio.titulo}>
                  {cap.title} · {cap.organizationName}
                </span>
                {cap.description && (
                  <span className={propio.meta}>{cap.description}</span>
                )}
              </span>
              <span className={propio.acciones}>
                {proponiendo === cap.capabilityId ? (
                  <span className={propio.formulario}>
                    <Textarea
                      id={`fundamento-${cap.capabilityId}`}
                      label="Por qué esta capacidad sirve"
                      rows={2}
                      value={fundamento}
                      onChange={(e) => setFundamento(e.target.value)}
                    />
                    <Button
                      variant="secondary"
                      onClick={() =>
                        accion(async () => {
                          await proposeCandidate(challengeId, {
                            capabilityId: cap.capabilityId,
                            origin: 'manual',
                            rationale: fundamento,
                          });
                          setProponiendo(null);
                          setFundamento('');
                          setCompatibles([]);
                        }, 'Candidato propuesto. Todavía no está en la lista corta.')
                      }
                    >
                      Proponer
                    </Button>
                  </span>
                ) : (
                  <Button
                    variant="tertiary"
                    onClick={() => {
                      setProponiendo(cap.capabilityId);
                      setFundamento('');
                    }}
                  >
                    Proponer como candidata
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
