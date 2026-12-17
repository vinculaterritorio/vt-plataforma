/**
 * Detalle de desafío — GET/PATCH /challenges/{id} y el ciclo de vida de M03.
 *
 * Guardar ≠ publicar, y ahora publicar existe: es «enviar a matching», dentro
 * de <ChallengeLifecycle>. Lo que esta ficha edita sigue siendo sólo el
 * borrador; el ciclo, la prioridad, la clasificación y el historial viven en
 * ese componente para que se vean como lo que son —cuatro cosas distintas— y
 * no como más campos del mismo formulario.
 *
 * ──────────────────────────────── LA FICHA DE QUIEN REVISA DESDE FUERA (0081)
 *
 * Decisión del dueño, ratificada el 07-10-2026: enviar a revisión comparte el desafío con
 * la Secretaría Técnica. Cuando la organización activa NO es la dueña
 * (`ownedByActiveOrganization === false`) esta misma ficha se pinta en sólo
 * lectura: el desafío, la necesidad de origen con sus documentos y los
 * controles de la decisión. Ni matching, ni financiamiento, ni proyectos, ni
 * edición: no son de quien revisa, el servidor se los niega, y lo que no puede
 * hacer no se muestra.
 *
 * ──────────────────────────────── LA FICHA DE LA ORGANIZACIÓN INVITADA (0089, #343)
 *
 * Tercer lector, mismo patrón de «lectura ajena»: cuando el servidor dice
 * `access === "invitation"` la ficha es sólo lectura y lo único que se puede
 * hacer es responder la invitación (<InvitacionesRecibidas>). No se monta el
 * ciclo —ni revisión, ni cierre, ni prioridad, ni clasificación, ni historial—
 * ni se pide la necesidad de origen: nada de eso es de la invitada y el
 * servidor se lo niega. Se decide por `access`, que llega del servidor; no por
 * un rol ni por la longitud de `receivedInvitations`, que para la dueña y para
 * quien revisa viene AUSENTE.
 *
 * Tras responder se vuelve a leer la ficha: la invitada que acepta sigue
 * leyendo; la que rechaza, o a la que se le pasó el plazo, deja de leer, y
 * entonces la pantalla lo explica en vez de quedarse con datos que el servidor
 * ya no entrega.
 */

'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Button, Input, Textarea, buttonLinkProps } from '@vt/ui';
import {
  challengePriorityLabel,
  getChallenge,
  leidoPorInvitacion,
  updateChallenge,
  type Challenge,
  type ReceivedInvitation,
} from '@/services/challenges';
import { respondInvitation, type RespuestaAInvitacion } from '@/services/matching';
import { ladoQueRespondio } from '@/services/ladoDeLaRespuesta';
import {
  InvitacionesRecibidas,
  type ResultadoDeResponder,
} from '@/components/InvitacionesRecibidas';
import { getNeed, type Need } from '@/services/needs';
import { listNeedDocuments, type NeedDocument } from '@/services/documents';
import { NecesidadEnLectura } from '@/components/NecesidadEnLectura';
import { AvisoDeConflicto } from '@/components/AvisoDeConflicto';
import { esConflictoDeVersion } from '@/lib/conflicto-de-version';
import { useAlertaALaVista } from '@/lib/useAlertaALaVista';
import { createProject, listProjects, type Project } from '@/services/projects';
import { ChallengeMatching } from '@/components/ChallengeMatching';
import { ChallengeLifecycle } from '@/components/ChallengeLifecycle';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga } from '@/components/FalloDeCarga';
import { PageHeader } from '@/components/PageHeader';
import { SubjectFundingPrescreens } from '@/components/SubjectFundingPrescreens';
import { SubjectInternships } from '@/components/SubjectInternships';
import { challengeStatusLabel, quienVeElDesafio, visibilityLabel, conPunto } from '@/services/labels';
import { useSession } from '@/contexts/SessionContext';
import { useClaveDeContexto } from '@/contexts/clave-de-contexto';
import { canEditNeedDraft, canReviewChallenge } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import { obtenerOrganizacion } from '@/services/organizations';
import styles from '../../needs/[id]/page.module.css';
// Las cinco clases que la hoja compartida dejó de definir: ver la cabecera de la hoja.
import ficha from './page.module.css';

/** Lo que dijo el servidor al volver a preguntar por la ficha. */
type Lectura =
  | { tipo: 'lee'; desafio: Challenge }
  | { tipo: 'no_lee' }
  | { tipo: 'sin_saber' };

/** El estado HTTP que el cliente dejó en el error, si lo dejó. */
const estadoHttp = (err: unknown): number | undefined =>
  (err as { status?: number } | null)?.status;

/*
 * QUÉ RECIBE LA INVITADA AL RESPONDER, según `responderInvitacion` del API y
 * el contrato (`respondCollaborationInvitation`), releídos el 13-10-2026:
 *
 *   · 404, con el cuerpo de una invitación inventada: la que ya figura
 *     RECHAZADA y la que VENCIÓ. Dejó de leerlas, y para ella es como si no
 *     existieran. El 404 no dice cuál de las dos fue —el contrato no las
 *     distingue a propósito—, así que la pantalla tampoco adivina: enumera.
 *   · 409, con la frase del servidor: la que ya figura ACEPTADA (la sigue
 *     leyendo), o el desafío de la invitación se cerró.
 *
 * Hasta el 13-10 (C-9) este comentario y el de más abajo decían 409 tras
 * rechazar, y la frase visible terminaba en «…o se retiró». Retirar una
 * invitación no existe: ninguna ruta lo hace. No se nombra lo que no hay.
 */
const INVITACION_NO_DISPONIBLE =
  'Esta invitación ya no está disponible: venció su plazo o ya se registró un rechazo.';

/*
 * Lo que se sabe cuando el servidor rechaza una respuesta: que ESTE envío no
 * cambió nada. No se dice «tu respuesta no se registró»: si un envío anterior
 * salió y su respuesta se perdió por la red, la respuesta SÍ quedó registrada,
 * y el reintento es justo el que recibe este rechazo.
 */
const ENVIO_NO_REGISTRADO = 'Este envío no se registró.';

/** Qué hacer cuando la ficha no se puede leer. La misma frase para todos los casos. */
const QUE_HACER_SIN_FICHA =
  'Vuelve a Desafíos para ver los que tu organización puede leer.';

export default function ChallengeDetailPage() {
  const params = useParams() as { id: string };
  const router = useRouter();
  const { session } = useSession();
  // Vuelve a pedir los datos al cambiar de contexto. El porqué, medido, en
  // `clave-de-contexto.ts`.
  const claveDeContexto = useClaveDeContexto();
  const [row, setRow] = useState<Challenge | null>(null);
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [scope, setScope] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /*
   * #316. Otra persona guardó mientras se editaba: el guardado se rechazó y lo
   * escrito sigue en los campos. Lleva su propio aviso, con el foco, y su
   * salida («ver la versión actual»). Estado de ESTA montura: al cambiar de
   * contexto la ficha se remonta (#321) y vuelve a leer.
   */
  const [conflicto, setConflicto] = useState(false);
  const [recargando, setRecargando] = useState(false);
  const conflictoRef = useAlertaALaVista(conflicto ? 'conflicto' : null);
  // Tras «ver la versión actual» el botón con el foco desaparece: va a la
  // frase que dice qué se hizo, no a <body>.
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const focoAlNotice = useRef(false);
  useEffect(() => {
    if (!notice || !focoAlNotice.current) return;
    focoAlNotice.current = false;
    noticeRef.current?.focus();
  }, [notice]);
  // Proyectos que ya nacieron de este desafío. Se consultan para no ofrecer
  // «crear» a ciegas: un desafío puede dar más de un proyecto, pero quien mira
  // tiene que ver los que ya existen antes de decidir.
  //
  // Tres estados y no dos (#310): `undefined` es «todavía no sé», `null` es «no
  // se pudo preguntar» y sólo una lista —aunque venga vacía— es una respuesta.
  // Antes el fallo guardaba `[]` y la pantalla decía «todavía no hay ningún
  // proyecto» justo encima del botón de formular uno: así se duplica.
  const [derivados, setDerivados] = useState<Project[] | null | undefined>(undefined);
  const [creando, setCreando] = useState(false);
  /*
   * La necesidad de origen, para quien revisa desde otra organización (0081).
   * `undefined` = todavía no se sabe; `null` = no se pudo leer. Los documentos,
   * igual: `null` es «no se pudieron leer», no «no hay» (#310).
   */
  /*
   * 0089 (#343). La organización dejó de leer el desafío tras responder —lo
   * rechazó, venció el plazo o se cerró—. No es un fallo ni un «no encontrado»
   * cualquiera: se sabe qué pasó, y se dice. El foco va a su título.
   */
  const [salida, setSalida] = useState<{ titulo: string; texto: string } | null>(null);
  const salidaRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (salida) salidaRef.current?.focus();
  }, [salida]);
  const [origen, setOrigen] = useState<Need | null | undefined>(undefined);
  const [documentosDeOrigen, setDocumentosDeOrigen] = useState<NeedDocument[] | null>([]);

  const org = workingOrganization(session);
  const orgName = org?.organizationName ?? 'tu organización';
  // 0089: se lee por una invitación a colaborar. Lo dice `access`, del servidor.
  const invitada = leidoPorInvitacion(row);
  /*
   * De otra organización: no se edita, ni se le ofrece matching, financiamiento
   * ni proyectos. Basta con UNA de las dos señales del servidor: que no es
   * propio, o que se lee por invitación. Las dos llegan juntas; si un día
   * faltara el booleano, `access: "invitation"` no puede dejar la ficha de la
   * invitada con los controles de la dueña. Falla cerrado.
   *
   * Y el booleano AUSENTE tampoco es «propio» (H8 del CONTRA de #350, condición
   * 2 del concilio del 13-10-2026): sólo `true` EXPLÍCITO lo es. La comparación
   * va en línea a propósito; cuando `propiedadDe` (`lib/propiedad.ts`, de #329)
   * y esta ficha estén las dos en `main`, pasa a usarla.
   */
  const ajeno = row !== null && (row.ownedByActiveOrganization !== true || invitada);
  // 0081: de otra organización y NO por invitación: se lee para revisarlo.
  const revisa = ajeno && !invitada;
  const presentadoPor = row?.organizationName ?? 'otra organización';
  // Editar es de la dueña: el rol no basta si el desafío es de otra organización.
  const canEdit = canEditNeedDraft(org?.role) && !ajeno;
  /*
   * #350 (concilio del 13-10-2026). Quién DECIDE la admisibilidad ya no sale
   * de aquí: lo dice el servidor en `row.puedeDecidirAdmisibilidad`, que
   * <ChallengeLifecycle> lee del desafío y sólo acepta como `true` explícito.
   * Hasta ese día esta línea era `canReview` y encendía los tres botones con el
   * rol solo; el rol no sabe quién creó el desafío, y a la autora se le
   * ofrecía una decisión que no es suya.
   *
   * Lo que queda es el ROL, y sólo elige qué se le dice a quien mira: el
   * motivo del servidor se muestra a quien su rol revisa, no a la empresa.
   */
  const rolRevisa = canReviewChallenge(org?.role);
  /*
   * #352 (decisión del dueño del 13-10-2026, L-214). QUIÉN HACE QUÉ CON EL
   * MATCHING lo dice el servidor en `row.matchingAccess`, con la misma regla que
   * aplican las rutas de matching (0095). No se deduce del tipo de organización
   * ni del rol (L-205): la Secretaría Técnica lee por admisibilidad desafíos
   * cuyo matching no gestiona (los de una organización sin región registrada,
   * D-13.4), y ofrecérselo daría 404 al primer clic.
   *
   *   · gestiona: sólo con `manage` explícito, y nunca a la invitada.
   *   · la dueña que no gestiona ve la lista corta en LECTURA. También si el
   *     campo falta (un API anterior a #352): falla cerrado, a menos.
   *   · quien sólo revisa desde otra organización: nada de matching.
   */
  const gestionaMatching = !invitada && row?.matchingAccess === 'manage';
  const sigueMatching = !ajeno && !gestionaMatching;
  /** El destino del enlace «Quién puede ayudar»: recibe el foco (H3 del CONTRA). */
  const tituloDelMatching = useRef<HTMLHeadingElement>(null);
  /*
   * H3 del CONTRA de #352. Antes de publicarse, a la empresa se le dice qué
   * pasará con su matching, y eso depende de que su organización tenga la
   * región registrada (D-13.4). Se lee de su ficha (`GET /organizations/:id`):
   * es TEXTO, no un permiso. `undefined` = no se sabe (cargando o falló),
   * `null` = no la tiene, texto = la tiene.
   */
  const [regionPropia, setRegionPropia] = useState<string | null | undefined>(undefined);
  const preguntaRegion =
    sigueMatching && row !== null && row.status !== 'published' && row.status !== 'closed'
      ? (org?.organizationId ?? null)
      : null;
  useEffect(() => {
    if (!preguntaRegion) return;
    let vigente = true;
    setRegionPropia(undefined);
    obtenerOrganizacion(preguntaRegion)
      .then((o) => vigente && setRegionPropia(o.region && o.region.trim() !== '' ? o.region : null))
      .catch(() => vigente && setRegionPropia(undefined));
    return () => {
      vigente = false;
    };
  }, [preguntaRegion]);
  /** Hay una decisión pendiente y el servidor dijo que quien mira puede tomarla. */
  const decide = row?.status === 'submitted' && row.puedeDecidirAdmisibilidad === true;
  const locked = row !== null && row.status !== 'draft';
  const fieldsReadOnly = locked || !canEdit;
  /*
   * La necesidad de origen sólo se puede leer desde fuera mientras el desafío
   * NO es un borrador: devuelto con antecedentes, vuelve a ser sólo de su
   * organización y pedirla daría un 404.
   */
  /*
   * Y sólo quien REVISA. A la invitada `needId` le llega SIEMPRE `null` (C-5 de
   * #343, decisión interina C de la 0089): la invitación no entrega la
   * necesidad de origen, ni su identificador. Para ella `null` no significa
   * «creación directa». Hasta el 13-10 este comentario decía que el `needId` le
   * llegaba y que pedir la necesidad daría un 404; era verdad de la primera
   * versión del API y dejó de serlo.
   *
   * `revisa` se queda en la condición aunque hoy bastaría con el `null`: un API
   * anterior a C-5 —la web se despliega antes que él— sí mandaría el
   * identificador, y la ficha de la invitada no debe pedir nada con él.
   */
  const needDeOrigen = revisa && row?.needId && row.status !== 'draft' ? row.needId : null;

  const reload = useCallback(async () => {
    const data = await getChallenge(params.id);
    setRow(data);
    setTitle(data.title ?? '');
    setObjective(data.objective ?? '');
    setScope(data.scope ?? '');
    return data;
  }, [params.id, claveDeContexto]);

  const cargarDerivados = useCallback(() => {
    setDerivados(undefined);
    // Que falle no debe impedir ver el desafío: es información de apoyo. Pero
    // el fallo se RECUERDA (`null`), no se disfraza de lista vacía.
    void listProjects()
      .then(({ proyectos }) =>
        setDerivados(proyectos.filter((p) => p.challengeId === params.id)),
      )
      .catch(() => setDerivados(null));
  }, [params.id]);

  useEffect(() => {
    cargarDerivados();
  }, [cargarDerivados]);

  const cargarDocumentosDeOrigen = useCallback(() => {
    if (!needDeOrigen) return;
    listNeedDocuments(needDeOrigen)
      .then(setDocumentosDeOrigen)
      .catch(() => setDocumentosDeOrigen(null));
  }, [needDeOrigen]);

  useEffect(() => {
    if (!needDeOrigen) return;
    setOrigen(undefined);
    getNeed(needDeOrigen)
      .then(setOrigen)
      .catch(() => setOrigen(null));
    cargarDocumentosDeOrigen();
  }, [needDeOrigen, cargarDocumentosDeOrigen]);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setSalida(null);
        await reload();
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudo cargar el desafío.',
        );
        setRow(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [reload]);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    // Un guardado a la vez: el envío puede llegar sin pasar por el botón (#338).
    if (!row || locked || !canEdit || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    setConflicto(false);
    // La versión que ESTA pantalla leyó: es lo que el servidor compara (#316).
    const versionLeida = row.version;
    try {
      const guardado = await updateChallenge(row.id, {
        expectedVersion: versionLeida,
        title,
        objective: objective || null,
        scope: scope || null,
      });
      // La versión nueva, de la respuesta del guardado y antes de releer: si la
      // relectura falla, el siguiente guardado no puede ir con la vieja.
      setRow((prev) => (prev ? { ...prev, version: guardado.version } : prev));
      await reload();
      setNotice(
        `Borrador guardado. Sigue siendo ${visibilityLabel(row.visibility).toLowerCase()}. Nadie fuera de ${orgName} lo ve. Guardar no publica.`,
      );
    } catch (err) {
      // ¿Otra persona guardó? Lo dice el servidor en `details[0].reason`, y
      // entonces no se relee. Sin motivo (un API anterior, mientras la web se
      // despliega antes que él) se relee y se compara
      // (`lib/conflicto-de-version.ts`). Lo releído no toca los campos.
      if (
        await esConflictoDeVersion(
          err,
          versionLeida,
          () => getChallenge(row.id),
          (actual) => actual.status === 'draft',
        )
      ) {
        setConflicto(true);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.',
      );
    } finally {
      setSaving(false);
    }
  }

  /**
   * «Ver la versión actual»: relee del servidor. Los campos pasan a tener lo
   * guardado y lo que había sin guardar se pierde; el botón lo dice.
   */
  async function verVersionActual() {
    setRecargando(true);
    setError(null);
    try {
      await reload();
      setConflicto(false);
      focoAlNotice.current = true;
      setNotice(
        'Esta es la versión actual, con los cambios de la otra persona. Lo que habías escrito sin guardar se descartó.',
      );
    } catch (err) {
      setConflicto(false);
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar la versión actual. Revisa tu conexión e intenta de nuevo.',
      );
    } finally {
      setRecargando(false);
    }
  }

  /** Vuelve a preguntar al servidor si esta organización lee el desafío. */
  async function revalidar(): Promise<Lectura> {
    try {
      return { tipo: 'lee', desafio: await reload() };
    } catch (err) {
      return estadoHttp(err) === 404 ? { tipo: 'no_lee' } : { tipo: 'sin_saber' };
    }
  }

  /** Un aviso de la ficha, con el foco: para cuando el bloque que lo diría ya no está. */
  function avisarEnLaFicha(texto: string) {
    focoAlNotice.current = true;
    setNotice(texto);
  }

  /**
   * 0089 (#343). Responde la invitación y REVALIDA: lo que la organización
   * puede leer después lo decide el servidor, no esta pantalla. Devuelve lo que
   * <InvitacionesRecibidas> tiene que decir junto a los botones; cuando ese
   * bloque va a desaparecer, lo dice la ficha.
   */
  async function responderInvitacion(
    invitacion: ReceivedInvitation,
    respuesta: RespuestaAInvitacion,
    nota: string | undefined,
  ): Promise<ResultadoDeResponder> {
    const invita = presentadoPor;
    setError(null);
    setNotice(null);
    try {
      await respondInvitation(invitacion.id, respuesta, nota);
    } catch (err) {
      const estado = estadoHttp(err);
      // 409 trae la frase del servidor: la invitación ya figura aceptada, o el
      // desafío se cerró. 404 es la que venció o ya figura rechazada: no dice
      // cuál, y se enumera. Ver INVITACION_NO_DISPONIBLE.
      const queDijo =
        estado === 404
          ? INVITACION_NO_DISPONIBLE
          : err instanceof Error && err.message.trim() !== ''
            ? err.message
            : 'No se pudo enviar la respuesta. Revisa tu conexión e inténtalo de nuevo.';
      if (estado !== 404 && estado !== 409) return { error: queDijo };

      // La invitación cambió por debajo: se relee para saber dónde quedó.
      const lectura = await revalidar();
      if (lectura.tipo === 'no_lee') {
        // El porqué lo trae `queDijo`. No se añade «ya no tiene una invitación
        // vigente»: cuando lo que pasó es que el desafío se cerró (409), la
        // invitación puede seguir enviada y en plazo, y la frase sería falsa.
        setSalida({
          titulo: 'Ya no puedes leer este desafío',
          texto: `${queDijo} ${ENVIO_NO_REGISTRADO} ${orgName} dejó de leer este desafío. Si crees que es un error, contacta a ${conPunto(invita)}`,
        });
        return {};
      }
      if (lectura.tipo === 'lee') {
        const ahora = lectura.desafio.receivedInvitations?.find((i) => i.id === invitacion.id);
        if (ahora?.status === 'aceptada') {
          /*
           * Ya figura aceptada. Si lo que se quería era aceptar, el resultado
           * es el que se buscaba —la registrara quien la registrara, o un envío
           * propio anterior cuya respuesta se perdió—: no se dice que «no se
           * registró». Si se quería RECHAZAR, sí: quedó lo contrario de lo que
           * se pidió, y hay que decirlo sin rodeos.
           *
           * DE QUÉ LADO VINO (C-3; concilio del 13-10-2026, P8). Hasta ese día
           * esto decía «alguien de {tu organización} respondió antes», que no
           * se sabía: la organización que invita también puede anotar una
           * respuesta sobre una invitación pendiente. Ahora la relectura lo
           * trae (`respondedBy`), y aquí es donde más importa: quien iba a
           * responder se encuentra la invitación ya aceptada y tiene que saber
           * si fue su organización o si la dejó anotada quien invita. Es el
           * LADO; la persona no viaja y no se nombra.
           *
           * DESDE I-19 (#357, 14-10-2026) quien invita ya no registra respuestas
           * de otra organización (el API le da 403 y la base, 0098, lo rechaza).
           * Un `inviter` sólo puede venir de una respuesta anterior a ese día, y
           * el texto lo dice así: «antes de este envío» daba a entender que la
           * había registrado mientras tanto, que ya no puede pasar.
           *
           * Sin el dato —un API anterior, que es lo que hay en producción
           * mientras la web se despliega antes que él— se dice lo que consta,
           * «figura aceptada», y con quién aclararlo: no se supone.
           */
          const lado = ladoQueRespondio(ahora.respondedBy);
          const queriaAceptar = respuesta === 'aceptada';
          const NO_SE_CAMBIA = 'Una respuesta registrada no se cambia desde aquí';
          if (lado === 'inviter') {
            return {
              aviso: queriaAceptar
                ? `Esta invitación ya figura como aceptada: la registró quien invita, cuando la plataforma todavía se lo permitía (hoy sólo responde la organización invitada). No hace falta responder otra vez; si no era lo acordado, consúltalo con ${conPunto(invita)}`
                : `Esta invitación ya figuraba como aceptada: la registró quien invita, cuando la plataforma todavía se lo permitía (hoy sólo responde la organización invitada). Tu rechazo no se registró. ${NO_SE_CAMBIA}; si no era lo acordado, hay que hablarlo con ${conPunto(invita)}`,
            };
          }
          if (lado === 'invited') {
            return {
              aviso: queriaAceptar
                ? `Esta invitación ya estaba aceptada por ${orgName}: la respuesta se registró antes de este envío, y ${invita} ya la ve. No hace falta responder otra vez.`
                : `Esta invitación ya estaba aceptada por ${orgName}: la respuesta se registró antes de este envío. Tu rechazo no se registró. ${NO_SE_CAMBIA}; si hay que cambiarla, hay que hablarlo con ${conPunto(invita)}`,
            };
          }
          return {
            aviso: queriaAceptar
              ? `Esta invitación ya figura como aceptada: la respuesta se registró antes de este envío, y ${invita} ya la ve. No hace falta responder otra vez.`
              : `Esta invitación ya figuraba como aceptada: la respuesta se registró antes de este envío. Tu rechazo no se registró. ${NO_SE_CAMBIA}; si no era lo acordado, hay que hablarlo con ${conPunto(invita)}`,
          };
        }
        if (!ahora) {
          avisarEnLaFicha(`${queDijo} ${ENVIO_NO_REGISTRADO}`);
          return {};
        }
      }
      return { error: `${queDijo} ${ENVIO_NO_REGISTRADO}` };
    }

    // Registrada. Lo que sigue lo dice el servidor al releer.
    const lectura = await revalidar();
    if (respuesta === 'aceptada') {
      if (lectura.tipo === 'no_lee') {
        setSalida({
          titulo: 'Invitación aceptada, pero el desafío ya no está disponible',
          texto: `Se registró que ${orgName} aceptó la invitación de ${invita}, que ya puede ver la respuesta. El desafío dejó de estar disponible para tu organización: eso ocurre cuando quien lo presenta lo cierra. Para seguir, contacta a ${conPunto(invita)}`,
        });
        return {};
      }
      if (lectura.tipo === 'sin_saber') {
        // No se pudo releer: lo que se sabe es lo que respondió el servidor al
        // aceptar. Se refleja para no ofrecer un segundo envío.
        setRow((prev) =>
          prev
            ? {
                ...prev,
                receivedInvitations: prev.receivedInvitations?.map((i) =>
                  i.id === invitacion.id ? { ...i, status: 'aceptada' } : i,
                ),
              }
            : prev,
        );
        return {
          aviso: `Invitación aceptada: ${invita} ya puede ver la respuesta de ${orgName}. No se pudo volver a leer la ficha; vuelve a cargar la página para ver el estado actual.`,
        };
      }
      return {
        aviso: `Invitación aceptada. ${invita} ya puede ver la respuesta de ${orgName}. Sigues leyendo el desafío mientras esté publicado.`,
      };
    }

    // Rechazada.
    if (lectura.tipo === 'lee') {
      avisarEnLaFicha(
        `Invitación rechazada. ${invita} ya puede ver la respuesta de ${orgName}. Sigues leyendo el desafío porque tu organización tiene otra invitación vigente.`,
      );
      return {};
    }
    setSalida({
      titulo: 'Invitación rechazada',
      texto:
        lectura.tipo === 'no_lee'
          ? `Se registró que ${orgName} rechazó la invitación de ${invita}, que ya puede ver la respuesta. Tu organización dejó de leer este desafío. Si más adelante quiere participar, ${invita} tiene que invitarla de nuevo.`
          : `Se registró que ${orgName} rechazó la invitación de ${invita}, que ya puede ver la respuesta. No se pudo comprobar si tu organización sigue leyendo este desafío: vuelve a Desafíos para verlo.`,
    });
    return {};
  }

  if (loading) {
    return <Cargando>Cargando desafío…</Cargando>;
  }

  if (salida) {
    return (
      <div className={styles.page}>
        <p className={styles.breadcrumb}>
          <Link href="/challenges">Desafíos</Link>
        </p>
        <h1 className={styles.title} tabIndex={-1} ref={salidaRef}>
          {salida.titulo}
        </h1>
        <p className={styles.notice} role="status">
          {salida.texto}
        </p>
        {/* La única salida de esta pantalla: con forma de botón, que es lo que
            le da el alto táctil de 44 px bajo 768 px. Sigue siendo un enlace. */}
        <div className={ficha.actions}>
          <Link href="/challenges" {...buttonLinkProps({ variant: 'secondary' })}>
            Volver a Desafíos
          </Link>
        </div>
      </div>
    );
  }

  /*
   * NO SE PUEDE LEER, Y NO SE DICE POR QUÉ MÁS DE LO QUE DIJO EL SERVIDOR.
   *
   * Una sola pantalla para «no existe» y para «existe y no es para ti»: quien
   * no fue invitada —o lo fue y su invitación ya no está vigente— recibe del
   * servidor el mismo 404, palabra por palabra, que quien pregunta por un
   * identificador inventado, y aquí se pinta igual. Antes había dos ramas con
   * dos títulos («no disponible» y «no encontrado»); ahora no hay ninguna
   * diferencia que mirar.
   *
   * Dice qué pasó (la frase del servidor) y qué hacer (volver a la lista).
   */
  if (!row) {
    return (
      <div className={styles.page}>
        <p className={styles.breadcrumb}>
          <Link href="/challenges">Desafíos</Link>
        </p>
        <PageHeader
          organizacion={org?.organizationName}
          titulo="Desafío no disponible"
        />
        <div className={styles.error} role="alert">
          {error ?? 'El desafío no existe o no está disponible.'}
        </div>
        <p className={ficha.caption}>{QUE_HACER_SIN_FICHA}</p>
        <div className={ficha.actions}>
          <Link href="/challenges" {...buttonLinkProps({ variant: 'secondary' })}>
            Volver a Desafíos
          </Link>
        </div>
      </div>
    );
  }

  /*
   * El contenido del desafío: título, objetivo y alcance. Es UN bloque y se
   * pinta en UN sitio, que depende de quién lee (H-06 de ui-ux, #343):
   *
   *   · la dueña y quien revisa: al final, como siempre. Arriba va el ciclo,
   *     que es lo que deciden;
   *   · la invitada: ANTES de su invitación. Lo único que puede hacer es
   *     responder, y para responder hay que haber leído a qué.
   *
   * El orden del marcado es el orden visual y el de tabulación en los dos
   * casos: no se recoloca con CSS.
   */
  const camposDelDesafio = (
    <form className={ficha.form} onSubmit={onSave} noValidate>
      <Input
        id="ch-title"
        label="Título"
        value={title}
        maxLength={300}
        readOnly={fieldsReadOnly}
        onChange={(e) => setTitle(e.target.value)}
      />
      <Textarea
        id="ch-objective"
        label="Objetivo"
        value={objective}
        rows={4}
        readOnly={fieldsReadOnly}
        onChange={(e) => setObjective(e.target.value)}
      />
      <Textarea
        id="ch-scope"
        label="Alcance"
        value={scope}
        rows={4}
        readOnly={fieldsReadOnly}
        onChange={(e) => setScope(e.target.value)}
      />
      {!locked && canEdit && (
        <div className={ficha.actions}>
          <Button type="submit" variant="secondary" loading={saving}>
            Guardar borrador
          </Button>
        </div>
      )}
      {!ajeno && !locked && !canEdit && (
        <p className={ficha.caption}>
          Puedes consultar este desafío. Editar el borrador corresponde a
          quien registra o estructura en esta organización.
        </p>
      )}
      {!ajeno && locked && (
        <p className={ficha.caption}>
          {row.status === 'closed'
            ? 'Este desafío está cerrado: su contenido, su clasificación y su motivo de cierre quedan como estaban.'
            : 'Este desafío ya salió de borrador. Vuelve a ser editable si quien lo revisa pide antecedentes.'}
        </p>
      )}
      {ajeno && (
        <p className={ficha.caption}>
          El título, el objetivo y el alcance son de {presentadoPor}: se leen,
          no se editan desde aquí.
        </p>
      )}
    </form>
  );

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={ajeno ? `Presentado por ${presentadoPor}` : orgName}
        titulo={row.title || 'Sin título'}
        bajada={
          invitada ? (
            /* 0089. Por qué se ve y qué se puede hacer: leer y responder, nada más. */
            <>
              <strong>Sólo lectura.</strong> Lo ves porque {presentadoPor} invitó a{' '}
              {orgName} a colaborar en este desafío. Puedes leer su título, su objetivo
              y su alcance, y responder la invitación. Las demás organizaciones
              candidatas y el historial del desafío son de {conPunto(presentadoPor)}
            </>
          ) : ajeno ? (
            /* Quién lo ve y por qué, dicho en la ficha: lo lees porque te lo
               enviaron a revisar, y sólo para eso. */
            <>
              {/* #352. Con el matching a su cargo, «sólo lectura» a secas
                  contradiría la herramienta de más abajo: lo que no se edita es
                  el contenido. */}
              <strong>
                {gestionaMatching ? 'Contenido de sólo lectura.' : 'Sólo lectura.'}
              </strong>{' '}
              Lo ves porque {presentadoPor} lo envió a la revisión de admisibilidad de{' '}
              {conPunto(orgName)}{' '}
              {/* «Y decidir» sólo si hay algo que decidir y el servidor dijo que
                  quien mira puede (#350): a quien creó el desafío no se le promete
                  arriba lo que el ciclo le explica abajo que no es suyo. */}
              {/* H6: y tampoco a quien lo lee ya decidido. `decide` exige las dos
                  cosas: que esté en revisión y el `true` explícito del servidor. */}
              {decide
                ? 'Puedes leerlo, con su necesidad de origen y sus documentos, y decidir su admisibilidad.'
                : 'Puedes leerlo, con su necesidad de origen y sus documentos.'}
              {/* #352. Lo dice el servidor (`matchingAccess`): no basta con ser
                  Secretaría Técnica, hace falta que el desafío esté publicado y
                  sea de su región registrada. El enlace lleva a la herramienta,
                  que a 390 px queda varias pantallas más abajo. */}
              {gestionaMatching && (
                <>
                  {' '}
                  Además, {orgName} gestiona su matching: busca capacidades, decide
                  la lista corta e invita, en{' '}
                  {/* H3 del CONTRA: el ancla mueve la vista, y el foco va al
                      título de destino (sin suprimir su anillo), no se queda en
                      <body>. */}
                  <a
                    href="#matching-titulo"
                    onClick={() => tituloDelMatching.current?.focus()}
                  >
                    Quién puede ayudar
                  </a>
                  .
                </>
              )}
            </>
          ) : (
            <>Desafío {challengeStatusLabel(row.status).toLowerCase()}</>
          )
        }
      />
      {!invitada && !ajeno && (
        <>
          {/* Quién lo lee DE VERDAD, no el valor guardado: fuera de borrador
              también lo lee la Secretaría Técnica, antes y después de decidir.
              Desde la 0089 (#343) lo calcula el servidor (`visibleTo`) y cuenta
              además las organizaciones invitadas: de un desafío publicado ya
              no se dice «Ecosistema», que era una etiqueta que nadie consulta. */}
          <p className={ficha.caption}>
            Visibilidad: <strong>{quienVeElDesafio(row)}</strong>. Guardar no
            publica.
          </p>
          {/* RF-007. La prioridad se nombra aquí en frase aparte y NO pegada al
              estado del breadcrumb: juntarlas en una sola línea las lee como una
              escala única, que es la confusión que el requisito prohíbe. */}
          <p className={ficha.caption}>
            Prioridad: <strong>{challengePriorityLabel(row.priority)}</strong>. No
            depende de la admisibilidad.
          </p>
          {row.needId && (
            <p className={ficha.caption}>
              Origen:{' '}
              <Link href={`/needs/${row.needId}`}>necesidad de origen</Link>
            </p>
          )}
        </>
      )}

      {/* H-06 de ui-ux (#343). La invitada lee A QUÉ la invitan antes de
          responder: el objetivo y el alcance van por encima de su invitación.
          Hasta el 13-10-2026 iban al final de la ficha, y a 390 px había que
          pasar varias pantallas de respuesta —la nota, los dos avisos, los
          botones— antes de llegar a lo que se estaba respondiendo. */}
      {invitada && camposDelDesafio}

      {/* M03. El ciclo va ARRIBA del formulario y de M04/M13: es lo que
          decide si este desafío puede llegar a alguna parte, y leerlo después
          de tres secciones de apoyo invierte la importancia. */}
      {invitada ? (
        /* 0089. La invitada no tiene ciclo que operar: tiene una invitación que
           responder. Es lo único que se puede hacer aquí, y va justo después
           de lo que hay que leer para hacerlo. */
        <InvitacionesRecibidas
          invitaciones={row.receivedInvitations ?? []}
          tituloDelDesafio={row.title || 'Sin título'}
          invita={presentadoPor}
          organizacion={orgName}
          onResponder={responderInvitacion}
        />
      ) : (
        <ChallengeLifecycle
          challenge={row}
          canAct={canEdit}
          canReview={rolRevisa}
          onChanged={setRow}
          // #350. Tras un 409 a una decisión —otra persona decidió antes— el
          // ciclo pide releer: lo que se ofrece después lo dice el servidor.
          onRecargar={reload}
          revisionExterna={
            ajeno ? { presentadoPor: row.organizationName ?? null, gestionaMatching } : null
          }
        />
      )}

      {/* 0081. Lo que quien revisa necesita leer para decidir: la necesidad de
          origen y sus documentos, descargables. */}
      {needDeOrigen &&
        (origen === undefined ? (
          <Cargando variante="linea">Cargando la necesidad de origen…</Cargando>
        ) : origen === null ? (
          <FalloDeCarga
            tono="nota"
            que="No se pudo leer la necesidad de origen de este desafío."
            onReintentar={() => {
              setOrigen(undefined);
              getNeed(needDeOrigen)
                .then(setOrigen)
                .catch(() => setOrigen(null));
            }}
          />
        ) : (
          <NecesidadEnLectura
            need={origen}
            documentos={documentosDeOrigen}
            onReintentarDocumentos={cargarDocumentosDeOrigen}
          />
        ))}

      {/* M04. Vive dentro del desafio porque es donde la pregunta tiene
          sentido: «quien puede ayudarme con esto». #352: la ve quien gestiona
          el matching (la Secretaría Técnica, aunque el desafío sea de otra
          organización) y la dueña, que lo sigue en lectura. A quien sólo
          revisa desde otra organización no se le muestra. */}
      {(gestionaMatching || sigueMatching) && (
      <section className={ficha.section} aria-labelledby="matching-titulo">
        <h2 id="matching-titulo" className={ficha.sectionTitle} tabIndex={-1} ref={tituloDelMatching}>
          Quién puede ayudar
        </h2>
        {gestionaMatching && ajeno ? (
          /* Guardar ≠ publicar: lo que hace aquí la Secretaría Técnica queda a
             nombre de la empresa, y la empresa lo ve. Se dice antes de actuar. */
          <p className={ficha.caption}>
            Tu organización gestiona el matching de este desafío. Busca entre las
            capacidades compartidas con el ecosistema: sólo se pueden proponer las
            que {presentadoPor} también puede ver. Lo que propongas, pases a la
            lista corta o invites queda a nombre de {presentadoPor}, que ve la
            lista corta y el estado de cada invitación. Proponer no invita a
            nadie: primero pasan a la lista corta, y ahí queda registrado quién
            lo decidió.
          </p>
        ) : gestionaMatching ? (
          <p className={ficha.caption}>
            Capacidades de tu institución y de las que otras han compartido con el
            ecosistema. Proponer no invita a nadie: primero pasan a la lista corta,
            y ahí queda registrado quién lo decidió.
          </p>
        ) : (
          /* #352. La empresa: quién gestiona y qué ve ella. */
          <p className={ficha.caption}>
            <strong>Quién gestiona:</strong> la Secretaría Técnica de la región
            busca capacidades para este desafío, decide la lista corta e invita.{' '}
            <strong>Qué ves:</strong> la lista corta y el estado de cada
            invitación.
          </p>
        )}
        {row.status === 'published' || row.status === 'closed' ? (
          <ChallengeMatching
            challengeId={params.id}
            modo={gestionaMatching ? 'gestion' : 'lectura'}
          />
        ) : gestionaMatching ? (
          <p className={ficha.caption}>Envía el desafío a matching desde su ciclo de revisión para proponer capacidades candidatas.</p>
        ) : regionPropia === null ? (
          /* H3 del CONTRA de #352 (D-13.4): sin región registrada no hay
             Secretaría Técnica que gestione su matching. Se dice antes de
             enviarlo, con a quién pedirlo (L-196). */
          <p className={ficha.caption}>
            Tu organización no tiene su región registrada, y la Secretaría
            Técnica sólo gestiona el matching de organizaciones que la tienen:
            aunque envíes el desafío a matching, nadie buscará capacidades para
            él. Pide a la administración de la plataforma que registre la región
            de tu organización.
          </p>
        ) : regionPropia === undefined ? (
          <p className={ficha.caption}>
            Cuando envíes el desafío a matching desde su ciclo de revisión, la
            Secretaría Técnica de tu región podrá buscar capacidades para él. Sólo
            gestiona el matching de organizaciones con su región registrada.
          </p>
        ) : (
          <p className={ficha.caption}>
            Cuando envíes el desafío a matching desde su ciclo de revisión, la
            Secretaría Técnica podrá buscar capacidades para él.
          </p>
        )}
      </section>
      )}

      {/* Oleada A / D13 / D24-a: prácticas ancladas. Las ve quien lee el
          desafío; crear: dueña (cualquier kind) o invitada (tesis/memorias). */}
      <section className={ficha.section} aria-labelledby="practicas-titulo">
        <h2 id="practicas-titulo" className={ficha.sectionTitle}>
          Prácticas y tesis asociadas
        </h2>
        <p className={ficha.caption}>
          Oportunidades de práctica o tesis ancladas a este desafío. Crear una
          desde aquí deja el ancla prellenada.
          {invitada
            ? ' Con acceso por invitación, sólo puedes anclar tesis o memorias.'
            : ''}
        </p>
        <SubjectInternships
          subjectType="challenge"
          subjectId={params.id}
          puedeCrear={!ajeno || invitada}
        />
      </section>

      {/* Financiamiento y proyectos son de la organización dueña: a quien
          revisa desde otra —también a quien gestiona su matching— no se le
          muestran. */}
      {!ajeno && (
      <>

      {/* VT-M13-RF-005 «matching con empresas, proyectos o desafios». El API
          acepta subjectType=challenge desde 0018 y no habia pantalla: un
          desafio solo se podia pre-evaluar con curl. Va aqui por lo mismo que
          M04 —«quien puede ayudarme con esto» y «con que se paga esto» son la
          misma conversacion— y va FUERA del formulario de edicion a proposito:
          la ficha bloquea sus campos cuando el desafio deja de ser borrador, y
          un desafio publicado es justamente el que mas se va a pre-evaluar.
          Colgarla de `locked` habria cumplido el requisito solo mientras nadie
          publicara nada. */}
      <section className={ficha.section} aria-labelledby="financiamiento-titulo">
        <h2 id="financiamiento-titulo" className={ficha.sectionTitle}>Con qué se podría financiar</h2>
        {/* Encuadre, no el P0: la sección lo dice dos veces por su cuenta —en
            su cabecera y en cada fila— y decirlo una tercera aquí lo convierte
            en ruido que se salta al leer. El verbo sí es el del requisito: se
            REGISTRA. */}
        <p className={ficha.caption}>
          Convocatorias del catálogo contra las que se ha estimado si esto
          encaja. Registrar una estimación no pide nada a nadie.
        </p>
        <SubjectFundingPrescreens subjectType="challenge" subjectId={params.id} />
      </section>

      {/* RF-001 de M05: la ruta principal por la que nace un proyecto. El
          servicio aceptaba `challengeId` desde el primer dia y ninguna pantalla
          lo ofrecia, asi que la cadena necesidad -> desafio -> proyecto estaba
          rota para una persona. */}
      <section className={ficha.section} aria-labelledby="proyectos-titulo">
        <h2 id="proyectos-titulo" className={ficha.sectionTitle}>Proyectos</h2>
        {derivados === undefined ? (
          <Cargando variante="linea">Cargando los proyectos de este desafío…</Cargando>
        ) : derivados === null ? (
          <FalloDeCarga
            tono="nota"
            que="No se pudieron cargar los proyectos de este desafío."
            onReintentar={cargarDerivados}
          />
        ) : derivados.length === 0 ? (
          <p className={ficha.caption}>
            Todavía no hay ningún proyecto formulado a partir de este desafío.
          </p>
        ) : (
          <ul>
            {derivados.map((p) => (
              <li key={p.id} className={ficha.caption}>
                <Link href={`/projects/${p.id}`}>{p.title}</Link>
              </li>
            ))}
          </ul>
        )}
        <div className={ficha.actions}>
          <Button
            variant="secondary"
            loading={creando}
            onClick={async () => {
              setCreando(true);
              setError(null);
              try {
                // El titulo del desafio arranca el del proyecto: es lo que la
                // persona acaba de leer, y renombrarlo despues cuesta un campo.
                const nuevo = await createProject({
                  title: row.title || 'Proyecto sin título',
                  summary: row.objective ?? undefined,
                  challengeId: row.id,
                });
                router.push(`/projects/${nuevo.id}`);
              } catch (err) {
                setError(
                  err instanceof Error
                    ? err.message
                    : 'No se pudo formular el proyecto. Intenta nuevamente.',
                );
                setCreando(false);
              }
            }}
          >
            Formular proyecto desde este desafío
          </Button>
        </div>
      </section>
      </>
      )}

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      {conflicto && (
        <AvisoDeConflicto
          ref={conflictoRef}
          recurso="este desafío"
          pronombre="lo"
          recargando={recargando}
          onVerVersionActual={() => void verVersionActual()}
        />
      )}
      {notice && (
        <p className={styles.notice} role="status" tabIndex={-1} ref={noticeRef}>
          {notice}
        </p>
      )}

      {/* Para la dueña y para quien revisa, el contenido va al final, como
          siempre. Para la invitada ya se pintó arriba, antes de su invitación. */}
      {!invitada && camposDelDesafio}
    </div>
  );
}
