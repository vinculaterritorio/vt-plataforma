/**
 * El ciclo de vida del desafío — M03 (RF-004, RF-005, RF-006, RF-007, RF-009,
 * RF-010) sobre la migración 0036.
 *
 * ------------------------------------------------------------ POR QUÉ EXISTE
 *
 * Hasta hoy un desafío nacía en borrador y no salía nunca: el único UPDATE del
 * API era el de título, objetivo y alcance. En la ficha se veía el síntoma —el
 * texto «Este desafío ya no está en borrador» era inalcanzable— y detrás
 * faltaban seis requisitos P1 enteros.
 *
 * ------------------------------------------------- RF-007 EN LA PANTALLA
 *
 * «Priorizar sin confundir prioridad con admisibilidad» también es una regla de
 * interfaz, y aquí se cumple así:
 *
 *   · Son DOS bloques con encabezado propio, no dos campos de un formulario.
 *   · El desplegable de prioridad NO se deshabilita porque el desafío no sea
 *     admisible. Deshabilitarlo diría, sin decirlo, que hay que admitir antes
 *     de priorizar; y es al revés: priorizar sirve justamente para ordenar la
 *     cola de lo que todavía no se ha revisado.
 *   · Cada bloque lleva escrito que el otro no depende de él, porque la
 *     confusión que el requisito nombra es de las que se arreglan diciéndolo.
 *
 * Lo único que apaga los dos bloques es el cierre, y no por admisibilidad: un
 * desafío cerrado está congelado entero, y el motor lo rechazaría igual.
 *
 * ---------------------------------------------------------------- RF-004/005
 *
 * La revisión tiene tres salidas y las tres están a la vista al mismo tiempo:
 * admisible, pedir antecedentes e inadmisible. Esconder las dos negativas
 * detrás de un menú convierte «revisar» en «aprobar», que es exactamente lo que
 * el requisito no dice.
 *
 * QUIÉN DECIDE LO DICE EL SERVIDOR (#350, concilio del 13-10-2026). El campo y
 * los tres botones se pintan sólo cuando la ficha trae
 * `puedeDecidirAdmisibilidad === true`, que el servidor calcula con la sesión:
 * estado, acceso, rol y que quien mira NO sea quien creó el desafío. Ausente es
 * «no puede». A quien su rol revisa y no puede —la autora— no se le deja un
 * hueco mudo: lee, en el aviso de «en revisión», el motivo que entrega el
 * servidor (`motivoNoPuedeDecidirAdmisibilidad`), que es el mismo texto del 403.
 *
 * Hasta ese día este comentario decía que el botón se veía para todos y que el
 * rechazo del motor lo explicaba. Dejó de ser verdad dos veces: los botones
 * pasaron a depender del rol, y el rol no sabe quién creó el desafío.
 *
 * ------------------------------- LA REVISIÓN DESDE OTRA ORGANIZACIÓN (0081)
 *
 * Decisión del dueño, ratificada el 07-10-2026 (interina desde el 02-10): enviar a revisión
 * comparte el desafío con la Secretaría Técnica, que es quien decide su
 * admisibilidad. Eso cambia la pantalla por los dos lados:
 *
 *   · A quien ENVÍA se le dice, junto al botón y antes de pulsarlo, quién lo va
 *     a poder leer. Guardar no publica; enviar a revisión sí comparte, y una
 *     pantalla que comparte algo lo enuncia.
 *   · A quien REVISA desde fuera (`revisionExterna`) se le enseña el estado y
 *     los tres resultados de la revisión, y nada más: ni cierre, ni prioridad,
 *     ni clasificación, ni historial. No son suyos, el servidor se los niega, y
 *     lo que no puede hacer no se muestra.
 */

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Select, Textarea } from '@vt/ui';
import {
  CHALLENGE_PRIORITIES,
  addChallengeTaxonomy,
  challengePriorityLabel,
  closeChallenge,
  listChallengeTaxonomies,
  removeChallengeTaxonomy,
  reviewChallenge,
  sendChallengeToMatching,
  setChallengePriority,
  submitChallenge,
  type Challenge,
  type ChallengePriority,
  type ChallengeTaxonomy,
} from '@/services/challenges';
import { listTaxonomy, type TaxonomyNode } from '@/services/capabilities';
import { getAuditLog, getTiempos, type AuditEvent, type Tiempos } from '@/services/audit';
import { auditEventLabel, challengeStatusLabel, conPunto } from '@/services/labels';
import { MIN_MOTIVO_DESAFIO } from '@vt/contracts';
import { detalleDelFallo, FalloDeCarga } from './FalloDeCarga';
import { NotaDelMinimo, esCorto } from './NotaDelMinimo';
import styles from './ChallengeLifecycle.module.css';

interface Props {
  challenge: Challenge;
  /**
   * Si esta membresía puede escribir. Espeja exactamente los roles que el API
   * exige hoy en `challenge.create`; cuando P-05 separe la revisión habrá dos
   * banderas y no una. Se pasa desde la ficha en vez de calcularse aquí para
   * que el componente no tenga que conocer la sesión.
   *
   * Lo que apaga es SÓLO lo que escribe. El estado, los avisos, la
   * clasificación y el historial se siguen viendo: quien consulta un desafío
   * tiene derecho a saber en qué punto está y por qué se cerró.
   */
  canAct: boolean;
  /**
   * Si el ROL de quien mira revisa la admisibilidad (`canReviewChallenge`).
   * SEPARADO de `canAct` porque el servidor los separa: `challenge.review` es
   * de gestores; el resto del ciclo es de quien registra o estructura.
   *
   * Desde #350 NO enciende los controles de la decisión: eso lo dice el
   * servidor en `challenge.puedeDecidirAdmisibilidad`. Aquí sólo elige qué se
   * le DICE a quien mira: los avisos de quien revisa, y si se le muestra el
   * motivo del servidor (a quien su rol no revisa le llegaría un motivo de rol
   * que le pide enviar lo que ya envió).
   */
  canReview: boolean;
  /**
   * Se llama después de cada acto para que la ficha vuelva a leer la fila.
   *
   * El guion bajo no es un descuido: `no-unused-vars` de ESLint es una regla de
   * JavaScript y denuncia el nombre de un parámetro dentro de un TIPO de
   * función, que no se ejecuta nunca —es documentación—. La convención del
   * proyecto para eso es `argsIgnorePattern: '^_'`. Lo limpio sería que lo
   * comprobara `tsc` con `noUnusedParameters`, pero encenderlo hoy saca 23
   * errores, casi todos en specs ya declarados muertos.
   */
  onChanged: (_actualizado: Challenge) => void;
  /**
   * Vuelve a leer la ficha del servidor (#350). Se llama cuando una decisión de
   * admisibilidad recibe un 409: otra persona decidió antes, y lo que esta
   * pantalla tiene delante ya no es verdad. No recibe ni devuelve el desafío:
   * la ficha lo relee y lo entrega por `challenge`, como siempre.
   */
  onRecargar?: () => Promise<unknown>;
  /**
   * El desafío es de OTRA organización y se está leyendo porque ésta lo envió a
   * la revisión de admisibilidad de la organización activa. Con esto puesto el
   * componente es sólo la revisión: no pide la clasificación ni el historial
   * —el servidor responde 404, no son de quien revisa— ni ofrece controles de
   * la dueña. `presentadoPor` es el nombre de la organización que lo presenta.
   */
  revisionExterna?: {
    presentadoPor: string | null;
    /**
     * #352 (H3 del CONTRA). La organización que mira gestiona el matching de
     * este desafío (`Challenge.matchingAccess === 'manage'`, del servidor). Con
     * el desafío publicado, «lo que sigue es de quien lo presenta» deja de ser
     * cierto: el matching es suyo.
     */
    gestionaMatching?: boolean;
  } | null;
}

/*
 * La longitud mínima de un motivo es `MIN_MOTIVO_DESAFIO`, de `@vt/contracts`
 * (#280). Aquí hubo una copia del número («la misma que exige el motor»), que
 * sólo se usaba para el texto de ayuda: los botones seguían encendidos con el
 * campo vacío y el 400 del API era quien avisaba.
 */
const NOTA_REVISION = 'ch-nota-revision-minimo';
const NOTA_CIERRE = 'ch-motivo-cierre-minimo';
const NOTA_ENVIO = 'ch-envio-quien-lo-ve';
const NOTA_ADMISIBLE = 'ch-nota-no-se-guarda';
const NOTA_RETIRO = 'ch-retiro-de-la-revision';

/**
 * #350, E1 (concilio del 13-10-2026). Cerrar un desafío propio que está en
 * revisión es RETIRARLO, y la fila queda igual que la de uno declarado
 * inadmisible. Lo que la pantalla dice sale de `closedAs`, que calcula el
 * servidor, y sólo de su valor explícito.
 */
const RETIRADO = 'Retirado por su organización';

/** Los eventos que cierran un desafío: el cierre y la inadmisibilidad. */
const EVENTOS_DE_CIERRE = ['ChallengeClosed', 'ChallengeRejected'];
const EVENTOS_DE_SOLICITUD = ['ChallengeInfoRequested'];

/**
 * El texto que una persona escribió y que corresponde a un evento del
 * historial: el motivo del cierre o la solicitud de antecedentes.
 *
 * #287, segunda parte (decisión del dueño, 06-10-2026). El historial ya NO lo
 * trae: `detail` lleva ids, códigos y contadores, y nada más. El motivo y la
 * solicitud son del DESAFÍO (`closureReason`, `infoRequest`) y de ahí se leen,
 * con los permisos del desafío.
 *
 * El desafío guarda UNA solicitud —la vigente— y UN motivo. Por eso el texto se
 * pone sólo en el ÚLTIMO evento de su clase, que es al que pertenece: una
 * solicitud anterior, ya respondida, no se reescribe con las palabras de la
 * siguiente. (Antes el servidor repetía el texto vigente en todos.)
 */
function textoDelDominio(
  eventos: AuditEvent[],
  i: number,
  challenge: Challenge,
): { reason?: string; request?: string; solicitudAnterior?: boolean } {
  const tipo = eventos[i]?.eventType ?? '';
  const esElUltimo = (tipos: string[]) =>
    !eventos.slice(i + 1).some((e) => tipos.includes(e.eventType));
  /*
   * El texto es de ESTE evento sólo si el evento no es anterior a la marca que
   * el desafío guarda junto al texto. Tras una acción la ficha recibe el desafío
   * nuevo antes de releer el historial: durante ese instante el «último» evento
   * de la lista vieja es el anterior, y sin esta comparación se le pondrían las
   * palabras de la solicitud nueva (QA, 07-10-2026). Un segundo de margen: la
   * marca y el evento se escriben en la misma transacción.
   */
  const noEsAnteriorA = (marca: string | null) =>
    !marca || Date.parse(eventos[i]?.occurredAt ?? '') >= Date.parse(marca) - 1000;
  // El cierre no necesita la comparación: `closed` es terminal (0036), así que
  // hay como mucho un evento de cierre y no existe uno «anterior».
  if (EVENTOS_DE_CIERRE.includes(tipo) && challenge.closureReason && esElUltimo(EVENTOS_DE_CIERRE)) {
    return { reason: challenge.closureReason };
  }
  if (EVENTOS_DE_SOLICITUD.includes(tipo)) {
    if (challenge.infoRequest && esElUltimo(EVENTOS_DE_SOLICITUD) && noEsAnteriorA(challenge.infoRequestedAt)) {
      return { request: challenge.infoRequest };
    }
    // Una solicitud ya respondida: el desafío sólo guarda la vigente. Se dice,
    // para que la línea no quede muda donde antes había un texto (y era falso).
    if (!esElUltimo(EVENTOS_DE_SOLICITUD)) return { solicitudAnterior: true };
  }
  return {};
}

/**
 * Lo que el historial guarda de cada evento y hay que enseñar en claro. Es la
 * lección de M13: el detalle existe para que se lea, y un `detail` que sólo se
 * pinta como JSON no lo lee nadie.
 *
 * `delDominio` es el motivo o la solicitud, leídos del desafío. Los dos nombres
 * de catálogo —quién decidió, qué categoría— vienen en el evento, fuera de
 * `detail`.
 */
/**
 * La duración que ya calculó el API, en castellano. No mide nada: sólo escribe
 * el número que vino. `2.5` se lee «2,5 horas».
 */
function duracionLegible(horas: number): string {
  const [entera, frac = ''] = String(horas).split('.');
  const decimales = frac.replace(/0+$/, '');
  const texto = decimales === '' ? entera : `${entera},${decimales}`;
  return `${texto} horas`;
}

function detalleLegible(
  evento: AuditEvent,
  delDominio: { reason?: string; request?: string; solicitudAnterior?: boolean },
): string | null {
  const d = evento.detail ?? {};
  /*
   * 0081. Quién decidió, cuando lo decidió otra organización. Va DELANTE del
   * motivo o de la solicitud: «qué se pidió» sin «quién lo pidió» deja a la
   * empresa sin saber a quién contestarle.
   */
  const decidio = evento.reviewerOrganizationName
    ? `Lo decidió ${evento.reviewerOrganizationName}.`
    : null;
  const con = (texto: string | null) => [decidio, texto].filter(Boolean).join(' ') || null;
  if (delDominio.reason) return con(`Motivo: ${delDominio.reason}`);
  if (delDominio.request) return con(`Se pidió: ${delDominio.request}`);
  if (delDominio.solicitudAnterior) return con('Solicitud anterior; su texto no se conserva.');
  if (decidio) return decidio;
  if (evento.taxonomyLabel) return `Categoría: ${evento.taxonomyLabel}`;
  if ('priority' in d) {
    const valor = challengePriorityLabel((d.priority as string) ?? null);
    // Se dice el estado porque el evento lo guarda: deja por escrito que
    // priorizar no movió la admisibilidad.
    const estado = typeof d.status === 'string' ? challengeStatusLabel(d.status) : null;
    return estado
      ? `Prioridad: ${valor}. El estado siguió siendo «${estado}».`
      : `Prioridad: ${valor}`;
  }
  return null;
}

export function ChallengeLifecycle({
  challenge,
  canAct,
  canReview,
  onChanged,
  onRecargar,
  revisionExterna = null,
}: Props) {
  /**
   * `null` significa «no se pudo leer», y NO es lo mismo que un array vacío,
   * que significa «no hay». En un producto cuyo propósito es la trazabilidad,
   * confundirlos es afirmar sobre el registro algo que no se sabe.
   *
   * Vale para los tres (#310). Hasta el 01-10-2026 sólo el historial lo
   * cumplía: un fallo al leer la clasificación decía «Todavía sin clasificar»
   * —y alguien volvía a clasificar lo ya clasificado—, y un fallo del catálogo
   * decía «No queda ninguna por añadir», que es una afirmación sobre el
   * catálogo y no sobre la red.
   */
  const [etiquetas, setEtiquetas] = useState<ChallengeTaxonomy[] | null>([]);
  const [catalogo, setCatalogo] = useState<TaxonomyNode[] | null>([]);
  const [eventos, setEventos] = useState<AuditEvent[] | null>([]);
  /**
   * `undefined` es «todavía se está leyendo», `null` es «falló» y un objeto con
   * `tramos` vacíos es «no hay transiciones». No se colapsan: un fallo leído
   * como vacío diría que el desafío tardó cero.
   */
  const [tiempos, setTiempos] = useState<Tiempos | null | undefined>(undefined);
  const [detalleTiempos, setDetalleTiempos] = useState<string | null>(null);
  const [nodoElegido, setNodoElegido] = useState('');
  const [nota, setNota] = useState('');
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensajeAccion, setMensajeAccion] = useState<string | null>(null);
  const avisoAccionRef = useRef<HTMLParagraphElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  /**
   * #350. El servidor respondió 409 a una decisión: otra persona decidió antes.
   * Los controles dejan de ofrecerse EN EL ACTO y sin depender de la relectura,
   * que puede fallar: un segundo intento sobre algo ya decidido sólo puede dar
   * otro 409. Vuelve a `false` cuando el estado que se lee cambia, que es
   * cuando el servidor vuelve a decir qué se puede hacer.
   */
  const [decididoPorOtra, setDecididoPorOtra] = useState(false);
  useEffect(() => {
    setDecididoPorOtra(false);
  }, [challenge.id, challenge.status]);

  const cerrado = challenge.status === 'closed';
  /** E1. Lo retiró su organización estando en revisión: lo dice el servidor. */
  const retirado = cerrado && challenge.closedAs === 'withdrawn_from_review';
  const externa = revisionExterna !== null;
  const presentadoPor = revisionExterna?.presentadoPor ?? 'la organización que lo presenta';
  /** Se puede operar el ciclo: ni cerrado, ni sin permiso, ni siendo de otra organización. */
  const puedeObrar = canAct && !cerrado && !externa;
  const enRevision = challenge.status === 'submitted';
  /**
   * #350. Decidir la admisibilidad: lo dice el servidor, y sólo vale `true`
   * EXPLÍCITO. Ni el rol ni la ausencia del campo encienden nada.
   */
  const puedeRevisar =
    challenge.puedeDecidirAdmisibilidad === true && !cerrado && !decididoPorOtra;
  /**
   * Por qué no puede, con las palabras del servidor. Sólo para quien su rol
   * revisa, y sólo mientras hay algo que decidir.
   */
  const motivoDelServidor =
    enRevision && !puedeRevisar && canReview && !decididoPorOtra
      ? (challenge.motivoNoPuedeDecidirAdmisibilidad ?? '').trim() || null
      : null;
  /**
   * El rol revisa, hay una decisión pendiente y el servidor no dijo ni que
   * puede ni por qué no: un API anterior a #350 (la web se despliega antes que
   * él). No se ofrecen los controles —falla cerrado— y se dice, en vez de
   * dejar la pantalla muda.
   */
  const sinConfirmar =
    enRevision && !puedeRevisar && canReview && motivoDelServidor === null && !decididoPorOtra;
  const id = challenge.id;

  const cargarTiempos = useCallback(() => {
    setTiempos(undefined);
    setDetalleTiempos(null);
    return getTiempos('challenge', id)
      .then((leidos) => {
        setTiempos(leidos);
      })
      .catch((err: unknown) => {
        setTiempos(null);
        setDetalleTiempos(detalleDelFallo(err));
      });
  }, [id]);

  const recargarApoyo = useCallback(async () => {
    // Quien revisa desde otra organización no lee ni la clasificación ni el
    // historial: son de la dueña y el servidor responde 404. No se piden.
    // Tampoco los tiempos: el API sólo los mide de un desafío propio, y desde
    // fuera respondería 404, que aquí se leería como «tardó cero».
    if (externa) return;
    // Que falle no puede impedir operar el ciclo: son datos de apoyo.
    await Promise.all([
      listChallengeTaxonomies(id).then(setEtiquetas).catch(() => setEtiquetas(null)),
      // Que falle no impide operar el ciclo —siguen siendo datos de apoyo— pero
      // el fallo se RECUERDA: antes se guardaba un array vacío y la pantalla
      // afirmaba «aún no hay eventos», que es una declaración FALSA sobre la
      // bitácora, no una ausencia de datos.
      getAuditLog('challenge', id).then(setEventos).catch(() => setEventos(null)),
      // Aparte del historial a propósito: si los tiempos fallan, los eventos
      // siguen. Un Promise.all sin este catch tumbaría las dos lecturas.
      cargarTiempos(),
    ]);
  }, [id, externa, cargarTiempos]);

  useEffect(() => {
    void recargarApoyo();
  }, [recargarApoyo, challenge.status, challenge.priority]);

  const cargarCatalogo = useCallback(() => {
    if (externa) return;
    void listTaxonomy()
      .then(setCatalogo)
      .catch(() => setCatalogo(null));
  }, [externa]);

  useEffect(() => {
    cargarCatalogo();
  }, [cargarCatalogo]);

  /**
   * Envuelve cada acto: un solo sitio donde se pone el «ocupado», se limpia el
   * error anterior y se refresca. Sin esto, el mensaje de un fallo anterior se
   * queda en pantalla al lado de una acción que sí funcionó.
   */
  const ejecutar = async (
    nombre: string,
    fn: () => Promise<Challenge>,
    mensaje?: string,
    esDecision = false,
  ) => {
    setOcupado(nombre);
    setError(null);
    try {
      const nuevo = await fn();
      if (mensaje) {
        setMensajeAccion(mensaje);
      }
      onChanged(nuevo);
      await recargarApoyo();
      setTimeout(() => {
        avisoAccionRef.current?.focus();
      }, 0);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo completar la acción. Intenta de nuevo.',
      );
      /*
       * #350. Un 409 a una DECISIÓN de admisibilidad: el desafío ya no espera
       * revisión —otra persona decidió antes—. El mensaje del servidor se
       * queda, los controles se retiran y la ficha se relee. Si la relectura
       * falla no se añade otro error: lo que hay que saber ya está dicho, y los
       * controles no vuelven. El foco va al mensaje: el botón que lo tenía
       * desaparece y no puede caer en <body>.
       */
      if (esDecision && (err as { status?: number } | null)?.status === 409) {
        setDecididoPorOtra(true);
        if (onRecargar) await onRecargar().catch(() => undefined);
        setTimeout(() => {
          errorRef.current?.focus();
        }, 0);
      }
    } finally {
      setOcupado(null);
    }
  };

  /**
   * Sobre el texto recortado, igual que el API. «Declarar admisible» no mira
   * la nota: es la única de las tres salidas que el motor acepta sin motivo.
   */
  const notaCorta = esCorto(nota, MIN_MOTIVO_DESAFIO);
  /**
   * #350. Con «admisible» la nota no viaja ni se guarda: no hay dónde (decisión
   * del concilio, 13-10-2026). Si hay algo escrito se DICE junto al botón,
   * antes de pulsarlo, y el botón no se bloquea: declarar admisible con texto
   * a medio escribir es legítimo, lo que no puede pasar es creer que quedó.
   */
  const notaQueNoSeGuardara = nota.trim() !== '';
  const motivoCorto = esCorto(motivo, MIN_MOTIVO_DESAFIO);

  const opcionesDeCatalogo = (catalogo ?? [])
    .filter((n) => !(etiquetas ?? []).some((e) => e.taxonomyId === n.id))
    .map((n) => ({ value: n.id, label: n.label }));

  return (
    <>
      {/* -------------------------------------------------- RF-004/005/009/010 */}
      <section className={styles.bloque} aria-labelledby="ciclo-titulo">
        <h2 id="ciclo-titulo" className={styles.encabezado}>
          {externa ? 'Revisión de admisibilidad' : 'Admisibilidad y avance'}
        </h2>
        {externa ? (
          <p className={styles.explicacion}>
            {presentadoPor} envió este desafío a revisión.{' '}
            {/* «Aquí decides» sólo a quien decide: lo dice el servidor (#350).
                Ya decidido se sigue diciendo de quién es lo demás, sin más. */}
            {puedeRevisar && enRevision
              ? 'Aquí decides su admisibilidad; su contenido, su prioridad y el resto de su recorrido son de esa organización.'
              : 'Su contenido, su prioridad y el resto de su recorrido son de esa organización.'}
          </p>
        ) : (
          <p className={styles.explicacion}>
            Dónde está el desafío en su recorrido. No tiene que ver con su
            prioridad: un desafío urgente puede estar todavía en borrador.
          </p>
        )}
        <p className={styles.estadoActual}>
          Estado: <strong>{challengeStatusLabel(challenge.status)}</strong>
          {challenge.reviewedAt && (
            <>
              {' · '}Revisado el{' '}
              {new Date(challenge.reviewedAt).toLocaleDateString('es-CL')}
            </>
          )}
        </p>

        {mensajeAccion && (
          <p
            ref={avisoAccionRef}
            tabIndex={-1}
            className={styles.aviso}
            role="status"
          >
            {mensajeAccion}
          </p>
        )}

        {/* RF-005: lo que se pidió, arriba y entero, porque es lo que hay que
            resolver antes de volver a enviarlo. */}
        {challenge.infoRequest && challenge.status === 'draft' && (
          <p className={styles.aviso} role="status">
            <strong className={styles.avisoTitulo}>
              {externa ? 'Pediste antecedentes' : 'Se pidieron antecedentes'}
            </strong>
            {challenge.infoRequest}
          </p>
        )}

        {/* Devuelto: vuelve a ser un borrador, y un borrador es sólo de su
            organización. Se dice ANTES de que la persona recargue y se encuentre
            con que ya no lo ve. */}
        {externa && challenge.status === 'draft' && (
          <p className={styles.explicacion}>
            El desafío volvió a {presentadoPor} para que complete lo que falta.
            Dejarás de verlo hasta que lo envíe otra vez a revisión; entonces
            volverá a aparecer en tus pendientes.
          </p>
        )}

        {/* En revisión, dicho con palabras y con quién la hace. UN aviso: a
            quien su rol revisa y no puede decidir —la autora— se le dice aquí
            mismo por qué, con el texto que entrega el servidor (#350). No se
            redacta otro en la web ni se añade un segundo aviso. Lleva título,
            borde lateral y texto: el color no dice nada por sí solo. */}
        {!externa && enRevision && (
          <p className={styles.aviso} role="status">
            <strong className={styles.avisoTitulo}>En revisión por la Secretaría Técnica</strong>
            {motivoDelServidor ??
              (canReview
                ? 'La Secretaría Técnica puede leerlo y decidir su admisibilidad. También puede decidirla otra persona de tu organización que gestione; quien registró el desafío no puede admitirlo.'
                : 'La Secretaría Técnica puede leerlo, con su necesidad de origen y sus documentos, y decidirá si es admisible, si faltan antecedentes o si no lo es. Mientras lo revisa no se puede editar; su decisión aparecerá aquí.')}
          </p>
        )}

        {/* El mismo aviso para quien lo lee desde la Secretaría Técnica y no
            puede decidirlo: creó el desafío con otra membresía. Desde fuera no
            había aviso de «en revisión»; éste es el único. */}
        {externa && motivoDelServidor && (
          <p className={styles.aviso} role="status">
            <strong className={styles.avisoTitulo}>En revisión de admisibilidad</strong>
            {motivoDelServidor}
          </p>
        )}

        {sinConfirmar && (
          <p className={styles.explicacion}>
            No se ofrece decidir la admisibilidad desde aquí: no se pudo
            confirmar que puedas decidir la de este desafío. Vuelve a cargar la
            página; si sigue igual, puede decidirla otra persona que gestione.
          </p>
        )}

        {/* RF-010: el motivo del cierre no se esconde en el historial. */}
        {cerrado && challenge.closureReason && (
          <p className={styles.aviso} role="status">
            <strong className={styles.avisoTitulo}>
              {retirado ? RETIRADO : 'Cerrado'}
              {challenge.closedAt &&
                ` el ${new Date(challenge.closedAt).toLocaleDateString('es-CL')}`}
            </strong>
            {challenge.closureReason}
          </p>
        )}

        {puedeObrar && challenge.status === 'draft' && (
          <>
            {/* Guardar no publica; ENVIAR A REVISIÓN SÍ COMPARTE. Se enuncia
                antes de pulsar, y el botón lo lleva como descripción para quien
                llega a él con lector de pantalla. */}
            <p id={NOTA_ENVIO} className={styles.explicacion}>
              Al enviarlo, la Secretaría Técnica podrá leer este desafío, la
              necesidad de origen y sus documentos para revisar su admisibilidad.
              Nadie más.
            </p>
            <div className={styles.acciones}>
              <Button
                variant="secondary"
                loading={ocupado === 'submit'}
                aria-describedby={NOTA_ENVIO}
                onClick={() =>
                  ejecutar(
                    'submit',
                    () => submitChallenge(id),
                    'Desafío enviado a revisión de admisibilidad.',
                  )
                }
              >
                Enviar a revisión de admisibilidad
              </Button>
            </div>
          </>
        )}

        {puedeRevisar && enRevision && (
          <>
            <Textarea
              id="ch-nota-revision"
              label="Qué falta, o por qué no es admisible"
              helpText="Para pedir antecedentes o declararlo inadmisible. Al declararlo admisible este texto no se usa ni se guarda."
              rows={3}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              aria-describedby={notaCorta ? NOTA_REVISION : undefined}
            />
            {notaCorta && (
              <NotaDelMinimo
                id={NOTA_REVISION}
                minimo={MIN_MOTIVO_DESAFIO}
                para="pedir antecedentes o declararlo inadmisible"
              />
            )}
            {notaQueNoSeGuardara && (
              <p id={NOTA_ADMISIBLE} className={styles.explicacion}>
                Lo que escribiste arriba no se usará ni se guardará al declararlo
                admisible.
              </p>
            )}
            <div className={styles.acciones}>
              <Button
                variant="secondary"
                loading={ocupado === 'admisible'}
                aria-describedby={notaQueNoSeGuardara ? NOTA_ADMISIBLE : undefined}
                onClick={() =>
                  ejecutar(
                    'admisible',
                    // Sin nota, aunque haya texto en el campo: el cuerpo es
                    // sólo `{"outcome":"admisible"}`.
                    () => reviewChallenge(id, 'admisible'),
                    'Desafío declarado admisible.',
                    true,
                  )
                }
              >
                Declarar admisible
              </Button>
              <Button
                variant="secondary"
                loading={ocupado === 'antecedentes'}
                disabled={notaCorta}
                aria-describedby={notaCorta ? NOTA_REVISION : undefined}
                onClick={() =>
                  ejecutar(
                    'antecedentes',
                    () => reviewChallenge(id, 'antecedentes', nota.trim()),
                    'Se solicitaron antecedentes adicionales.',
                    true,
                  )
                }
              >
                Pedir antecedentes
              </Button>
              <Button
                variant="secondary"
                loading={ocupado === 'inadmisible'}
                disabled={notaCorta}
                aria-describedby={notaCorta ? NOTA_REVISION : undefined}
                onClick={() =>
                  ejecutar(
                    'inadmisible',
                    () => reviewChallenge(id, 'inadmisible', nota.trim()),
                    'Desafío declarado inadmisible.',
                    true,
                  )
                }
              >
                Declarar inadmisible
              </Button>
            </div>
            {externa && (
              <p className={styles.explicacion}>
                Tu decisión queda en el historial del desafío, a nombre de tu
                organización, y {presentadoPor} la verá en cuanto la registres.
              </p>
            )}
          </>
        )}

        {/* Quien mira desde fuera y su rol no revisa: se dice de quién es. */}
        {externa && !canReview && challenge.status === 'submitted' && (
          <p className={styles.explicacion}>
            Puedes consultar este desafío. Decidir su admisibilidad corresponde
            a quien gestiona en tu organización.
          </p>
        )}

        {/* Ya decidido, visto desde fuera: no queda nada que hacer aquí. */}
        {externa && (challenge.status === 'admissible' || challenge.status === 'published') && (
          <p className={styles.explicacion}>
            La admisibilidad de este desafío ya se decidió: se declaró admisible.{' '}
            {challenge.status === 'published' && revisionExterna?.gestionaMatching === true ? (
              <>
                Su matching lo gestiona tu organización, en «Quién puede ayudar»; el
                resto de su recorrido es de {conPunto(presentadoPor)}
              </>
            ) : (
              <>Lo que sigue es de {conPunto(presentadoPor)}</>
            )}
          </p>
        )}

        {puedeObrar && challenge.status === 'admissible' && (
          <div className={styles.acciones}>
            <Button
              variant="secondary"
              loading={ocupado === 'matching'}
              onClick={() =>
                ejecutar('matching', () => sendChallengeToMatching(id), 'Desafío enviado a matching.')
              }
            >
              Enviar a matching
            </Button>
          </div>
        )}

        {puedeObrar && challenge.status === 'admissible' && (
          <p className={styles.explicacion}>
            {/* Quien lo revisó lo sigue leyendo después de decidir: «sólo lo
                ve tu organización» dejó de ser verdad al enviarlo. */}
            Enviarlo a matching lo hace visible para el ecosistema. Hasta
            entonces lo ven tu organización y la Secretaría Técnica, que puede
            leerlo sin cambiarlo.
          </p>
        )}

        {puedeObrar && (
          <>
            {/* E1. En revisión, cerrar es retirar: se dice ANTES de pulsar, en
                texto, y el botón lo lleva como descripción. */}
            {enRevision && (
              <p id={NOTA_RETIRO} className={styles.explicacion}>
                Este desafío está en revisión. Si lo cierras ahora, lo retiras
                de la revisión de la Secretaría Técnica, que ya no decidirá su
                admisibilidad. Un desafío cerrado no se reabre.
              </p>
            )}
            <Textarea
              id="ch-motivo-cierre"
              required
              label="Motivo del cierre"
              helpText="Queda en el historial."
              rows={2}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              aria-describedby={motivoCorto ? NOTA_CIERRE : undefined}
            />
            {motivoCorto && (
              <NotaDelMinimo
                id={NOTA_CIERRE}
                minimo={MIN_MOTIVO_DESAFIO}
                para={enRevision ? 'retirarlo de la revisión y cerrarlo' : 'cerrar el desafío'}
              />
            )}
            <div className={styles.acciones}>
              <Button
                variant="tertiary"
                loading={ocupado === 'close'}
                disabled={motivoCorto}
                aria-describedby={
                  [enRevision ? NOTA_RETIRO : null, motivoCorto ? NOTA_CIERRE : null]
                    .filter(Boolean)
                    .join(' ') || undefined
                }
                onClick={() =>
                  ejecutar(
                    'close',
                    () => closeChallenge(id, motivo.trim()),
                    enRevision ? 'Desafío retirado de la revisión y cerrado.' : 'Desafío cerrado.',
                  )
                }
              >
                {enRevision ? 'Retirar de la revisión y cerrar' : 'Cerrar desafío'}
              </Button>
            </div>
          </>
        )}

        {/*
          * El aviso mira los DOS permisos. Antes miraba sólo `canAct`, y a un
          * gestor regional —que sí revisa— le decía que hacer avanzar el
          * desafío era de otros, con los botones de revisión escondidos.
          */}
        {!externa && !canAct && !canReview && !cerrado && (
          <p className={styles.explicacion}>
            Puedes consultar este desafío. Hacerlo avanzar corresponde a quien
            registra o estructura en esta organización.
          </p>
        )}

        {/*
          * Y el caso al revés: puede revisar pero no operar el resto del ciclo.
          * Sin esto la pantalla se quedaba muda para quien más tiene que hacer.
          */}
        {!externa && !canAct && canReview && !cerrado && challenge.status !== 'submitted' && (
          <p className={styles.explicacion}>
            Te toca revisar la admisibilidad, y este desafío no está esperando
            revisión ahora mismo.
          </p>
        )}

        {error && (
          <p className={styles.error} role="alert" tabIndex={-1} ref={errorRef}>
            {error}
          </p>
        )}
      </section>

      {/* Prioridad, clasificación e historial son de la organización dueña: a
          quien revisa desde otra no se le muestran (el servidor se los niega). */}
      {!externa && (
      <>
      {/* -------------------------------------------------------------- RF-007 */}
      <section className={styles.bloque} aria-labelledby="prioridad-titulo">
        <h2 id="prioridad-titulo" className={styles.encabezado}>
          Prioridad
        </h2>
        <p className={styles.explicacion}>
          Cuánto corre. Es independiente de la admisibilidad: se puede priorizar
          un desafío que todavía no se ha revisado, y uno admisible puede quedar
          sin priorizar.
        </p>
        <Select
          id="ch-priority"
          label="Prioridad"
          value={challenge.priority ?? ''}
          // Sólo el cierre lo apaga, y no la admisibilidad: ver la cabecera.
          disabled={!puedeObrar || ocupado === 'priority'}
          options={[
            { value: '', label: 'Sin priorizar' },
            ...CHALLENGE_PRIORITIES.map((p) => ({
              value: p,
              label: challengePriorityLabel(p),
            })),
          ]}
          onChange={(e) => {
            const valor = e.target.value === '' ? null : (e.target.value as ChallengePriority);
            void ejecutar('priority', () => setChallengePriority(id, valor));
          }}
        />
      </section>

      {/* -------------------------------------------------------------- RF-006 */}
      <section className={styles.bloque} aria-labelledby="taxonomia-titulo">
        <h2 id="taxonomia-titulo" className={styles.encabezado}>
          Clasificación
        </h2>
        <p className={styles.explicacion}>
          Con el mismo vocabulario que clasifica las capacidades, para que el
          problema y quien sabe resolverlo se puedan comparar. Clasificar no
          cambia el estado ni la prioridad.
        </p>

        {etiquetas === null ? (
          <FalloDeCarga
            tono="nota"
            que="No se pudo leer la clasificación de este desafío."
            onReintentar={() => void recargarApoyo()}
          />
        ) : etiquetas.length === 0 ? (
          <p className={styles.vacio}>Todavía sin clasificar.</p>
        ) : (
          <ul className={styles.etiquetas}>
            {etiquetas.map((e) => (
              <li key={e.taxonomyId} className={styles.etiqueta}>
                <span>
                  {e.label} <span className={styles.codigo}>{e.code}</span>
                </span>
                {puedeObrar && (
                  <Button
                    variant="tertiary"
                    size="compact"
                    loading={ocupado === `quitar-${e.taxonomyId}`}
                    onClick={() =>
                      ejecutar(`quitar-${e.taxonomyId}`, async () => {
                        await removeChallengeTaxonomy(id, e.taxonomyId);
                        return challenge;
                      })
                    }
                  >
                    Quitar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {/* Sin catálogo no hay desplegable que ofrecer, y se DICE: un selector
            vacío con «No queda ninguna por añadir» afirmaría algo del catálogo. */}
        {puedeObrar && catalogo === null && (
          <FalloDeCarga
            tono="nota"
            que="No se pudo cargar el catálogo de categorías, así que ahora no se puede añadir ninguna."
            onReintentar={cargarCatalogo}
          />
        )}

        {puedeObrar && catalogo !== null && (
          <div className={styles.alta}>
            <div className={styles.altaCampo}>
              <Select
                id="ch-taxonomy"
                required
                label="Añadir categoría"
                value={nodoElegido}
                placeholder={
                  catalogo.length === 0
                    ? 'No hay categorías en el catálogo'
                    : opcionesDeCatalogo.length === 0
                      ? 'No queda ninguna por añadir'
                      : 'Elige una categoría'
                }
                options={opcionesDeCatalogo}
                disabled={catalogo.length === 0 || opcionesDeCatalogo.length === 0}
                onChange={(e) => setNodoElegido(e.target.value)}
              />
            </div>
            <Button
              variant="secondary"
              disabled={!nodoElegido || catalogo.length === 0}
              loading={ocupado === 'clasificar'}
              onClick={() =>
                ejecutar('clasificar', async () => {
                  await addChallengeTaxonomy(id, nodoElegido);
                  setNodoElegido('');
                  return challenge;
                })
              }
            >
              Añadir
            </Button>
          </div>
        )}
      </section>

      {/* -------------------------------------------- RF-010, la mitad «historial» */}
      <section className={styles.bloque} aria-labelledby="historial-titulo">
        <h2 id="historial-titulo" className={styles.encabezado}>
          Historial
        </h2>
        {eventos === null ? (
          <div data-testid="historial-sin-leer">
            <FalloDeCarga
              tono="nota"
              que="No se pudo leer el historial."
              onReintentar={() => void recargarApoyo()}
            />
          </div>
        ) : eventos.length === 0 ? (
          <p className={styles.vacio}>Aún no hay eventos de negocio en este desafío.</p>
        ) : (
          <ul className={styles.linea}>
            {eventos.map((evento, i) => {
              const detalle = detalleLegible(evento, textoDelDominio(eventos, i, challenge));
              return (
                <li key={`${evento.occurredAt}-${i}`} className={styles.evento}>
                  <span className={styles.eventoNombre}>
                    {/* E1. El cierre de un desafío retirado no se llama
                        «Cerrado» a secas, que se confunde con el otro cierre
                        desde revisión. `closed` es terminal: hay un solo evento. */}
                    {retirado && evento.eventType === 'ChallengeClosed'
                      ? `${RETIRADO} y cerrado`
                      : auditEventLabel(evento.eventType)}
                  </span>
                  <span className={styles.eventoFecha}>
                    {new Date(evento.occurredAt).toLocaleString('es-CL')}
                  </span>
                  {detalle && <span className={styles.eventoDetalle}>{detalle}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={styles.bloque} aria-labelledby="tiempos-titulo">
        <h2 id="tiempos-titulo" className={styles.encabezado}>
          Tiempos
        </h2>
        <p className={styles.explicacion}>
          Cuánto duró cada estado. Lo mide el servidor a partir de las
          transiciones; aquí no se recalcula.
        </p>
        {tiempos === undefined ? (
          <p className={styles.vacio} role="status">
            Leyendo los tiempos por estado.
          </p>
        ) : tiempos === null ? (
          <div data-testid="tiempos-sin-leer">
            <FalloDeCarga
              tono="nota"
              que="No se pudieron leer los tiempos de este desafío."
              detalle={detalleTiempos}
              onReintentar={() => void cargarTiempos()}
            />
          </div>
        ) : !Array.isArray(tiempos.tramos) || tiempos.tramos.length === 0 ? (
          <p className={styles.vacio}>
            No hay tiempos por estado. Este desafío no tiene transiciones.
          </p>
        ) : (
          <>
            {tiempos.cicloHoras !== null && (
              <p className={styles.estadoActual}>
                Ciclo: {duracionLegible(tiempos.cicloHoras)}
              </p>
            )}
            <ul className={styles.linea}>
              {tiempos.tramos.map((tramo, i) => (
                <li key={`${tramo.estado}-${tramo.desde}-${i}`} className={styles.evento}>
                  <span className={styles.eventoNombre}>
                    {challengeStatusLabel(tramo.estado)}
                  </span>
                  <span className={styles.eventoFecha}>
                    {duracionLegible(tramo.horas)}
                    {tramo.abierto ? ' · sigue en este estado' : ''}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      </>
      )}
    </>
  );
}
