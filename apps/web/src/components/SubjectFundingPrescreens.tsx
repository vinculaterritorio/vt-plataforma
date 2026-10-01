/**
 * VT-M13-RF-005 «Realizar matching con empresas, proyectos o desafíos» — la
 * sección de pre-evaluación de CUALQUIERA de los tres sujetos.
 *
 * ─── Por qué existe ─────────────────────────────────────────────────────────
 *
 * El requisito nombra tres sujetos. La base los admite desde 0018
 * (`funding_prescreen_subject_check` con project, challenge y organization), el
 * servicio los mapea (`TABLA_DE_SUJETO`) y `FundingPrescreenForm` recibe
 * `subjectType` y `subjectId` como props precisamente para esto. Pero el único
 * componente que lo montaba era `ProjectFunding`, con `subjectType="project"`
 * escrito a mano, y ninguna pantalla listaba las estimaciones de un desafío o
 * de una empresa. Dos tercios del requisito existían en el servidor y no
 * llegaban a producto: se ejercían con curl o no se ejercían.
 *
 * Esto es lo que faltaba —la lista y la entrada, para un sujeto cualquiera— y
 * NO una segunda copia de `ProjectFunding`. Lo que ProjectFunding tiene de más
 * (postulaciones, entregas, resultados oficiales, checklist, partes) cuelga de
 * un proyecto y no de un desafío: `funding_application` tiene `project_id` y no
 * `subject_type`. Copiarlo aquí habría inventado un modelo que la base no tiene.
 *
 * ─── Los dos P0 mandan igual que en un proyecto ─────────────────────────────
 *
 * RF-006 y RF-012 no son propiedad de la ficha de proyecto: son del módulo. Una
 * estimación sobre un desafío es igual de no vinculante, y el aviso va en DOS
 * sitios —la cabecera y cada fila— porque quien llega por un enlace directo a
 * media pantalla lee uno solo de los dos. Es la misma decisión que ya tomó
 * ProjectFunding, y se conserva por la misma razón.
 *
 * ─── Dónde NO hay enlace, a propósito ───────────────────────────────────────
 *
 * La fila de una estimación no lleva enlace ni siquiera a la convocatoria. Un
 * enlace se lee como «esto se puede comprobar», y una estimación no lo es. La
 * dirección oficial vive en /funding y en la postulación, que sí son hechos.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  listPrescreens,
  listCriteria,
  listCalls,
  formatDay,
  type FundingPrescreen,
  type PrescreenCriterion,
  type FundingCall,
} from '@/services/funding';
import {
  prescreenOutcomeLabel,
  prescreenOriginLabel,
  criterionStatusLabel,
} from '@/services/labels';
import { Badge } from './Badge';
import { FundingPrescreenForm } from './FundingPrescreenForm';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import propio from './ChallengeMatching.module.css';

export function SubjectFundingPrescreens({
  subjectType,
  subjectId,
}: {
  subjectType: string;
  subjectId: string;
}) {
  const [preevaluaciones, setPreevaluaciones] = useState<FundingPrescreen[]>([]);
  /** Por estimación. `null` = no se pudieron leer, que no es «sin criterios». */
  const [criterios, setCriterios] = useState<Record<string, PrescreenCriterion[] | null>>({});
  /** `null` = el catálogo no se pudo leer (#310), que no es «no hay convocatorias». */
  const [convocatorias, setConvocatorias] = useState<FundingCall[] | null>([]);
  /** La carga falló: ni filas ni «todavía no hay ninguna estimación». */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [loading, setLoading] = useState(true);

  const recargar = useCallback(async () => {
    // El par (tipo, id) sale de las props y NUNCA de una constante local: fijar
    // «project» aquí es exactamente el defecto que esta sección arregla.
    const filas = await listPrescreens(subjectType, subjectId);
    setPreevaluaciones(filas);

    const pares = await Promise.all(
      filas.map(async (p) => [p.id, await listCriteria(p.id).catch(() => null)] as const),
    );
    setCriterios(Object.fromEntries(pares));
  }, [subjectType, subjectId]);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await recargar();
      // El catálogo es común y de lectura. Si esta llamada falla se pierde
      // «registrar», no la lista: tumbar la sección entera escondería
      // estimaciones que ya existen y que sí se pudieron leer. Pero el fallo se
      // RECUERDA, para no decir que el catálogo está vacío.
      setConvocatorias(
        await listCalls(undefined, true)
          .then((r) => r.convocatorias)
          .catch(() => null),
      );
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

  if (loading) return <Cargando>Cargando estimaciones…</Cargando>;

  // Sin poder leer las que ya hay no se ofrece registrar otra encima.
  if (fallo) {
    return (
      <FalloDeCarga
        que="No se pudieron cargar las estimaciones."
        detalle={fallo.detalle}
        onReintentar={() => void cargar()}
      />
    );
  }

  return (
    <div>
      {preevaluaciones.length === 0 ? (
        <p className={propio.aviso}>
          Todavía no hay ninguna estimación registrada. Una pre-evaluación estima
          si esto encaja con una convocatoria; <strong>no decide nada</strong> y no
          sustituye la evaluación de quien financia.
        </p>
      ) : (
        <>
          <p className={propio.aviso}>
            Estimaciones. <strong>No vinculan a nadie</strong> y no sustituyen la
            evaluación de quien financia.
          </p>
          <ul className={propio.lista}>
            {preevaluaciones.map((p) => (
              <li key={p.id} className={propio.fila} data-testid={`pre-${p.id}`}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>{p.callName}</span>
                  <span className={propio.fundamento}>{p.rationale}</span>
                  <span className={propio.meta}>
                    {/* RF-012. De dónde salió: la IA sugiere, no decide. */}
                    {prescreenOriginLabel(p.origin)} · {formatDay(p.createdAt.slice(0, 10))}
                    {criterios[p.id] === null && ' · No se pudieron leer sus criterios'}
                    {(criterios[p.id] ?? []).length > 0 &&
                      ` · ${(criterios[p.id] ?? [])
                        .map((c) => `${c.label}: ${criterionStatusLabel(c.status)}`)
                        .join(' · ')}`}
                  </span>
                </span>
                <span className={propio.acciones}>
                  <Badge status="draft">{prescreenOutcomeLabel(p.outcome)}</Badge>
                  {/* RF-006 en la fila, no sólo en la cabecera. */}
                  <span className={propio.meta}>No vinculante</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {convocatorias === null && (
        <FalloDeCarga
          tono="nota"
          que="No se pudo cargar el catálogo de convocatorias, así que ahora no se puede registrar una estimación."
          onReintentar={() => void cargar()}
        />
      )}

      <FundingPrescreenForm
        subjectType={subjectType}
        subjectId={subjectId}
        calls={convocatorias ?? []}
        catalogoSinLeer={convocatorias === null}
        onRegistered={recargar}
      />
    </div>
  );
}
