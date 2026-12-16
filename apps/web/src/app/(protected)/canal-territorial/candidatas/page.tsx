/**
 * Candidatas a fusionar del canal territorial (#005, US3, T026).
 *
 * Una fila de la planilla que coincide en comuna y sector con un borrador ya
 * guardado no crea un segundo registro. Quien tiene el mandato decide aquí si
 * era la misma necesidad: fusionar la vincula al borrador que ya existe, sin
 * copiar ni borrar; descartar cierra la fila. Si era otra necesidad, se
 * ingresa a mano por el formulario (candidatas.md).
 *
 * La página no decide el permiso. Monta con contexto activo. Sin mandato el
 * servidor responde 404 indistinguible y la pantalla lo muestra como un fallo
 * de lectura, sin afirmar que la cola exista. Sin contexto, la vista no se
 * ofrece. Igual que la carga y la validación: se llega por URL directa, sin
 * entrada en el menú, porque el mandato no viaja en la sesión.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { notFound } from 'next/navigation';
import { Button, EmptyState } from '@vt/ui';
import { GitMerge } from 'lucide-react';
import type { CandidataDelCanal, ResolucionDeLaCandidata } from '@vt/contracts';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { PageHeader } from '@/components/PageHeader';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import { fechaDeCalendario } from '@/lib/fechaDeCalendario';
import {
  listarCandidatasDelCanal,
  resolverCandidataDelCanal,
} from '@/services/canal-territorial';
import styles from './page.module.css';

const SECTOR: Record<string, string> = {
  salud: 'Salud',
  educacion: 'Educación',
  vivienda: 'Vivienda',
  medioambiente: 'Medioambiente',
  personas_mayores: 'Personas mayores',
  juventud: 'Juventud',
};

function textoDe(columnas: Record<string, unknown>, clave: string): string {
  const valor = columnas[clave];
  return typeof valor === 'string' ? valor : '';
}

function sectorVisible(codigo: string | null): string {
  if (!codigo) return '';
  return SECTOR[codigo] ?? codigo;
}

export default function CandidatasDelCanalPage() {
  const { session, loading } = useSession();

  if (loading && !session) {
    return <Cargando>Cargando las candidatas del canal…</Cargando>;
  }

  const org = workingOrganization(session);
  if (!org) {
    notFound();
  }

  return <ColaDeCandidatas organizacion={org.organizationName} />;
}

function ColaDeCandidatas({ organizacion }: { organizacion: string }) {
  const [items, setItems] = useState<CandidataDelCanal[] | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [constancia, setConstancia] = useState<string | null>(null);
  const [enCurso, setEnCurso] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setFallo(null);
    try {
      const lista = await listarCandidatasDelCanal();
      setItems(lista.items);
    } catch (err) {
      setItems(null);
      setFallo(
        detalleDelFallo(err) ?? 'No se pudieron cargar las candidatas. Inténtalo de nuevo.',
      );
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function resolver(candidata: CandidataDelCanal, resolucion: ResolucionDeLaCandidata) {
    if (enCurso) return;
    setEnCurso(candidata.id);
    setAviso(null);
    setConstancia(null);
    try {
      await resolverCandidataDelCanal(candidata.id, resolucion);
      setConstancia(
        resolucion === 'fusionar'
          ? 'Quedó vinculada al borrador que ya existía. No se copió ni se borró nada.'
          : 'La fila quedó descartada. El borrador que ya existía sigue igual.',
      );
      await cargar();
    } catch (err) {
      if ((err as { status?: number }).status === 409) {
        setAviso(
          err instanceof Error
            ? err.message
            : 'Otra persona ya decidió esta fila. La lista se actualizó.',
        );
        await cargar();
      } else {
        setAviso(
          detalleDelFallo(err) ?? 'No se pudo registrar la decisión. Inténtalo de nuevo.',
        );
      }
    } finally {
      setEnCurso(null);
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={organizacion}
        titulo="Candidatas a fusionar"
        bajada="Una fila de la planilla coincide en comuna y sector con un borrador que ya está. Decide si es la misma necesidad. Fusionar no copia ni borra: vincula la fila al borrador existente."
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

      {items === null && !fallo ? (
        <Cargando>Cargando las candidatas…</Cargando>
      ) : fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar las candidatas."
          detalle={fallo}
          onReintentar={() => void cargar()}
        />
      ) : !items || items.length === 0 ? (
        <EmptyState
          headingLevel={2}
          icon={<GitMerge aria-hidden="true" focusable="false" />}
          title="No hay candidatas pendientes"
          description="Cuando una fila de la planilla coincida en comuna y sector con un borrador ya guardado, aparecerá aquí para decidir."
        />
      ) : (
        <ul className={styles.lista}>
          {items.map((candidata) => (
            <li key={candidata.id} className={styles.tarjeta}>
              <div className={styles.par}>
                <div className={styles.bloque}>
                  <p className={styles.etiqueta}>Fila {candidata.nroFila} de la planilla</p>
                  <p className={styles.titulo}>
                    {textoDe(candidata.columnas, 'title') || 'Sin título'}
                  </p>
                  <p className={styles.texto}>
                    {textoDe(candidata.columnas, 'description') || 'Sin texto.'}
                  </p>
                  <p className={styles.meta}>
                    {sectorVisible(textoDe(candidata.columnas, 'sectorCode'))}
                    {textoDe(candidata.columnas, 'communeCut')
                      ? ` · comuna ${textoDe(candidata.columnas, 'communeCut')}`
                      : ''}
                  </p>
                </div>
                <div className={styles.bloque}>
                  <p className={styles.etiqueta}>Borrador que ya existe</p>
                  {candidata.candidataDe ? (
                    <>
                      <p className={styles.titulo}>{candidata.candidataDe.title}</p>
                      <p className={styles.meta}>
                        {sectorVisible(candidata.candidataDe.sectorCode)}
                        {candidata.candidataDe.communeName
                          ? ` · ${candidata.candidataDe.communeName}`
                          : ''}
                        {candidata.candidataDe.createdAt
                          ? ` · ${fechaDeCalendario(candidata.candidataDe.createdAt)}`
                          : ''}
                      </p>
                    </>
                  ) : (
                    <p className={styles.texto}>
                      El borrador con el que chocó ya no está visible. La decisión
                      sigue siendo sobre esta fila.
                    </p>
                  )}
                </div>
              </div>
              <div className={styles.actos}>
                <Button
                  type="button"
                  variant="primary"
                  loading={enCurso === candidata.id}
                  disabled={enCurso !== null}
                  onClick={() => void resolver(candidata, 'fusionar')}
                >
                  Es la misma: fusionar
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  loading={enCurso === candidata.id}
                  disabled={enCurso !== null}
                  onClick={() => void resolver(candidata, 'descartar')}
                >
                  No es la misma: descartar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
