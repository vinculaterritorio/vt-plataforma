/**
 * Ficha de organización — edición bajo platform_admin.
 *
 * Esta es la FICHA DE ADMINISTRADOR: permite editar campos de la organización
 * bajo platform_admin. La ficha PÚBLICA (/organizations/[id]) permite editar
 * solo a quien gestiona la org (via /organizations/[id] con /organizations/mine).
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Button, Input, Combobox } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { obtenerOrganizacion, type OrganizationFicha } from '@/services/organizations';
import { updateOrganizationAdmin } from '@/services/platform';
import { getComunas, getRegiones } from '@/services/territorio';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import { ObservacionRegional } from '@/components/ObservacionRegional';
import styles from '../../../needs/[id]/page.module.css';
import formStyles from '../../../needs/[id]/page.module.css';

export default function AdminOrganizationDetailPage() {
  const params = useParams() as { id: string };
  const { session } = useSession();
  const [ficha, setFicha] = useState<OrganizationFicha | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /**
   * Por qué no hay ficha (#310). «No existe» y «no se pudo leer» no son lo
   * mismo: antes cualquier fallo —también un 500 o la red caída— se pintaba
   * como «Organización no encontrada», y quien administra concluía que la
   * organización se había borrado.
   */
  const [sinFicha, setSinFicha] = useState<
    { tipo: 'no-existe' } | { tipo: 'fallo'; detalle: string | null } | null
  >(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // Campos editables
  const [abbreviation, setAbbreviation] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [description, setDescription] = useState('');
  // `undefined` = todavía no sé; `null` = no se pudo cargar; lista = respuesta.
  const [comunas, setComunas] = useState<
    { value: string; label: string }[] | null | undefined
  >(undefined);
  const [comunaCut, setComunaCut] = useState('');

  const cargarFicha = useCallback(() => {
    setLoading(true);
    setSinFicha(null);
    void obtenerOrganizacion(params.id)
      .then((f) => {
        setFicha(f);
        setAbbreviation(f?.abbreviation ?? '');
        setEmail(f?.email ?? '');
        setWebsite(f?.website ?? '');
        setDescription(f?.description ?? '');
        setComunaCut(f?.comunaCut ?? '');
      })
      .catch((err) => {
        setFicha(null);
        // Sólo un 404 del API es «no existe». Lo demás es «no lo sé».
        setSinFicha(
          (err as { status?: number })?.status === 404
            ? { tipo: 'no-existe' }
            : { tipo: 'fallo', detalle: detalleDelFallo(err) },
        );
      })
      .finally(() => setLoading(false));
  }, [params.id]);

  const cargarComunas = useCallback(() => {
    setComunas(undefined);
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
      .catch(() => setComunas(null));
  }, []);

  useEffect(() => {
    cargarFicha();
    cargarComunas();
  }, [cargarFicha, cargarComunas]);

  async function onSave() {
    // Un guardado a la vez: el envío puede llegar sin pasar por el botón (#338).
    if (!session?.platformAdmin || !ficha || guardando) return;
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
    return <Cargando>Cargando organización…</Cargando>;
  }

  if (sinFicha?.tipo === 'fallo') {
    return (
      <div className={styles.page}>
        <p className={styles.breadcrumb}>
          <a href="/admin/organizations">Organizaciones</a>
        </p>
        <h1 className={styles.title}>Organización</h1>
        <FalloDeCarga
          que="No se pudo cargar la ficha de esta organización."
          detalle={sinFicha.detalle}
          onReintentar={cargarFicha}
        />
      </div>
    );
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
          Campos editables bajo administración de plataforma. El nombre legal y tipo se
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

        {comunas === undefined ? (
          <Cargando variante="linea">Cargando el catálogo de comunas…</Cargando>
        ) : comunas === null ? (
          <FalloDeCarga
            tono="nota"
            que="No se pudo cargar el catálogo de comunas, así que ahora no se puede cambiar la ubicación. Lo demás se puede guardar igual."
            onReintentar={cargarComunas}
          />
        ) : comunas.length === 0 ? (
          <p className={formStyles.caption}>
            El catálogo de comunas está vacío: no hay ubicación que elegir.
          </p>
        ) : (
          <Combobox
            id="org-comuna-edit"
            label="Comuna (opcional)"
            placeholder="Escribe el nombre de la comuna"
            options={comunas}
            value={comunaCut}
            onValueChange={setComunaCut}
            clearable
          />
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

      {/* #355 (interina I-29): si esta organización observa, como gobierno
          regional, las necesidades convertidas de su región. Fuera del
          formulario: se otorga y se revoca con su propio botón, no con
          «Guardar cambios». */}
      <ObservacionRegional
        organizationId={params.id}
        organizacion={ficha.legalName}
        tipo={ficha.kind}
      />
    </div>
  );
}
