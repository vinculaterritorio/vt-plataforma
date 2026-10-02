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
 * una universidad, cuando la empresa ya la convirtió (0083, decisión del dueño
 * del 02-10-2026). Un borrador sigue sin verse.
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
import { NeedAssistant } from '@/components/NeedAssistant';
import { NecesidadEnLectura } from '@/components/NecesidadEnLectura';
import {
  ConflictoDeVersion,
  type DiferenciaGuardada,
  type FaseDelConflicto,
} from '@/components/ConflictoDeVersion';
import { esConflictoDeVersion } from '@/services/conflicto-de-version';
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
   * B-06 (#316). Otra persona guardó esta necesidad después de que ésta se
   * leyera: el servidor rechazó el guardado y aquí queda en qué punto está la
   * persona. `aviso` = se le dijo; `cargada` = ya se leyó la versión vigente
   * (y `need.version` es la nueva), con el formulario intacto. `n` cuenta los
   * conflictos: uno nuevo vuelve a montar el aviso y a llevarle el foco.
   */
  const [conflicto, setConflicto] = useState<{ fase: FaseDelConflicto; n: number } | null>(null);
  const [cargandoVigente, setCargandoVigente] = useState(false);
  const [falloDeVigente, setFalloDeVigente] = useState<string | null>(null);
  const avisarConflicto = useCallback(() => {
    setError(null);
    setNotice(null);
    setFalloDeVigente(null);
    setConflicto((previo) => ({ fase: 'aviso', n: (previo?.n ?? 0) + 1 }));
  }, []);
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
  const canEdit = canEditNeedDraft(role);
  const canStructure = canStructureNeed(role);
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
     * Sólo una necesidad propia y ya convertida puede tener desafío. Que la
     * lista de desafíos falle no tumba la ficha: la cabecera dice de qué depende.
     */
    let desafios: Awaited<ReturnType<typeof listChallenges>> | null = null;
    if (
      needData.ownedByActiveOrganization !== false &&
      (needData.status === 'converted' || needData.status === 'archived')
    ) {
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
    // De otra organización (0081): su historial no se abre a quien revisa, y
    // pedirlo daría un 404 que tumbaría la carga entera de la ficha.
    if (needData.ownedByActiveOrganization === false) {
      setEvents([]);
    } else {
      setEvents(await getAuditLog('need', params.id));
    }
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
    setConflicto(null);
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
    try {
      await updateNeed(need.id, {
        title: valores.title,
        description: valores.description,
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
        // B-06: sobre qué versión se escribe. Si ya no es la vigente, el
        // servidor no guarda y responde el conflicto de abajo.
        expectedVersion: need.version,
      });
      await reload();
      setConflicto(null);
      setNotice(`Borrador guardado. Sigue siendo privado. Nadie fuera de ${orgName} lo ve.`);
      return true;
    } catch (err) {
      /*
       * Otra persona guardó antes (#316). No es un error del formulario: no se
       * marca ningún campo ni se toca lo escrito; se dice qué pasó y se ofrece
       * leer la versión vigente.
       */
      if (esConflictoDeVersion(err)) {
        avisarConflicto();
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
  }, [need, locked, canEdit, valores, reload, orgName, avisarConflicto]);

  /*
   * Lee la versión vigente SIN tocar el formulario: lo escrito sigue ahí. Lo
   * que cambia es `need` —y con él `need.version`, que es la que irá en el
   * próximo guardado— y el aviso, que pasa a enseñar lo que quedó guardado.
   */
  const cargarVigente = useCallback(async () => {
    setCargandoVigente(true);
    setFalloDeVigente(null);
    try {
      const vigente = await getNeed(params.id);
      setNeed(vigente);
      setConflicto((previo) => (previo ? { ...previo, fase: 'cargada' } : previo));
      refrescarHistorial();
    } catch (err) {
      setFalloDeVigente(err instanceof Error ? err.message : 'Inténtalo de nuevo.');
    } finally {
      setCargandoVigente(false);
    }
  }, [params.id, refrescarHistorial]);

  /** La persona elige lo guardado: el formulario pasa a ser la versión vigente. */
  const usarGuardada = useCallback(() => {
    if (!need) return;
    setValores({
      title: need.title ?? '',
      description: need.description ?? '',
      territory: need.territory || null,
      communeCut: need.communeCut ?? undefined,
    });
    setCampoRechazado(null);
    setConflicto(null);
    setNotice('Se cargó la versión guardada en el formulario. Tu texto se descartó.');
    // El botón pulsado desaparece con el aviso: el foco va al primer campo, no a BODY.
    document.getElementById('need-title')?.focus();
  }, [need]);

  /** Lo guardado que difiere de lo que hay en el formulario (fase `cargada`). */
  const diferenciasGuardadas: DiferenciaGuardada[] = need
    ? [
        { campo: 'title', rotulo: 'Título', guardado: need.title ?? '', mio: valores.title },
        {
          campo: 'description',
          rotulo: 'Descripción',
          guardado: need.description ?? '',
          mio: valores.description,
        },
        {
          campo: 'territory',
          rotulo: 'Territorio',
          guardado: need.territory ?? '',
          mio: valores.territory ?? '',
        },
      ]
        .filter((d) => d.guardado !== d.mio)
        .map(({ campo, rotulo, guardado }) => ({ campo, rotulo, guardado }))
    : [];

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
            // Aplicar sube la versión en el servidor: sin esto el siguiente
            // «Guardar borrador» mandaría la vieja y chocaría consigo mismo.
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
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (!need) {
    return (
      <div className={styles.error} role="alert">
        La necesidad no existe o no está disponible.
      </div>
    );
  }

  // Necesidad de otra organización: sólo lectura, sin pasos, sin historial.
  if (need.ownedByActiveOrganization === false) {
    const duena = need.organizationName ?? 'otra organización';
    return (
      <div className={styles.page}>
        <PageHeader
          organizacion={duena}
          titulo={need.title || 'Sin título'}
          bajada={
            <>
              <strong>Sólo lectura.</strong> La registró {duena}. Desde {orgName} se puede leer;
              no se puede modificar.
            </>
          }
        />
        <div className={styles.columna}>
          <NecesidadEnLectura
            need={need}
            documentos={documents}
            onReintentarDocumentos={releerDocumentos}
          />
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
          <ConflictoDeVersion
            key={conflicto.n}
            que="necesidad"
            fase={conflicto.fase}
            cargando={cargandoVigente}
            fallo={falloDeVigente}
            diferencias={diferenciasGuardadas}
            bloqueada={locked}
            onCargar={() => void cargarVigente()}
            onUsarGuardada={usarGuardada}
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
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}
        {/*
          Un solo enlace al desafío. En cuanto la ficha se recarga convertida,
          el paso 1 ya ofrece «Continuar en el desafío»; pintar además éste
          dejaba dos enlaces al mismo sitio, uno encima del otro (e2e del
          02-10-2026). Éste queda para el instante en que aún no llegó.
        */}
        {desafioCreado && !need.challengeId && (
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
            soloLectura={soloLectura}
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
              version={need.version}
              onConflicto={avisarConflicto}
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
                tituloExterno="paso-conversion"
                onConvert={async (input) => {
                  setConverting(true);
                  setError(null);
                  try {
                    // B-06: se convierte la versión que la persona tiene delante.
                    const creado = await convertNeedToChallenge(need.id, {
                      ...input,
                      expectedVersion: need.version,
                    });
                    setDesafioCreado({ id: creado.id, title: creado.title });
                    await reload();
                    setConflicto(null);
                    setNotice(
                      'Desafío creado en borrador. No está publicado. La necesidad quedó convertida.',
                    );
                  } catch (err) {
                    // Otra persona cambió la necesidad: no se convirtió nada.
                    if (esConflictoDeVersion(err)) {
                      avisarConflicto();
                      return;
                    }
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
