/**
 * Oleada A / D13 — bloque «Prácticas y tesis asociadas» en ficha de desafío
 * o proyecto. Lista con filtro de ancla y enlace para crear con el ancla
 * prellenada. No muestra nombre ni motivación de postulantes (privacidad).
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { EmptyState, buttonLinkProps } from '@vt/ui';
import { Briefcase } from 'lucide-react';
import { listOpportunities, type Opportunity } from '@/services/internships';
import { internshipKindLabel, internshipStatusLabel } from '@/services/labels';
import { Badge } from './Badge';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import propio from './ChallengeMatching.module.css';

export function SubjectInternships({
  subjectType,
  subjectId,
  puedeCrear = false,
}: {
  subjectType: 'challenge' | 'project';
  subjectId: string;
  /**
   * Quién puede anclar desde esta ficha. Hoy: dueña del desafío/proyecto
   * (la RLS de `project` no deja ver al colaborador; D13 «participa» queda
   * en el servicio hasta una migración).
   */
  puedeCrear?: boolean;
}) {
  const [filas, setFilas] = useState<Opportunity[] | null>(null);
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [loading, setLoading] = useState(true);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      const { oportunidades } = await listOpportunities({ subjectType, subjectId });
      setFilas(oportunidades);
      setFallo(null);
    } catch (err) {
      setFilas(null);
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
  }, [subjectType, subjectId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const altaHref = `/internships?subjectType=${encodeURIComponent(subjectType)}&subjectId=${encodeURIComponent(subjectId)}`;

  if (loading) {
    return <Cargando variante="linea">Cargando prácticas y tesis asociadas…</Cargando>;
  }

  if (fallo) {
    return (
      <FalloDeCarga
        tono="nota"
        que="No se pudieron cargar las prácticas y tesis asociadas."
        detalle={fallo.detalle}
        onReintentar={() => void cargar()}
      />
    );
  }

  if (!filas || filas.length === 0) {
    return (
      <div>
        <EmptyState
          headingLevel={3}
          icon={<Briefcase aria-hidden="true" focusable="false" />}
          title="Todavía no hay prácticas ni tesis ancladas"
          description="Cuando alguien de tu organización ancle una oportunidad a este desafío o proyecto, aparece aquí."
        />
        {puedeCrear && (
          <p className={propio.fundamento}>
            <Link href={altaHref} {...buttonLinkProps({ variant: 'secondary' })}>
              Crear oportunidad desde aquí
            </Link>
          </p>
        )}
      </div>
    );
  }

  return (
    <div>
      <ul className={propio.lista}>
        {filas.map((o) => (
          <li key={o.id} className={propio.fila}>
            <span className={propio.texto}>
              <span className={propio.titulo}>
                {o.title} · {internshipKindLabel(o.kind)}
              </span>
              <span className={propio.meta}>
                {o.organizationName}
                {o.vacancies > 1 ? ` · ${o.vacancies} vacantes` : ''}
              </span>
            </span>
            <span className={propio.acciones}>
              <Badge status={o.status === 'publicada' ? 'converted' : 'draft'}>
                {internshipStatusLabel(o.status)}
              </Badge>
            </span>
          </li>
        ))}
      </ul>
      {puedeCrear && (
        <p className={propio.fundamento}>
          <Link href={altaHref} {...buttonLinkProps({ variant: 'secondary' })}>
            Crear oportunidad desde aquí
          </Link>
        </p>
      )}
      <p className={propio.fundamento}>
        <Link href="/internships">Ver todas en Prácticas y tesis</Link>
      </p>
    </div>
  );
}
