/**
 * Repositorio de conocimiento — M11.
 *
 * El P0 del módulo —no publicar automáticamente— se tiene que ver aquí, no sólo
 * cumplirse en la base: **el botón de publicar pide la razón antes de dejarse
 * pulsar**. Pedirla después, en forma de error 400, enseña que la razón es un
 * trámite que hay que sortear. Pedirla antes enseña que es la decisión.
 *
 * Lo demás sigue la misma regla que las otras pantallas: no ofrecer lo que el
 * API va a rechazar. Un activo ajeno se lee y no se gobierna; uno retirado no se
 * vuelve a publicar desde aquí, porque republicar borraría que estuvo retirado.
 */

/*
 * VT-UX-VIS-001 (P0), «diferenciar guardar de publicar». Aquí se ve en que
 * publicar NO se ofrece hasta que hay una razón escrita: guardar es escribir,
 * publicar es un acto con consecuencias sobre quién lo ve. La misma distinción
 * está en el registro de necesidades, donde guardar un borrador no lo publica.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { Button, Input, Select } from '@vt/ui';
import {
  listAssets,
  createAsset,
  publishAsset,
  retireAsset,
  MIN_RAZON,
  type KnowledgeAsset,
} from '@/services/knowledge';
import { knowledgeKindLabel, knowledgeStatusLabel, provenanceLabel } from '@/services/labels';
import { Badge } from './Badge';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-CL') : '';

export function KnowledgeRepository({ organizationId }: { organizationId: string }) {
  const [activos, setActivos] = useState<KnowledgeAsset[]>([]);
  /** Cuantos hay en total. `null` es «no lo se», y no es cero. */
  const [totalActivos, setTotalActivos] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tema, setTema] = useState('');
  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState('informe');
  const [publicando, setPublicando] = useState<string | null>(null);
  const [razon, setRazon] = useState('');

  const cargar = useCallback(async (topic?: string) => {
    const { activos: lista, total } = await listAssets(topic ? { topic } : {});
    setTotalActivos(total);
    setActivos(lista);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await cargar();
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudieron cargar los activos.');
        setActivos([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [cargar]);

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await cargar(tema || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  /**
   * Buscar NO pasa por `accion`. `accion` es para lo que cambia algo y despues
   * recarga; usarla aqui disparaba DOS peticiones por clic —la primera sin el
   * filtro— y ademas tapaba el error: saboteando el boton para que ignorara el
   * tema, el test seguia en verde porque la recarga de `accion` volvia a pedir
   * con el tema correcto. Un control con dos caminos correctos no se puede
   * probar por ninguno.
   */
  const buscar = async () => {
    setError(null);
    try {
      await cargar(tema || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo buscar.');
    }
  };

  if (loading) return <div className={styles.loading}>Cargando activos…</div>;

  return (
    <div>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <div className={propio.buscador}>
        <Input
          id="k-tema"
          label="Tema"
          size="compact"
          value={tema}
          onChange={(e) => setTema(e.target.value)}
        />
        <Button variant="secondary" onClick={() => void buscar()}>
          Buscar
        </Button>
      </div>

      {activos.length === 0 ? (
        <div className={styles.empty}>
          <p>No hay activos de conocimiento</p>
          <p className={styles.emptyHint}>
            Un activo nace en borrador. Publicarlo es una decisión aparte, y pide
            decir quién autorizó y qué se revisó antes.
          </p>
        </div>
      ) : (
        <>
        <ListaCortada mostradas={activos.length} total={totalActivos} tope={TOPE_DEL_LISTADO} />
        <ul className={propio.lista}>
          {activos.map((a) => {
            const esMio = a.organizationId === organizationId;
            return (
              <li key={a.id} className={propio.fila} data-testid={`k-${a.id}`}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>
                    {a.title} · {knowledgeKindLabel(a.kind)}
                  </span>
                  <span className={propio.meta}>
                    {a.organizationName}
                    {a.sourceType ? ` · ${provenanceLabel(a.sourceType)}` : ''}
                    {a.topics.length > 0 ? ` · ${a.topics.join(', ')}` : ''}
                    {a.publishedAt ? ` · publicado el ${fecha(a.publishedAt)}` : ''}
                  </span>

                  {/* La razón por la que algo salió de la organización es justo
                      lo que hay que poder revisar después. */}
                  {a.publicationRationale && a.status === 'publicado' && (
                    <span className={propio.fundamento}>{a.publicationRationale}</span>
                  )}
                  {a.retiredReason && (
                    <span className={propio.fundamento}>
                      Retirado el {fecha(a.retiredAt)} — {a.retiredReason}
                    </span>
                  )}
                </span>

                <span className={propio.acciones}>
                  <Badge status={a.status === 'publicado' ? 'converted' : 'draft'}>
                    {knowledgeStatusLabel(a.status)}
                  </Badge>
                  {esMio && a.status === 'borrador' && (
                    <Button variant="secondary" onClick={() => setPublicando(a.id)}>
                      Publicar
                    </Button>
                  )}
                  {esMio && a.status === 'publicado' && (
                    <Button
                      variant="tertiary"
                      onClick={() => {
                        const motivo = window.prompt(
                          'Por qué se retira. Quien lo estuviera usando merece saberlo.',
                        );
                        if (motivo && motivo.trim().length >= MIN_RAZON) {
                          void accion(() => retireAsset(a.id, motivo));
                        }
                      }}
                    >
                      Retirar
                    </Button>
                  )}
                </span>

                {publicando === a.id && (
                  <span className={propio.formulario}>
                    <Input
                      id={`razon-${a.id}`}
                      label="Por qué se publica"
                      size="compact"
                      value={razon}
                      onChange={(e) => setRazon(e.target.value)}
                    />
                    {/* Deshabilitado hasta que la razón exista de verdad: el API
                        pide el mismo mínimo y descubrirlo por un 400 enseñaría
                        que es un trámite. */}
                    <Button
                      variant="secondary"
                      disabled={razon.trim().length < MIN_RAZON}
                      onClick={() =>
                        accion(async () => {
                          await publishAsset(a.id, {
                            rationale: razon,
                            visibility: 'ecosistema',
                          });
                          setPublicando(null);
                          setRazon('');
                        })
                      }
                    >
                      Publicar este activo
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
          id="k-titulo"
          label="Nuevo activo"
          size="compact"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <Select
          id="k-tipo"
          label="Tipo"
          size="compact"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          options={['informe', 'metodologia', 'dato', 'leccion', 'publicacion', 'otro'].map(
            (k) => ({ value: k, label: knowledgeKindLabel(k) }),
          )}
        />
        <Button
          variant="secondary"
          disabled={!titulo}
          onClick={() =>
            accion(async () => {
              await createAsset({ kind: tipo, title: titulo });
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
