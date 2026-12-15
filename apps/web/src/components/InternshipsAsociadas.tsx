/**
 * Prácticas ancladas a un desafío o proyecto — Oleada A (puente VS-01 ↔ M07).
 *
 * Lista las oportunidades con ese ancla y ofrece crear una nueva con el ancla
 * prellenada. No inventa permisos: crear falla si el API lo niega.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, EmptyState, buttonLinkProps } from '@vt/ui';
import { Briefcase } from 'lucide-react';
import {
  listOpportunities,
  type Opportunity,
} from '@/services/internships';
import { internshipKindLabel, internshipStatusLabel } from '@/services/labels';
import { Badge } from './Badge';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
export function InternshipsAsociadas({
  subjectType,
  subjectId,
}: {
  subjectType: 'challenge' | 'project';
  subjectId: string;
}) {
  const [lista, setLista] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [fallo, setFallo] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      const { oportunidades } = await listOpportunities({ subjectType, subjectId });
      setLista(oportunidades);
      setFallo(null);
    } catch (err) {
      setFallo(detalleDelFallo(err));
    } finally {
      setLoading(false);
    }
  }, [subjectType, subjectId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const altaHref = `/internships?subjectType=${subjectType}&subjectId=${subjectId}`;

  if (loading) return <Cargando>Cargando prácticas asociadas…</Cargando>;

  if (fallo) {
    return (
      <FalloDeCarga
        que="No se pudieron cargar las prácticas asociadas."
        detalle={fallo}
        onReintentar={() => void cargar()}
      />
    );
  }

  return (
    <section aria-labelledby="practicas-asociadas-titulo">
      <h2 id="practicas-asociadas-titulo">Prácticas y tesis asociadas</h2>
      <p>
        Oportunidades ancladas a este {subjectType === 'challenge' ? 'desafío' : 'proyecto'}.
        La postulación todavía no está disponible en la plataforma.
      </p>
      <p>
        <Link href={altaHref} {...buttonLinkProps({ variant: 'secondary' })}>
          Crear oportunidad desde aquí
        </Link>
      </p>
      {lista.length === 0 ? (
        <EmptyState
          headingLevel={3}
          icon={<Briefcase aria-hidden="true" focusable="false" />}
          title="Todavía no hay prácticas ancladas"
          description="Puedes crear una oportunidad de práctica o tesis que quede ligada a este trabajo."
        />
      ) : (
        <ul>
          {lista.map((o) => (
            <li key={o.id}>
              <Link href="/internships">{o.title}</Link>
              {' · '}
              {internshipKindLabel(o.kind)}{' '}
              <Badge status={o.status === 'publicada' ? 'converted' : 'draft'}>
                {internshipStatusLabel(o.status)}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      <Button variant="tertiary" onClick={() => void cargar()}>
        Actualizar lista
      </Button>
    </section>
  );
}
