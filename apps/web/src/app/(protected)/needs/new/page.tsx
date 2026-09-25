/**
 * Registrar necesidad — WF-04/05 (S-005). Consume @vt/ui Tanda 1.
 * Guardar ≠ publicar: visibilidad private por defecto (el texto lo enuncia).
 */

'use client';

import { FormEvent, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Input, Textarea, Combobox } from '@vt/ui';
import { createNeed } from '@/services/needs';
import { useSession } from '@/contexts/SessionContext';
import { canRegisterNeed } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import { getRegiones, getComunasParaCombobox } from '@/services/territorio';
import { PageHeader } from '@/components/PageHeader';
import styles from './page.module.css';

export default function NewNeedPage() {
  const router = useRouter();
  const { session, loading } = useSession();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedRegion, setSelectedRegion] = useState('');
  const [selectedCommuneCut, setSelectedCommuneCut] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Para combobox de regiones y comunas
  const [regions, setRegions] = useState<{ value: string; label: string }[]>([]);
  const [communes, setCommunes] = useState<{ value: string; label: string }[]>([]);
  const [loadingTerritories, setLoadingTerritories] = useState(true);

  // Cargar regiones al montar
  useEffect(() => {
    getRegiones()
      .then((data) => {
        setRegions(
          data.map((r) => ({
            value: r.codigo,
            label: r.nombreCorto || r.nombre,
          }))
        );
      })
      .catch(() => {
        setError('No se pudieron cargar las regiones');
      })
      .finally(() => setLoadingTerritories(false));
  }, []);

  // Cargar comunas cuando cambia la región
  useEffect(() => {
    if (selectedRegion) {
      setLoadingTerritories(true);
      getComunasParaCombobox(selectedRegion)
        .then((data) => {
          setCommunes(
            data.map((c) => ({
              value: c.cut,
              label: c.nombre,
            }))
          );
          setSelectedCommuneCut(''); // Reset comune cuando cambia region
        })
        .catch(() => {
          setCommunes([]);
        })
        .finally(() => setLoadingTerritories(false));
    } else {
      setCommunes([]);
    }
  }, [selectedRegion]);

  if (loading) {
    return <div className={styles.loading}>Cargando…</div>;
  }

  const org = workingOrganization(session);
  if (!org) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>Registrar necesidad</h1>
          <p className={styles.subtitle}>
            Elige un contexto con el botón «Elegir contexto» de la barra superior:
            la necesidad se registra a nombre de esa organización.
          </p>
        </div>
      </div>
    );
  }

  const ctx = org;
  const puedeRegistrar = canRegisterNeed(ctx.role);

  if (!puedeRegistrar) {
    return (
      <div className={styles.page}>
        {/*
          * Misma cabecera que el resto del flujo, también aquí. Antes esta
          * pantalla tenía su propio `<h1>` de 28px y su propia miga: al recorrer
          * login → shell → necesidades → registrar, el titular cambiaba de
          * tamaño a mitad del camino y se leía como otro producto.
          */}
        <PageHeader
          organizacion={ctx.organizationName}
          titulo="Registrar necesidad"
          bajada="Las necesidades territoriales las registra un representante empresarial de su empresa. Desde este contexto puedes estructurar lo ya ingresado, no originar el ingreso."
        />
      </div>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const need = await createNeed({
        title: title || undefined,
        description: description || undefined,
        territory: selectedCommuneCut || undefined,
      });
      router.push(`/needs/${need.id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar el borrador. Revisa tu conexión e intenta nuevamente.',
      );
      setSaving(false);
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={ctx.organizationName}
        titulo="Registrar necesidad"
        bajada={`Se guarda como borrador privado de ${ctx.organizationName}. Guardar no publica.`}
      />

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <Input
          id="need-title"
          label={<>Título <span className={styles.required}>*</span></>}
          value={title}
          maxLength={300}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
        <p className={styles.hint}>Puedes guardarlo incompleto y seguir después.</p>

        <Textarea
          id="need-description"
          label={<>Descripción <span className={styles.required}>*</span></>}
          value={description}
          rows={6}
          onChange={(e) => setDescription(e.target.value)}
          required
        />

        <Combobox
          id="need-region"
          label="Región (opcional)"
          placeholder="Selecciona una región"
          value={selectedRegion}
          onValueChange={setSelectedRegion}
          options={regions}
          disabled={loadingTerritories}
        />
        <p className={styles.hint}>
          Selecciona tu región para elegir la comuna.
        </p>

        {selectedRegion && (
          <>
            <Combobox
              id="need-commune"
              label="Comuna (opcional)"
              placeholder="Selecciona una comuna"
              value={selectedCommuneCut}
              onValueChange={setSelectedCommuneCut}
              options={communes}
              disabled={loadingTerritories || communes.length === 0}
            />
            <p className={styles.hint}>
              Comunas de la región seleccionada.
            </p>
          </>
        )}

        <div className={styles.actions}>
          <Button type="submit" loading={saving}>
            Guardar borrador
          </Button>
        </div>
      </form>
    </div>
  );
}
