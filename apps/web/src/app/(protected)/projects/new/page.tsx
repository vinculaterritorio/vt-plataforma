/**
 * Crear proyecto — M05 RF-002. Nace en revisión; el título es lo único exigido.
 */

'use client';

import { FormEvent, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Input, RequiredLegend, Textarea } from '@vt/ui';
import { createProject } from '@/services/projects';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { conPunto } from '@/services/labels';
import styles from '../../needs/new/page.module.css';
import { Cargando } from '@/components/Cargando';

export default function NewProjectPage() {
  const router = useRouter();
  const { session, loading } = useSession();
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando />;
  }

  const org = workingOrganization(session);
  if (!org) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>Crear proyecto</h1>
          <p className={styles.subtitle}>
            Elige un contexto con el botón «Elegir contexto» de la barra superior:
            el proyecto se crea a nombre de esa organización.
          </p>
        </div>
      </div>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const proyecto = await createProject({
        title,
        summary: summary || undefined,
      });
      router.push(`/projects/${proyecto.id}`);
    } catch (err) {
      // El mensaje del API se muestra tal cual: ya viene escrito para la persona
      // que lo lee («El proyecto necesita un título»), y reescribirlo aquí crea
      // dos versiones de la misma regla que se separan con el tiempo.
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo crear el proyecto. Revisa tu conexión e intenta nuevamente.',
      );
      setSaving(false);
      titleRef.current?.focus();
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{`${org.organizationName} · Crear proyecto`}</p>
        <h1 className={styles.title}>Crear proyecto</h1>
        <p className={styles.subtitle}>
          Queda en revisión, a nombre de {conPunto(org.organizationName)} El resumen, los
          hitos y el equipo se pueden completar después.
        </p>
      </div>

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <RequiredLegend />
        <Input
          id="project-title"
          ref={titleRef}
          required
          label="Título"
          value={title}
          maxLength={300}
          aria-invalid={error ? true : undefined}
          onChange={(e) => setTitle(e.target.value)}
        />

        <Textarea
          id="project-summary"
          label="Resumen"
          value={summary}
          rows={5}
          onChange={(e) => setSummary(e.target.value)}
        />
        <p className={styles.hint}>
          En qué consiste y qué se espera conseguir. Puedes dejarlo en blanco.
        </p>

        <div className={styles.actions}>
          <Button type="submit" disabled={saving}>
            {saving ? 'Creando…' : 'Crear proyecto'}
          </Button>
        </div>
      </form>
    </div>
  );
}
