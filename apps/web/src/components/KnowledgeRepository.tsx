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
import { MIN_TITULO_ACTIVO } from '@vt/contracts';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { Button, EmptyState, Input, Select } from '@vt/ui';
import { BookOpen } from 'lucide-react';
import {
  listAssets,
  createAsset,
  publishAsset,
  retireAsset,
  type KnowledgeAsset,
} from '@/services/knowledge';
import { MIN_RAZON_ACTIVO } from '@vt/contracts';
import { NotaDelMinimo, avisoDelMinimo, esCorto } from './NotaDelMinimo';
import { knowledgeKindLabel, knowledgeStatusLabel, provenanceLabel } from '@/services/labels';
import { Badge } from './Badge';
import { BloqueAlta } from './BloqueAlta';
import { AssetLessons } from './AssetLessons';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';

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
  /*
   * Retirar pedía su motivo por `window.prompt`: un cuadro gris del sistema
   * operativo encima de la aplicación, sin tokens, sin foco gobernado y sin
   * forma de decir cuántos caracteres hacen falta. El mínimo del API se
   * descubría por un 400. Ahora se pide en la propia fila, igual que el motivo
   * de publicar, que ya se pedía así desde el principio.
   */
  const [retirando, setRetirando] = useState<string | null>(null);
  const [motivoRetiro, setMotivoRetiro] = useState('');
  /** El activo cuyas lecciones están desplegadas (#314 G3). Uno a la vez. */
  const [conLecciones, setConLecciones] = useState<string | null>(null);
  const [altaAbierta, setAltaAbierta] = useState(false);

  const cargar = useCallback(async (topic?: string) => {
    const { activos: lista, total } = await listAssets(topic ? { topic } : {});
    setTotalActivos(total);
    setActivos(lista);
  }, []);

  /**
   * La carga falló. Es una RAMA, no un aviso encima de la lista (#310): antes
   * se pintaban a la vez el error y el texto de vacío, y el segundo afirmaba
   * «no hay» sobre algo que no se había podido leer.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);

  const cargarAlEntrar = useCallback(async () => {
    try {
      setLoading(true);
      await cargar();
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
  }, [cargar]);

  useEffect(() => {
    void cargarAlEntrar();
  }, [cargarAlEntrar]);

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

  if (loading) return <Cargando>Cargando activos…</Cargando>;

  /*
   * El mismo mínimo que el API (#274), leído del contrato compartido: con el
   * botón encendido desde el primer carácter, «ab» viajaba y volvía en 400.
   */
  const tituloCorto = titulo.trim().length < MIN_TITULO_ACTIVO;

  return (
    <div>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <div className={styles.filtros}>
        <Input
          id="k-tema"
          label="Buscar por tema"
          type="search"
          size="compact"
          value={tema}
          onChange={(e) => {
            const v = e.target.value;
            setTema(v);
            void cargar(v.trim() || undefined).catch(() => {
              /* el fallo de lista se pinta en la rama de abajo al reintentar */
            });
          }}
        />
      </div>

      {fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar los activos de conocimiento."
          detalle={fallo.detalle}
          onReintentar={() => void cargarAlEntrar()}
        />
      ) : activos.length === 0 ? (
        /*
         * El `EmptyState` del sistema, no un `div` con dos párrafos. Trae
         * `role="status"` —así el cambio se anuncia a quien usa lector de
         * pantalla— y pone el motivo como encabezado y no como texto suelto.
         * No lleva botón: el alta está más abajo, en su bloque, y duplicar el
         * llamado deja dos acciones primarias para lo mismo.
         */
        <EmptyState
          headingLevel={2}
          icon={<BookOpen aria-hidden="true" focusable="false" />}
          title={
            tema
              ? 'Ningún activo coincide con ese tema'
              : 'No hay activos de conocimiento'
          }
          description={
            tema
              ? `Ningún activo lleva el tema «${tema}». Prueba con una palabra suelta, o vacía el campo para verlos todos.`
              : 'Un activo nace en borrador. Publicarlo es una decisión aparte, y pide decir quién autorizó y qué se revisó antes.'
          }
        />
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
                  {/* #314 G3: las lecciones son de la dueña del activo (0020);
                      en uno ajeno no se ofrecen porque la base no las deja ver. */}
                  {esMio && (
                    <Button
                      variant="tertiary"
                      aria-expanded={conLecciones === a.id}
                      aria-controls={conLecciones === a.id ? `lecciones-${a.id}` : undefined}
                      onClick={() => setConLecciones((v) => (v === a.id ? null : a.id))}
                    >
                      {conLecciones === a.id ? 'Ocultar lecciones' : 'Lecciones'}
                    </Button>
                  )}
                  {esMio && a.status === 'borrador' && (
                    <Button variant="secondary" onClick={() => setPublicando(a.id)}>
                      Publicar
                    </Button>
                  )}
                  {esMio && a.status === 'publicado' && (
                    <Button
                      variant="tertiary"
                      onClick={() => {
                        setRetirando(a.id);
                        setMotivoRetiro('');
                      }}
                    >
                      Retirar
                    </Button>
                  )}
                </span>

                {esMio && conLecciones === a.id && (
                  <div id={`lecciones-${a.id}`}>
                    <AssetLessons assetId={a.id} assetTitle={a.title} />
                  </div>
                )}

                {publicando === a.id && (
                  <form
                    className={propio.formulario}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (esCorto(razon, MIN_RAZON_ACTIVO)) {
                        setError(avisoDelMinimo('La razón de la publicación', MIN_RAZON_ACTIVO));
                        return;
                      }
                      void accion(async () => {
                        await publishAsset(a.id, {
                          rationale: razon,
                          visibility: 'ecosistema',
                        });
                        setPublicando(null);
                        setRazon('');
                      });
                    }}
                  >
                    <Input
                      id={`razon-${a.id}`}
                      required
                      label="Por qué se publica"
                      size="compact"
                      value={razon}
                      onChange={(e) => setRazon(e.target.value)}
                      aria-describedby={
                        esCorto(razon, MIN_RAZON_ACTIVO) ? `razon-${a.id}-motivo` : undefined
                      }
                    />
                    {esCorto(razon, MIN_RAZON_ACTIVO) && (
                      <NotaDelMinimo
                        id={`razon-${a.id}-motivo`}
                        minimo={MIN_RAZON_ACTIVO}
                        para="publicar el activo"
                      />
                    )}
                    {/* Deshabilitado hasta que la razón exista de verdad: el API
                        pide el mismo mínimo y descubrirlo por un 400 enseñaría
                        que es un trámite. */}
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={esCorto(razon, MIN_RAZON_ACTIVO)}
                      aria-describedby={
                        esCorto(razon, MIN_RAZON_ACTIVO) ? `razon-${a.id}-motivo` : undefined
                      }
                    >
                      Publicar este activo
                    </Button>
                  </form>
                )}

                {retirando === a.id && (
                  <form
                    className={propio.formulario}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (esCorto(motivoRetiro, MIN_RAZON_ACTIVO)) {
                        setError(avisoDelMinimo('El motivo del retiro', MIN_RAZON_ACTIVO));
                        return;
                      }
                      void accion(async () => {
                        await retireAsset(a.id, motivoRetiro.trim());
                        setRetirando(null);
                        setMotivoRetiro('');
                      });
                    }}
                  >
                    <Input
                      id={`retiro-${a.id}`}
                      required
                      label="Por qué se retira"
                      size="compact"
                      value={motivoRetiro}
                      onChange={(e) => setMotivoRetiro(e.target.value)}
                      aria-describedby={
                        esCorto(motivoRetiro, MIN_RAZON_ACTIVO) ? `retiro-${a.id}-motivo` : undefined
                      }
                    />
                    {esCorto(motivoRetiro, MIN_RAZON_ACTIVO) && (
                      <NotaDelMinimo
                        id={`retiro-${a.id}-motivo`}
                        minimo={MIN_RAZON_ACTIVO}
                        para="retirar el activo"
                      />
                    )}
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={esCorto(motivoRetiro, MIN_RAZON_ACTIVO)}
                      aria-describedby={
                        esCorto(motivoRetiro, MIN_RAZON_ACTIVO) ? `retiro-${a.id}-motivo` : undefined
                      }
                    >
                      Retirar este activo
                    </Button>
                    <Button
                      variant="tertiary"
                      onClick={() => {
                        setRetirando(null);
                        setMotivoRetiro('');
                      }}
                    >
                      Dejarlo publicado
                    </Button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
        </>
      )}

      <div className={styles.toolbar}>
        <Button
          type="button"
          variant="primary"
          size="compact"
          aria-expanded={altaAbierta}
          onClick={() => setAltaAbierta((v) => !v)}
        >
          {altaAbierta ? 'Ocultar formulario' : '+ Nuevo activo de conocimiento'}
        </Button>
      </div>
      {altaAbierta && (
      <BloqueAlta
        obligatorios
        titulo="Nuevo activo de conocimiento"
        descripcion="Nace en borrador y sólo lo ve tu organización. Publicarlo es un paso aparte que pide decir quién autorizó y qué se revisó."
        onSubmit={(e) => {
          e.preventDefault();
          // Si llega aquí por debajo del mínimo (el botón está apagado, pero un
          // envío puede llegar por otro camino), se dice qué hacer y no se viaja.
          if (tituloCorto) {
            setError(
              `El título necesita al menos ${MIN_TITULO_ACTIVO} caracteres. Escríbelo más largo y vuelve a guardar.`,
            );
            return;
          }
          void accion(async () => {
            await createAsset({ kind: tipo, title: titulo.trim() });
            setTitulo('');
            setAltaAbierta(false);
          });
        }}
        nota={
          tituloCorto && (
            <p id="k-crear-motivo">
              Escribe un título de al menos {MIN_TITULO_ACTIVO} caracteres para poder
              guardar el activo.
            </p>
          )
        }
        acciones={
          <Button
            type="submit"
            variant="primary"
            disabled={tituloCorto}
            aria-describedby={tituloCorto ? 'k-crear-motivo' : undefined}
          >
            Guardar activo
          </Button>
        }
      >
        <Input
          id="k-titulo"
          required
          label="Título"
          // La nota del mínimo se ata también al CAMPO (#276), no sólo al botón:
          // quien llega al campo con lector de pantalla la oye antes de escribir.
          aria-describedby={tituloCorto ? 'k-crear-motivo' : undefined}
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <Select
          id="k-tipo"
          label="Tipo"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          options={['informe', 'metodologia', 'dato', 'leccion', 'publicacion', 'otro'].map(
            (k) => ({ value: k, label: knowledgeKindLabel(k) }),
          )}
        />
      </BloqueAlta>
      )}
    </div>
  );
}
