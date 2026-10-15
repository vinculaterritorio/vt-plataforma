/**
 * Prácticas y tesis — M07.
 *
 * La regla de esta pantalla es una: **no ofrecer lo que el API va a rechazar**.
 * Descubrir una regla a base de errores es una forma mala de aprenderla, y en
 * M07 las reglas son sobre quién decide sobre quién.
 *
 *  - Publicar y seleccionar sólo se ofrecen a quien publicó la oportunidad. La
 *    institución que acompaña a la postulante la VE —eso es RF-009— y no elige
 *    por la empresa; ofrecerle el botón enseñaría lo contrario.
 *  - Una oportunidad con el plazo vencido se muestra cerrada y no ofrece
 *    postular. Aceptar tarde crea una expectativa que nadie va a cumplir, y
 *    ofrecerlo para luego rechazarlo es la peor de las dos opciones.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { Button, EmptyState, Input, Select } from '@vt/ui';
import { Briefcase } from 'lucide-react';
import {
  listOpportunities,
  createOpportunity,
  publishOpportunity,
  listApplications,
  selectApplication,
  discardApplication,
  type Opportunity,
  type Application,
} from '@/services/internships';
import {
  internshipKindLabel,
  internshipStatusLabel,
  applicationStatusM07Label,
} from '@/services/labels';
import { Badge } from './Badge';
import { BloqueAlta } from './BloqueAlta';
import { MIN_MOTIVO_DESCARTE_POSTULACION } from '@vt/contracts';
import { NotaDelMinimo, avisoDelMinimo, esCorto } from './NotaDelMinimo';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';
// El plazo es un DÍA (`AAAA-MM-DD`) desde #285: `new Date` lo correría a la
// víspera en Chile.
import { fechaDeCalendario } from '@/lib/fechaDeCalendario';
import { useAlertaALaVista } from '@/lib/useAlertaALaVista';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';

/** El plazo se compara por día: una práctica que cierra «el 15» admite el 15. */
const plazoCerrado = (o: Opportunity): boolean =>
  o.applicationsCloseOn !== null &&
  o.applicationsCloseOn.slice(0, 10) < new Date().toISOString().slice(0, 10);

export function InternshipsList({ organizationId }: { organizationId: string }) {
  const [oportunidades, setOportunidades] = useState<Opportunity[]>([]);
  /** Cuantos hay en total. `null` es «no lo se», y no es cero. */
  const [totalOportunidades, setTotalOportunidades] = useState<number | null>(null);
  /**
   * Postulaciones por oportunidad. El valor `null` significa «no se pudieron
   * leer», y NO es lo mismo que un array vacío, que significa «nadie postuló».
   * Confundirlos puede hacer que alguien cierre una oportunidad creyendo que
   * no interesó a nadie.
   */
  const [postulaciones, setPostulaciones] = useState<Record<string, Application[] | null>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useAlertaALaVista(error);
  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState('practica');
  const [publicando, setPublicando] = useState<string | null>(null);
  /*
   * El motivo por el que se descarta una postulación se pedía con
   * `window.prompt`: un cuadro del sistema operativo, sin tokens ni foco
   * gobernado, que además aceptaba una cadena vacía —«Descartar» sin motivo es
   * justo lo que la frase del cuadro decía que no debía pasar—. Se pide ahora
   * en la propia fila, como el plazo de publicación.
   */
  const [descartando, setDescartando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [plazo, setPlazo] = useState('');

  const recargar = useCallback(async () => {
    const { oportunidades: lista, total } = await listOpportunities();
    setTotalOportunidades(total);
    setOportunidades(lista);
    const pares = await Promise.all(
      // Que no se puedan leer las postulaciones de una no debe esconder el resto,
      // y eso sigue siendo cierto. Lo que cambia es que el fallo se RECUERDA:
      // antes se guardaba un array vacío y la oportunidad se veía igual que una
      // a la que no postuló nadie.
      lista.map(async (o) => [o.id, await listApplications(o.id).catch(() => null)] as const),
    );
    setPostulaciones(Object.fromEntries(pares));
  }, []);

  /**
   * La carga falló. Es una RAMA, no un aviso encima de la lista (#310): antes
   * se pintaban a la vez el error y el texto de vacío, y el segundo afirmaba
   * «no hay» sobre algo que no se había podido leer.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await recargar();
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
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

  if (loading) return <Cargando>Cargando oportunidades…</Cargando>;

  return (
    <div>
      {/* #289: enfocable y traída a la vista; el formulario que la provoca
          vive en una fila, muy por debajo. */}
      {error && (
        <div ref={errorRef} tabIndex={-1} className={styles.error} role="alert">
          {error}
        </div>
      )}

      {fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar las oportunidades de práctica y tesis."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      ) : oportunidades.length === 0 ? (
        <EmptyState
          headingLevel={2}
          icon={<Briefcase aria-hidden="true" focusable="false" />}
          title="No hay oportunidades de práctica ni tesis"
          description="Aquí se ven las tuyas y las que otras instituciones han publicado. La primera se crea en el bloque de abajo. La postulación todavía no está disponible en la plataforma."
        />
      ) : (
        <>
        <ListaCortada mostradas={oportunidades.length} total={totalOportunidades} tope={TOPE_DEL_LISTADO} />
        <ul className={propio.lista}>
          {oportunidades.map((o) => {
            // Quien publicó gobierna. Todo lo demás se deriva de esto.
            const esMia = o.organizationId === organizationId;
            const cerrada = plazoCerrado(o);
            // `undefined` mientras carga, `null` si falló, array si se leyó.
            const suyas = postulaciones[o.id];
            const noSePudieron = suyas === null;
            const leidas = suyas ?? [];

            return (
              <li key={o.id} className={propio.fila} data-testid={`op-${o.id}`}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>
                    {o.title} · {internshipKindLabel(o.kind)}
                  </span>
                  <span className={propio.meta}>
                    {o.organizationName}
                    {/* La linea lleva la FECHA; el estado vive en la insignia.
                        Decirlo dos veces en la misma fila hace que se lea
                        ninguna —el mismo error que ya cometi en M13—. */}
                    {o.applicationsCloseOn
                      ? cerrada
                        ? ` · cerró el ${fechaDeCalendario(o.applicationsCloseOn)}`
                        : ` · postulaciones hasta el ${fechaDeCalendario(o.applicationsCloseOn)}`
                      : ' · sin plazo definido'}
                    {o.vacancies > 1 ? ` · ${o.vacancies} vacantes` : ''}
                  </span>

                  {noSePudieron && (
                    <span className={propio.fundamento} role="status" data-testid={`post-fallo-${o.id}`}>
                      No se pudieron leer las postulaciones de esta oportunidad.
                    </span>
                  )}

                  {leidas.map((p) => (
                    <span key={p.id} className={propio.fundamento}>
                      {/* #314 g2 (I-30): quien publica no recibe el nombre (ni la
                          motivación) hasta seleccionar; el API manda null y
                          aquí se dice en texto por qué falta, no se deja un
                          hueco que empiece en «·». */}
                      {p.applicantName ?? 'El nombre se muestra al seleccionar'}
                      {p.applicantOrganizationName ? ` · ${p.applicantOrganizationName}` : ''}{' '}
                      <Badge status={p.status === 'seleccionada' ? 'converted' : 'draft'}>
                        {applicationStatusM07Label(p.status)}
                      </Badge>
                      {p.rejectedReason && ` — ${p.rejectedReason}`}
                      {/* Seleccionar y descartar SÓLO para quien publicó. */}
                      {esMia && p.status === 'postulada' && (
                        <>
                          <Button
                            variant="tertiary"
                            onClick={() => accion(() => selectApplication(p.id))}
                          >
                            Seleccionar
                          </Button>
                          <Button
                            variant="tertiary"
                            onClick={() => {
                              setDescartando(p.id);
                              setMotivo('');
                            }}
                          >
                            Descartar
                          </Button>
                        </>
                      )}
                      {/* #280: el mínimo es el del API
                          (`MIN_MOTIVO_DESCARTE_POSTULACION`, 10). Hasta el
                          29-09-2026 se encendía desde el tercer carácter. */}
                      {descartando === p.id && (
                        <form
                          className={propio.formulario}
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION)) {
                              setError(
                                avisoDelMinimo('El motivo del descarte', MIN_MOTIVO_DESCARTE_POSTULACION),
                              );
                              return;
                            }
                            void accion(async () => {
                              await discardApplication(p.id, motivo.trim());
                              setDescartando(null);
                              setMotivo('');
                            });
                          }}
                        >
                          <Input
                            id={`descarte-${p.id}`}
                            required
                            label="Por qué se descarta"
                            size="compact"
                            value={motivo}
                            onChange={(e) => setMotivo(e.target.value)}
                            aria-describedby={
                              esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION)
                                ? `descarte-${p.id}-motivo`
                                : undefined
                            }
                          />
                          {esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION) && (
                            <NotaDelMinimo
                              id={`descarte-${p.id}-motivo`}
                              minimo={MIN_MOTIVO_DESCARTE_POSTULACION}
                              para="descartar la postulación"
                            />
                          )}
                          <Button
                            type="submit"
                            variant="secondary"
                            disabled={esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION)}
                            aria-describedby={
                              esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION)
                                ? `descarte-${p.id}-motivo`
                                : undefined
                            }
                          >
                            Descartar esta postulación
                          </Button>
                          <Button
                            variant="tertiary"
                            onClick={() => {
                              setDescartando(null);
                              setMotivo('');
                            }}
                          >
                            Dejarla como está
                          </Button>
                        </form>
                      )}
                    </span>
                  ))}
                </span>

                <span className={propio.acciones}>
                  <Badge status={o.status === 'publicada' && !cerrada ? 'converted' : 'draft'}>
                    {cerrada ? 'Plazo cerrado' : internshipStatusLabel(o.status)}
                  </Badge>
                  {esMia && o.status === 'borrador' && (
                    <Button variant="secondary" onClick={() => setPublicando(o.id)}>
                      Publicar
                    </Button>
                  )}
                </span>

                {publicando === o.id && (
                  <span className={propio.formulario}>
                    <Input
                      id={`plazo-${o.id}`}
                      required
                      label="Hasta cuándo se puede postular"
                      type="date"
                      size="compact"
                      value={plazo}
                      onChange={(e) => setPlazo(e.target.value)}
                    />
                    <Button
                      variant="secondary"
                      disabled={!plazo}
                      onClick={() =>
                        accion(async () => {
                          await publishOpportunity(o.id, plazo);
                          setPublicando(null);
                          setPlazo('');
                        })
                      }
                    >
                      Publicar con ese plazo
                    </Button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        </>
      )}

      <BloqueAlta
        obligatorios
        titulo="Nueva oportunidad de práctica o tesis"
        descripcion="Nace en borrador y no la ve nadie fuera de tu institución. Publicarla pide una fecha límite para postular, y se hace desde su fila."
        onSubmit={(e) => {
          e.preventDefault();
          void accion(async () => {
            await createOpportunity({ kind: tipo, title: titulo.trim() });
            setTitulo('');
          });
        }}
        nota={
          !titulo.trim() && (
            <p id="op-crear-motivo">
              Escribe cómo se llama la oportunidad para poder guardarla.
            </p>
          )
        }
        acciones={
          <Button
            type="submit"
            variant="primary"
            disabled={!titulo.trim()}
            aria-describedby={!titulo.trim() ? 'op-crear-motivo' : undefined}
          >
            Guardar oportunidad
          </Button>
        }
      >
        <Input
          id="op-titulo"
          required
          label="Nombre de la oportunidad"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <Select
          id="op-tipo"
          label="Tipo"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          options={['practica', 'tesis', 'memoria', 'pasantia'].map((k) => ({
            value: k,
            label: internshipKindLabel(k),
          }))}
        />
      </BloqueAlta>
    </div>
  );
}
