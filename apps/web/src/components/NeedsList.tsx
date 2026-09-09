/**
 * NeedsList — S-004. Una fila = un enlace real al detalle (nunca onclick en tr).
 * En viewport estrecho la tabla se apila; no se duplica el título en tarjetas (TQA-F2).
 */

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { listNeeds } from '@/services/needs';
import type { Need } from '@/services/needs';
import { needStatusLabel, visibilityLabel } from '@/services/labels';
import { Badge } from './Badge';
import styles from './NeedsList.module.css';

interface NeedsListProps {
  status?: 'draft' | 'structured' | 'converted' | 'archived';
  canRegister?: boolean;
}

export function NeedsList({ status, canRegister = false }: NeedsListProps) {
  const [needs, setNeeds] = useState<Need[]>([]);
  /**
   * Cuántas hay EN TOTAL, no cuántas se ven. `null` significa «no lo sé» —el API
   * no mandó la cabecera—, y entonces no se afirma ningún número.
   */
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const { items, total: cuantas } = await listNeeds(status);
        setNeeds(items);
        setTotal(cuantas);
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudieron cargar las necesidades. Revisa tu conexión e intenta de nuevo.',
        );
        setNeeds([]);
        setTotal(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [status]);

  if (loading) {
    return <div className={styles.loading}>Cargando necesidades…</div>;
  }

  if (error) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (needs.length === 0) {
    return (
      <div className={styles.empty}>
        <p>No hay necesidades aún</p>
        {canRegister ? (
          <Link href="/needs/new" className={styles.cta}>
            Registrar primera necesidad
          </Link>
        ) : (
          <p className={styles.emptyHint}>
            El ingreso lo hace un representante empresarial de una empresa del territorio.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={styles.list}>
      {/*
        La misma acción que ofrece el estado vacío, también con la lista llena.
        `canRegister` se calculaba en la página y sólo se consumía en la rama
        vacía: en cuanto había UNA necesidad, la pantalla «Necesidades» se
        quedaba sin ningún sitio por donde registrar la siguiente, y el
        representante empresarial —el único rol que puede— tenía que saberse el
        atajo por «Mi trabajo». El primer eslabón de la cadena no puede depender
        de eso. Medido el 05-09-2026 con la sesión de Rodrigo en /needs: siete
        filas y ni un enlace a /needs/new.
      */}
      {canRegister && (
        <p className={styles.toolbar}>
          <Link href="/needs/new" className={styles.cta}>
            Registrar necesidad
          </Link>
        </p>
      )}
      {/*
        EL CORTE SE DICE. Hasta el 08-09-2026 esta lista se cortaba en el tope
        del API y no lo avisaba: con 213 necesidades se veían 200 y la pantalla
        se leía igual que si hubiera 200 en total. Una lista truncada en
        silencio no es una lista incompleta, es una lista que MIENTE.

        El número es el de verdad —`X-Total-Count`, que el API ya emitía y el
        cliente tiraba—, no un «hay más». Es la misma decisión que ya había
        tomado la pantalla de organizaciones, que dice su corte; aquí se puede
        decir mejor porque el total viaja.

        Las dos condiciones importan y se prueban por separado:
         · `total !== null` — sin cabecera no se afirma ningún número;
         · `total > needs.length` — un aviso permanente se deja de leer, así que
           sólo aparece cuando de verdad falta algo por ver.
      */}
      {total !== null && total > needs.length && (
        <p className={styles.aviso} role="status">
          Se muestran {needs.length} de {total}. Todavía no hay forma de ver las
          siguientes desde aquí.
        </p>
      )}
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Título</th>
            <th scope="col">Estado</th>
            <th scope="col">Actualizado</th>
            <th scope="col">Quién puede verlo</th>
          </tr>
        </thead>
        <tbody>
          {needs.map((need) => (
            <tr key={need.id}>
              <td data-label="Título">
                <Link href={`/needs/${need.id}`} className={styles.titleLink}>
                  {need.title || 'Sin título'}
                </Link>
              </td>
              <td data-label="Estado">
                <Badge status={(need.status as 'draft' | 'structured' | 'converted') || 'draft'}>
                  {needStatusLabel(need.status)}
                </Badge>
              </td>
              <td data-label="Actualizado" className={styles.date}>
                {new Date(need.updatedAt).toLocaleDateString('es-CL', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
              </td>
              <td data-label="Quién puede verlo" className={styles.visibility}>
                {visibilityLabel(need.visibility)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
