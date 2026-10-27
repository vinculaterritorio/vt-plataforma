/**
 * Ficha de un activo de conocimiento (#426).
 *
 * El listado abre aquí. Quien administra el activo —es de su organización, y
 * `knowledge.manage` lo tiene cualquier membresía con contexto— corrige título
 * o resumen. Guardar no publica: publicarlo sigue en el listado y pide una
 * razón. Un activo ajeno o inexistente es el mismo 404; no se pinta un
 * formulario vacío.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Button, Input, Textarea } from '@vt/ui';
import { MIN_TITULO_ACTIVO } from '@vt/contracts';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { getAsset, updateAsset, type KnowledgeAsset } from '@/services/knowledge';
import { knowledgeKindLabel, knowledgeStatusLabel } from '@/services/labels';
import { PageHeader } from '@/components/PageHeader';
import { SinContexto } from '@/components/SinContexto';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import { NotaDelMinimo, esCorto } from '@/components/NotaDelMinimo';
import styles from '../../capabilities/page.module.css';
import propio from '@/components/ChallengeMatching.module.css';

export default function FichaDeActivoPage() {
  const { session, loading } = useSession();
  const params = useParams();
  const id = typeof params?.id === 'string' ? params.id : '';

  if (loading && !session) {
    return <Cargando>Cargando el activo…</Cargando>;
  }

  if (!session) {
    return (
      <div className={styles.error} role="alert">
        No se pudo iniciar sesión.
      </div>
    );
  }

  const org = workingOrganization(session);
  if (!org) {
    return (
      <SinContexto
        titulo="Activo de conocimiento"
        descripcion="La ficha se abre desde una organización. Elige el contexto para saber si puedes corregirla."
      />
    );
  }

  return <Ficha id={id} organizationId={org.organizationId} organizacion={org.organizationName} />;
}

function Ficha({
  id,
  organizationId,
  organizacion,
}: {
  id: string;
  organizationId: string;
  organizacion: string;
}) {
  const [activo, setActivo] = useState<KnowledgeAsset | null>(null);
  const [cargando, setCargando] = useState(true);
  const [fallo, setFallo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [resumen, setResumen] = useState('');

  const leer = useCallback(async () => {
    const fila = await getAsset(id);
    setActivo(fila);
    setTitulo(fila.title);
    setResumen(fila.summary ?? '');
    setFallo(null);
  }, [id]);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    getAsset(id)
      .then((fila) => {
        if (!vivo) return;
        setActivo(fila);
        setTitulo(fila.title);
        setResumen(fila.summary ?? '');
        setFallo(null);
      })
      .catch((err: unknown) => {
        if (!vivo) return;
        setActivo(null);
        setFallo(detalleDelFallo(err) ?? 'No se pudo cargar el activo.');
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, [id]);

  if (cargando) return <Cargando>Cargando el activo…</Cargando>;

  if (fallo || !activo) {
    return (
      <div className={styles.page}>
        <FalloDeCarga
          que="No se pudo cargar el activo."
          detalle={fallo}
          onReintentar={() => {
            setCargando(true);
            void leer()
              .catch((err: unknown) => {
                setActivo(null);
                setFallo(detalleDelFallo(err) ?? 'No se pudo cargar el activo.');
              })
              .finally(() => setCargando(false));
          }}
        />
        <p>
          <Link href="/knowledge">Volver al repositorio</Link>
        </p>
      </div>
    );
  }

  const administra = activo.organizationId === organizationId;
  const tituloCorto = esCorto(titulo, MIN_TITULO_ACTIVO);

  const guardar = async () => {
    const cambios: { title?: string; summary?: string } = {};
    const tituloNuevo = titulo.trim();
    const resumenNuevo = resumen.trim();
    if (tituloNuevo !== activo.title) cambios.title = tituloNuevo;
    if (resumenNuevo !== (activo.summary ?? '').trim()) cambios.summary = resumenNuevo;
    if (cambios.title === undefined && cambios.summary === undefined) return;
    setError(null);
    try {
      await updateAsset(id, cambios);
      await leer();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.');
    }
  };

  // Quién ve lo que se guarda lo decide la RLS de la 0020: un activo publicado
  // al ecosistema lo lee cualquier organización, y corregirlo no lo despublica
  // (CONTRA de la integración, 27-10-2026: el texto decía «tu organización»).
  const loVeElEcosistema = activo.status === 'publicado' && activo.visibility === 'ecosistema';
  const quienLoVe = loVeElEcosistema
    ? 'Está publicado: lo que guardes lo ve de inmediato todo el ecosistema.'
    : 'Lo que guardes lo ve tu organización. Publicarlo, para que lo vea el ecosistema, se hace desde el listado y pide una razón: guardar no publica.';

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={organizacion}
        titulo={activo.title}
        bajada={`${knowledgeKindLabel(activo.kind)} · ${knowledgeStatusLabel(activo.status)}. ${quienLoVe}`}
      />
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      {administra ? (
        <form
          className={propio.formulario}
          onSubmit={(e) => {
            e.preventDefault();
            if (tituloCorto) return;
            void guardar();
          }}
        >
          <Input
            id="activo-titulo"
            required
            label="Título"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
          />
          {tituloCorto && (
            <NotaDelMinimo
              id="activo-titulo-motivo"
              minimo={MIN_TITULO_ACTIVO}
              para="guardar el título"
            />
          )}
          <Textarea
            id="activo-resumen"
            label="Resumen"
            value={resumen}
            onChange={(e) => setResumen(e.target.value)}
          />
          <Button type="submit" variant="primary" disabled={tituloCorto}>
            Guardar la corrección
          </Button>
        </form>
      ) : (
        <p>{activo.summary}</p>
      )}
      <p>
        <Link href="/knowledge">Volver al repositorio</Link>
      </p>
    </div>
  );
}
