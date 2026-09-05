/**
 * Financiamiento de un proyecto — M13 dentro de la ficha de M05 (RF-011).
 *
 * Los dos P0 del módulo se cumplen aquí también, y no por repetición: una
 * interfaz puede respetar el servidor y romper la DISTINCIÓN. Si una estimación
 * y un resultado oficial se pintan iguales, quien mira no sabe cuál de los dos
 * puede citar en una reunión.
 *
 * Van en dos bloques separados, con etiquetas distintas, y sólo el oficial lleva
 * enlace a su fuente. Ésa es la diferencia visible entre las dos cosas: una se
 * puede comprobar.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  listPrescreens,
  listCriteria,
  listApplications,
  type FundingPrescreen,
  type PrescreenCriterion,
  type FundingApplication,
} from '@/services/funding';
import {
  prescreenOutcomeLabel,
  prescreenOriginLabel,
  criterionStatusLabel,
  officialResultLabel,
  applicationStatusLabel,
} from '@/services/labels';
import { Badge } from './Badge';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-CL') : '';

export function ProjectFunding({ projectId }: { projectId: string }) {
  const [preevaluaciones, setPreevaluaciones] = useState<FundingPrescreen[]>([]);
  const [criterios, setCriterios] = useState<Record<string, PrescreenCriterion[]>>({});
  const [postulaciones, setPostulaciones] = useState<FundingApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    const [pre, apps] = await Promise.all([
      listPrescreens('project', projectId),
      listApplications(projectId),
    ]);
    setPreevaluaciones(pre);
    setPostulaciones(apps);

    const pares = await Promise.all(
      pre.map(async (p) => [p.id, await listCriteria(p.id).catch(() => [])] as const),
    );
    setCriterios(Object.fromEntries(pares));
  }, [projectId]);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await recargar();
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo cargar el financiamiento.');
      } finally {
        setLoading(false);
      }
    })();
  }, [recargar]);

  if (loading) return <div className={styles.loading}>Cargando financiamiento…</div>;

  if (error) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (preevaluaciones.length === 0 && postulaciones.length === 0) {
    return (
      <div className={styles.empty}>
        <p>Todavía no hay financiamiento asociado a este proyecto</p>
        <p className={styles.emptyHint}>
          Una pre-evaluación estima si encaja con una convocatoria; no decide nada.
          La postulación se presenta fuera de aquí y su resultado se registra con
          la dirección donde se publicó.
        </p>
      </div>
    );
  }

  return (
    <div>
      {preevaluaciones.length > 0 && (
        <>
          <p className={propio.aviso}>
            {/* Dicho una vez arriba y otra en cada fila: quien llega por un
                enlace directo a media pantalla también tiene que leerlo. */}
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
                    {prescreenOriginLabel(p.origin)} · {fecha(p.createdAt)}
                    {(criterios[p.id] ?? []).length > 0 &&
                      ` · ${(criterios[p.id] ?? [])
                        .map((c) => `${c.label}: ${criterionStatusLabel(c.status)}`)
                        .join(' · ')}`}
                  </span>
                </span>
                <span className={propio.acciones}>
                  <Badge status="draft">{prescreenOutcomeLabel(p.outcome)}</Badge>
                  {/* La etiqueta va en la fila, no sólo en la cabecera. */}
                  <span className={propio.meta}>No vinculante</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {postulaciones.length > 0 && (
        <ul className={propio.lista}>
          {postulaciones.map((a) => (
            <li key={a.id} className={propio.fila} data-testid={`app-${a.id}`}>
              <span className={propio.texto}>
                <span className={propio.titulo}>
                  {a.title} · {a.callName}
                </span>
                {/* El estado va en la insignia de la derecha, no aquí: decirlo
                    dos veces en la misma fila hace que se lea ninguna. */}
                <span className={propio.meta}>
                  {a.submittedOn ? `Entregada el ${fecha(a.submittedOn)}` : 'Aún sin entregar'}
                  {a.submissionRef ? ` · folio ${a.submissionRef}` : ''}
                </span>
              </span>
              <span className={propio.acciones}>
                {a.officialResult ? (
                  <>
                    <Badge status={a.officialResult === 'adjudicado' ? 'converted' : 'draft'}>
                      {officialResultLabel(a.officialResult)}
                    </Badge>
                    {/* Sólo el resultado oficial lleva enlace: es lo que se
                        puede comprobar, y es lo que lo distingue de una
                        estimación. */}
                    {a.resultSourceUrl && (
                      <a
                        href={a.resultSourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.titleLink}
                      >
                        Resultado oficial ({fecha(a.resultVerifiedOn)})
                      </a>
                    )}
                  </>
                ) : (
                  <Badge status="draft">{applicationStatusLabel(a.status)}</Badge>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
