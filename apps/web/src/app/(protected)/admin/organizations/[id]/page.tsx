/**
 * Ficha de organización — edición bajo platform_admin.
 *
 * Esta es la FICHA DE ADMINISTRADOR: permite editar campos de la organización
 * bajo platform_admin. La ficha PÚBLICA (/organizations/[id]) permite editar
 * solo a quien gestiona la org (via /organizations/[id] con /organizations/mine).
 */

'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Button, Input, Combobox } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { obtenerOrganizacion, type OrganizationFicha } from '@/services/organizations';
import { updateOrganizationAdmin } from '@/services/platform';
import { getComunas, getRegiones } from '@/services/territorio';
import styles from '../../../needs/[id]/page.module.css';
import formStyles from '../../../needs/[id]/page.module.css';

export default function AdminOrganizationDetailPage() {
  const params = useParams() as { id: string };
  const { session } = useSession();
  const [ficha, setFicha] = useState<OrganizationFicha | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // Campos editables
  const [abbreviation, setAbbreviation] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [description, setDescription] = useState('');
  const [comunas, setComunas] = useState<{ value: string; label: string }[]>([]);
  const [comunaCut, setComunaCut] = useState('');

  useEffect(() => {
    void obtenerOrganizacion(params.id).then((f) => {
      setFicha(f);
      setAbbreviation(f?.abbreviation ?? '');
      setEmail(f?.email ?? '');
      setWebsite(f?.website ?? '');
      setDescription(f?.description ?? '');
      setComunaCut(f?.comunaCut ?? '');
      setLoading(false);
    }).catch((err) => {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la organización.');
      setLoading(false);
    });

    // Cargar catálogo de comunas
    Promise.all([getRegiones(), getComunas()])
      .then(([regiones, todas]) => {
        const nombreDeRegion = new Map(regiones.map((r) => [r.codigo, r.nombreCorto]));
        setComunas(
          todas.map((c) => ({
            value: c.cut,
            label: `${c.nombre} · ${nombreDeRegion.get(c.region) ?? c.region}`,
          })),
        );
      })
      .catch(() => setComunas([]));
  }, [params.id]);

  async function onSave() {
    if (!session?.platformAdmin || !ficha) return;
    setGuardando(true);
    setError(null);
    try {
      const updated = await updateOrganizationAdmin(params.id, {
        abbreviation: abbreviation || undefined,
        email: email || undefined,
        website: website || undefined,
        description: description || undefined,
        comunaCut: comunaCut || undefined,
      });
      setNotice(`${updated.organizationName} se guardó correctamente.`);
      // Volver a cargar para confirmar
      const reloaded = await obtenerOrganizacion(params.id);
      if (reloaded) setFicha(reloaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  }

  if (!session?.platformAdmin) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Organización</h1>
        <p className={styles.subtitle}>
          Solo quien administra la plataforma puede editar una organización.
        </p>
      </div>
    );
  }

  if (loading) {
    return <div className={styles.loading}>Cargando organización…</div>;
  }

  if (!ficha) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Organización no encontrada</h1>
        <p className={styles.subtitle}>
          La organización que buscas no existe o no está disponible.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <p className={styles.breadcrumb}>
        <a href="/admin/organizations">Organizaciones</a>
      </p>
      <h1 className={styles.title}>{ficha.legalName}</h1>
      <p className={styles.caption}>
        {ficha.comuna
          ? `${ficha.comuna}, ${ficha.region ?? ''} · ${ficha.kind}`
          : ficha.region
            ? `${ficha.region} · ${ficha.kind}`
            : `Sin territorio · ${ficha.kind}`}
      </p>

      {error && (
        <div className={formStyles.error} role="alert">
          {error}
        </div>
      )}
      {notice && (
        <p className={formStyles.notice} role="status">
          {notice}
        </p>
      )}

      <form
        className={formStyles.form}
        onSubmit={(e) => {
          e.preventDefault();
          void onSave();
        }}
      >
        <h2 className={styles.sectionTitle}>Información de la organización</h2>
        <p className={formStyles.caption}>
          Campos editables bajo platform_admin. El nombre legal y tipo se
          modifican solo aquí para verificación contra registros.
        </p>

        <Input
          id="org-abbreviation"
          label="Abreviatura (opcional)"
          value={abbreviation}
          onChange={(e) => setAbbreviation(e.target.value)}
          maxLength={32}
        />
        <Input
          id="org-email"
          label="Correo de contacto (opcional)"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          maxLength={254}
        />
        <Input
          id="org-website"
          label="Sitio web (opcional)"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          maxLength={400}
        />
        <textarea
          id="org-description"
          className={formStyles.textarea}
          placeholder="Descripción (opcional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={2000}
          rows={4}
        />

        {comunas.length > 0 ? (
          <Combobox
            id="org-comuna-edit"
            label="Comuna (opcional)"
            placeholder="Escribe el nombre de la comuna"
            options={comunas}
            value={comunaCut}
            onValueChange={setComunaCut}
            clearable
          />
        ) : (
          <p className={formStyles.caption}>
            No se pudo cargar el catálogo de comunas. Recarga si es necesario cambiar la ubicación.
          </p>
        )}

        <div className={formStyles.actions}>
          <Button type="submit" loading={guardando}>
            Guardar cambios
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => window.history.back()}
          >
            Volver
          </Button>
        </div>
      </form>
    </div>
  );
}
