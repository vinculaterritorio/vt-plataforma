/**
 * Lecciones aprendidas de un activo de conocimiento — M11 RF-007.
 *
 * #314 G3 (I-31, concilio del 15-10-2026). `listLessons` y `recordLesson`
 * existían y ninguna pantalla los llamaba. Va DENTRO del activo, y sólo en los
 * propios: la base (0020, `knowledge_lesson_de_su_activo`) deja ver y escribir
 * las lecciones sólo a la organización dueña del activo, aunque el activo esté
 * publicado al ecosistema. Por eso el texto dice «sólo tu organización» y no
 * «quien puede ver el activo»: lo segundo sería falso para un activo publicado.
 *
 * Tres cosas que el concilio pidió ver aquí y no sólo cumplir en el API:
 *  - el aviso de no escribir datos personales, ANTES del campo;
 *  - que una lección no se corrige: se añade otra (la base no da UPDATE);
 *  - los topes del API, leídos del contrato (`@vt/contracts`).
 */

'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  MAX_APRENDIZAJE,
  MAX_CONTEXTO_APRENDIZAJE,
  MIN_APRENDIZAJE,
} from '@vt/contracts';
import { Button, Input, RequiredLegend, Textarea } from '@vt/ui';
import { listLessons, recordLesson, type KnowledgeLesson } from '@/services/knowledge';
import { NotaDelMinimo, avisoDelMinimo, esCorto } from './NotaDelMinimo';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-CL');

export function AssetLessons({ assetId, assetTitle }: { assetId: string; assetTitle: string }) {
  const base = useId();
  const [lecciones, setLecciones] = useState<KnowledgeLesson[]>([]);
  const [cargando, setCargando] = useState(true);
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enunciado, setEnunciado] = useState('');
  const [contexto, setContexto] = useState('');
  const [guardando, setGuardando] = useState(false);
  /*
   * #314 CONTRA O4: el foco. Al guardar, el botón se apaga (el campo queda
   * vacío) y al fallar no había a dónde ir: en los dos casos caía en BODY. Tras
   * un error va a la alerta; tras guardar, al campo, listo para la siguiente
   * lección (la confirmación se anuncia por su `role="status"`).
   */
  const alertaRef = useRef<HTMLDivElement>(null);
  const [enfocarCampo, setEnfocarCampo] = useState(false);
  useEffect(() => {
    if (error) alertaRef.current?.focus();
  }, [error]);

  const cargar = useCallback(async () => {
    try {
      setCargando(true);
      setLecciones(await listLessons(assetId));
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setCargando(false);
    }
  }, [assetId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!enfocarCampo) return;
    document.getElementById(`${base}-enunciado`)?.focus();
    setEnfocarCampo(false);
  }, [enfocarCampo, base]);

  const corto = esCorto(enunciado, MIN_APRENDIZAJE);
  const idAviso = `${base}-aviso`;
  const idMotivo = `${base}-motivo`;

  const registrar = async () => {
    setError(null);
    setAviso(null);
    if (corto) {
      setError(avisoDelMinimo('La lección', MIN_APRENDIZAJE));
      return;
    }
    setGuardando(true);
    try {
      await recordLesson(assetId, {
        statement: enunciado.trim(),
        ...(contexto.trim() ? { context: contexto.trim() } : {}),
      });
      setEnunciado('');
      setContexto('');
      setAviso('Lección registrada. Queda tal como se escribió: si hay que precisarla, se añade otra.');
      await cargar();
      setEnfocarCampo(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la lección.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section className={propio.formulario} aria-label={`Lecciones aprendidas de «${assetTitle}»`}>
      <h3 className={propio.titulo}>Lecciones aprendidas</h3>

      {cargando ? (
        <Cargando>Cargando lecciones…</Cargando>
      ) : fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar las lecciones de este activo."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      ) : lecciones.length === 0 ? (
        <p className={propio.meta}>Este activo todavía no tiene lecciones registradas.</p>
      ) : (
        <ul className={propio.lista} aria-label="Lecciones registradas">
          {lecciones.map((l) => (
            <li key={l.id} className={propio.fila}>
              <span className={propio.texto}>
                <span>{l.statement}</span>
                <span className={propio.meta}>
                  Registrada el {fecha(l.recordedAt)}
                  {l.context ? ` · ${l.context}` : ''}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <div ref={alertaRef} tabIndex={-1} className={styles.error} role="alert">
          {error}
        </div>
      )}
      {aviso && (
        <p className={propio.aviso} role="status">
          {aviso}
        </p>
      )}

      {/* Sin haber podido leer la lista no se ofrece añadir: se añadiría a
          ciegas, sin saber si ya estaba. */}
      {!fallo && !cargando && (
        <form
          aria-label={`Registrar una lección en «${assetTitle}»`}
          onSubmit={(e) => {
            e.preventDefault();
            void registrar();
          }}
        >
          <p id={idAviso} className={propio.aviso}>
            <strong>No escribas datos personales</strong>: ni nombres, ni RUT, ni correos, ni
            teléfonos de nadie. Una vez registrada no se corrige: se añade otra. La ve sólo tu
            organización, aunque el activo esté publicado.
          </p>
          <RequiredLegend />
          <Textarea
            id={`${base}-enunciado`}
            label="Qué se aprendió"
            required
            rows={3}
            maxLength={MAX_APRENDIZAJE}
            value={enunciado}
            onChange={(e) => setEnunciado(e.target.value)}
            aria-describedby={`${idAviso}${corto ? ` ${idMotivo}` : ''}`}
          />
          <Input
            id={`${base}-contexto`}
            label="Contexto (opcional)"
            size="compact"
            maxLength={MAX_CONTEXTO_APRENDIZAJE}
            value={contexto}
            onChange={(e) => setContexto(e.target.value)}
            placeholder="Temporada, lugar o etapa del proyecto"
          />
          {corto && <NotaDelMinimo id={idMotivo} minimo={MIN_APRENDIZAJE} para="registrar la lección" />}
          <div className={propio.acciones}>
            <Button
              type="submit"
              variant="secondary"
              disabled={guardando || corto}
              aria-describedby={`${idAviso}${corto ? ` ${idMotivo}` : ''}`}
            >
              Registrar lección
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
