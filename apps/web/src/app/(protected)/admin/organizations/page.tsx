/**
 * Mantenedor de organizaciones — crear, listar, importar tenants.
 *
 * Reside bajo /admin (plataforma, no contexto). Solo platform_admin puede crear
 * organizaciones; el organizationId nace en servidor (ADR-026). La importación es
 * ensayo por defecto (no write sin ?aplicar=1).
 *
 * El directorio /organizations (ecosistema) y la ficha pública /organizations/[id]
 * permanecen sin cambio: éstas son de lectura, aquello es de CRUD plataforma.
 */

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Combobox, Input, RequiredLegend, Select, EmptyState } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { ListFilters } from '@/components/ListFilters';
import { organizationKindLabel } from '@/services/labels';
import {
  listOrganizations,
  createOrganization,
  type PlatformOrganization,
} from '@/services/platform';
import { getComunas, getRegiones } from '@/services/territorio';
import { ImportarOrganizaciones } from '@/components/ImportarOrganizaciones';
import { Building2 } from 'lucide-react';
import styles from '../../needs/page.module.css';
import listStyles from '@/components/NeedsList.module.css';
import formStyles from '../../needs/[id]/page.module.css';

export default function PlatformOrganizationsPage() {
  const { session, loading: sessionLoading } = useSession();
  const [rows, setRows] = useState<PlatformOrganization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');

  // Alta de organización
  const [legalName, setLegalName] = useState('');
  const [kind, setKind] = useState<'universidad' | 'empresa' | 'estado' | 'operador'>('empresa');
  const [comunas, setComunas] = useState<{ value: string; label: string }[]>([]);
  const [comunaCut, setComunaCut] = useState('');
  const [creando, setCreando] = useState(false);

  const reload = useCallback(async () => {
    try {
      setLoading(true);
      const result = await listOrganizations();
      setRows(result);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudieron cargar las organizaciones.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!session?.platformAdmin) {
      setLoading(false);
      return;
    }
    // Cargar comunas para el formulario de alta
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

    reload();
  }, [session?.platformAdmin, reload]);

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((o) =>
      o.organizationName.toLowerCase().includes(q) ||
      o.kind.toLowerCase().includes(q),
    );
  }, [rows, busqueda]);

  async function onCreateOrganization(e: React.FormEvent) {
    e.preventDefault();
    setCreando(true);
    setError(null);
    try {
      const created = await createOrganization({
        legalName,
        kind,
        comunaCut: comunaCut || null,
      });
      setRows((prev) =>
        [...prev, created].sort((a, b) =>
          a.organizationName.localeCompare(b.organizationName, 'es'),
        ),
      );
      setLegalName('');
      setComunaCut('');
      setNotice(
        `${created.organizationName} quedó dada de alta. Actúa en ella y edita su ficha. No se publica nada.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo dar de alta la organización.',
      );
    } finally {
      setCreando(false);
    }
  }

  if (sessionLoading) {
    return <div className={styles.loading}>Cargando…</div>;
  }

  if (!session?.platformAdmin) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Organizaciones</h1>
        <p className={styles.subtitle}>
          Solo quien administra la plataforma crea y mantiene organizaciones.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Organizaciones</h1>
        <p className={formStyles.caption}>
          Tenants del SaaS (universidades, empresas, operadores). Una organización que
          se crea aquí no es miembro de ninguna otra. El alta manual y la importación
          conviven: elige cada vez cuál usar.
        </p>
      </div>

      {error && (
        <div className={listStyles.error} role="alert">
          {error}
        </div>
      )}
      {notice && (
        <p className={formStyles.notice} role="status">
          {notice}
        </p>
      )}

      <ListFilters etiqueta="Buscar organizaciones">
        <Input
          id="orgs-buscar"
          label="Buscar por nombre o tipo"
          type="search"
          size="compact"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
      </ListFilters>

      {loading ? (
        <div className={listStyles.loading}>Cargando organizaciones…</div>
      ) : (
        <>
          <p className={listStyles.recuento}>
            {visibles.length === 1 ? '1 organización' : `${visibles.length} organizaciones`}
            {busqueda.trim() && ` de ${rows.length}`}
          </p>
          {visibles.length === 0 && !busqueda ? (
            <EmptyState
              headingLevel={2}
              icon={<Building2 aria-hidden="true" focusable="false" />}
              title="Ninguna organización dada de alta"
              description="Da de alta la primera aquí abajo y luego acciona en ella."
            >
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  document.querySelector('form')?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                Ir al formulario de alta
              </Button>
            </EmptyState>
          ) : visibles.length === 0 ? (
            <EmptyState
              headingLevel={2}
              icon={<Building2 aria-hidden="true" focusable="false" />}
              title="Ninguna organización coincide"
              description={`Ninguna organización tiene «${busqueda}» en su nombre o tipo.`}
            >
              <Button
                type="button"
                variant="secondary"
                onClick={() => setBusqueda('')}
              >
                Ver todas
              </Button>
            </EmptyState>
          ) : (
            <div className={listStyles.list}>
              <table className={listStyles.table}>
                <thead>
                  <tr>
                    <th scope="col">Organización</th>
                    <th scope="col">Tipo</th>
                    {/*
                     * Aquí hubo una columna «Estado» que decía «Activa» a
                     * todas, escrita a mano (#273). No hay dato que la
                     * sostenga: la tabla `organization` no tiene estado
                     * (0001_identity_core.sql:47) y `GET /admin/organizations`
                     * devuelve sólo id, nombre y tipo. Afirmar un estado que
                     * no se consulta es peor que no mostrarlo; si algún día
                     * una organización puede suspenderse, la columna vuelve
                     * leyendo ese campo.
                     */}
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((o) => (
                    <tr key={o.organizationId}>
                      <td data-label="Organización">
                        <a
                          href={`/admin/organizations/${o.organizationId}`}
                          className={listStyles.titleLink}
                        >
                          {o.organizationName}
                        </a>
                      </td>
                      <td data-label="Tipo">{organizationKindLabel(o.kind)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <form
        className={formStyles.form}
        onSubmit={onCreateOrganization}
      >
        <h2 className={styles.title}>Dar de alta organización</h2>
        <p className={formStyles.caption}>
          Nombre legal (2-200 caracteres), tipo (universidad, empresa, estado, operador),
          y opcionalmente la comuna donde está ubicada.
        </p>
        <RequiredLegend />

        <Input
          id="org-legal-name"
          label="Nombre legal"
          value={legalName}
          onChange={(e) => setLegalName(e.target.value)}
          maxLength={200}
          required
        />
        <Select
          id="org-kind"
          label="Tipo"
          value={kind}
          onChange={(e) =>
            setKind(e.target.value as 'universidad' | 'empresa' | 'estado' | 'operador')
          }
          options={[
            { value: 'universidad', label: 'Universidad' },
            { value: 'empresa', label: 'Empresa' },
            { value: 'estado', label: 'Estado' },
            { value: 'operador', label: 'Operador' },
          ]}
        />
        {comunas.length > 0 ? (
          <Combobox
            id="org-comuna"
            label="Comuna (opcional)"
            placeholder="Escribe el nombre de la comuna"
            options={comunas}
            value={comunaCut}
            onValueChange={setComunaCut}
            clearable
          />
        ) : (
          <p className={styles.subtitle}>
            No se pudo cargar el catálogo de comunas. Puedes dar de alta la
            organización igual; quedará sin ubicar.
          </p>
        )}

        <div className={formStyles.actions}>
          <Button type="submit" loading={creando}>
            Dar de alta organización
          </Button>
        </div>
      </form>

      <ImportarOrganizaciones
        alAplicar={() => {
          reload();
        }}
      />
    </div>
  );
}
