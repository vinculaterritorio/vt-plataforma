/**
 * Brechas formativas y su agrupación — M08.
 *
 * La regla de esta pantalla: **agrupar una brecha es decisión de quien la
 * registró**. Si su dueña no la compartió con el ecosistema, el botón no está, y
 * la fila dice por qué en vez de dejar que alguien lo descubra con un error.
 *
 * Tampoco se ofrece agrupar cuando todavía no hay ningún grupo: un botón que no
 * puede llevar a ninguna parte es peor que no tenerlo.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Select } from '@vt/ui';
import {
  listGaps,
  createGap,
  listClusters,
  createCluster,
  addToCluster,
  type TrainingGap,
  type TrainingCluster,
} from '@/services/training';
import { gapScopeLabel } from '@/services/labels';
import { Badge } from './Badge';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';

export function TrainingGaps({ organizationId }: { organizationId: string }) {
  const [brechas, setBrechas] = useState<TrainingGap[]>([]);
  const [grupos, setGrupos] = useState<TrainingCluster[]>([]);
  const [grupoElegido, setGrupoElegido] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [ambito, setAmbito] = useState('sector');
  const [etiqueta, setEtiqueta] = useState('');
  const [compartir, setCompartir] = useState('institucional');
  const [tituloGrupo, setTituloGrupo] = useState('');

  const recargar = useCallback(async () => {
    const [b, g] = await Promise.all([listGaps(), listClusters().catch(() => [])]);
    setBrechas(b);
    setGrupos(g);
    setGrupoElegido((actual) => actual || (g[0]?.id ?? ''));
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await recargar();
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudieron cargar las brechas.');
        setBrechas([]);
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

  if (loading) return <div className={styles.loading}>Cargando brechas…</div>;

  return (
    <div>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      {grupos.length > 0 && (
        <div className={propio.buscador}>
          <Select
            id="grupo-destino"
            label="Agrupar en"
            size="compact"
            value={grupoElegido}
            onChange={(e) => setGrupoElegido(e.target.value)}
            options={grupos.map((g) => ({
              value: g.id,
              label: `${g.title} (${g.members})`,
            }))}
          />
        </div>
      )}

      {brechas.length === 0 ? (
        <div className={styles.empty}>
          <p>No hay brechas formativas</p>
          <p className={styles.emptyHint}>
            Una brecha dice qué no se sabe hacer y a cuántas personas afecta.
            Compartirla con el ecosistema permite agruparla con las de otras
            instituciones; sin compartirla, se queda dentro.
          </p>
        </div>
      ) : (
        <ul className={propio.lista}>
          {brechas.map((b) => {
            const mia = b.organizationId === organizationId;
            return (
              <li key={b.id} className={propio.fila} data-testid={`gap-${b.id}`}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>{b.title}</span>
                  <span className={propio.meta}>
                    {b.organizationName} · {gapScopeLabel(b.scopeType)}
                    {b.scopeLabel ? `: ${b.scopeLabel}` : ''} · {b.headcount} personas
                  </span>
                  {/* Decir qué falta, en vez de dejar que lo descubra el 400. */}
                  {mia && !b.clusterable && (
                    <span className={propio.fundamento}>
                      Sin compartir: para agruparla con las de otras instituciones
                      hay que marcarla como del ecosistema.
                    </span>
                  )}
                </span>

                <span className={propio.acciones}>
                  <Badge status={b.clusterable ? 'converted' : 'draft'}>
                    {b.clusterable ? 'Del ecosistema' : 'Interna'}
                  </Badge>
                  {b.clusterable && grupos.length > 0 && grupoElegido && (
                    <Button
                      variant="tertiary"
                      onClick={() => accion(() => addToCluster(grupoElegido, b.id))}
                    >
                      Agrupar
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className={propio.buscador}>
        <Input
          id="gap-titulo"
          label="Nueva brecha"
          size="compact"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <Select
          id="gap-ambito"
          label="Ámbito"
          size="compact"
          value={ambito}
          onChange={(e) => setAmbito(e.target.value)}
          options={['sector', 'territorio', 'empresa'].map((k) => ({
            value: k,
            label: gapScopeLabel(k),
          }))}
        />
        {/* Sector y territorio piden etiqueta; empresa no la admite. La base lo
            impone y aquí no se ofrece lo que va a rechazar. */}
        {ambito !== 'empresa' && (
          <Input
            id="gap-etiqueta"
            label="Cuál"
            size="compact"
            value={etiqueta}
            onChange={(e) => setEtiqueta(e.target.value)}
          />
        )}
        <Select
          id="gap-compartir"
          label="Visibilidad"
          size="compact"
          value={compartir}
          onChange={(e) => setCompartir(e.target.value)}
          options={[
            { value: 'institucional', label: 'Sólo mi institución' },
            { value: 'ecosistema', label: 'Compartida con el ecosistema' },
          ]}
        />
        <Button
          variant="secondary"
          disabled={!titulo || (ambito !== 'empresa' && !etiqueta)}
          onClick={() =>
            accion(async () => {
              await createGap({
                title: titulo,
                scopeType: ambito,
                visibility: compartir,
                ...(ambito === 'empresa'
                  ? { scopeOrganizationId: organizationId }
                  : { scopeLabel: etiqueta }),
              });
              setTitulo('');
              setEtiqueta('');
            })
          }
        >
          Registrar brecha
        </Button>
      </div>

      <div className={propio.buscador}>
        <Input
          id="grupo-titulo"
          label="Nuevo grupo de brechas"
          size="compact"
          value={tituloGrupo}
          onChange={(e) => setTituloGrupo(e.target.value)}
        />
        <Button
          variant="secondary"
          disabled={!tituloGrupo}
          onClick={() =>
            accion(async () => {
              await createCluster(tituloGrupo);
              setTituloGrupo('');
            })
          }
        >
          Crear grupo
        </Button>
      </div>
    </div>
  );
}
