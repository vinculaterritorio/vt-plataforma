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
import { Button, Input, Select } from '@vt/ui';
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
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-CL') : '';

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
  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState('practica');
  const [publicando, setPublicando] = useState<string | null>(null);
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

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await recargar();
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudieron cargar las prácticas.');
        setOportunidades([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [recargar]);

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await recargar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  if (loading) return <div className={styles.loading}>Cargando oportunidades…</div>;

  return (
    <div>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      {oportunidades.length === 0 ? (
        <div className={styles.empty}>
          <p>No hay oportunidades de práctica ni tesis</p>
          <p className={styles.emptyHint}>
            Se publican con un plazo para postular. Aquí se ven las tuyas y las que
            otras instituciones han publicado.
          </p>
        </div>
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
                        ? ` · cerró el ${fecha(o.applicationsCloseOn)}`
                        : ` · postulaciones hasta el ${fecha(o.applicationsCloseOn)}`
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
                      {p.applicantName}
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
                              const motivo = window.prompt(
                                'Por qué se descarta. Sin motivo, quien postuló no sabe qué mejorar.',
                              );
                              if (motivo) void accion(() => discardApplication(p.id, motivo));
                            }}
                          >
                            Descartar
                          </Button>
                        </>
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

      <div className={propio.buscador}>
        <Input
          id="op-titulo"
          label="Nueva oportunidad"
          size="compact"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <Select
          id="op-tipo"
          label="Tipo"
          size="compact"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          options={['practica', 'tesis', 'memoria', 'pasantia'].map((k) => ({
            value: k,
            label: internshipKindLabel(k),
          }))}
        />
        <Button
          variant="secondary"
          disabled={!titulo}
          onClick={() =>
            accion(async () => {
              await createOpportunity({ kind: tipo, title: titulo });
              setTitulo('');
            })
          }
        >
          Crear
        </Button>
      </div>
    </div>
  );
}
