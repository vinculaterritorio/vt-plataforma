/**
 * Lista de desafíos — S-007, con las dos dimensiones de RF-007 separadas.
 *
 * Estado y prioridad van en COLUMNAS distintas, y sólo el estado lleva insignia
 * de color. Pintar las dos con la misma insignia las haría leer como una única
 * escala —«borrador, media, publicado»— que es exactamente la confusión que
 * VT-M03-RF-007 prohíbe. La prioridad va en texto y se puede ordenar por ella
 * sin que arrastre nada del estado.
 *
 * ─────────────────────────────── DOS LISTAS: LO PROPIO Y LO INVITADO (0089, #343)
 *
 * Los desafíos a los que la organización fue INVITADA son de otra organización
 * y el servidor los entrega aparte (`scope=invited`). Aquí van también aparte:
 * otra sección, con su encabezado, su tabla y, en cada fila, quién lo presenta
 * y en qué está la invitación —todo en texto—. Mezclados en la tabla de arriba
 * se leerían como propios, y sus columnas (prioridad, quién puede verlo) no
 * son de la invitada: el servidor no se las entrega.
 *
 * Cada lista tiene sus tres estados (#310, #311): cargando, falló y respondió.
 * Que falle la de invitaciones no tapa los desafíos propios, y no se pinta
 * como «no te han invitado»: se dice que no se pudo leer. Y cuando respondió
 * vacía también se dice, con otra frase: «no tiene invitaciones vigentes».
 *
 * Qué fila es «invitada» lo decide `access`, que pone el servidor
 * (`listInvitedChallenges`), no la ruta que se pidió.
 */

'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { EmptyState, buttonLinkProps } from '@vt/ui';
import { EnlaceAccion } from './EnlaceAccion';
import { ListaCortada } from './ListaCortada';
import {
  challengePriorityLabel,
  listChallenges,
  listInvitedChallenges,
  TOPE_DEL_LISTADO,
  type Challenge,
  type ReceivedInvitation,
} from '@/services/challenges';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import {
  challengeStatusLabel,
  quienVeElDesafio,
  quienVeElDesafioAjeno,
  receivedInvitationStatusLabel,
} from '@/services/labels';
import { getRoleLabel, ROLES_QUE_CONVIERTEN_NECESIDADES } from '@/services/roles';
import { diaDeInstante } from '@/lib/fechaLegible';
import { ladoDichoALaInvitada, ladoQueRespondio } from '@/services/ladoDeLaRespuesta';
import { Badge } from './Badge';
import { CabeceraOrdenable, puestoEnCiclo, useOrden, type ColumnaOrdenable } from './TablaOrdenable';
import styles from './NeedsList.module.css';
import propios from './ChallengesList.module.css';
import { Cargando } from './Cargando';

/**
 * Los CINCO estados del CHECK de 0002, cada uno con su tono. Antes eran dos
 * —«draft» y todo lo demás como «converted»—, lo que era inofensivo mientras
 * ningún desafío salía de borrador y deja de serlo desde 0036: un desafío
 * cerrado se pintaba con el mismo verde que uno publicado.
 */
const TONO_POR_ESTADO: Record<string, 'draft' | 'structured' | 'converted' | 'archived'> = {
  draft: 'draft',
  submitted: 'structured',
  admissible: 'structured',
  published: 'converted',
  closed: 'archived',
};

/** Los cinco estados en el orden en que se recorren (CHECK de 0002 y 0036). */
const CICLO_DEL_DESAFIO = ['draft', 'submitted', 'admissible', 'published', 'closed'] as const;

/**
 * La prioridad se ordena por PESO, no por abecedario («Alta, Baja, Media»). Va
 * de mayor a menor peso y arranca descendente, así que `aria-sort="descending"`
 * dice la verdad: primero lo más prioritario. «Sin priorizar» no tiene peso y
 * va al final en los dos sentidos, que no es lo mismo que «baja».
 */
const PESO_DE_PRIORIDAD: Record<string, number> = { alta: 3, media: 2, baja: 1 };

type ColumnaDeDesafios = 'title' | 'status' | 'priority' | 'created';

/**
 * Por defecto, «Creado, más reciente primero»: es el `ORDER BY created_at DESC`
 * de `challenge.service.ts`, así que al entrar se ve la página del servidor tal
 * cual llegó.
 */
const COLUMNAS_DE_DESAFIOS: Record<ColumnaDeDesafios, ColumnaOrdenable<Challenge>> = {
  title: { valor: (c) => c.title },
  status: { valor: (c) => puestoEnCiclo(CICLO_DEL_DESAFIO, c.status) },
  priority: { valor: (c) => (c.priority ? PESO_DE_PRIORIDAD[c.priority] : null), primera: 'desc' },
  created: { valor: (c) => new Date(c.createdAt).getTime(), primera: 'desc' },
};

/** «Representante empresarial o Gestor institucional», con las etiquetas del catálogo. */
const QUIEN_CONVIERTE = ROLES_QUE_CONVIERTEN_NECESIDADES.map(getRoleLabel).join(' o ');

/** La fecha corta de la columna «Creado»: muchas, para comparar a ojo. */
const DIA: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' };
const dia = (iso: string) => new Date(iso).toLocaleDateString('es-CL', DIA);

/**
 * En qué está una invitación recibida, en una frase. El estado lo dice el
 * servidor; aquí no se calcula si venció: una vencida ya no llega.
 *
 * H-02 (#343). El plazo NO usa la fecha corta de arriba: es una fecha contra la
 * que hay que actuar, y se escribe igual —y dice el mismo día— que en «Mi
 * trabajo» y en la ficha. `expiresAt` es un instante: su día es el de la zona
 * del negocio, no el del navegador (`lib/fechaLegible.ts`). El valor de máquina
 * va en `dateTime`.
 */
function EstadoDeInvitacion({ inv }: { inv: ReceivedInvitation }) {
  const por = inv.capabilityTitle?.trim() ? ` · por «${inv.capabilityTitle.trim()}»` : '';
  if (inv.status === 'enviada') {
    return (
      <>
        Por responder hasta el{' '}
        <time dateTime={inv.expiresAt}>{diaDeInstante(inv.expiresAt) ?? inv.expiresAt}</time>
        {por}
      </>
    );
  }
  // El nombre del estado, nunca su código: «Aceptada», y —si un día llega una
  // que el contrato no entrega— «Rechazada» o «Vencida». De uno que no se
  // conozca se dice «Estado no reconocido» (`receivedInvitationStatusLabel`).
  //
  // Y DE QUÉ LADO VINO la respuesta, cuando el API lo dice (P8, #343): la
  // invitada ve en la propia celda qué invitaciones figuran aceptadas sin que
  // su organización las aceptara. Con palabras, no con un color. Sin el dato
  // —`null`, un API anterior— no se dice quién: «Aceptada», a secas.
  const lado = ladoDichoALaInvitada(ladoQueRespondio(inv.respondedBy));
  return (
    <>
      {receivedInvitationStatusLabel(inv.status)}
      {lado ? `: ${lado}` : ''}
      {por}
    </>
  );
}

/** El vacío de la segunda lista, dicho con palabras. */
const SIN_INVITACIONES =
  'Tu organización no tiene invitaciones vigentes a colaborar en desafíos de otra organización.';

/**
 * Los desafíos de otra organización a los que ésta fue invitada (0089).
 * `undefined` = todavía no se sabe; `null` = no se pudo leer; una lista
 * —aunque venga vacía— es una respuesta.
 *
 * Los tres estados se dicen en texto, y son tres textos distintos: «cargando»,
 * «no se pudo» y «no tiene». El vacío no es una sección que desaparece: una
 * región que anuncia «Cargando las invitaciones…» y después no dice nada deja
 * a quien la escuchó sin saber cómo terminó.
 *
 * @param decirVacio `false` sólo cuando el vacío de la lista ENTERA ya lo dice
 *   («no tiene desafíos propios ni invitaciones»): repetirlo debajo sobra.
 */
function Invitados({
  filas,
  detalle,
  onReintentar,
  decirVacio,
}: {
  filas: Challenge[] | null | undefined;
  detalle: string | null;
  onReintentar: () => void;
  decirVacio: boolean;
}) {
  const vacia = filas !== undefined && filas !== null && filas.length === 0;
  if (vacia && !decirVacio) return null;
  return (
    <section className={propios.invitados} aria-labelledby="desafios-invitados-titulo">
      <h2 id="desafios-invitados-titulo" className={propios.invitadosTitulo}>Desafíos a los que invitaron a tu organización</h2>
      {filas === undefined ? (
        <Cargando variante="linea">Cargando las invitaciones a colaborar…</Cargando>
      ) : filas === null ? (
        <FalloDeCarga
          que="No se pudieron cargar los desafíos a los que invitaron a tu organización."
          detalle={detalle}
          onReintentar={onReintentar}
        />
      ) : vacia ? (
        <p className={propios.invitadosNota}>{SIN_INVITACIONES}</p>
      ) : (
        <>
          <p className={propios.invitadosNota}>
            Son de otra organización: se leen y se responde la invitación desde
            su ficha. No se editan desde aquí.
          </p>
          <ListaCortada mostradas={filas.length} total={null} tope={TOPE_DEL_LISTADO} />
          <table className={styles.table} aria-label="Desafíos a los que invitaron a tu organización">
            <thead>
              <tr>
                <th scope="col">Título</th>
                <th scope="col">Estado del desafío</th>
                <th scope="col">Tu invitación</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((ch) => (
                <tr key={ch.id}>
                  <td data-label="Título">
                    <Link href={`/challenges/${ch.id}`} className={styles.titleLink}>
                      {ch.title || 'Sin título'}
                    </Link>
                    <span className={styles.presentadoPor}>
                      Invitación de {ch.organizationName ?? 'otra organización'} · No es de tu
                      organización
                    </span>
                  </td>
                  <td data-label="Estado del desafío">
                    <Badge status={TONO_POR_ESTADO[ch.status] ?? 'draft'}>
                      {challengeStatusLabel(ch.status)}
                    </Badge>
                  </td>
                  <td data-label="Tu invitación">
                    {(ch.receivedInvitations ?? []).length === 0
                      ? 'Abre la ficha para ver tu invitación'
                      : (ch.receivedInvitations ?? []).map((inv) => (
                          /* Con el peso de un dato, no el de una acotación: en
                             qué está la invitación y hasta cuándo se responde
                             es LO que dice esta columna. Iba en la clase de la
                             línea «presentado por» (12,5 px, secundario). */
                          <span key={inv.id} className={propios.invitacionEstado}>
                            <EstadoDeInvitacion inv={inv} />
                          </span>
                        ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

/**
 * @param canExport ¿Se le ofrece llevarse el catálogo entero? Lo decide quien monta
 * la lista con `canExportCatalogue`, espejo de `EXPORT_ROLES` del guard del API.
 */
export function ChallengesList({
  canExport = false,
  canConvert = false,
}: {
  canExport?: boolean;
  /**
   * ¿Puede convertir una necesidad en desafío? Lo decide quien monta la lista
   * con `canConvertNeed`, espejo de la policy `need.convert` del guard. Sólo
   * gobierna la salida del estado vacío (#224).
   */
  canConvert?: boolean;
}) {
  const [rows, setRows] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // 0089. La segunda lista, con sus tres estados propios.
  const [invitados, setInvitados] = useState<Challenge[] | null | undefined>(undefined);
  const [falloDeInvitados, setFalloDeInvitados] = useState<string | null>(null);
  const cargarInvitados = useCallback(() => {
    setInvitados(undefined);
    setFalloDeInvitados(null);
    listInvitedChallenges()
      .then(setInvitados)
      .catch((err) => {
        setFalloDeInvitados(detalleDelFallo(err));
        setInvitados(null);
      });
  }, []);
  useEffect(() => {
    cargarInvitados();
  }, [cargarInvitados]);
  const { filas: ordenadas, orden, alternar } = useOrden(rows, COLUMNAS_DE_DESAFIOS, {
    clave: 'created',
    direccion: 'desc',
  });

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setRows(await listChallenges());
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudieron cargar los desafíos. Revisa tu conexión e intenta de nuevo.',
        );
        setRows([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return <Cargando>Cargando desafíos…</Cargando>;
  }

  const seccionDeInvitados = (decirVacio: boolean) => (
    <Invitados
      filas={invitados}
      detalle={falloDeInvitados}
      onReintentar={cargarInvitados}
      decirVacio={decirVacio}
    />
  );

  if (error) {
    return (
      <>
        <div className={styles.error} role="alert">
          {error}
        </div>
        {/* Los propios no se pudieron leer: de las invitaciones se dice lo que
            se sabe, también si no hay ninguna. */}
        {seccionDeInvitados(true)}
      </>
    );
  }

  if (rows.length === 0) {
    /*
     * UN CALLEJÓN CON SALIDA (#224, VT-10).
     *
     * El vacío decía «un desafío nace al convertir una necesidad» y no ofrecía
     * por dónde. No hay «Crear desafío» a propósito: el API sí expone la
     * creación directa (`POST /challenges`, VT-M03-RF-003) pero el front no
     * tiene pantalla para ella —`createChallenge` no tiene llamadores—, y un
     * botón hacia un formulario que no existe sería peor que callar. La salida
     * lleva al camino que SÍ está construido de punta a punta: la lista de
     * necesidades, desde cuya ficha se convierte
     * (`POST /needs/:id/actions/convert`).
     *
     * Y sólo a quien puede convertir (`need.convert`). A los demás se les dice
     * QUIÉN lo hace, con las etiquetas del catálogo: un botón que termina en un
     * 403 es una promesa rota, y un vacío sin explicación es un callejón.
     */
    /*
     * 0089 (#343). El vacío dice lo que SABE. «No hay desafíos ni invitaciones»
     * sólo cuando las dos listas respondieron vacías; si hay invitaciones —o
     * todavía no se sabe, o no se pudieron leer— el vacío habla sólo de los
     * propios y la sección de abajo dice el resto.
     */
    const sinInvitaciones = Array.isArray(invitados) && invitados.length === 0;
    return (
      <>
      <EmptyState
        headingLevel={2}
        title={
          sinInvitaciones
            ? 'No hay desafíos en esta organización'
            : 'Esta organización no tiene desafíos propios'
        }
        description={
          sinInvitaciones
            ? 'No tiene desafíos propios ni invitaciones vigentes a colaborar en los de otra organización. Un desafío no se crea en blanco: nace al convertir una necesidad desde su ficha, y queda en borrador. Guardar no publica.'
            : 'Un desafío no se crea en blanco: nace al convertir una necesidad desde su ficha, y queda en borrador. Guardar no publica.'
        }
        nota={
          canConvert
            ? undefined
            : `Convierte necesidades en desafíos quien tiene rol de ${QUIEN_CONVIERTE} en esta organización.`
        }
      >
        {canConvert ? (
          <Link href="/needs" {...buttonLinkProps()}>
            Elegir una necesidad para convertir
          </Link>
        ) : null}
      </EmptyState>
      {/* Con las dos listas vacías ya lo dijo el vacío de arriba. */}
      {seccionDeInvitados(false)}
      </>
    );
  }

  return (
    <>
    <div className={styles.list}>
      {/* El corte se dice. Sin `X-Total-Count` no se puede afirmar cuantos hay,
          asi que solo se avisa cuando la lista llego JUSTO al tope. */}
      <ListaCortada mostradas={rows.length} total={null} tope={TOPE_DEL_LISTADO} />
      {/*
        `GET /exports/challenges.csv` existía con su política, su bitácora y su tope
        y NINGUNA pantalla la alcanzaba. Se le puso botón a necesidades y no a
        desafíos, que es la mitad del requisito: VT-INT-EXP-001 habla del catálogo,
        y el catálogo son los dos.

        Sin filtro de estado que llevarse: esta lista no lo tiene todavía, así que
        el archivo trae lo mismo que la pantalla.
      */}
      {canExport ? (
        <div className={styles.acciones}>
          <EnlaceAccion href="/api/v1/exports/challenges.csv" descarga>
            <Download aria-hidden="true" focusable="false" />
            Descargar CSV
          </EnlaceAccion>
        </div>
      ) : null}
      <table className={styles.table} aria-label="Desafíos">
        <thead>
          <tr>
            <CabeceraOrdenable clave="title" orden={orden} alternar={alternar}>
              Título
            </CabeceraOrdenable>
            <CabeceraOrdenable clave="status" orden={orden} alternar={alternar}>
              Estado
            </CabeceraOrdenable>
            <CabeceraOrdenable clave="priority" orden={orden} alternar={alternar}>
              Prioridad
            </CabeceraOrdenable>
            <CabeceraOrdenable clave="created" orden={orden} alternar={alternar}>
              Creado
            </CabeceraOrdenable>
            <th scope="col">Quién puede verlo</th>
          </tr>
        </thead>
        <tbody>
          {ordenadas.map((ch) => (
            <tr key={ch.id}>
              <td data-label="Título">
                <Link href={`/challenges/${ch.id}`} className={styles.titleLink}>
                  {ch.title || 'Sin título'}
                </Link>
                {/* 0081: un desafío de otra organización, enviado a la revisión
                    de admisibilidad de ésta, se nombra con quien lo presenta. */}
                {/* H8 del CONTRA de #350: el dato AUSENTE no es «propio». Sólo
                    `true` explícito lo es (falla cerrado). En línea a propósito:
                    cuando `propiedadDe` (`lib/propiedad.ts`, de #329) y esta
                    lista estén las dos en `main`, pasa a usarla. */}
                {ch.ownedByActiveOrganization !== true && (
                  <span className={styles.presentadoPor}>
                    Presentado por {ch.organizationName ?? 'otra organización'}
                    {ch.status === 'submitted' ? ' · Para revisar su admisibilidad' : ''}
                    {/* #352. El camino de la Secretaría Técnica a la
                        herramienta: lo dice el servidor fila por fila, con la
                        regla de las rutas de matching (0095). */}
                    {ch.matchingAccess === 'manage' ? ' · Tu organización gestiona su matching' : ''}
                  </span>
                )}
              </td>
              <td data-label="Estado">
                <Badge status={TONO_POR_ESTADO[ch.status] ?? 'draft'}>
                  {challengeStatusLabel(ch.status)}
                </Badge>
              </td>
              {/* RF-007. Celda propia y sin insignia: el color es del estado y
                  sólo del estado. Con las dos en insignia la fila se lee como
                  una escala única. */}
              <td data-label="Prioridad">{challengePriorityLabel(ch.priority)}</td>
              <td data-label="Creado" className={styles.date}>
                {dia(ch.createdAt)}
              </td>
              <td data-label="Quién puede verlo" className={styles.visibility}>
                {/* De un desafío ajeno, «Privado» a secas sería falso: lo ve su
                    organización y, porque lo envió a revisión, también ésta. */}
                {/* Y de uno propio también, en cuanto deja de ser borrador: la
                    Secretaría Técnica lo lee desde que se envía y lo sigue
                    leyendo después de decidir. */}
                {/* 0089 (#343): quién lo lee lo calcula el servidor (`visibleTo`),
                    con las organizaciones invitadas. «Ecosistema» era la etiqueta
                    guardada, que ninguna política consulta. */}
                {ch.ownedByActiveOrganization !== true
                  ? quienVeElDesafioAjeno(ch)
                  : quienVeElDesafio(ch)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {seccionDeInvitados(true)}
    </>
  );
}
