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
 * Decisión interina del 02-10-2026: enviar a revisión comparte el desafío con
 * la Secretaría Técnica. Cuando la organización activa NO es la dueña
 * (`ownedByActiveOrganization === false`) esta misma ficha se pinta en sólo
 * lectura: el desafío, la necesidad de origen con sus documentos y los
 * controles de la decisión. Ni matching, ni financiamiento, ni proyectos, ni
 * edición: no son de quien revisa, el servidor se los niega, y lo que no puede
 * hacer no se muestra.
 */

'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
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
import { createProject, listProjects, type Project } from '@/services/projects';
import { ChallengeMatching } from '@/components/ChallengeMatching';
import { ChallengeLifecycle } from '@/components/ChallengeLifecycle';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga } from '@/components/FalloDeCarga';
import {
  ConflictoDeVersion,
  type DiferenciaGuardada,
  type FaseDelConflicto,
} from '@/components/ConflictoDeVersion';
import { esConflictoDeVersion } from '@/services/conflicto-de-version';
import { SubjectFundingPrescreens } from '@/components/SubjectFundingPrescreens';
import { challengeStatusLabel, quienVeElDesafio, visibilityLabel } from '@/services/labels';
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
   * B-06 (#316). Otra persona guardó este borrador después de que se leyera:
   * el servidor rechazó el guardado. `aviso` = se le dijo a la persona;
   * `cargada` = ya se leyó la versión vigente (y `row.version` es la nueva),
   * con los campos intactos. `n` cuenta los conflictos: uno nuevo vuelve a
   * montar el aviso y a llevarle el foco.
   */
  const [conflicto, setConflicto] = useState<{ fase: FaseDelConflicto; n: number } | null>(null);
  const [cargandoVigente, setCargandoVigente] = useState(false);
  const [falloDeVigente, setFalloDeVigente] = useState<string | null>(null);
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
    if (!row || locked || !canEdit) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await updateChallenge(row.id, {
        title,
        objective: objective || null,
        scope: scope || null,
        // B-06: sobre qué versión se escribe. Si ya no es la vigente, el
        // servidor no guarda y responde el conflicto de abajo.
        expectedVersion: row.version,
      });
      await reload();
      setConflicto(null);
      setNotice(
        `Borrador guardado. Sigue siendo ${visibilityLabel(row.visibility).toLowerCase()}. Nadie fuera de ${orgName} lo ve. Guardar no publica.`,
      );
    } catch (err) {
      // Otra persona guardó antes (#316): no se toca lo escrito; se dice qué
      // pasó y se ofrece leer la versión vigente.
      if (esConflictoDeVersion(err)) {
        setFalloDeVigente(null);
        setConflicto((previo) => ({ fase: 'aviso', n: (previo?.n ?? 0) + 1 }));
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

  /*
   * Lee la versión vigente SIN tocar los campos: lo escrito sigue ahí. Cambia
   * `row` —y con él `row.version`, que es la que irá en el próximo guardado— y
   * el aviso pasa a enseñar lo que quedó guardado.
   */
  async function cargarVigente() {
    setCargandoVigente(true);
    setFalloDeVigente(null);
    try {
      setRow(await getChallenge(params.id));
      setConflicto((previo) => (previo ? { ...previo, fase: 'cargada' } : previo));
    } catch (err) {
      setFalloDeVigente(err instanceof Error ? err.message : 'Inténtalo de nuevo.');
    } finally {
      setCargandoVigente(false);
    }
  }

  /** La persona elige lo guardado: los campos pasan a ser la versión vigente. */
  function usarGuardada() {
    if (!row) return;
    setTitle(row.title ?? '');
    setObjective(row.objective ?? '');
    setScope(row.scope ?? '');
    setConflicto(null);
    setNotice('Se cargó la versión guardada en el formulario. Tu texto se descartó.');
    // El botón pulsado desaparece con el aviso: el foco va al primer campo, no a BODY.
    document.getElementById('ch-title')?.focus();
  }

  /** Lo guardado que difiere de lo que hay en los campos (fase `cargada`). */
  const diferenciasGuardadas: DiferenciaGuardada[] = row
    ? [
        { campo: 'title', rotulo: 'Título', guardado: row.title ?? '', mio: title },
        { campo: 'objective', rotulo: 'Objetivo', guardado: row.objective ?? '', mio: objective },
        { campo: 'scope', rotulo: 'Alcance', guardado: row.scope ?? '', mio: scope },
      ]
        .filter((d) => d.guardado !== d.mio)
        .map(({ campo, rotulo, guardado }) => ({ campo, rotulo, guardado }))
    : [];

  if (loading) {
    return <Cargando>Cargando desafío…</Cargando>;
  }

  if (error && !row) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (!row) {
    return (
      <div className={styles.error} role="alert">
        El desafío no existe o no está disponible.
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
          la revisión de admisibilidad de {orgName}. Puedes leerlo, con su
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
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Quién puede ayudar</h2>
        <p className={styles.caption}>
          Capacidades de tu institución y de las que otras han compartido con el
          ecosistema. Proponer no invita a nadie: primero pasan a la lista corta,
          y ahí queda registrado quién lo decidió.
        </p>
        <ChallengeMatching challengeId={params.id} />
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
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Con qué se podría financiar</h2>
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
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Proyectos</h2>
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
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      {conflicto && (
        <ConflictoDeVersion
          key={conflicto.n}
          que="desafío"
          fase={conflicto.fase}
          cargando={cargandoVigente}
          fallo={falloDeVigente}
          diferencias={diferenciasGuardadas}
          bloqueada={locked}
          onCargar={() => void cargarVigente()}
          onUsarGuardada={usarGuardada}
        />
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
