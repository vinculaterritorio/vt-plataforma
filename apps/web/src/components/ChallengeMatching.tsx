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
 *
 * DOS MODOS (#352; decisión del dueño del 13-10-2026, L-214). El matching de un
 * desafío publicado lo gestiona la Secretaría Técnica, y la empresa dueña ve la
 * lista corta y las invitaciones. Qué modo toca lo decide la ficha con lo que
 * manda el servidor (`Challenge.matchingAccess`), no con el tipo de
 * organización ni con el rol (L-205):
 *
 *   gestion  la herramienta completa: buscar, proponer, lista corta, descartar
 *            e invitar. Quien gestiona: la Secretaría Técnica de la región.
 *   lectura  la lista corta y el estado de cada invitación, sin buscar,
 *            proponer, descartar ni invitar. Quien la usa: la empresa dueña.
 *            Los propuestos y los descartados no se pintan.
 *
 * En `lectura` queda UNA acción, y no es de gestión: si la invitación es para
 * la propia organización que lee (`invitationToOwnOrganization`, I-19), esa
 * organización es la invitada y la responde aquí; desde #371 también le sale
 * en «Mi trabajo», que lleva a esta misma ficha.
 *
 * Desde #353 (0100) el corte está también en el servidor: el API ya no le
 * manda a la empresa los propuestos ni los descartados (lo recorta la base), y
 * cada ruta de gestión le responde 403. El filtro de `visibles` se queda como
 * segunda barrera de la pantalla: si un día el API volviera a mandarlos, no
 * se pintarían.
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

/**
 * H3 del CONTRA de #352. Lo que la empresa lee cuando la lista corta no se le
 * puede servir por permiso (403) o porque el desafío ya no le es visible (404).
 */
const SIN_ACCESO: Readonly<Record<number, { que: string; queHacer: string }>> = {
  403: {
    que: 'Tu rol en esta organización no puede ver la lista corta de este desafío.',
    queHacer: 'Si necesitas seguirla, pide a la administración de la plataforma que revise tu rol.',
  },
  404: {
    que: 'La lista corta de este desafío ya no está disponible para tu organización.',
    queHacer: 'Vuelve a Desafíos para ver los que tu organización puede leer.',
  },
};

/** Qué ofrece la herramienta: ver la cabecera (#352). */
export type ModoDelMatching = 'gestion' | 'lectura';

/** Lo que la empresa ve en `lectura`: la lista corta. Los demás no se pintan. */
const EN_LISTA_CORTA = 'en_shortlist';

export function ChallengeMatching({
  challengeId,
  modo,
}: {
  challengeId: string;
  /** Obligatorio a propósito: quien monta la herramienta dice qué ofrece. */
  modo: ModoDelMatching;
}) {
  const gestiona = modo === 'gestion';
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
   * El motivo del descarte se pedía con `window.prompt`: un cuadro del sistema
   * operativo encima de la pantalla, sin los tokens del producto, sin foco
   * gobernado y sin sitio donde decir que se espera que se escriba. Se pide
   * ahora en la propia fila, con la misma forma que el fundamento de una
   * propuesta, que ya se pedía así. (La nota de «registrar el rechazo» se pedía
   * igual; desde I-19 (#357) quien invita ya no registra respuestas.)
   */
  const [descartando, setDescartando] = useState<string | null>(null);
  const [motivoDescarte, setMotivoDescarte] = useState('');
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
  const [fallo, setFallo] = useState<{ detalle: string | null; status?: number } | null>(null);

  const recargar = useCallback(async () => {
    setCandidatos(await listCandidates(challengeId));
  }, [challengeId]);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      // Antes de pintar: una invitación vencida hace semanas se mostraría como
      // «enviada» y alguien esperaría una respuesta que ya no puede llegar. Es
      // mantenimiento, así que si falla no se detiene nada.
      //
      // Sólo quien GESTIONA (H2 del CONTRA de #352): es una escritura de
      // `match.manage`, que desde #353 es de la Secretaría Técnica (a la
      // empresa le respondería 403), y la lectura no escribe nada al abrir.
      //
      // Por ESTE desafío (#368): la ruta por desafío alcanza también lo que la
      // Secretaría Técnica envió en nombre de la empresa (0101), y sin eso la
      // vencida seguía «enviada» y no se ofrecía «Invitar de nuevo».
      if (gestiona) await expireOverdueInvitations(challengeId).catch(() => undefined);
      await recargar();
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err), status: estadoHttp(err) });
    } finally {
      setLoading(false);
    }
  }, [recargar, gestiona, challengeId]);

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
       * es verdad: por ejemplo, el candidato ya tenía una invitación en curso.
       * Se vuelve a pedir, para que la fila deje de ofrecer una acción que el
       * servidor ya no admite. Hasta el 13-10-2026 la frase del servidor pedía
       * «vuelve a cargar los candidatos» y la pantalla no daba con qué: había
       * que recargar la página entera.
       *
       * Sólo con 409. Con cualquier otro fallo (sin red, 5xx, un dato mal
       * escrito) la lista sigue siendo lo último que se supo, y releerla no
       * arregla nada.
       *
       * Si la relectura falla, se queda lo que había: lo que hay que leer es
       * la frase de la acción, no un segundo error que la tape.
       */
      if (estadoHttp(err) === 409) {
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

  if (loading) {
    return (
      <Cargando>{gestiona ? 'Cargando candidatos…' : 'Cargando la lista corta…'}</Cargando>
    );
  }

  // En `lectura`, sólo la lista corta (#352). En `gestion`, todo.
  const visibles = gestiona ? candidatos : candidatos.filter((c) => c.status === EN_LISTA_CORTA);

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

      {fallo && !gestiona && fallo.status !== undefined && SIN_ACCESO[fallo.status] ? (
        /* H3 del CONTRA de #352. En lectura, un 403 o un 404 no se arreglan
           reintentando: se dice qué pasó y qué hacer con una frase propia, sin
           el texto del servidor y sin «Reintentar». */
        <FalloDeCarga que={SIN_ACCESO[fallo.status]!.que} detalle={SIN_ACCESO[fallo.status]!.queHacer} />
      ) : fallo ? (
        <FalloDeCarga
          que={
            gestiona
              ? 'No se pudieron cargar los candidatos de este desafío.'
              : 'No se pudo cargar la lista corta de este desafío.'
          }
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      ) : visibles.length === 0 ? (
        gestiona ? (
          <div className={styles.empty}>
            <p>Todavía no hay candidatos para este desafío</p>
            <p className={styles.emptyHint}>
              Busca capacidades abajo y propón las que puedan servir. Proponer no
              invita a nadie: después decides cuáles pasan a la lista corta.
            </p>
          </div>
        ) : (
          /* #352. Vacío de la empresa: no es un error ni algo que ella tenga
             que hacer. Dice quién mueve esto y la única condición conocida
             por la que nadie lo movería (D-13.4: sin región registrada no hay
             Secretaría Técnica que gestione), con a quién pedírselo (L-196:
             la ficha de la organización la mantiene la administración). */
          <div className={styles.empty}>
            <p>Todavía no hay nadie en la lista corta</p>
            <p className={styles.emptyHint}>
              Cuando la Secretaría Técnica pase una capacidad a la lista corta,
              aparecerá aquí con el estado de su invitación. La Secretaría
              Técnica sólo gestiona desafíos de organizaciones que tienen su
              región registrada: si la tuya no la tiene, pídesela a la
              administración de la plataforma.
            </p>
          </div>
        )
      ) : (
        <ul
          className={propio.lista}
          aria-label={gestiona ? 'Candidatos del desafío' : 'Lista corta del desafío'}
        >
          {visibles.map((c) => (
            <li key={c.id} className={propio.fila} data-testid={`cand-${c.id}`}>
              <span className={propio.texto}>
                <span className={propio.titulo}>
                  {c.capabilityTitle}
                  {c.organizationName ? ` · ${c.organizationName}` : ''}
                </span>
                {/* #384 (I-33, opción B). La marca del conflicto visible: la
                    capacidad es de la MISMA organización que gestiona el
                    matching. La pinta quien gestiona y quien decide —la
                    empresa en lectura—: es información para decidir, no un
                    aviso de error, y no bloquea ninguna acción de la fila. Lo
                    manda el servidor (`offeredByManager`); sin el dato no se
                    dice nada. */}
                {c.offeredByManager === true && (
                  <span className={propio.marcaDeLaSecretaria}>
                    Propuesta por la propia Secretaría Técnica, que es también la
                    oferente.
                  </span>
                )}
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
                    : gestiona
                      ? ''
                      : ' · todavía sin invitación'}
                </span>
              </span>

              <span className={propio.acciones}>
                <Badge status={c.status === 'en_shortlist' ? 'converted' : 'draft'}>
                  {matchCandidateStatusLabel(c.status)}
                </Badge>

                {gestiona && c.status === 'propuesto' && (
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
                {gestiona && c.status === 'en_shortlist' && !c.invitationStatus && (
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

                {/* QUIÉN RESPONDE: sólo la organización invitada (I-19, #357;
                    concilio del 14-10-2026, interina a ratificar por el
                    dueño). Hasta ese día aquí había dos botones, «Registrar
                    que aceptó» y «Registrar que rechazó», con los que quien
                    invita anotaba la respuesta que le dieron por otro medio.
                    Se retiraron: el API responde 403 a quien invita a otra
                    organización. La invitada responde desde su ficha del
                    desafío o desde «Mi trabajo», y su respuesta aparece aquí,
                    detrás del estado de la invitación.

                    Se dice en texto y no se deja el hueco: sin él, una
                    invitación «enviada» sin ninguna acción se lee como un
                    fallo de la pantalla.

                    LA EXCEPCIÓN (B del CONTRA de #357): la invitación que la
                    organización se hizo A SÍ MISMA. Ahí es también la
                    invitada, el API la deja responder y la lista de recibidas
                    aparta las propias, así que se ofrece aquí; «Mi trabajo»
                    la trae desde #371 y enlaza a esta ficha. Lo dice el servidor
                    (`invitationToOwnOrganization`); sin el dato no se ofrece.
                    Rechazarla no es irreversible: tras un rechazo la fila
                    ofrece «Invitar de nuevo». Por eso no pasa por un diálogo. */}
                {c.invitationStatus === 'enviada' && c.invitationToOwnOrganization === true && c.invitationId && (
                  <>
                    <span className={propio.quienResponde}>
                      {gestiona
                        ? 'Tu organización se invitó a sí misma: la respondes tú.'
                        : 'Esta invitación es para tu organización: la respondes tú.'}
                    </span>
                    <Button
                      variant="secondary"
                      disabled={enVuelo}
                      onClick={() =>
                        accion(
                          () => respondInvitation(c.invitationId!, 'aceptada'),
                          'Invitación aceptada.',
                        )
                      }
                    >
                      Aceptar la invitación
                    </Button>
                    <Button
                      variant="tertiary"
                      disabled={enVuelo}
                      onClick={() =>
                        accion(
                          () => respondInvitation(c.invitationId!, 'rechazada'),
                          'Invitación rechazada.',
                        )
                      }
                    >
                      Rechazar la invitación
                    </Button>
                  </>
                )}
                {c.invitationStatus === 'enviada' && !(c.invitationToOwnOrganization === true && c.invitationId) && (
                  <span className={propio.quienResponde}>
                    La responde la organización invitada: aquí verás si la acepta o la rechaza.
                  </span>
                )}

                {/* RF-010: si venció o la rechazaron, se puede volver a intentar.
                    Antes esto era un callejón sin salida —el API decía «envía una
                    nueva» y la pantalla no daba por dónde—. */}
                {gestiona &&
                  c.status === 'en_shortlist' &&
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
              {gestiona && descartando === c.id && (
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
            </li>
          ))}
        </ul>
      )}

      {/* #352. Buscar y proponer es de quien gestiona. En `lectura` no se
          pinta: un buscador sin «Proponer» invita a algo que no se puede hacer. */}
      {gestiona && (
      <>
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
      </>
      )}
    </div>
  );
}
