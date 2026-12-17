/**
 * Oferta formativa y participación — M08.
 *
 * La regla que importa es RF-008: **no hay «finalizar» a secas**. El resultado
 * se elige en la misma fila y el botón no se activa hasta que hay uno. El API
 * tampoco lo admite, así que ofrecerlo sería enseñar un camino que no existe.
 *
 * Publicar es sólo de quien creó la oferta: hasta que se publica, nadie fuera de
 * la institución la ve, y eso es correcto —una oferta en borrador todavía puede
 * no tener cupos ni fechas—.
 *
 * Dos cosas que el API tenía y esta pantalla no usaba:
 *
 *  - RF-004 «buscar oferta formativa existente». El API busca en español con
 *    `to_tsvector` desde 0021 y aquí no había caja de búsqueda ni se mandaba `q`
 *    nunca: con dos ofertas da igual, con doscientas el requisito no está.
 *  - RF-005 «relacionar oferta con brecha». Estaba en la base y en el API, y
 *    aquí no existía ni la función de servicio. Una oferta que no dice qué
 *    brecha atiende deja las dos listas sin manera de contrastarse, que es lo
 *    único que hace útil tenerlas juntas.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { MIN_NOMBRE_INSCRIPCION, MIN_TITULO_OFERTA } from '@vt/contracts';
import { NotaDelMinimo, avisoDelMinimo, esCorto } from './NotaDelMinimo';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { Button, EmptyState, Input, Select } from '@vt/ui';
import { BookOpenCheck } from 'lucide-react';
import {
  listOffers,
  createOffer,
  publishOffer,
  listEnrollments,
  enroll,
  completeEnrollment,
  listGaps,
  linkOfferToGap,
  type TrainingOffer,
  type TrainingEnrollment,
  type TrainingGap,
} from '@/services/training';
import {
  trainingModalityLabel,
  enrollmentStatusLabel,
  trainingResultLabel,
} from '@/services/labels';
import { Badge } from './Badge';
import { ListFilters } from './ListFilters';
import { BloqueAlta } from './BloqueAlta';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';

const RESULTADOS = ['aprobada', 'reprobada', 'sin_evaluacion'];

export function TrainingOffers({ organizationId }: { organizationId: string }) {
  const [ofertas, setOfertas] = useState<TrainingOffer[]>([]);
  /** Cuántas hay en total. `null` = la cabecera no llegó, que no es cero. */
  const [totalOfertas, setTotalOfertas] = useState<number | null>(null);
  /**
   * Las inscripciones de cada oferta. `null` = no se pudieron leer, que no es
   * «nadie inscrito» (#310): con `[]` la oferta se veía sin participantes y
   * alguien volvía a inscribir a quien ya estaba.
   */
  const [participaciones, setParticipaciones] = useState<
    Record<string, TrainingEnrollment[] | null>
  >({});
  /** La carga de la lista falló: ni lista ni vacío. */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [resultados, setResultados] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [modalidad, setModalidad] = useState('presencial');
  const [inscribiendo, setInscribiendo] = useState<string | null>(null);
  const [persona, setPersona] = useState('');
  /** `null` = no se pudieron leer: «relacionar» no se ofrece y se dice por qué. */
  const [brechas, setBrechas] = useState<TrainingGap[] | null>([]);
  const [brechaElegida, setBrechaElegida] = useState<Record<string, string>>({});
  /** Lo que se escribe, y lo que se ha pedido de verdad: no son lo mismo. */
  const [busqueda, setBusqueda] = useState('');
  const [consulta, setConsulta] = useState('');
  const [altaAbierta, setAltaAbierta] = useState(false);

  const recargar = useCallback(async () => {
    // RF-004: `q` vacío es «tráelas todas», no «busca la cadena vacía».
    const { ofertas: lista, total } = await listOffers(consulta === '' ? undefined : consulta);
    setOfertas(lista);
    setTotalOfertas(total);
    const pares = await Promise.all(
      // Que no se puedan leer las de una no debe esconder el resto: la lista de
      // participantes es privada de quien inscribió.
      lista.map(async (o) => [o.id, await listEnrollments(o.id).catch(() => null)] as const),
    );
    setParticipaciones(Object.fromEntries(pares));
    // Para RF-005. Si no se pueden leer, la pantalla sigue sirviendo para lo
    // demás y no ofrece relacionar; pero lo DICE, en vez de callar como si la
    // institución no tuviera brechas.
    setBrechas(
      await listGaps()
        .then((r) => r.brechas)
        .catch(() => null),
    );
  }, [consulta]);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await recargar();
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
      setTotalOfertas(null);
    } finally {
      setLoading(false);
    }
  }, [recargar]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await recargar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  if (loading) return <Cargando>Cargando oferta formativa…</Cargando>;

  // El mismo mínimo que el API, leído del contrato compartido (#274).
  const tituloCorto = titulo.trim().length < MIN_TITULO_OFERTA;

  return (
    <div>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      {/* RF-004. Se busca al pulsar y no a cada tecla: cada búsqueda es una
          consulta de texto completo sobre la tabla entera. */}
      <ListFilters
        etiqueta="Filtros de la oferta formativa"
        onSubmit={(e) => {
          e.preventDefault();
          setConsulta(busqueda.trim());
        }}
        acciones={
          <Button type="submit" variant="secondary">
            Buscar
          </Button>
        }
      >
        <Input
          id="offer-buscar"
          label="Buscar en la oferta"
          type="search"
          size="compact"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
      </ListFilters>

      {fallo ? (
        <FalloDeCarga
          que="No se pudo cargar la oferta formativa."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      ) : ofertas.length === 0 ? (
        <EmptyState
          headingLevel={3}
          icon={<BookOpenCheck aria-hidden="true" focusable="false" />}
          title={
            consulta
              ? 'Ninguna oferta coincide con esa búsqueda'
              : 'No hay oferta formativa'
          }
          description={
            consulta
              ? `Nada en la oferta menciona «${consulta}». Vacía el campo para ver todo lo que hay.`
              : 'Una oferta nace en borrador y sólo la ven las demás instituciones cuando se publica. Usa «+ Nueva oferta» para registrarla.'
          }
        />
      ) : (
        <>
        {/*
          * El aviso de corte, que aqui faltaba y en las otras cinco listas ya
          * estaba. Sin el, doscientas de doscientas y doscientas de trescientas
          * se ven igual, y quien busca una oferta para su brecha concluye que no
          * existe.
          */}
        <ListaCortada mostradas={ofertas.length} total={totalOfertas} tope={TOPE_DEL_LISTADO} />
        {brechas === null && ofertas.some((o) => o.organizationId === organizationId) && (
          <FalloDeCarga
            tono="nota"
            que="No se pudieron cargar las brechas formativas, así que ahora no se puede relacionar una oferta con una brecha."
            onReintentar={() => void cargar()}
          />
        )}
        <ul className={propio.lista}>
          {ofertas.map((o) => {
            const mia = o.organizationId === organizationId;
            const inscripciones = participaciones[o.id];
            const suyas = inscripciones ?? [];
            return (
              <li key={o.id} className={propio.fila} data-testid={`offer-${o.id}`}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>
                    {o.title} · {trainingModalityLabel(o.modality)}
                  </span>
                  <span className={propio.meta}>
                    {o.organizationName}
                    {o.hours ? ` · ${o.hours} horas` : ''}
                  </span>

                  {inscripciones === null && (
                    <FalloDeCarga
                      tono="nota"
                      que="No se pudieron leer las inscripciones de esta oferta."
                      onReintentar={() => void cargar()}
                    />
                  )}

                  {suyas.map((p) => (
                    <span key={p.id} className={propio.fundamento}>
                      {p.personLabel}{' '}
                      <Badge status={p.status === 'finalizada' ? 'converted' : 'draft'}>
                        {p.result
                          ? trainingResultLabel(p.result)
                          : enrollmentStatusLabel(p.status)}
                      </Badge>
                      {/* RF-008: el resultado va con la misma acción. */}
                      {p.status !== 'finalizada' && (
                        <>
                          <Select
                            id={`resultado-${p.id}`}
                            required
                            label="Cómo terminó"
                            size="compact"
                            value={resultados[p.id] ?? ''}
                            onChange={(e) =>
                              setResultados((r) => ({ ...r, [p.id]: e.target.value }))
                            }
                            options={[
                              { value: '', label: 'Elige' },
                              ...RESULTADOS.map((v) => ({
                                value: v,
                                label: trainingResultLabel(v),
                              })),
                            ]}
                          />
                          <Button
                            variant="tertiary"
                            disabled={!resultados[p.id]}
                            onClick={() =>
                              accion(() => completeEnrollment(p.id, resultados[p.id]!))
                            }
                          >
                            Finalizar
                          </Button>
                        </>
                      )}
                    </span>
                  ))}
                </span>

                <span className={propio.acciones}>
                  <Badge status={o.status === 'vigente' ? 'converted' : 'draft'}>
                    {o.status === 'vigente' ? 'Vigente' : 'Borrador'}
                  </Badge>
                  {mia && o.status === 'borrador' && (
                    <Button variant="secondary" onClick={() => accion(() => publishOffer(o.id))}>
                      Publicar
                    </Button>
                  )}
                  {o.status === 'vigente' && (
                    <Button variant="tertiary" onClick={() => setInscribiendo(o.id)}>
                      Inscribir
                    </Button>
                  )}
                </span>

                {/* RF-005. Sólo en las propias: el API responde no-encontrado
                    para la oferta de otra, así que ofrecerlo sería enseñar un
                    camino que no existe. Y sólo si hay brechas: un desplegable
                    vacío con un botón al lado no lleva a ninguna parte. */}
                {mia && brechas !== null && brechas.length > 0 && (
                  <span className={propio.formulario}>
                    <Select
                      id={`brecha-${o.id}`}
                      required
                      label="Brecha que atiende"
                      size="compact"
                      value={brechaElegida[o.id] ?? ''}
                      onChange={(e) =>
                        setBrechaElegida((b) => ({ ...b, [o.id]: e.target.value }))
                      }
                      options={[
                        { value: '', label: 'Elige' },
                        ...brechas.map((g) => ({ value: g.id, label: g.title })),
                      ]}
                    />
                    <Button
                      variant="tertiary"
                      disabled={!brechaElegida[o.id]}
                      onClick={() =>
                        accion(async () => {
                          await linkOfferToGap(o.id, brechaElegida[o.id]!);
                          setBrechaElegida((b) => ({ ...b, [o.id]: '' }));
                        })
                      }
                    >
                      Relacionar
                    </Button>
                  </span>
                )}

                {/* #280: el botón ya se apagaba por debajo del mínimo, pero
                    no decía por qué ni avisaba si el envío llegaba igual. */}
                {inscribiendo === o.id && (
                  <form
                    className={propio.formulario}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (esCorto(persona, MIN_NOMBRE_INSCRIPCION)) {
                        setError(avisoDelMinimo('El nombre de la inscripción', MIN_NOMBRE_INSCRIPCION));
                        return;
                      }
                      void accion(async () => {
                        await enroll(o.id, persona);
                        setInscribiendo(null);
                        setPersona('');
                      });
                    }}
                  >
                    <Input
                      id={`persona-${o.id}`}
                      required
                      label="A nombre de quién"
                      size="compact"
                      value={persona}
                      onChange={(e) => setPersona(e.target.value)}
                      aria-describedby={
                        esCorto(persona, MIN_NOMBRE_INSCRIPCION) ? `persona-${o.id}-motivo` : undefined
                      }
                    />
                    {esCorto(persona, MIN_NOMBRE_INSCRIPCION) && (
                      <NotaDelMinimo
                        id={`persona-${o.id}-motivo`}
                        minimo={MIN_NOMBRE_INSCRIPCION}
                        para="inscribir a esa persona"
                      />
                    )}
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={esCorto(persona, MIN_NOMBRE_INSCRIPCION)}
                      aria-describedby={
                        esCorto(persona, MIN_NOMBRE_INSCRIPCION) ? `persona-${o.id}-motivo` : undefined
                      }
                    >
                      Inscribir en esta oferta
                    </Button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
        </>
      )}

      <div className={styles.toolbar}>
        <Button
          type="button"
          variant="primary"
          size="compact"
          aria-expanded={altaAbierta}
          onClick={() => setAltaAbierta((v) => !v)}
        >
          {altaAbierta ? 'Ocultar formulario' : '+ Nueva oferta'}
        </Button>
      </div>
      {altaAbierta && (
      <BloqueAlta
        obligatorios
        titulo="Nueva oferta formativa"
        descripcion="Nace en borrador: sólo la ve tu institución. Publicarla es el paso que la pone a la vista del resto del ecosistema."
        onSubmit={(e) => {
          e.preventDefault();
          if (tituloCorto) {
            setError(
              `El nombre de la oferta necesita al menos ${MIN_TITULO_OFERTA} caracteres. Escríbelo más largo y vuelve a guardar.`,
            );
            return;
          }
          void accion(async () => {
            await createOffer({ title: titulo.trim(), modality: modalidad });
            setTitulo('');
            setAltaAbierta(false);
          });
        }}
        nota={
          tituloCorto && (
            <p id="offer-crear-motivo">
              Escribe un nombre de al menos {MIN_TITULO_OFERTA} caracteres para poder
              guardar la oferta.
            </p>
          )
        }
        acciones={
          <Button
            type="submit"
            variant="primary"
            disabled={tituloCorto}
            aria-describedby={tituloCorto ? 'offer-crear-motivo' : undefined}
          >
            Guardar oferta
          </Button>
        }
      >
        <Input
          id="offer-titulo"
          required
          label="Nombre de la oferta"
          // La nota del mínimo se ata también al CAMPO (#276).
          aria-describedby={tituloCorto ? 'offer-crear-motivo' : undefined}
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <Select
          id="offer-modalidad"
          label="Modalidad"
          value={modalidad}
          onChange={(e) => setModalidad(e.target.value)}
          options={['presencial', 'online', 'mixta'].map((k) => ({
            value: k,
            label: trainingModalityLabel(k),
          }))}
        />
      </BloqueAlta>
      )}
    </div>
  );
}
