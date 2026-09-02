/**
 * Registrar necesidad — S-005, WF-04.
 *
 * La ruta estaba enlazada desde tres sitios y no existía: caía en `[id]` y pedía a
 * la API una necesidad llamada «new», que respondía 404. El CTA principal del
 * producto llevaba a un error.
 *
 * Reglas que la pantalla tiene que cumplir y por las que está escrita así:
 *  · La organización **no se elige aquí**: sale del contexto activo y el servidor la
 *    deriva de la sesión. El `organizationId` no viaja del cliente (ADR-026).
 *  · Guardar no publica, y la pantalla lo dice con todas las letras.
 *  · Las etiquetas son visibles, nunca sólo `placeholder`.
 *  · Se puede guardar sin completar todo: es un borrador (S-005).
 */

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Shell } from '@/components/Shell';
import { AccesoRequerido, ContextoRequerido } from '@/components/AccesoRequerido';
import { useSession } from '@/contexts/SessionContext';
import { createNeed } from '@/services/needs';
import styles from './page.module.css';

export default function NuevaNecesidadPage() {
  const { session, loading } = useSession();
  const router = useRouter();

  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [territorio, setTerritorio] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) {
    return (
      <Shell>
        <p className={styles.estado} role="status">
          Cargando.
        </p>
      </Shell>
    );
  }

  if (!session) {
    return (
      <Shell>
        <AccesoRequerido />
      </Shell>
    );
  }

  if (!session.activeContext) {
    return (
      <Shell>
        <ContextoRequerido />
      </Shell>
    );
  }

  const organizacion = session.activeContext.organizationName;

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      const creada = await createNeed({
        title: titulo,
        description: descripcion,
        // Cadena vacía es «no lo dije», no «lo dejé en blanco a propósito».
        territory: territorio.trim() ? territorio.trim() : null,
      });
      router.replace(`/needs/${creada.id}`);
    } catch (err) {
      setGuardando(false);
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'No pudimos guardar el borrador. Inténtalo de nuevo.',
      );
    }
  }

  return (
    <Shell>
      <div className={styles.pagina}>
        <p className={styles.migas}>{organizacion} · Nueva necesidad</p>
        <h1 className={styles.titulo}>Registrar necesidad</h1>
        <p className={styles.lead}>
          Queda como borrador en <strong>{organizacion}</strong>. Sólo tu organización lo
          ve; guardar no la publica ni la convierte en desafío.
        </p>

        <form className={styles.formulario} onSubmit={guardar} noValidate>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          <div className={styles.campo}>
            <label className={styles.etiqueta} htmlFor="titulo">
              Título
            </label>
            <input
              id="titulo"
              className={styles.entrada}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              maxLength={300}
              autoComplete="off"
            />
            <p className={styles.ayuda}>
              Puedes guardar sin tenerlo definido; es un borrador.
            </p>
          </div>

          <div className={styles.campo}>
            <label className={styles.etiqueta} htmlFor="descripcion">
              Descripción
            </label>
            <textarea
              id="descripcion"
              className={styles.area}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              rows={6}
            />
          </div>

          <div className={styles.campo}>
            <label className={styles.etiqueta} htmlFor="territorio">
              Territorio <span className={styles.opcional}>(opcional)</span>
            </label>
            <input
              id="territorio"
              className={styles.entrada}
              value={territorio}
              onChange={(e) => setTerritorio(e.target.value)}
              autoComplete="off"
            />
          </div>

          <div className={styles.acciones}>
            <button type="submit" className={styles.principal} disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar borrador'}
            </button>
            <Link href="/needs" className={styles.secundario}>
              Cancelar
            </Link>
          </div>
        </form>
      </div>
    </Shell>
  );
}
