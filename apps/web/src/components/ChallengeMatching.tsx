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
  respondInvitation,
  expireOverdueInvitations,
  TOPE_DE_COMPATIBLES,
  type MatchCandidate,
  type CompatibleCapability,
} from '@/services/matching';
import {
  matchCandidateStatusLabel,
  matchOriginLabel,
  invitationStatusLabel,
} from '@/services/labels';
import { ladoDichoAQuienInvita, ladoQueRespondio } from '@/services/ladoDeLaRespuesta';
import { Badge } from './Badge';
import { ListaCortada } from './ListaCortada';
import { ListFilters } from './ListFilters';
import { MIN_FUNDAMENTO_CANDIDATO, MIN_MOTIVO_DESCARTE_CANDIDATO } from '@vt/contracts';
import { NotaDelMinimo, avisoDelMinimo, esCorto } from './NotaDelMinimo';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';
import { useAlertaALaVista } from '@/lib/useAlertaALaVista';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-CL') : '';

/**
 * De qué lado vino la respuesta de la invitación de un candidato, dicho detrás
 * de su estado (P8 del concilio del 13-10-2026, #343): «invitación aceptada,
 * respondida por la organización invitada» o «…, anotada por quien invita (la
 * organización invitada no la respondió en la plataforma)».
 *
 * Hasta ese día «aceptada» se leía igual en los dos casos, y una respuesta que
 * la propia organización dejó anotada pasaba por una aceptación de la otra
 * parte. Va en TEXTO, en la misma línea; no se añade color ni insignia.
 *
 * Sólo sobre una invitación con respuesta. Sin el dato (`null`, un API
 * anterior, un código que esta web no conoce) no se dice nada.
 */
const CON_RESPUESTA: readonly string[] = ['aceptada', 'rechazada'];
function deQueLadoVino(c: MatchCandidate): string {
  if (!c.invitationStatus || !CON_RESPUESTA.includes(c.invitationStatus)) return '';
  const lado = ladoDichoAQuienInvita(ladoQueRespondio(c.invitationRespondedBy));
  return lado ? `, ${lado}` : '';
}

/** El estado HTTP que el cliente dejó en el error, si lo dejó. */
const estadoHttp = (err: unknown): number | undefined =>
  (err as { status?: number } | null)?.status;

/**
 * Una invitación cerrada sin acuerdo. Volver a invitar entonces es RF-010
 * —«volver a matching sin aceptación suficiente»— y es lo que el propio API
 * pide al rechazar una respuesta tardía: «si sigue interesando, envía una
 * nueva». `aceptada` no está: a quien ya aceptó no se le vuelve a invitar.
 */
const SE_PUEDE_REINVITAR = ['expirada', 'rechazada'];

export function ChallengeMatching({ challengeId }: { challengeId: string }) {
  const [candidatos, setCandidatos] = useState<MatchCandidate[]>([]);
  const [compatibles, setCompatibles] = useState<CompatibleCapability[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useAlertaALaVista(error);
  const [aviso, setAviso] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [proponiendo, setProponiendo] = useState<string | null>(null);
  const [fundamento, setFundamento] = useState('');
  /*
   * El motivo del descarte y la nota del rechazo se pedian con `window.prompt`:
   * un cuadro del sistema operativo encima de la pantalla, sin los tokens del
   * producto, sin foco gobernado y sin sitio donde decir que se espera que se
   * escriba. Se piden ahora en la propia fila, con la misma forma que el
   * fundamento de una propuesta, que ya se pedia asi.
   */
  const [descartando, setDescartando] = useState<string | null>(null);
  const [motivoDescarte, setMotivoDescarte] = useState('');
  const [rechazando, setRechazando] = useState<string | null>(null);
  const [notaRechazo, setNotaRechazo] = useState('');
  // Hay una acción en vuelo. Sin esto, un DOBLE CLIC en «Invitar a colaborar»
  // mandaba dos invitaciones —medido en el navegador el 05-09-2026, dos filas
  // con 16 ms de diferencia— y el candidato salía duplicado en la lista. El API
  // ahora responde 409 a la segunda, pero un botón que se puede pulsar dos
  // veces para una acción que sólo tiene sentido una es un defecto de la
  // pantalla y se arregla en la pantalla.
  const [enVuelo, setEnVuelo] = useState(false);

  /**
   * La carga falló. Es una RAMA, no un aviso encima de la lista (#310): antes
   * se pintaban a la vez el error y el texto de vacío, y el segundo afirmaba
   * «no hay» sobre algo que no se había podido leer.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);

  const recargar = useCallback(async () => {
    setCandidatos(await listCandidates(challengeId));
  }, [challengeId]);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      // Antes de pintar: una invitación vencida hace semanas se mostraría como
      // «enviada» y alguien esperaría una respuesta que ya no puede llegar. Es
      // mantenimiento, así que si falla no se detiene nada.
      await expireOverdueInvitations().catch(() => undefined);
      await recargar();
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
    // El `disabled` de los botones ya lo impide; esta guarda cubre el clic que
    // llega en el mismo tick, antes de que React repinte.
    if (enVuelo) return;
    setEnVuelo(true);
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
      /*
       * W-1 del CONTRA (#343). Un 409 dice que lo que esta lista enseña ya no
       * es verdad: la invitada respondió por su cuenta, la invitación venció,
       * o el candidato ya tenía una en curso. Se vuelve a pedir, para que la
       * fila deje de ofrecer una acción que el servidor ya no admite. Hasta el
       * 13-10-2026 la frase del servidor pedía «vuelve a cargar los
       * candidatos» y la pantalla no daba con qué: había que recargar la
       * página entera.
       *
       * Sólo con 409. Con cualquier otro fallo (sin red, 5xx, un dato mal
       * escrito) la lista sigue siendo lo último que se supo, y releerla no
       * arregla nada.
       *
       * Si la relectura falla, se queda lo que había: lo que hay que leer es
       * la frase de la acción, no un segundo error que la tape.
       */
      if (estadoHttp(err) === 409) {
        // La nota de un rechazo que ya no se puede registrar se cierra con él.
        setRechazando(null);
        setNotaRechazo('');
        await recargar().catch(() => undefined);
      }
    } finally {
      setEnVuelo(false);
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

  if (loading) return <Cargando>Cargando candidatos…</Cargando>;

  return (
    <div>
      {/* #289: enfocable y traída a la vista; el formulario que la provoca
          vive en una fila, muy por debajo. */}
      {error && (
        <div ref={errorRef} tabIndex={-1} className={styles.error} role="alert">
          {error}
        </div>
      )}
      {aviso && <p className={propio.aviso} role="status">{aviso}</p>}

      {fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar los candidatos de este desafío."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      ) : candidatos.length === 0 ? (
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
                    ? ` · invitación ${invitationStatusLabel(c.invitationStatus)}${deQueLadoVino(c)}`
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
                      disabled={enVuelo}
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
                      disabled={enVuelo}
                      onClick={() => {
                        setDescartando(c.id);
                        setMotivoDescarte('');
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
                    disabled={enVuelo}
                    onClick={() =>
                      accion(() => inviteCandidate(c.id), 'Invitación enviada.')
                    }
                  >
                    Invitar a colaborar
                  </Button>
                )}

                {/* LA OTRA VÍA DE RESPUESTA: quien invita ANOTA la que le dieron.

                    Desde la 0089 (#343) la organización invitada ve su
                    invitación —en «Mi trabajo», en su lista de desafíos y en
                    la ficha— y la responde ella misma. Estos dos botones son
                    la vía que había antes y que se conserva: quien invita deja
                    anotada la respuesta que le dieron por otro medio (correo,
                    teléfono), mientras la invitación sigue enviada y en plazo.
                    Sobre una ya respondida el servidor contesta 409 y no la
                    pisa.

                    Hasta el 13-10-2026 este comentario decía que la invitada
                    «no ve esta invitación por ninguna pantalla todavía» y que
                    la respuesta sólo podía llegar por fuera. Dejó de ser
                    verdad con #343 (W-2 del CONTRA).

                    Si quien invita debe conservar esta vía es una decisión
                    abierta (C-3 de #343): desde aquí ni se quita ni se da por
                    buena. */}
                {c.invitationId && c.invitationStatus === 'enviada' && (
                  <>
                    <Button
                      variant="secondary"
                      disabled={enVuelo}
                      onClick={() =>
                        accion(
                          () => respondInvitation(c.invitationId!, 'aceptada'),
                          'Registrada la aceptación.',
                        )
                      }
                    >
                      Registrar que aceptó
                    </Button>
                    <Button
                      variant="tertiary"
                      disabled={enVuelo}
                      onClick={() => {
                        setRechazando(c.id);
                        setNotaRechazo('');
                      }}
                    >
                      Registrar que rechazó
                    </Button>
                  </>
                )}

                {/* RF-010: si venció o la rechazaron, se puede volver a intentar.
                    Antes esto era un callejón sin salida —el API decía «envía una
                    nueva» y la pantalla no daba por dónde—. */}
                {c.status === 'en_shortlist' &&
                  c.invitationStatus !== null &&
                  SE_PUEDE_REINVITAR.includes(c.invitationStatus) && (
                    <Button
                      variant="secondary"
                      disabled={enVuelo}
                      onClick={() =>
                        accion(() => inviteCandidate(c.id), 'Nueva invitación enviada.')
                      }
                    >
                      Invitar de nuevo
                    </Button>
                  )}
              </span>

              {/* #280: el 3 era de esta pantalla sola; el API pedía «no
                  vacío». Ahora los dos leen `MIN_MOTIVO_DESCARTE_CANDIDATO`. */}
              {descartando === c.id && (
                <form
                  className={propio.formulario}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (esCorto(motivoDescarte, MIN_MOTIVO_DESCARTE_CANDIDATO)) {
                      setError(avisoDelMinimo('El motivo del descarte', MIN_MOTIVO_DESCARTE_CANDIDATO));
                      return;
                    }
                    void accion(async () => {
                      await discardCandidate(c.id, motivoDescarte.trim());
                      setDescartando(null);
                      setMotivoDescarte('');
                    }, 'Descartado.');
                  }}
                >
                  <Input
                    id={`descarte-${c.id}`}
                    required
                    label="Por qué se descarta"
                    size="compact"
                    value={motivoDescarte}
                    onChange={(e) => setMotivoDescarte(e.target.value)}
                    aria-describedby={
                      esCorto(motivoDescarte, MIN_MOTIVO_DESCARTE_CANDIDATO)
                        ? `descarte-${c.id}-motivo`
                        : undefined
                    }
                  />
                  {esCorto(motivoDescarte, MIN_MOTIVO_DESCARTE_CANDIDATO) && (
                    <NotaDelMinimo
                      id={`descarte-${c.id}-motivo`}
                      minimo={MIN_MOTIVO_DESCARTE_CANDIDATO}
                      para="descartar el candidato"
                    />
                  )}
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={enVuelo || esCorto(motivoDescarte, MIN_MOTIVO_DESCARTE_CANDIDATO)}
                    aria-describedby={
                      esCorto(motivoDescarte, MIN_MOTIVO_DESCARTE_CANDIDATO)
                        ? `descarte-${c.id}-motivo`
                        : undefined
                    }
                  >
                    Descartar este candidato
                  </Button>
                  <Button
                    variant="tertiary"
                    onClick={() => {
                      setDescartando(null);
                      setMotivoDescarte('');
                    }}
                  >
                    Dejarlo como está
                  </Button>
                </form>
              )}

              {rechazando === c.id && (
                <span className={propio.formulario}>
                  {/* La nota es opcional —así lo dice el API— y aquí se dice
                      también: un campo que se puede dejar vacío tiene que
                      anunciarlo, o se lee como obligatorio y frena. */}
                  <Input
                    id={`rechazo-${c.id}`}
                    label="Qué dijeron al rechazar (opcional)"
                    size="compact"
                    value={notaRechazo}
                    onChange={(e) => setNotaRechazo(e.target.value)}
                    aria-describedby={`rechazo-${c.id}-quien`}
                  />
                  {/* GUARDAR ≠ PUBLICAR (Q-1 del CONTRA, 13-10-2026): junto al
                      campo, quién leerá lo que se escriba. Hasta ese día no se
                      decía nada.

                      Se dice lo que HOY pasa, leído del API y de la 0089:
                      · queda en `collaboration_invitation.response_note`, fila
                        de esta organización, y sale en la descarga de sus datos;
                      · ninguna pantalla la muestra: `MatchCandidate` no la trae;
                      · la invitada NO la lee: lee su invitación sólo mientras
                        está vigente (política
                        `collaboration_invitation_la_lee_la_invitada`), y una
                        rechazada no lo está.

                      OJO si un día se ofrece nota al registrar una ACEPTACIÓN
                      (el API ya la admite): ésa la invitada SÍ la lee en su
                      ficha, y este texto no vale para ese campo.

                      Quién debe leerla es la decisión abierta #357; aquí no se
                      decide, se dice. */}
                  {/* <span>, no <p>: el contenedor es un <span> —el formulario en
                      línea de la fila— y dentro no cabe un párrafo. Es un ítem
                      de un flex en columna, así que ocupa su renglón igual. */}
                  <span id={`rechazo-${c.id}-quien`} className={propio.quienLoVe}>
                    <strong>Quién leerá esta nota:</strong> las personas de tu
                    organización, y hoy sólo en la descarga de sus datos: ninguna
                    pantalla la muestra.{' '}
                    {c.organizationName?.trim() || 'La organización invitada'} no la
                    leerá: con el rechazo registrado deja de ver esta invitación.
                  </span>
                  <Button
                    variant="secondary"
                    disabled={enVuelo}
                    onClick={() =>
                      accion(async () => {
                        await respondInvitation(
                          c.invitationId!,
                          'rechazada',
                          notaRechazo.trim() || undefined,
                        );
                        setRechazando(null);
                        setNotaRechazo('');
                      }, 'Registrado el rechazo.')
                    }
                  >
                    Registrar el rechazo
                  </Button>
                  <Button
                    variant="tertiary"
                    onClick={() => {
                      setRechazando(null);
                      setNotaRechazo('');
                    }}
                  >
                    Cancelar
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      <ListFilters
        etiqueta="Buscar capacidades para este desafío"
        onSubmit={(e) => {
          e.preventDefault();
          void buscar();
        }}
        acciones={
          <Button type="submit" variant="secondary">
            Buscar
          </Button>
        }
      >
        <Input
          id="match-buscar"
          label="Buscar capacidades para este desafío"
          type="search"
          size="compact"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
      </ListFilters>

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
                  /* #280: el API pide `MIN_FUNDAMENTO_CANDIDATO` (20) y esta
                     pantalla no lo decía: «Proponer» se encendía vacío y el
                     fundamento corto volvía en 400. */
                  <form
                    className={propio.formulario}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (esCorto(fundamento, MIN_FUNDAMENTO_CANDIDATO)) {
                        setError(avisoDelMinimo('El fundamento', MIN_FUNDAMENTO_CANDIDATO));
                        return;
                      }
                      void accion(async () => {
                        await proposeCandidate(challengeId, {
                          capabilityId: cap.capabilityId,
                          origin: 'manual',
                          rationale: fundamento,
                        });
                        setProponiendo(null);
                        setFundamento('');
                        setCompatibles([]);
                      }, 'Candidato propuesto. Todavía no está en la lista corta.');
                    }}
                  >
                    <Textarea
                      id={`fundamento-${cap.capabilityId}`}
                      required
                      label="Por qué esta capacidad sirve"
                      rows={2}
                      value={fundamento}
                      onChange={(e) => setFundamento(e.target.value)}
                      aria-describedby={
                        esCorto(fundamento, MIN_FUNDAMENTO_CANDIDATO)
                          ? `fundamento-${cap.capabilityId}-motivo`
                          : undefined
                      }
                    />
                    {esCorto(fundamento, MIN_FUNDAMENTO_CANDIDATO) && (
                      <NotaDelMinimo
                        id={`fundamento-${cap.capabilityId}-motivo`}
                        minimo={MIN_FUNDAMENTO_CANDIDATO}
                        para="proponer la capacidad"
                      />
                    )}
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={enVuelo || esCorto(fundamento, MIN_FUNDAMENTO_CANDIDATO)}
                      aria-describedby={
                        esCorto(fundamento, MIN_FUNDAMENTO_CANDIDATO)
                          ? `fundamento-${cap.capabilityId}-motivo`
                          : undefined
                      }
                    >
                      Proponer
                    </Button>
                  </form>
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

      {/*
        * El API topa la búsqueda en 50 y no manda un total. Sin este aviso, la
        * pantalla pintaba las 50 y callaba: cincuenta de cincuenta y cincuenta
        * de doscientas se leen igual, y un gestor concluye que no hay más
        * capacidad para su desafío. `total={null}` porque no se sabe cuántas
        * hay —no se inventa una cifra—; cuando la lista llega al tope,
        * `ListaCortada` dice «se muestran las primeras 50», que es cierto
        * pase lo que pase, y sugiere afinar la búsqueda.
        */}
      {compatibles.length > 0 && (
        <ListaCortada
          mostradas={compatibles.length}
          total={null}
          tope={TOPE_DE_COMPATIBLES}
          sugerencia="Afina el texto para acercar lo que buscas."
        />
      )}
    </div>
  );
}
