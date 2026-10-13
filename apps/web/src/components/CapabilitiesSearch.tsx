/**
 * Búsqueda de capacidades — M02 RF-003.
 *
 * Es la única pantalla del sistema que mezcla filas propias y de otras
 * organizaciones a propósito, y eso obliga a dos cosas que no son estéticas:
 *
 *  - La organización se nombra SIEMPRE, también la propia. En una lista
 *    mezclada, la ausencia de un dato no es una señal: si sólo se etiquetaran
 *    las ajenas, una fila sin etiqueta se leería como «se me olvidó ponerla».
 *  - Cuando `personName` llega en `null` en una fila ajena, NO se pinta un
 *    hueco. No es un dato que falte: es el recorte de RF-006 —el nombre de una
 *    persona es CL-2— y un «—» invitaría a alguien a «arreglarlo».
 *
 * Y las acciones (RF-005, RF-007) SÓLO aparecen en las filas propias. No es
 * cosmética: el API responde 404 sobre una capacidad ajena —se ve y no se
 * toca—, así que un botón puesto en todas las filas sería un botón que sobre la
 * mitad de ellas siempre falla, sin decir por qué.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { Button, Checkbox, EmptyState, Input, Select } from '@vt/ui';
import { Wrench } from 'lucide-react';
import {
  searchCapabilities,
  listTaxonomy,
  setValidationStatus,
  setVisibility,
  type Capability,
  type TaxonomyNode,
} from '@/services/capabilities';
import {
  CAPABILITY_SHARED_SCOPE,
  CAPABILITY_VALIDATION_STATUSES,
  CAPABILITY_SUBJECT_TYPES,
  capabilityValidationLabel,
  capabilitySubjectLabel,
  capabilityVisibilityLabel,
} from '@/services/labels';
import { InsigniaDeValidacion } from './InsigniaDeValidacion';
import { ListFilters, CAMPO_EN_BANDA } from './ListFilters';
import { Cargando } from './Cargando';
import { FalloDeCarga } from './FalloDeCarga';
import styles from './NeedsList.module.css';

/** Cómo se nombra el sujeto de una capacidad, con el recorte de RF-006 dentro. */
function sujeto(c: Capability): string {
  if (c.subjectType === 'persona') {
    // Fuera de la organización propia el nombre no viaja. Se dice de quién es
    // la capacidad por su institución, que es lo que la búsqueda necesita.
    return c.personName
      ? `Persona · ${c.personName}`
      : `Persona de ${c.organizationName ?? 'otra institución'}`;
  }
  if (c.subjectType === 'unidad') {
    return `Unidad · ${c.subjectUnit ?? 'sin nombre'}`;
  }
  return capabilitySubjectLabel(c.subjectType);
}

export interface CapabilitiesSearchProps {
  canManage?: boolean;
}

export function CapabilitiesSearch({
  canManage = false,
}: CapabilitiesSearchProps = {}) {

  const [rows, setRows] = useState<Capability[]>([]);
  /** Cuantas hay en total. `null` es «no lo se», y no es cero. */
  const [totalCapacidades, setTotalCapacidades] = useState<number | null>(null);
  // `null` = no se pudieron leer las categorías (#310): el filtro no está
  // disponible y se dice, en vez de desaparecer como si no hubiera categorías.
  const [taxonomia, setTaxonomia] = useState<TaxonomyNode[] | null>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Sube con «Reintentar»: vuelve a lanzar la misma búsqueda. */
  const [intento, setIntento] = useState(0);

  const [q, setQ] = useState('');
  const [taxonomyId, setTaxonomyId] = useState('');
  const [validationStatus, setValidationStatusFiltro] = useState('');
  const [subjectType, setSubjectType] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);

  /** Qué fila está esperando respuesta, para no dejar pulsar dos veces. */
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [avisoAccion, setAvisoAccion] = useState<string | null>(null);

  /**
   * Se sustituye la fila con lo que devuelve el API, no con lo que se pidió: la
   * respuesta trae el estado real —el sello de validación entre otras cosas— y
   * pintar lo pedido haría que un cambio a medias se viera completo.
   */
  const aplicar = async (id: string, accion: () => Promise<Capability>, mensaje?: string) => {
    setOcupada(id);
    setErrorAccion(null);
    setAvisoAccion(null);
    try {
      const actualizada = await accion();
      setRows((previas) => previas.map((c) => (c.id === id ? actualizada : c)));
      if (mensaje) {
        setAvisoAccion(mensaje);
      }
    } catch (err) {
      setErrorAccion(
        err instanceof Error ? err.message : 'No se pudo aplicar el cambio. Intenta de nuevo.',
      );
    } finally {
      setOcupada(null);
    }
  };

  const cargarTaxonomia = useCallback(() => {
    // Puede estar vacía —nace así— y puede fallar sin que la búsqueda deje de
    // servir: es un filtro, no el contenido.
    void listTaxonomy()
      .then(setTaxonomia)
      .catch(() => setTaxonomia(null));
  }, []);

  useEffect(() => {
    cargarTaxonomia();
  }, [cargarTaxonomia]);

  useEffect(() => {
    let vigente = true;
    (async () => {
      try {
        setLoading(true);
        const filas = await searchCapabilities({
          q,
          taxonomyId,
          validationStatus,
          subjectType,
          onlyMine,
        });
        // Una respuesta que llega tarde no pisa a una más nueva: entre dos
        // teclas se disparan dos consultas y no siempre vuelven en orden.
        if (!vigente) return;
        setRows(filas.capacidades);
        setTotalCapacidades(filas.total);
        setError(null);
      } catch (err) {
        if (!vigente) return;
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudieron buscar capacidades. Revisa tu conexión e intenta de nuevo.',
        );
        setRows([]);
      } finally {
        if (vigente) setLoading(false);
      }
    })();
    return () => {
      vigente = false;
    };
  }, [q, taxonomyId, validationStatus, subjectType, onlyMine, intento]);

  const filtrando =
    q !== '' || taxonomyId !== '' || validationStatus !== '' || subjectType !== '' || onlyMine;

  let cuerpo: React.ReactNode;

  if (loading) {
    cuerpo = <Cargando>Buscando capacidades…</Cargando>;
  } else if (error) {
    cuerpo = (
      <FalloDeCarga
        que="No se pudieron buscar las capacidades."
        detalle={error}
        onReintentar={() => setIntento((n) => n + 1)}
      />
    );
  } else if (rows.length === 0) {
    /*
     * El `EmptyState` del sistema, y SIN botón: «Registrar una capacidad» ya
     * está en la cabecera de la pantalla. Repetirlo aquí deja dos acciones
     * primarias para lo mismo, que es el defecto que el dueño señaló en
     * Proyectos.
     */
    cuerpo = filtrando ? (
      <EmptyState
        headingLevel={2}
        icon={<Wrench aria-hidden="true" focusable="false" />}
        title="Ninguna capacidad coincide con esa búsqueda"
        description={`Aquí se ven las de tu organización y las que otras han compartido con ${CAPABILITY_SHARED_SCOPE}. Prueba a quitar algún filtro.`}
      />
    ) : (
      <EmptyState
        headingLevel={2}
        icon={<Wrench aria-hidden="true" focusable="false" />}
        title="Todavía no hay capacidades registradas"
        description={
          canManage
            ? `Registra lo que tu institución sabe hacer con «Registrar una capacidad», arriba. Nace visible sólo para tu institución; compartirla con ${CAPABILITY_SHARED_SCOPE} es un paso aparte.`
            : `Las instituciones todavía no han registrado ni compartido capacidades con ${CAPABILITY_SHARED_SCOPE}.`
        }
      />
    );
  } else {
    cuerpo = (
      <>
      <ListaCortada mostradas={rows.length} total={totalCapacidades} tope={TOPE_DEL_LISTADO} />
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Capacidad</th>
            <th scope="col">De quién</th>
            <th scope="col">Institución</th>
            <th scope="col">Validación</th>
            {canManage && <th scope="col">Acciones</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const bloqueoValidar = c.validationStatus !== 'validada' && c.puedeValidar === false;
            /*
             * «Editar» sólo se ofrece si el API que responde sabe editar. El API que
             * trae `PATCH /capabilities/:id` es el mismo que manda `puedeValidar`
             * en cada fila; uno anterior no manda el campo y el guardado fallaría
             * siempre. Lo que se puede hacer llega del servidor (concilio del
             * 09-10-2026, P5): la web puede desplegarse antes que el API sin
             * ofrecer una acción rota.
             */
            const apiSabeEditar = typeof c.puedeValidar === 'boolean';
            return (
              <tr key={c.id} data-testid={`cap-${c.id}`}>
                <td data-label="Capacidad">
                  <span className={styles.titleLink}>{c.title}</span>
                  {c.taxonomyLabel && (
                    <span className={styles.visibility}> · {c.taxonomyLabel}</span>
                  )}
                </td>
                <td data-label="De quién">{sujeto(c)}</td>
                <td data-label="Institución">
                  {c.organizationName}
                  {/* Se marca la ajena, y la propia lleva su nombre igual: en una
                      lista mezclada la ausencia de etiqueta no comunica nada. */}
                  {!c.ownedByMe && (
                    <span className={styles.visibility}> · De otra institución</span>
                  )}
                </td>
                <td data-label="Validación">
                  <InsigniaDeValidacion estado={c.validationStatus} />
                  {c.ownedByMe && (
                    <span className={styles.visibility}>
                      {' '}
                      · {capabilityVisibilityLabel(c.visibility)}
                    </span>
                  )}
                </td>
                {canManage && (
                  <td data-label="Acciones">
                    {/* Nada sobre lo ajeno, ni siquiera deshabilitado: no es que
                        falte permiso hoy, es que esa fila no es de esta casa. */}
                    {c.ownedByMe && (
                      <>
                        {apiSabeEditar && (
                          <>
                            <Link
                              href={`/capabilities/${c.id}/editar`}
                              className={styles.titleLink}
                            >
                              Editar
                            </Link>{' '}
                          </>
                        )}
                        <Button
                          variant="secondary"
                          size="compact"
                          disabled={ocupada === c.id || bloqueoValidar}
                          onClick={() =>
                            aplicar(
                              c.id,
                              () =>
                                setValidationStatus(
                                  c.id,
                                  c.validationStatus === 'validada' ? 'declarada' : 'validada',
                                ),
                              c.validationStatus === 'validada'
                                ? 'Validación quitada.'
                                : 'Capacidad validada.',
                            )
                          }
                        >
                          {c.validationStatus === 'validada' ? 'Quitar validación' : 'Validar'}
                        </Button>{' '}
                        {bloqueoValidar && c.motivoNoPuedeValidar && (
                          <span className={styles.visibility}>
                            {c.motivoNoPuedeValidar}{' '}
                          </span>
                        )}
                        <Button
                          variant="tertiary"
                          size="compact"
                          disabled={ocupada === c.id}
                          onClick={() =>
                            aplicar(
                              c.id,
                              () =>
                                setVisibility(
                                  c.id,
                                  c.visibility === 'ecosistema' ? 'institucional' : 'ecosistema',
                                ),
                              c.visibility === 'ecosistema'
                                ? 'Capacidad reservada a tu institución.'
                                : `Capacidad compartida con ${CAPABILITY_SHARED_SCOPE}.`,
                            )
                          }
                        >
                          {c.visibility === 'ecosistema'
                            ? 'Reservar a mi institución'
                            : `Compartir con ${CAPABILITY_SHARED_SCOPE}`}
                        </Button>
                      </>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      </>
    );
  }

  return (
    <div className={styles.list}>
      <ListFilters etiqueta="Filtros de capacidades">
        <Input
          id="cap-q"
          label="Buscar"
          type="search"
          size="compact"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          id="cap-sujeto"
          label="De quién"
          size="compact"
          value={subjectType}
          onChange={(e) => setSubjectType(e.target.value)}
          options={[
            { value: '', label: 'Cualquiera' },
            ...CAPABILITY_SUBJECT_TYPES.map((t) => ({
              value: t,
              label: capabilitySubjectLabel(t),
            })),
          ]}
        />
        <Select
          id="cap-validacion"
          label="Validación"
          size="compact"
          value={validationStatus}
          onChange={(e) => setValidationStatusFiltro(e.target.value)}
          options={[
            { value: '', label: 'Cualquiera' },
            ...CAPABILITY_VALIDATION_STATUSES.map((s) => ({
              value: s,
              label: capabilityValidationLabel(s),
            })),
          ]}
        />
        {taxonomia !== null && taxonomia.length > 0 && (
          <Select
            id="cap-taxonomia"
            label="Categoría"
            size="compact"
            value={taxonomyId}
            onChange={(e) => setTaxonomyId(e.target.value)}
            options={[
              { value: '', label: 'Cualquiera' },
              ...taxonomia.map((t) => ({ value: t.id, label: t.label })),
            ]}
          />
        )}
        {/* El checkbox no lleva etiqueta encima, así que su borde inferior no
            cae donde el de los campos: se sienta en la banda del control para
            quedar en la misma línea que los desplegables. */}
        <div className={CAMPO_EN_BANDA}>
          <Checkbox
            id="cap-solo-mias"
            label="Sólo las de mi organización"
            checked={onlyMine}
            onChange={(e) => setOnlyMine(e.target.checked)}
          />
        </div>
      </ListFilters>
      {taxonomia === null && (
        <FalloDeCarga
          tono="nota"
          que="No se pudieron cargar las categorías, así que el filtro por categoría no está disponible ahora."
          onReintentar={cargarTaxonomia}
        />
      )}
      {errorAccion && (
        <div className={styles.error} role="alert">
          {errorAccion}
        </div>
      )}
      {avisoAccion && (
        <p className={styles.aviso} role="status">
          {avisoAccion}
        </p>
      )}
      {cuerpo}
    </div>
  );
}
