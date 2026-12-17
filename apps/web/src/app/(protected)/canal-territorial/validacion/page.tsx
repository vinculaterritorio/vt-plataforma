/**
 * La cola de validación del canal territorial (#005, US2, T017).
 *
 * Quien tiene el mandato del piloto revisa aquí lo que las organizaciones
 * territoriales dejaron en borrador por el canal: admite y fija la visibilidad,
 * pide antecedentes o archiva (FR-007). El deseo de visibilidad del gestor se
 * pinta como NOTA en cada fila y en la ficha — nunca como visibilidad vigente,
 * que es la que quien valida fijó al admitir (FR-003). El `contactEmail` sólo
 * aparece en la ficha individual, jamás en la cola (FR-001).
 *
 * ──────────────────────────────────────── QUIÉN VE LA PÁGINA (y quién no)
 *
 * El MANDATO es dato de la base (`canal_validador`, 0122), no de la sesión: el
 * cliente NO puede saber si su organización valida sin preguntar. Por eso esta
 * página no decide por rol ni por tipo — distinto de `/canal-territorial/nueva`,
 * que sí puede (`canUseCanalTerritorial`). La decisión, igual que en el backend:
 *
 *   · Con contexto activo, la página monta y lee la cola. Para quien no tiene
 *     mandato el API responde 200 con la cola VACÍA (validacion.md: la lectura
 *     no filtra por parámetros lo que la identidad no puede ver) y la pantalla
 *     dice «no hay nada», que es exactamente lo que afirma el servidor. Sin
 *     fuga de existencia: nadie puede sondear si el canal está ahí.
 *   · Sin contexto activo la vista NO se ofrece (`notFound()`): el API
 *     respondería 403 VT_CONTEXT_INVALID, y ofrecer la pantalla sería prometer
 *     lo que el servidor niega. Mismo criterio que `nueva`.
 *   · Sin sesión, el `SessionGuard` del layout protegido vuelve a la puerta
 *     única antes de que esto monte; un 401 en vuelo lo maneja `apiClient`.
 *
 * ──────────────────────────────────── DÓNDE SE ENLACE (y por qué en ninguna)
 *
 * Esta página no tiene entrada de navegación, y es la MISMA decisión que tomó
 * `/canal-territorial/nueva`, que tampoco la tiene: se llega por URL directa.
 * El SideNav pinta sus entradas condicionadas a lo que la sesión expone
 * (rol y tipo), y el mandato del canal no se expone — un enlace condicionado
 * no tendría fuente de verdad, y uno incondicional sería muerto para casi
 * todas las sesiones. Que ambas pantallas del canal vivan fuera del menú es
 * coherente con eso, no un descuido.
 *
 * ────────────────────────────────────────────────────────── EL ACTO (FR-007)
 *
 * `admitir` lleva un selector de visibilidad que arranca en «Del ecosistema»
 * (el defecto decidido, Q2=A); «Pública» y «Privada» sólo se mandan si se
 * eligen aquí. `pedir_antecedentes` deja el borrador en la cola y admite una
 * nota opcional. `archivar` pide confirmación: sale de la cola y no se borra
 * nada. Tras admitir o archivar la fila sale de la cola y ésta se recarga;
 * un 409 —otra persona decidió entre la lectura y el envío— avisa y recarga.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { notFound, useRouter, useSearchParams } from 'next/navigation';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Radio,
  RadioGroup,
  SegmentedFilter,
  Textarea,
} from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { PageHeader } from '@/components/PageHeader';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import { ListaCortada } from '@/components/ListaCortada';
import { needStatusLabel } from '@/services/labels';
import { fechaDeCalendario } from '@/lib/fechaDeCalendario';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import {
  listarColaDelCanal,
  obtenerBorradorDelCanal,
  validarBorradorDelCanal,
  type AccionDeValidacion,
  type VistaDeLaColaDelCanal,
} from '@/services/canal-territorial';
import { getSectoresDelCanal, type SectorDelCanal } from '@/services/territorio';
import type { BorradorDelCanal, BorradorEnColaDelCanal } from '@vt/contracts';
import type { NeedVisibility } from '@/services/needs';
import styles from './page.module.css';
import lista from '@/components/NeedsList.module.css';

/** Las opciones de visibilidad de la admisión, con el defecto decidido (FR-007, Q2=A). */
const VISIBILIDADES_AL_ADMITIR: Array<{ value: NeedVisibility; label: string }> = [
  { value: 'ecosystem', label: 'Del ecosistema' },
  { value: 'public', label: 'Pública' },
  { value: 'private', label: 'Privada' },
];

/** El deseo del gestor pintado como frase de nota (FR-003): jamás como vigente. */
function fraseDelDeseo(visibilidad: NeedVisibility | null): string | null {
  if (visibilidad === 'private') return 'privada';
  if (visibilidad === 'ecosystem') return 'del ecosistema';
  if (visibilidad === 'public') return 'pública';
  return null;
}

/** La visibilidad VIGENTE como etiqueta neutra (la ficha la lee quien valida,
 *  no la dueña: «solo tu organización» sería otra voz). */
const ETIQUETA_DE_VISIBILIDAD: Record<string, string> = {
  private: 'Privada',
  ecosystem: 'Del ecosistema',
  public: 'Pública',
};

export default function ValidacionDelCanalPage() {
  const router = useRouter();
  const parametros = useSearchParams();
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311), mismo criterio que `nueva`.
  if (loading && !session) {
    return <Cargando>Cargando la validación del canal…</Cargando>;
  }

  const org = workingOrganization(session);
  if (!org) {
    // Sin contexto la vista no se ofrece: el API respondería VT_CONTEXT_INVALID.
    notFound();
  }

  const vista: VistaDeLaColaDelCanal =
    parametros.get('estado') === 'archivados' ? 'archivados' : 'draft';

  return (
    <ColaDelCanal
      organizacion={org.organizationName}
      vista={vista}
      alCambiarVista={(v) => router.replace(`/canal-territorial/validacion?estado=${v}`)}
    />
  );
}

function ColaDelCanal({
  organizacion,
  vista,
  alCambiarVista,
}: {
  organizacion: string;
  vista: VistaDeLaColaDelCanal;
  alCambiarVista: (vista: VistaDeLaColaDelCanal) => void;
}) {
  const [items, setItems] = useState<BorradorEnColaDelCanal[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [cargandoCola, setCargandoCola] = useState(true);
  const [falloCola, setFalloCola] = useState<string | null>(null);
  const [sectores, setSectores] = useState<SectorDelCanal[]>([]);
  const [ficha, setFicha] = useState<BorradorDelCanal | null>(null);
  const [cargandoFicha, setCargandoFicha] = useState(false);
  const [visibilidad, setVisibilidad] = useState<NeedVisibility>('ecosystem');
  const [nota, setNota] = useState('');
  const [actoEnCurso, setActoEnCurso] = useState<AccionDeValidacion | null>(null);
  const [confirmandoArchivo, setConfirmandoArchivo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [constancia, setConstancia] = useState<string | null>(null);

  const nombreDelSector = useCallback(
    (codigo: string | null) =>
      codigo ? (sectores.find((s) => s.code === codigo)?.name ?? codigo) : null,
    [sectores],
  );

  const cargarCola = useCallback(async () => {
    setCargandoCola(true);
    setFalloCola(null);
    try {
      const cola = await listarColaDelCanal(vista);
      setItems(cola.items);
      setTotal(cola.total);
      // Lo que ya no está en la cola no se sigue mostrando: otra persona lo decidió.
      setFicha((prev) =>
        prev && cola.items.some((b) => b.id === prev.id) ? prev : null,
      );
    } catch (err) {
      setItems(null);
      setTotal(null);
      setFicha(null);
      setFalloCola(
        detalleDelFallo(err) ??
          'No se pudo leer la cola. Inténtalo de nuevo en un momento.',
      );
    } finally {
      setCargandoCola(false);
    }
  }, [vista]);

  useEffect(() => {
    void cargarCola();
  }, [cargarCola]);

  useEffect(() => {
    let vigente = true;
    getSectoresDelCanal()
      .then((data) => {
        if (vigente) setSectores(data);
      })
      .catch(() => {
        // El sector se pinta con su código: el catálogo es presentación, no puerta.
      });
    return () => {
      vigente = false;
    };
  }, []);

  async function abrirFicha(id: string) {
    if (actoEnCurso) return;
    setCargandoFicha(true);
    setAviso(null);
    setConstancia(null);
    try {
      setFicha(await obtenerBorradorDelCanal(id));
    } catch (err) {
      // 404 indistinguible: el borrador dejó de existir para esta sesión (lo
      // decidió otra persona, o no era del canal). La cola es la verdad: se recarga.
      setFicha(null);
      setAviso(
        detalleDelFallo(err) ??
          'Este borrador ya no está disponible. Se recarga la cola.',
      );
      await cargarCola();
    } finally {
      setCargandoFicha(false);
    }
  }

  async function validar(accion: AccionDeValidacion) {
    if (!ficha || actoEnCurso) return;
    setActoEnCurso(accion);
    setAviso(null);
    setConstancia(null);
    try {
      const resultado = await validarBorradorDelCanal(ficha.id, {
        accion,
        ...(accion === 'admitir' ? { visibility: visibilidad } : {}),
        ...(nota.trim() !== '' ? { nota: nota.trim() } : {}),
      });
      setNota('');
      setConfirmandoArchivo(false);
      if (accion === 'pedir_antecedentes') {
        setFicha(resultado);
        setConstancia('Se pidieron antecedentes. El borrador sigue pendiente.');
      } else {
        setFicha(null);
        setConstancia(
          accion === 'admitir' ? 'Borrador admitido.' : 'Borrador archivado.',
        );
        await cargarCola();
      }
    } catch (err) {
      setConfirmandoArchivo(false);
      if ((err as { status?: number }).status === 409) {
        // Decidida por otra persona entre la lectura y el envío: avisar y recargar.
        setFicha(null);
        setAviso(
          err instanceof Error
            ? err.message
            : 'Este borrador ya fue decidido. Recarga la cola y vuelve a intentarlo.',
        );
        await cargarCola();
      } else {
        setAviso(
          detalleDelFallo(err) ??
            'No se pudo registrar la decisión. Inténtalo de nuevo.',
        );
      }
    } finally {
      setActoEnCurso(null);
    }
  }

  const deseo = ficha ? fraseDelDeseo(ficha.desiredVisibility) : null;

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={organizacion}
        titulo="Validación del canal territorial"
        bajada="La cola de borradores que el canal recibió. Admitir los hace visibles según la decisión de quien valida; el deseo del gestor viaja sólo como nota."
      />

      {aviso && (
        <div className={styles.aviso} role="alert">
          {aviso}
        </div>
      )}
      {constancia && (
        <p className={styles.constancia} role="status">
          {constancia}
        </p>
      )}

      <div className={styles.filtros}>
        <SegmentedFilter
          label="Ver cola"
          options={[
            { value: 'draft', label: 'Pendientes' },
            { value: 'archivados', label: 'Archivados' },
          ]}
          value={vista}
          onChange={(v) => alCambiarVista(v ?? 'draft')}
        />
        {!cargandoCola && !falloCola && total !== null && (
          <span className={styles.recuento} aria-live="polite">
            {total} {total === 1 ? 'borrador' : 'borradores'}
          </span>
        )}
      </div>

      <div className={styles.contenido}>
        <section className={styles.cola} aria-labelledby="cola-titulo">
          <h2 id="cola-titulo" className={styles.seccionTitulo}>
            {vista === 'draft' ? 'Pendientes de decidir' : 'Archivados'}
          </h2>
          {cargandoCola ? (
            <Cargando>Cargando la cola…</Cargando>
          ) : falloCola ? (
            <FalloDeCarga
              que="No se pudo cargar la cola de validación."
              detalle={falloCola}
              onReintentar={() => void cargarCola()}
            />
          ) : !items || items.length === 0 ? (
            /*
             * Vacía de verdad o sin mandato: para esta sesión no hay nada en la
             * cola, que es lo que el servidor afirma (200 con cola vacía). La
             * frase no dice por qué — no lo sabe quien la lee y la pantalla tampoco.
             */
            <EmptyState
              headingLevel={3}
              title={
                vista === 'draft'
                  ? 'No hay borradores pendientes'
                  : 'No hay borradores archivados'
              }
              description={
                vista === 'draft'
                  ? 'Cuando una organización territorial deje un borrador por el canal, aparecerá aquí para decidir.'
                  : 'Lo que se archive saldrá de la cola y quedará guardado aquí.'
              }
            />
          ) : (
            <>
              <ListaCortada mostradas={items.length} total={total} tope={TOPE_DEL_LISTADO} />
              <table className={lista.table} aria-label="Cola de borradores del canal">
                <thead>
                  <tr>
                    <th scope="col">Título</th>
                    <th scope="col">Sector</th>
                    <th scope="col">Comuna</th>
                    <th scope="col">Ingreso</th>
                    <th scope="col">Deseo</th>
                    <th scope="col">
                      <span className={lista.srOnly}>Acción</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <FilaDeLaCola
                      key={item.id}
                      item={item}
                      nombreDelSector={nombreDelSector}
                      seleccionada={ficha?.id === item.id}
                      alAbrir={() => void abrirFicha(item.id)}
                    />
                  ))}
                </tbody>
              </table>
            </>
          )}
          {cargandoFicha && (
            <Cargando variante="linea">Cargando el borrador…</Cargando>
          )}
        </section>

        <section className={styles.ficha} aria-labelledby="ficha-titulo">
          <h2 id="ficha-titulo" className={styles.seccionTitulo}>
            {ficha ? ficha.title || '(sin título)' : 'El borrador'}
          </h2>
          {ficha ? (
            <>
              <dl className={styles.fichaMeta}>
                <div>
                  <dt>Organización</dt>
                  <dd>{ficha.organizationName ?? '—'}</dd>
                </div>
                <div>
                  <dt>Comuna</dt>
                  <dd>{ficha.communeName ?? ficha.communeCut ?? '—'}</dd>
                </div>
                <div>
                  <dt>Sector</dt>
                  <dd>{nombreDelSector(ficha.sectorCode) ?? '—'}</dd>
                </div>
                <div>
                  <dt>Ingreso</dt>
                  <dd>
                    <time dateTime={ficha.createdAt}>
                      {fechaDeCalendario(ficha.createdAt)}
                    </time>
                  </dd>
                </div>
                <div>
                  <dt>Estado</dt>
                  <dd>{needStatusLabel(ficha.status)}</dd>
                </div>
                {ficha.status !== 'draft' && (
                  <div>
                    <dt>Visibilidad vigente</dt>
                    <dd>{ETIQUETA_DE_VISIBILIDAD[ficha.visibility] ?? ficha.visibility}</dd>
                  </div>
                )}
              </dl>

              <p className={styles.texto}>{ficha.description}</p>

              {deseo && (
                <p className={styles.notaDeseo}>
                  El gestor pidió que se viera: <strong>{deseo}</strong>. Es un deseo,
                  no la visibilidad vigente: la fija quien valida al admitir (FR-003).
                </p>
              )}

              {ficha.contactEmail && (
                <p className={styles.contacto}>
                  Contacto del registro:{' '}
                  <a href={`mailto:${ficha.contactEmail}`}>{ficha.contactEmail}</a>
                </p>
              )}

              {ficha.status === 'draft' ? (
                <div className={styles.actos}>
                  <RadioGroup
                    legend="Visibilidad al admitir"
                    helperText="Por defecto se admite con la del ecosistema. Márcala pública o privada sólo si esa es la decisión."
                  >
                    {VISIBILIDADES_AL_ADMITIR.map((opcion) => (
                      <Radio
                        key={opcion.value}
                        id={`visibilidad-${opcion.value}`}
                        name="visibilidad-al-admitir"
                        value={opcion.value}
                        label={opcion.label}
                        checked={visibilidad === opcion.value}
                        disabled={actoEnCurso !== null}
                        onChange={() => setVisibilidad(opcion.value)}
                      />
                    ))}
                  </RadioGroup>

                  <Textarea
                    id="nota-del-acto"
                    label="Nota (opcional)"
                    value={nota}
                    rows={3}
                    helpText="Acompaña el acto. No escribas datos personales en ella."
                    onChange={(e) => setNota(e.target.value)}
                  />

                  <div className={styles.botonesDelActo}>
                    <Button
                      type="button"
                      variant="primary"
                      loading={actoEnCurso === 'admitir'}
                      disabled={actoEnCurso !== null}
                      onClick={() => void validar('admitir')}
                    >
                      Admitir
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      loading={actoEnCurso === 'pedir_antecedentes'}
                      disabled={actoEnCurso !== null}
                      onClick={() => void validar('pedir_antecedentes')}
                    >
                      Pedir antecedentes
                    </Button>
                    <Button
                      type="button"
                      variant="tertiary"
                      disabled={actoEnCurso !== null}
                      onClick={() => setConfirmandoArchivo(true)}
                    >
                      Archivar
                    </Button>
                  </div>
                </div>
              ) : (
                <p className={styles.cerrada}>
                  Este borrador ya fue decidido: está {needStatusLabel(ficha.status)}.
                </p>
              )}
            </>
          ) : (
            <p className={styles.sinSeleccion}>
              Elige un borrador de la cola para leerlo y decidir.
            </p>
          )}
        </section>
      </div>

      {confirmandoArchivo && ficha && (
        <Dialog open onClose={() => setConfirmandoArchivo(false)} titleId="archivar-titulo">
          <DialogHeader>
            <DialogTitle id="archivar-titulo">¿Archivar este borrador?</DialogTitle>
          </DialogHeader>
          <DialogContent>
            <p>
              «{ficha.title || '(sin título)'}» sale de la cola y queda guardado como
              archivado. No se borra nada.
            </p>
          </DialogContent>
          <DialogFooter>
            <Button
              type="button"
              variant="tertiary"
              disabled={actoEnCurso !== null}
              onClick={() => setConfirmandoArchivo(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={actoEnCurso === 'archivar'}
              disabled={actoEnCurso !== null}
              onClick={() => void validar('archivar')}
            >
              Archivar
            </Button>
          </DialogFooter>
        </Dialog>
      )}
    </div>
  );
}

/**
 * Una fila de la cola. La ficha mínima del listado (validacion.md): título,
 * sector, comuna, fecha y el deseo como nota. El `contactEmail` jamás viaja
 * aquí — lo dice el contrato y lo cumple el servidor; la fila no lo recibe.
 */
function FilaDeLaCola({
  item,
  nombreDelSector,
  seleccionada,
  alAbrir,
}: {
  item: BorradorEnColaDelCanal;
  nombreDelSector: (codigo: string | null) => string | null;
  seleccionada: boolean;
  alAbrir: () => void;
}) {
  const deseo = fraseDelDeseo(item.desiredVisibility);

  return (
    <tr
      className={seleccionada ? styles.filaActiva : undefined}
      aria-current={seleccionada ? 'true' : undefined}
    >
      <td data-label="Título">
        <button type="button" className={lista.titleLink} onClick={alAbrir}>
          {item.title || '(sin título)'}
        </button>
      </td>
      <td data-label="Sector">{nombreDelSector(item.sectorCode) ?? '—'}</td>
      <td data-label="Comuna">{item.communeName ?? item.communeCut ?? '—'}</td>
      <td data-label="Ingreso" className={lista.date}>
        <time dateTime={item.createdAt}>{fechaDeCalendario(item.createdAt)}</time>
      </td>
      <td data-label="Deseo">
        {deseo ? (
          <span className={styles.notaDeseo}>
            {deseo} — no es la visibilidad vigente
          </span>
        ) : (
          '—'
        )}
      </td>
      <td data-label="Acción">
        <Button type="button" variant="tertiary" size="compact" onClick={alAbrir}>
          Revisar
        </Button>
      </td>
    </tr>
  );
}
