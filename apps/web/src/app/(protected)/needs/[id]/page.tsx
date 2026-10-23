/**
 * Ficha de necesidad — S-005 (edición) + S-006 (IA HITL) + S-007 (conversión) +
 * S-008 (historial). UN flujo, en orden, en UNA columna de lectura:
 *
 *   Paso 1 · Cuenta la necesidad      (`NeedForm`, el mismo que al registrar)
 *   Paso 2 · Revisa con el asistente  (`NeedAssistant`: el botón y su resultado, juntos)
 *   Paso 3 · Convierte en desafío     (`ConvertStepper`)
 *   y al final, plegados: Historial e Información.
 *
 * Rediseñado el 01-10-2026. Antes el formulario iba a la izquierda y todo lo
 * demás en una barra lateral: el botón de asistencia quedaba al pie del
 * formulario y su resultado arriba a la derecha; con sugerencias había 9
 * cuadros de texto y 19 botones; y «Convertir en desafío», que es el paso
 * siguiente, quedaba al fondo tras Información, Documentos e Historial.
 *
 * Guardar no publica. P-05: no se ofrece compartir con Secretaría Técnica.
 *
 * Hay dos casos en que esta ruta enseña una necesidad de otra organización, en
 * sólo lectura, sin pasos y sin historial: la Secretaría Técnica, cuando el
 * desafío tiene un envío vigente a su revisión (migraciones 0081 y 0082), y
 * una universidad, cuando la empresa de su región ya la convirtió (0083, 0092
 * y 0093). Un borrador sigue sin verse.
 *
 * #329 (concilio del 13-10-2026). Qué es propia lo dice el contrato
 * (`ownedByActiveOrganization`) y la ficha FALLA CERRADO: sólo `true` explícito
 * abre el flujo. `false` o el campo ausente es SÓLO LECTURA: sin edición, sin
 * asistente de IA —ni en consulta: mandaría texto ajeno al proveedor—, sin
 * conversión y sin historial; y nada de eso se le pide al API. El control real
 * está en el servidor; aquí se deja de ofrecer.
 *
 * Segunda ronda del mismo concilio. D1: los documentos de una necesidad AJENA
 * sí se listan y se descargan —es lo que `AVISO_LECTURA_AL_CONVERTIR` le
 * anuncia a la empresa y lo que el API sirve—; no se suben ni se borran. De una
 * «sin confirmar» no se piden: no se sabe con qué alcance se leería. D2
 * (interina): a quien lee por región el API le manda `originalText: null`, y
 * la ficha dice que aquí no se muestra, sin afirmar por qué.
 *
 * #355 (interina I-29). Tercer caso: el gobierno regional con la relación de
 * observación vigente abre una convertida de una empresa de su región. El API
 * le manda la FICHA MÍNIMA (`observada: true`): título, estado y región. La
 * ficha enseña eso y nada más, con la marca «Observada · sólo lectura»; no
 * pide documentos, historial, desafíos ni asistente (el API los niega) y no
 * dice de quién es. Lo decide `observada` del servidor, no el rol ni el tipo.
 */

/*
 * VT-UX-NAV-002, «proveer URLs estables y deep-links para objetos principales»:
 * esta ruta ES el enlace profundo de una necesidad, y el identificador de la URL
 * es el de la base. Un enlace pegado en un correo abre la ficha, y sigue
 * abriéndola mañana; nada del estado vive sólo en memoria del navegador.
 */

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Alert, Button } from '@vt/ui';
import {
  convertNeedToChallenge,
  getNeed,
  updateNeed,
  type CampoDeNecesidad,
  type Need,
} from '@/services/needs';
import { getAuditLog } from '@/services/audit';
import type { AuditEvent } from '@/services/audit';
import {
  attachNeedDocument,
  downloadNeedDocument,
  listNeedDocuments,
  type NeedDocument,
} from '@/services/documents';
import { recogerAdjuntosFallidos, type AdjuntoFallido } from '@/lib/adjuntos';
import { listChallenges } from '@/services/challenges';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import {
  AVISO_LECTURA_AL_CONVERTIR,
  auditEventLabel,
  lecturaDeQuienRevisa,
  needStatusLabel,
  quienVeLaNecesidad,
  type LecturaDeQuienRevisa,
} from '@/services/labels';
import { Badge } from '@/components/Badge';
import { PageHeader } from '@/components/PageHeader';
import { ConvertStepper } from '@/components/ConvertStepper';
import { NeedForm, type ValoresDeNecesidad } from '@/components/NeedForm';
import { comoDescripcion, semillaDelObjetivo } from '@/components/diagnostico-pyme/preguntas';
import { NeedAssistant } from '@/components/NeedAssistant';
import { NecesidadEnLectura } from '@/components/NecesidadEnLectura';
import { MarcaObservada } from '@/components/MarcaObservada';
import { AvisoDeConflicto } from '@/components/AvisoDeConflicto';
import { esConflictoDeVersion } from '@/lib/conflicto-de-version';
import { esObservada, esPropia, propiedadDe } from '@/lib/propiedad';
import { useAlertaALaVista } from '@/lib/useAlertaALaVista';
import { Cargando } from '@/components/Cargando';
import { useSession } from '@/contexts/SessionContext';
import { useClaveDeContexto } from '@/contexts/clave-de-contexto';
import { canEditNeedDraft, canStructureNeed } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import { useParams } from 'next/navigation';
import styles from './page.module.css';

/**
 * Cuántos movimientos se ven al abrir el historial.
 *
 * Cinco cubre lo que alguien acaba de hacer: pedir asistencia, aplicar, guardar.
 * Más allá de eso ya no es «qué pasó recién», es consulta, y para eso está el
 * historial completo.
 */
const ULTIMOS_DEL_HISTORIAL = 5;

export default function NeedDetailPage() {
  const params = useParams() as { id: string };
  const { session } = useSession();
  // Vuelve a pedir los datos al cambiar de contexto. El porqué, medido, en
  // `clave-de-contexto.ts`.
  const claveDeContexto = useClaveDeContexto();
  const [need, setNeed] = useState<Need | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  /*
   * ¿La lee también la Secretaría Técnica? Sí en cuanto el desafío que nació de
   * ella deja de ser un borrador, y lo sigue haciendo después de decidir. Se
   * deduce del estado de ese desafío; `sin-saber` cuando no se pudo leer.
   */
  const [lectura, setLectura] = useState<LecturaDeQuienRevisa>('no');
  const [valores, setValores] = useState<ValoresDeNecesidad>({
    title: '',
    description: '',
    territory: null,
    respuestasDelDiagnostico: {},
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [converting, setConverting] = useState(false);
  /*
   * Objetivo que la persona decidió llevarse al desafío.
   *
   * No se guarda en la necesidad —no hay dónde, y meterlo en `description` es
   * exactamente el defecto que costó una descripción el 13-09-2026—. Viaja al
   * paso de conversión, sigue siendo editable allí y se persiste cuando la
   * persona convierte, que es el acto que crea el desafío (S-007).
   */
  const [objetivoParaDesafio, setObjetivoParaDesafio] = useState<string | null>(null);
  /*
   * El paso 3 arranca RECOGIDO. Abierto añade su propio campo y siete botones de
   * sub-paso a una pantalla en la que la persona todavía está escribiendo o
   * revisando; se abre cuando ella lo pide o cuando lleva un objetivo desde el
   * paso 2. El stepper sigue montado, así que lo escrito en él no se pierde.
   */
  const [conversionAbierta, setConversionAbierta] = useState(false);
  /*
   * S-008 exige trazabilidad, no una página interminable. Medido el 13-09-2026:
   * el historial se llevaba el 81 % del alto de esta pantalla, con 75 filas.
   */
  const [historialCompleto, setHistorialCompleto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /*
   * #219. El campo que el servidor rechazó (`error.details[0].field`) y el
   * aviso que lo explica. Medido por QA en 390 px: el aviso quedaba a y=-387,
   * fuera de la pantalla, y el foco caía en BODY; quien usa lector o sólo
   * teclado no se enteraba de que no se había guardado nada. Ahora el aviso
   * recibe el foco y el campo culpable queda marcado (`aria-invalid`).
   */
  const [campoRechazado, setCampoRechazado] = useState<string | null>(null);
  const avisoRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) avisoRef.current?.focus();
  }, [error]);
  /*
   * #316. Otra persona guardó mientras se editaba: el guardado se rechazó y lo
   * escrito sigue en los campos. No es un `error` más: lleva su propia salida
   * («ver la versión actual») y no se pinta con la frase del servidor. Es
   * estado de ESTA montura: al cambiar de contexto la ficha se remonta (#321)
   * y vuelve a leer, así que no tiene que sobrevivir a nada.
   */
  const [conflicto, setConflicto] = useState(false);
  const [recargando, setRecargando] = useState(false);
  const conflictoRef = useAlertaALaVista(conflicto ? 'conflicto' : null);
  /*
   * Tras «ver la versión actual» el aviso desaparece con el botón que tenía el
   * foco: sin esto caería a <body>. Va a la frase que dice qué se hizo.
   */
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const focoAlNotice = useRef(false);
  useEffect(() => {
    if (!notice || !focoAlNotice.current) return;
    focoAlNotice.current = false;
    noticeRef.current?.focus();
  }, [notice]);
  // `null` = no se pudieron leer, que no es «no hay documentos» (#310).
  const [documents, setDocuments] = useState<NeedDocument[] | null>([]);
  const [uploading, setUploading] = useState(false);
  /**
   * El desafío que acaba de nacer de esta necesidad: `convertNeedToChallenge`
   * lo devuelve entero y sin este enlace había que irse a «Desafíos» y adivinar
   * cuál era.
   */
  const [desafioCreado, setDesafioCreado] = useState<{ id: string; title: string } | null>(null);
  /*
   * Lo que trae la URL al llegar desde «Registrar necesidad»:
   *   ?asistente=1     → se pulsó «Guardar y revisar con el asistente»;
   *   ?adjuntos=fallo  → el borrador se creó pero algún documento no subió.
   * Se lee una vez y se retira de la URL: recargar no vuelve a pedir asistencia.
   */
  const [pedirAlLlegar, setPedirAlLlegar] = useState(false);
  const [adjuntosFallidos, setAdjuntosFallidos] = useState(false);
  /** Cuál no subió y por qué; vacío si el alta no pudo dejarlo dicho. */
  const [detalleDeFallidos, setDetalleDeFallidos] = useState<AdjuntoFallido[]>([]);
  useEffect(() => {
    const consulta = new URLSearchParams(window.location.search);
    const pide = consulta.get('asistente') === '1';
    const fallo = consulta.get('adjuntos') === 'fallo';
    if (!pide && !fallo) return;
    setAdjuntosFallidos(fallo);
    if (fallo) setDetalleDeFallidos(recogerAdjuntosFallidos(params.id));
    // Con un adjunto sin subir no se pide sola: el asistente leería menos de lo
    // que la persona cree haberle dado.
    setPedirAlLlegar(pide && !fallo);
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);

  const org = workingOrganization(session);
  const orgName = org?.organizationName ?? 'tu organización';
  const role = org?.role;
  /*
   * #329. El rol dice qué puede hacer la persona con lo SUYO; que esto sea suyo
   * lo dice el servidor. Sin un `true` explícito no hay edición ni asistente,
   * tenga el rol que tenga.
   */
  const propia = need !== null && esPropia(need);
  const canEdit = propia && canEditNeedDraft(role);
  const canStructure = propia && canStructureNeed(role);
  const locked = need?.status === 'converted' || need?.status === 'archived';
  const soloLectura = locked || !canEdit;

  const reload = useCallback(async () => {
    const needData = await getNeed(params.id);
    setNeed(needData);
    setValores({
      title: needData.title ?? '',
      description: needData.description ?? '',
      territory: needData.territory || null,
      // `undefined` cuando la necesidad aún guarda texto libre sin código.
      communeCut: needData.communeCut ?? undefined,
    });
    /*
     * #329. Desafíos e historial se piden SÓLO de una necesidad que el servidor
     * dijo que es propia: el historial ajeno daría un 404 que tumbaría la
     * carga. Los documentos se piden de la propia y de la AJENA (D1: se leen y
     * se descargan); de una sin confirmar no se pide nada.
     */
    /*
     * #355. De la observada no se pide NADA más: su ficha es mínima y el API
     * niega documentos, historial y desafíos a quien observa. Pedirlos daría
     * un «no se pudieron cargar los documentos» de algo que no existe aquí.
     */
    if (esObservada(needData)) {
      setLectura('no');
      setEvents([]);
      setDocuments([]);
      return;
    }
    const propiedad = propiedadDe(needData);
    const esDeAqui = propiedad === 'propia';
    /*
     * Sólo una necesidad propia y ya convertida puede tener desafío. Que la
     * lista de desafíos falle no tumba la ficha: la cabecera dice de qué depende.
     */
    let desafios: Awaited<ReturnType<typeof listChallenges>> | null = null;
    if (esDeAqui && (needData.status === 'converted' || needData.status === 'archived')) {
      try {
        desafios = await listChallenges();
      } catch {
        desafios = null;
      }
    }
    setLectura(
      lecturaDeQuienRevisa(
        needData,
        desafios,
        desafios !== null && desafios.length < TOPE_DEL_LISTADO,
      ),
    );
    if (propiedad === 'sin-confirmar') {
      setEvents([]);
      setDocuments([]);
      return;
    }
    setEvents(esDeAqui ? await getAuditLog('need', params.id) : []);
    try {
      setDocuments(await listNeedDocuments(params.id));
    } catch {
      // Que falle no impide trabajar el borrador, pero se RECUERDA: con `[]` el
      // formulario decía «No hay documentos adjuntos todavía» y el asistente
      // parecía leer menos de lo que la persona le había dado.
      setDocuments(null);
    }
  }, [params.id, claveDeContexto]);

  /** Sólo los documentos: reintentarlos no relee la necesidad ni pisa lo escrito. */
  const releerDocumentos = useCallback(() => {
    listNeedDocuments(params.id)
      .then(setDocuments)
      .catch(() => setDocuments(null));
  }, [params.id]);

  /*
   * Conmutar de contexto OLVIDA lo que se había llevado al paso 3 y recoge lo
   * desplegado. Las sugerencias las olvida `NeedAssistant`, que recibe la misma
   * clave: cambiar de contexto recalcula permisos, y la pantalla tiene que
   * comportarse como si acabara de entrar.
   */
  useEffect(() => {
    setObjetivoParaDesafio(null);
    setConversionAbierta(false);
    setHistorialCompleto(false);
  }, [claveDeContexto]);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await reload();
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudo cargar la necesidad.',
        );
        setNeed(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [reload]);

  const refrescarHistorial = useCallback(() => {
    getAuditLog('need', params.id)
      .then(setEvents)
      .catch(() => {
        /* el historial se vuelve a pedir en la próxima carga */
      });
  }, [params.id]);

  /** Guarda el borrador. Devuelve si se guardó. */
  const guardar = useCallback(async (): Promise<boolean> => {
    if (!need || locked || !canEdit) return false;
    setSaving(true);
    setError(null);
    setNotice(null);
    setCampoRechazado(null);
    setConflicto(false);
    // La versión que ESTA pantalla leyó: es lo que el servidor compara (#316).
    const versionLeida = need.version;
    try {
      const guardada = await updateNeed(need.id, {
        expectedVersion: versionLeida,
        title: valores.title,
        // #006: el párrafo escrito manda; si está vacío, el texto del
        // cuestionario ES la descripción (se funde aquí, no se persiste aparte).
        description:
          valores.description || comoDescripcion(valores.respuestasDelDiagnostico),
        /*
         * #296. Con comuna elegida viaja el CÓDIGO y el servidor deriva el
         * nombre oficial. Si se quitó el territorio se limpian los dos. Y si la
         * necesidad sigue con texto libre de antes del catálogo (código
         * desconocido), se manda el texto como hasta ahora, sin inventar código.
         *
         * Cuando ese texto libre ES exactamente una comuna, `NeedForm` ya subió
         * su código a `valores` y lo dice bajo el campo: lo que se ve elegido
         * en «Comuna» es lo que se guarda. No cuenta como cambio sin guardar
         * (`hayCambiosSinGuardar` mira el nombre, que no cambió): nadie editó.
         */
        ...(valores.communeCut
          ? { communeCut: valores.communeCut }
          : valores.territory
            ? { territory: valores.territory }
            : { communeCut: null, territory: null }),
      });
      /*
       * La versión NUEVA se toma de la respuesta del guardado, antes de releer:
       * si la relectura falla, la que se leyó al abrir ya no vale y el siguiente
       * guardado de esta misma persona daría un conflicto falso.
       */
      setNeed((prev) => (prev ? { ...prev, version: guardada.version } : prev));
      await reload();
      setNotice(`Borrador guardado. Sigue siendo privado. Nadie fuera de ${orgName} lo ve.`);
      return true;
    } catch (err) {
      /*
       * ¿Otra persona guardó? Lo dice el servidor en `details[0].reason`, y
       * entonces no se relee. Si el 409 llega sin motivo (un API anterior,
       * mientras la web se despliega antes que él) se relee y se compara
       * (`lib/conflicto-de-version.ts`). Nunca se deduce de la frase, y lo
       * releído NO se pone en los campos: lo escrito se queda donde está.
       */
      if (
        await esConflictoDeVersion(
          err,
          versionLeida,
          () => getNeed(need.id),
          (actual) => actual.status !== 'converted' && actual.status !== 'archived',
        )
      ) {
        setConflicto(true);
        return false;
      }
      const detalles = (err as { details?: Array<{ field?: unknown }> }).details;
      const campo = detalles?.[0]?.field;
      setCampoRechazado(typeof campo === 'string' ? campo : null);
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.',
      );
      return false;
    } finally {
      setSaving(false);
    }
  }, [need, locked, canEdit, valores, reload, orgName]);

  /**
   * «Ver la versión actual»: relee del servidor. Los campos pasan a tener lo
   * guardado —también lo de la otra persona— y lo que había sin guardar se
   * pierde; el botón lo dice en su rótulo y la frase de después lo confirma.
   */
  const verVersionActual = useCallback(async () => {
    setRecargando(true);
    setError(null);
    setCampoRechazado(null);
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
  }, [reload]);

  const hayCambiosSinGuardar =
    need !== null &&
    (valores.title !== (need.title ?? '') ||
      valores.description !== (need.description ?? '') ||
      (valores.territory || null) !== (need.territory || null));

  /*
   * El asistente lee lo GUARDADO, no lo que hay en pantalla. Si la persona
   * escribió y pide revisión sin guardar, le revisaría un texto viejo: por eso
   * antes de pedir se guarda, y el paso 2 lo dice junto al botón.
   */
  const antesDePedir = useCallback(
    async () => (hayCambiosSinGuardar ? guardar() : true),
    [hayCambiosSinGuardar, guardar],
  );

  /*
   * La sugerencia ya está escrita en el servidor. Aquí sólo se pone a la vista
   * en su campo, sin recargar el formulario entero: recargar se llevaría por
   * delante lo que la persona tuviera a medio escribir en los otros campos.
   */
  const alAplicar = useCallback((campo: CampoDeNecesidad, texto: string, aplicada?: Need) => {
    setValores((prev) => ({ ...prev, [campo]: texto }));
    setNeed((prev) =>
      prev
        ? {
            ...prev,
            status: aplicada?.status ?? prev.status,
            updatedAt: aplicada?.updatedAt ?? prev.updatedAt,
            // Aplicar no manda versión (el contrato no la declara ahí), pero si
            // el servidor la mueve, el guardado siguiente tiene que usar ésa.
            version: aplicada?.version ?? prev.version,
            [campo]: texto,
          }
        : prev,
    );
  }, []);

  const alLlevarObjetivo = useCallback((texto: string) => {
    setObjetivoParaDesafio(texto);
    setConversionAbierta(true);
  }, []);

  if (loading) {
    return <Cargando>Cargando detalle…</Cargando>;
  }

  if (error && !need) {
    return (
      <div className={styles.page}>
        <p className={styles.breadcrumb}>
          <Link href="/needs">Necesidades</Link>
        </p>
        <h1 className={styles.title}>Necesidad no disponible</h1>
        <div className={styles.error} role="alert">
          {error}
        </div>
      </div>
    );
  }

  if (!need) {
    return (
      <div className={styles.page}>
        <p className={styles.breadcrumb}>
          <Link href="/needs">Necesidades</Link>
        </p>
        <h1 className={styles.title}>Necesidad no encontrada</h1>
        <div className={styles.error} role="alert">
          La necesidad no existe o no está disponible.
        </div>
      </div>
    );
  }

  /*
   * #329. Todo lo que no sea «propia» dicho por el servidor: sólo lectura
   * estricta. Dos textos, porque son dos situaciones:
   *
   *   ajena          — se sabe de quién es, y se dice;
   *   sin confirmar  — la respuesta no dijo de quién es. No se afirma que sea
   *                    de otra ni que sea propia: se dice qué pasó y qué hacer.
   *
   * «Sólo lectura» va en texto y en negrita, no en un color: es lo primero que
   * se lee bajo el título.
   */
  /*
   * #355. La necesidad observada: título, estado y región, que es todo lo que
   * el servidor manda. Sin dueña, sin descripción, sin texto original, sin
   * documentos, sin historial y sin ninguna acción: se lee y ya.
   */
  if (esObservada(need)) {
    const region = need.region?.trim() || null;
    return (
      <div className={styles.page}>
        <p className={styles.breadcrumb}>
          <Link href="/needs">Necesidades</Link>
        </p>
        <PageHeader
          organizacion="Necesidad observada"
          titulo={need.title || 'Sin título'}
          accion={
            <Badge status={(need.status as 'draft' | 'structured' | 'converted') || 'draft'}>
              {needStatusLabel(need.status)}
            </Badge>
          }
          bajada={
            <>
              <strong>Sólo lectura.</strong> {orgName} la lee porque observa las necesidades
              convertidas de las empresas de {region ?? 'su región'}. Aquí se muestran sólo su
              título, su estado y su región; no se puede modificar, y su texto, sus documentos y
              su historial no se muestran.
            </>
          }
        />
        <div className={styles.columna}>
          <section className={styles.paso} aria-labelledby="necesidad-observada-titulo">
            <h2 id="necesidad-observada-titulo" className={styles.pasoTitulo}>
              Lo que se puede leer
            </h2>
            <MarcaObservada />
            <dl className={styles.details}>
              <dt>Título</dt>
              <dd>{need.title || 'Sin título'}</dd>
              <dt>Estado</dt>
              <dd>{needStatusLabel(need.status)}</dd>
              <dt>Región</dt>
              <dd>{region ?? 'Sin región declarada'}</dd>
            </dl>
          </section>
        </div>
      </div>
    );
  }

  if (!propia) {
    const ajena = propiedadDe(need) === 'ajena';
    const duena = need.organizationName?.trim() || null;
    return (
      <div className={styles.page}>
        <PageHeader
          organizacion={duena ?? (ajena ? 'Otra organización' : 'Organización sin confirmar')}
          titulo={need.title || 'Sin título'}
          accion={
            <Badge status={(need.status as 'draft' | 'structured' | 'converted') || 'draft'}>
              {needStatusLabel(need.status)}
            </Badge>
          }
          bajada={
            ajena ? (
              <>
                <strong>Sólo lectura.</strong> La registró {duena ?? 'otra organización'}. Desde{' '}
                {orgName} se puede leer; no se puede modificar. Sus documentos se pueden descargar.
              </>
            ) : (
              <>
                <strong>Sólo lectura.</strong> No se pudo confirmar que esta necesidad sea de{' '}
                {orgName}, así que no se ofrece cambiarla. Recarga la página; si sigue igual, avisa
                a quien administra la plataforma.
              </>
            )
          }
        />
        <div className={styles.columna}>
          {ajena ? (
            <NecesidadEnLectura
              modo="ficha"
              need={need}
              idTitulo="necesidad-en-lectura-titulo"
              documentos={documents}
              onReintentarDocumentos={releerDocumentos}
            />
          ) : (
            <NecesidadEnLectura modo="ficha" need={need} idTitulo="necesidad-en-lectura-titulo" />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {/*
        * La cabecera del flujo, también aquí. El estado va en la ACCIÓN de la
        * cabecera: es lo que califica a la necesidad, no un dato más del cuerpo.
        * La organización se lee aquí; el formulario ya no la repite en un campo.
        */}
      <PageHeader
        organizacion={orgName}
        titulo={need.title || 'Sin título'}
        bajada={
          <>
            Visibilidad: <strong>{quienVeLaNecesidad(need, lectura)}</strong>.{' '}
            <strong>Guardar no publica.</strong>
          </>
        }
        accion={
          <Badge status={(need.status as 'draft' | 'structured' | 'converted') || 'draft'}>
            {needStatusLabel(need.status)}
          </Badge>
        }
      />

      <div className={styles.columna}>
        {error && (
          <div className={styles.error} role="alert" tabIndex={-1} ref={avisoRef}>
            {error}
          </div>
        )}
        {conflicto && (
          <AvisoDeConflicto
            ref={conflictoRef}
            recurso="esta necesidad"
            pronombre="la"
            recargando={recargando}
            onVerVersionActual={() => void verVersionActual()}
          />
        )}
        {adjuntosFallidos && (
          <Alert
            variant="warning"
            role="status"
            headingLevel={2}
            title={
              detalleDeFallidos.length === 1
                ? 'El borrador se guardó, pero un documento no se adjuntó'
                : detalleDeFallidos.length > 1
                  ? `El borrador se guardó, pero ${detalleDeFallidos.length} documentos no se adjuntaron`
                  : 'El borrador se guardó, pero algún documento no se pudo adjuntar'
            }
            description={
              detalleDeFallidos.length === 0
                ? 'Revisa la lista de documentos del paso 1 y vuelve a adjuntar el que falte antes de pedir la revisión.'
                : 'El texto de la necesidad sí quedó guardado. Corrige el archivo y adjúntalo de nuevo en el paso 1 antes de pedir la revisión.'
            }
          >
            {detalleDeFallidos.length > 0 && (
              <ul className={styles.fallidos}>
                {detalleDeFallidos.map((f, i) => (
                  <li key={`${f.nombre}-${i}`}>
                    <strong>{f.nombre}</strong>: {f.motivo}
                  </li>
                ))}
              </ul>
            )}
          </Alert>
        )}
        {notice && (
          <p className={styles.notice} role="status" tabIndex={-1} ref={noticeRef}>
            {notice}
          </p>
        )}
        {desafioCreado && (
          <p className={styles.notice}>
            Sigue aquí:{' '}
            <Link href={`/challenges/${desafioCreado.id}`}>
              {desafioCreado.title || 'el desafío recién creado'}
            </Link>
          </p>
        )}

        <section className={styles.paso} aria-labelledby="paso-formulario">
          <h2 id="paso-formulario" className={styles.pasoTitulo}>
            {soloLectura ? (
              'Lo que se registró'
            ) : (
              <>
                <span className={styles.pasoNumero}>Paso 1</span> Cuenta la necesidad
              </>
            )}
          </h2>
          {locked && (
            <p className={styles.pasoAyuda}>
              {need.status === 'converted' ? (
                <>
                  Esta necesidad ya se convirtió en desafío y no admite cambios.
                  {need.challengeId && (
                    <>
                      {' '}
                      <Link href={`/challenges/${need.challengeId}`}>Continuar en el desafío</Link>
                      {need.challengeStatus === 'draft'
                        ? '. El siguiente paso es enviarlo a revisión de admisibilidad.'
                        : '.'}
                    </>
                  )}
                </>
              ) : (
                'Esta necesidad está archivada y no admite cambios.'
              )}
            </p>
          )}
          <NeedForm
            valores={valores}
            onCambio={(parcial) => setValores((prev) => ({ ...prev, ...parcial }))}
            onGuardar={() => void guardar()}
            orgName={orgName}
            organizationKind={org?.organizationKind}
            soloLectura={soloLectura}
            convertida={need.status === 'converted'}
            guardando={saving}
            campoRechazado={campoRechazado}
            textoOriginal={need.originalText}
            documentos={
              documents === null
                ? null
                : documents.map((doc) => ({
                    clave: doc.id,
                    nombre: doc.fileName,
                    bytes: doc.sizeBytes,
                    onDescargar: async () => {
                      try {
                        await downloadNeedDocument(need.id, doc);
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : 'No se pudo descargar el documento.',
                        );
                      }
                    },
                  }))
            }
            onReintentarDocumentos={releerDocumentos}
            adjuntando={uploading}
            onAdjuntar={async (archivo) => {
              setUploading(true);
              setError(null);
              // El «Documento adjunto» del archivo anterior no puede quedar al
              // lado del rechazo de este: se leían un éxito y un fallo a la vez.
              setNotice(null);
              try {
                await attachNeedDocument(need.id, archivo);
                setDocuments(await listNeedDocuments(need.id));
                refrescarHistorial();
                setAdjuntosFallidos(false);
                setDetalleDeFallidos([]);
                setNotice('Documento adjunto. Solo tu organización lo ve. Guardar no publica.');
              } catch (err) {
                setError(
                  err instanceof Error ? err.message : 'No se pudo adjuntar el documento.',
                );
              } finally {
                setUploading(false);
              }
            }}
          />
        </section>

        {canStructure && !locked && (
          <div className={styles.paso}>
            <NeedAssistant
              needId={need.id}
              claveDeContexto={claveDeContexto}
              valoresActuales={{
                title: valores.title,
                description: valores.description,
                territory: valores.territory ?? '',
              }}
              antesDePedir={antesDePedir}
              onAplicada={alAplicar}
              onObjetivo={alLlevarObjetivo}
              onMovimiento={refrescarHistorial}
              pedirAlMontar={pedirAlLlegar}
            />
          </div>
        )}

        {canEdit && !locked && (
          <section className={styles.paso} aria-labelledby="paso-conversion">
            <h2 id="paso-conversion" className={styles.pasoTitulo}>
              <span className={styles.pasoNumero}>Paso 3</span> Convierte en desafío
            </h2>
            <p className={styles.pasoAyuda}>
              Cuando la necesidad esté clara, conviértela en un desafío. Reutiliza lo
              ya escrito; la necesidad se conserva y el desafío nace en borrador,
              privado: sólo {orgName} lo ve.
            </p>
            {/* Antes de convertir, no después: quién leerá la necesidad convertida. */}
            <p className={styles.pasoAyuda}>
              <strong>Quién podrá leerla.</strong> {AVISO_LECTURA_AL_CONVERTIR}
            </p>
            <div>
              <Button
                type="button"
                variant="secondary"
                aria-expanded={conversionAbierta}
                aria-controls="conversion"
                onClick={() => setConversionAbierta((v) => !v)}
              >
                {conversionAbierta ? 'Ocultar la conversión' : 'Empezar la conversión'}
              </Button>
            </div>
            <div id="conversion" hidden={!conversionAbierta}>
              <ConvertStepper
                need={need}
                orgName={orgName}
                converting={converting}
                objetivoPropuesto={objetivoParaDesafio}
                /*
                 * #006: la semilla del cuestionario (el «resultado que busca»)
                 * se lee de la descripción guardada. Sólo rellena el objetivo
                 * si la persona no escribió ya uno; la propuesta de la
                 * asistencia sigue mandando al pulsarse «Usar en el desafío».
                 */
                objetivoSemilla={semillaDelObjetivo(need.description)}
                tituloExterno="paso-conversion"
                onConvert={async (input) => {
                  setConverting(true);
                  setError(null);
                  try {
                    const creado = await convertNeedToChallenge(need.id, input);
                    setDesafioCreado({ id: creado.id, title: creado.title });
                    await reload();
                    setNotice(
                      'Desafío creado en borrador. No está publicado. La necesidad quedó convertida.',
                    );
                  } catch (err) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : 'No se pudo convertir. Si ya estaba convertida, recarga la página.',
                    );
                  } finally {
                    setConverting(false);
                  }
                }}
              />
            </div>
          </section>
        )}

        <section className={styles.plegado} aria-labelledby="hist-title">
          <details>
            <summary className={styles.plegadoResumen}>
              <h2 id="hist-title" className={styles.plegadoTitulo}>
                Historial
              </h2>
              <span className={styles.plegadoDato}>
                {events.length === 1 ? '1 movimiento' : `${events.length} movimientos`}
              </span>
            </summary>
            {events.length === 0 ? (
              <p className={styles.empty}>Aún no hay eventos de negocio en esta necesidad.</p>
            ) : (
              <>
                {/*
                  * Los MÁS RECIENTES primero y sólo los últimos cinco: quien está
                  * editando quiere saber qué acaba de pasar, no leer la biografía
                  * de la necesidad.
                  */}
                <ul id="hist-lista" className={styles.timeline}>
                  {[...events]
                    .reverse()
                    .slice(0, historialCompleto ? undefined : ULTIMOS_DEL_HISTORIAL)
                    .map((event, idx) => (
                      <li key={`${event.occurredAt}-${idx}`} className={styles.timelineItem}>
                        <span className={styles.timelineEvent}>
                          {auditEventLabel(event.eventType)}
                        </span>
                        <span className={styles.timelineDate}>
                          {new Date(event.occurredAt).toLocaleString('es-CL')}
                        </span>
                        {event.performedByAi && (
                          <span className={styles.aiMarker}>Generado por IA</span>
                        )}
                      </li>
                    ))}
                </ul>
                {events.length > ULTIMOS_DEL_HISTORIAL && (
                  <Button
                    type="button"
                    variant="tertiary"
                    size="compact"
                    aria-expanded={historialCompleto}
                    aria-controls="hist-lista"
                    onClick={() => setHistorialCompleto((v) => !v)}
                  >
                    {historialCompleto
                      ? `Ver sólo los ${ULTIMOS_DEL_HISTORIAL} últimos`
                      : `Ver historial completo (${events.length} movimientos)`}
                  </Button>
                )}
              </>
            )}
          </details>
        </section>

        <section className={styles.plegado} aria-labelledby="info-title">
          <details>
            <summary className={styles.plegadoResumen}>
              <h2 id="info-title" className={styles.plegadoTitulo}>
                Información
              </h2>
            </summary>
            <dl className={styles.details}>
              <dt>Creado</dt>
              <dd>{new Date(need.createdAt).toLocaleString('es-CL')}</dd>
              <dt>Actualizado</dt>
              <dd>{new Date(need.updatedAt).toLocaleString('es-CL')}</dd>
            </dl>
          </details>
        </section>
      </div>
    </div>
  );
}
