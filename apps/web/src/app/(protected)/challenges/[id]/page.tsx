/**
 * Detalle de desafío — GET/PATCH /challenges/{id}. Guardar ≠ publicar.
 */

'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Button, Input, Textarea } from '@vt/ui';
import { getChallenge, updateChallenge, type Challenge } from '@/services/challenges';
import { challengeStatusLabel, visibilityLabel } from '@/services/labels';
import { useSession } from '@/contexts/SessionContext';
import { canEditNeedDraft } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import styles from '../../needs/[id]/page.module.css';

export default function ChallengeDetailPage() {
  const params = useParams() as { id: string };
  const { session } = useSession();
  const [row, setRow] = useState<Challenge | null>(null);
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [scope, setScope] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const org = workingOrganization(session);
  const orgName = org?.organizationName ?? 'tu organización';
  const canEdit = canEditNeedDraft(org?.role, session?.platformAdmin);
  const locked = row !== null && row.status !== 'draft';
  const fieldsReadOnly = locked || !canEdit;

  const reload = useCallback(async () => {
    const data = await getChallenge(params.id);
    setRow(data);
    setTitle(data.title ?? '');
    setObjective(data.objective ?? '');
    setScope(data.scope ?? '');
  }, [params.id]);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await reload();
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudo cargar el desafío.',
        );
        setRow(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [reload]);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!row || locked || !canEdit) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await updateChallenge(row.id, {
        title,
        objective: objective || null,
        scope: scope || null,
      });
      await reload();
      setNotice(
        `Borrador guardado. Sigue siendo ${visibilityLabel(row.visibility).toLowerCase()}. Nadie fuera de ${orgName} lo ve. Guardar no publica.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.',
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className={styles.loading}>Cargando desafío…</div>;
  }

  if (error && !row) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (!row) {
    return (
      <div className={styles.error} role="alert">
        El desafío no existe o no está disponible.
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <p className={styles.breadcrumb}>
        {orgName} · Desafío {challengeStatusLabel(row.status).toLowerCase()}
      </p>
      <h1 className={styles.title}>{row.title || 'Sin título'}</h1>
      <p className={styles.caption}>
        Visibilidad: <strong>{visibilityLabel(row.visibility)}</strong>. Guardar no
        publica.
      </p>
      {row.needId && (
        <p className={styles.caption}>
          Origen:{' '}
          <Link href={`/needs/${row.needId}`}>necesidad de origen</Link>
        </p>
      )}

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}

      <form className={styles.form} onSubmit={onSave} noValidate>
        <Input
          id="ch-title"
          label="Título"
          value={title}
          maxLength={300}
          readOnly={fieldsReadOnly}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Textarea
          id="ch-objective"
          label="Objetivo"
          value={objective}
          rows={4}
          readOnly={fieldsReadOnly}
          onChange={(e) => setObjective(e.target.value)}
        />
        <Textarea
          id="ch-scope"
          label="Alcance"
          value={scope}
          rows={4}
          readOnly={fieldsReadOnly}
          onChange={(e) => setScope(e.target.value)}
        />
        {!locked && canEdit && (
          <div className={styles.actions}>
            <Button type="submit" variant="secondary" loading={saving}>
              Guardar borrador
            </Button>
          </div>
        )}
        {!locked && !canEdit && (
          <p className={styles.caption}>
            Puedes consultar este desafío. Editar el borrador corresponde a
            quien registra o estructura en esta organización.
          </p>
        )}
        {locked && (
          <p className={styles.caption}>
            Este desafío ya no está en borrador; no se edita en VS-01.
          </p>
        )}
      </form>
    </div>
  );
}
