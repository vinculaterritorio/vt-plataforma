/**
 * Taxonomía de capacidades — #423 (S-014).
 *
 * Escribir el árbol es `platform.admin` (`POST /capability-taxonomy` y
 * `PATCH /capability-taxonomy/:id/parent`). La pantalla vive en `/admin` y el
 * menú sólo la ofrece a `session.platformAdmin`. El control sigue en el guard.
 *
 * El catálogo no es de una organización: crear o mover no publica nada en otra
 * ficha. El texto de la página lo dice. Un traslado que cerraría un ciclo lo
 * rechaza el API; esta pantalla muestra ese rechazo y vuelve a pintar el árbol
 * que el servidor tiene, no el que se intentó.
 */

'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Alert, Button } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import {
  crearNodo,
  listTaxonomy,
  moverNodo,
  type TaxonomyNode,
} from '@/services/capabilities';
import styles from './page.module.css';

const TITULO = 'Taxonomía de capacidades';

function nombreDelPadre(nodos: TaxonomyNode[], parentId: string | null): string {
  if (!parentId) return 'la raíz';
  return nodos.find((n) => n.id === parentId)?.label ?? 'otra categoría';
}

export default function TaxonomiaPage() {
  const { session, loading } = useSession();
  const [nodos, setNodos] = useState<TaxonomyNode[] | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [codigo, setCodigo] = useState('');
  const [etiqueta, setEtiqueta] = useState('');
  const [padreNuevo, setPadreNuevo] = useState('');
  const [destinos, setDestinos] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupada, setOcupada] = useState(false);

  const cargar = useCallback(async () => {
    setFallo(null);
    try {
      const lista = await listTaxonomy();
      setNodos(lista);
      setDestinos((prev) => {
        const siguiente: Record<string, string> = {};
        for (const n of lista) siguiente[n.id] = prev[n.id] ?? n.parentId ?? '';
        return siguiente;
      });
    } catch (err) {
      setFallo(detalleDelFallo(err));
      setNodos(null);
    }
  }, []);

  useEffect(() => {
    if (session?.platformAdmin) void cargar();
  }, [session?.platformAdmin, cargar]);

  if (loading && !session) return <Cargando>Cargando la sesión…</Cargando>;

  if (!session?.platformAdmin) {
    return (
      <div className={styles.pagina}>
        <h1 className={styles.titulo}>{TITULO}</h1>
        <p className={styles.nota}>
          No tienes permiso para editar la taxonomía. Crear o mover una categoría es de
          quien administra la plataforma, porque el árbol es el mismo para todo el
          ecosistema. Si necesitas ese acceso, pídeselo a quien la administra.
        </p>
      </div>
    );
  }

  async function crear(evento: FormEvent) {
    evento.preventDefault();
    setAviso(null);
    setOcupada(true);
    try {
      await crearNodo({
        code: codigo.trim(),
        label: etiqueta.trim(),
        parentId: padreNuevo === '' ? null : padreNuevo,
      });
      setCodigo('');
      setEtiqueta('');
      setPadreNuevo('');
      await cargar();
    } catch (err) {
      setAviso(
        detalleDelFallo(err) ??
          'No se pudo crear la categoría. Revisa el código y la etiqueta e inténtalo de nuevo.',
      );
    } finally {
      setOcupada(false);
    }
  }

  async function mover(nodo: TaxonomyNode) {
    setAviso(null);
    setOcupada(true);
    const elegido = destinos[nodo.id] ?? '';
    try {
      await moverNodo(nodo.id, elegido === '' ? null : elegido);
      await cargar();
    } catch (err) {
      setAviso(
        detalleDelFallo(err) ??
          'No se pudo mover la categoría. Elige otro lugar e inténtalo de nuevo.',
      );
      await cargar();
    } finally {
      setOcupada(false);
    }
  }

  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>{TITULO}</h1>
      <p className={styles.nota}>
        Estas categorías las ve quien administra la plataforma. Crear o mover una
        categoría no la publica en otra organización: el árbol es del catálogo, no de
        una ficha.
      </p>

      {aviso ? (
        <Alert variant="danger" headingLevel={2} title="No se pudo guardar">
          {aviso}
        </Alert>
      ) : null}

      <form className={styles.alta} onSubmit={(e) => void crear(e)}>
        <label className={styles.campo}>
          Código
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            autoComplete="off"
            required
          />
        </label>
        <label className={styles.campo}>
          Etiqueta
          <input
            value={etiqueta}
            onChange={(e) => setEtiqueta(e.target.value)}
            autoComplete="off"
            required
          />
        </label>
        <label className={styles.campo}>
          Padre
          <select value={padreNuevo} onChange={(e) => setPadreNuevo(e.target.value)}>
            <option value="">En la raíz</option>
            {(nodos ?? []).map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" disabled={ocupada}>
          Crear categoría
        </Button>
      </form>

      {fallo && !nodos ? (
        <FalloDeCarga
          que="No se pudo cargar la taxonomía."
          detalle={fallo}
          onReintentar={() => void cargar()}
        />
      ) : null}

      {nodos && nodos.length === 0 ? (
        <p className={styles.nota}>Todavía no hay categorías.</p>
      ) : null}

      {nodos && nodos.length > 0 ? (
        <ul className={styles.arbol}>
          {nodos.map((n) => (
            <li key={n.id} className={styles.nodo}>
              <p className={styles.nombre}>{n.label}</p>
              <p className={styles.meta}>Código {n.code}</p>
              <p className={styles.meta}>Cuelga de {nombreDelPadre(nodos, n.parentId)}</p>
              <label className={styles.campo}>
                Mover bajo
                <select
                  aria-label={`Mover ${n.label} bajo`}
                  value={destinos[n.id] ?? n.parentId ?? ''}
                  onChange={(e) =>
                    setDestinos((prev) => ({ ...prev, [n.id]: e.target.value }))
                  }
                >
                  <option value="">En la raíz</option>
                  {nodos
                    .filter((otro) => otro.id !== n.id)
                    .map((otro) => (
                      <option key={otro.id} value={otro.id}>
                        {otro.label}
                      </option>
                    ))}
                </select>
              </label>
              <Button type="button" disabled={ocupada} onClick={() => void mover(n)}>
                Mover {n.label}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
