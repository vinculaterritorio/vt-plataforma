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
 */

'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Button, Input, Textarea } from '@vt/ui';
import {
  challengePriorityLabel,
  getChallenge,
  updateChallenge,
  type Challenge,
} from '@/services/challenges';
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
import { SubjectFundingPrescreens } from '@/components/SubjectFundingPrescreens';
import { challengeStatusLabel, quienVeElDesafio, visibilityLabel, conPunto } from '@/services/labels';
import { useSession } from '@/contexts/SessionContext';
import { useClaveDeContexto } from '@/contexts/clave-de-contexto';
import { canEditNeedDraft, canReviewChallenge } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import styles from '../../needs/[id]/page.module.css';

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
  const [origen, setOrigen] = useState<Need | null | undefined>(undefined);
  const [documentosDeOrigen, setDocumentosDeOrigen] = useState<NeedDocument[] | null>([]);

  const org = workingOrganization(session);
  const orgName = org?.organizationName ?? 'tu organización';
  // De otra organización: se lee por haber sido enviado a la revisión de ésta.
  const ajeno = row !== null && row.ownedByActiveOrganization === false;
  const presentadoPor = row?.organizationName ?? 'otra organización';
  // Editar es de la dueña: el rol no basta si el desafío es de otra organización.
  const canEdit = canEditNeedDraft(org?.role) && !ajeno;
  // `challenge.review` es otra policy del guard, con otro conjunto de roles.
  // Solo el rol: `policy.guard.ts:364` exige CHALLENGE_REVIEW_ROLES.
  const canReview = canReviewChallenge(org?.role);
  const locked = row !== null && row.status !== 'draft';
  const fieldsReadOnly = locked || !canEdit;
  /*
   * La necesidad de origen sólo se puede leer desde fuera mientras el desafío
   * NO es un borrador: devuelto con antecedentes, vuelve a ser sólo de su
   * organización y pedirla daría un 404.
   */
  const needDeOrigen = ajeno && row?.needId && row.status !== 'draft' ? row.needId : null;

  const reload = useCallback(async () => {
    const data = await getChallenge(params.id);
    setRow(data);
    setTitle(data.title ?? '');
    setObjective(data.objective ?? '');
    setScope(data.scope ?? '');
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

  if (loading) {
    return <Cargando>Cargando desafío…</Cargando>;
  }

  if (error && !row) {
    return (
      <div className={styles.page}>
        <p className={styles.breadcrumb}>
          <Link href="/challenges">Desafíos</Link>
        </p>
        <h1 className={styles.title}>Desafío no disponible</h1>
        <div className={styles.error} role="alert">
          {error}
        </div>
      </div>
    );
  }

  if (!row) {
    return (
      <div className={styles.page}>
        <p className={styles.breadcrumb}>
          <Link href="/challenges">Desafíos</Link>
        </p>
        <h1 className={styles.title}>Desafío no encontrado</h1>
        <div className={styles.error} role="alert">
          El desafío no existe o no está disponible.
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <p className={styles.breadcrumb}>
        {ajeno ? `Presentado por ${presentadoPor}` : orgName} · Desafío{' '}
        {challengeStatusLabel(row.status).toLowerCase()}
      </p>
      <h1 className={styles.title}>{row.title || 'Sin título'}</h1>
      {ajeno ? (
        /* Quién lo ve y por qué, dicho en la ficha: lo lees porque te lo
           enviaron a revisar, y sólo para eso. */
        <p className={styles.caption}>
          <strong>Sólo lectura.</strong> Lo ves porque {presentadoPor} lo envió a
          la revisión de admisibilidad de {conPunto(orgName)} Puedes leerlo, con su
          necesidad de origen y sus documentos, y decidir su admisibilidad.
        </p>
      ) : (
        <>
          {/* Quién lo lee DE VERDAD, no el valor guardado: fuera de borrador
              también lo lee la Secretaría Técnica, antes y después de decidir. */}
          <p className={styles.caption}>
            Visibilidad: <strong>{quienVeElDesafio(row)}</strong>. Guardar no
            publica.
          </p>
          {/* RF-007. La prioridad se nombra aquí en frase aparte y NO pegada al
              estado del breadcrumb: juntarlas en una sola línea las lee como una
              escala única, que es la confusión que el requisito prohíbe. */}
          <p className={styles.caption}>
            Prioridad: <strong>{challengePriorityLabel(row.priority)}</strong>. No
            depende de la admisibilidad.
          </p>
          {row.needId && (
            <p className={styles.caption}>
              Origen:{' '}
              <Link href={`/needs/${row.needId}`}>necesidad de origen</Link>
            </p>
          )}
        </>
      )}

      {/* M03. El ciclo va ARRIBA del formulario y de M04/M13: es lo que
          decide si este desafío puede llegar a alguna parte, y leerlo después
          de tres secciones de apoyo invierte la importancia. */}
      <ChallengeLifecycle
        challenge={row}
        canAct={canEdit}
        canReview={canReview}
        onChanged={setRow}
        revisionExterna={ajeno ? { presentadoPor: row.organizationName ?? null } : null}
      />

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

      {/* Matching, financiamiento y proyectos son de la organización dueña: a
          quien revisa desde otra no se le muestran. */}
      {!ajeno && (
      <>
      {/* M04. Vive dentro del desafio porque es donde la pregunta tiene
          sentido: «quien puede ayudarme con esto». */}
      <section className={styles.section} aria-labelledby="matching-titulo">
        <h2 id="matching-titulo" className={styles.sectionTitle}>Quién puede ayudar</h2>
        <p className={styles.caption}>
          Capacidades de tu institución y de las que otras han compartido con el
          ecosistema. Proponer no invita a nadie: primero pasan a la lista corta,
          y ahí queda registrado quién lo decidió.
        </p>
        {row.status === 'published' || row.status === 'closed' ? (
          <ChallengeMatching challengeId={params.id} />
        ) : (
          <p className={styles.caption}>Envía el desafío a matching desde su ciclo de revisión para proponer capacidades candidatas.</p>
        )}
      </section>

      {/* VT-M13-RF-005 «matching con empresas, proyectos o desafios». El API
          acepta subjectType=challenge desde 0018 y no habia pantalla: un
          desafio solo se podia pre-evaluar con curl. Va aqui por lo mismo que
          M04 —«quien puede ayudarme con esto» y «con que se paga esto» son la
          misma conversacion— y va FUERA del formulario de edicion a proposito:
          la ficha bloquea sus campos cuando el desafio deja de ser borrador, y
          un desafio publicado es justamente el que mas se va a pre-evaluar.
          Colgarla de `locked` habria cumplido el requisito solo mientras nadie
          publicara nada. */}
      <section className={styles.section} aria-labelledby="financiamiento-titulo">
        <h2 id="financiamiento-titulo" className={styles.sectionTitle}>Con qué se podría financiar</h2>
        {/* Encuadre, no el P0: la sección lo dice dos veces por su cuenta —en
            su cabecera y en cada fila— y decirlo una tercera aquí lo convierte
            en ruido que se salta al leer. El verbo sí es el del requisito: se
            REGISTRA. */}
        <p className={styles.caption}>
          Convocatorias del catálogo contra las que se ha estimado si esto
          encaja. Registrar una estimación no pide nada a nadie.
        </p>
        <SubjectFundingPrescreens subjectType="challenge" subjectId={params.id} />
      </section>

      {/* RF-001 de M05: la ruta principal por la que nace un proyecto. El
          servicio aceptaba `challengeId` desde el primer dia y ninguna pantalla
          lo ofrecia, asi que la cadena necesidad -> desafio -> proyecto estaba
          rota para una persona. */}
      <section className={styles.section} aria-labelledby="proyectos-titulo">
        <h2 id="proyectos-titulo" className={styles.sectionTitle}>Proyectos</h2>
        {derivados === undefined ? (
          <Cargando variante="linea">Cargando los proyectos de este desafío…</Cargando>
        ) : derivados === null ? (
          <FalloDeCarga
            tono="nota"
            que="No se pudieron cargar los proyectos de este desafío."
            onReintentar={cargarDerivados}
          />
        ) : derivados.length === 0 ? (
          <p className={styles.caption}>
            Todavía no hay ningún proyecto formulado a partir de este desafío.
          </p>
        ) : (
          <ul>
            {derivados.map((p) => (
              <li key={p.id} className={styles.caption}>
                <Link href={`/projects/${p.id}`}>{p.title}</Link>
              </li>
            ))}
          </ul>
        )}
        <div className={styles.actions}>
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

      <form className={styles.form} onSubmit={onSave} noValidate>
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
          <div className={styles.actions}>
            <Button type="submit" variant="secondary" loading={saving}>
              Guardar borrador
            </Button>
          </div>
        )}
        {!ajeno && !locked && !canEdit && (
          <p className={styles.caption}>
            Puedes consultar este desafío. Editar el borrador corresponde a
            quien registra o estructura en esta organización.
          </p>
        )}
        {!ajeno && locked && (
          <p className={styles.caption}>
            {row.status === 'closed'
              ? 'Este desafío está cerrado: su contenido, su clasificación y su motivo de cierre quedan como estaban.'
              : 'Este desafío ya salió de borrador. Vuelve a ser editable si quien lo revisa pide antecedentes.'}
          </p>
        )}
        {ajeno && (
          <p className={styles.caption}>
            El título, el objetivo y el alcance son de {presentadoPor}: se leen,
            no se editan desde aquí.
          </p>
        )}
      </form>
    </div>
  );
}
