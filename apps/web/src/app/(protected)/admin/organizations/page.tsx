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
import { TIPOS_DE_ORGANIZACION, type TipoDeOrganizacion } from '@vt/contracts';
import {
  listOrganizations,
  createOrganization,
  type PlatformOrganization,
} from '@/services/platform';
import { getComunas, getRegiones } from '@/services/territorio';
import { ImportarOrganizaciones } from '@/components/ImportarOrganizaciones';
import { Building2 } from 'lucide-react';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import { NotaDelMinimo, avisoDelMinimo, esCorto } from '@/components/NotaDelMinimo';
import { MIN_NOMBRE_LEGAL_ORGANIZACION } from '@vt/contracts';
import styles from '../../needs/page.module.css';
import listStyles from '@/components/NeedsList.module.css';
import formStyles from '../../needs/[id]/page.module.css';

export default function PlatformOrganizationsPage() {
  const { session, loading: sessionLoading } = useSession();
  const [rows, setRows] = useState<PlatformOrganization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /**
   * El listado no se pudo leer. Es una RAMA, no un aviso encima (#310): antes
   * se pintaban a la vez el error, «0 organizaciones» y «Ninguna organización
   * dada de alta», y alguien daba de alta una que ya existía. `error` queda
   * para lo que falla al dar de alta.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');

  // Alta de organización
  const [legalName, setLegalName] = useState('');
  const [kind, setKind] = useState<TipoDeOrganizacion>('empresa');
  // `undefined` = todavía no sé; `null` = no se pudo cargar; lista = respuesta.
  // Antes era `[]` para los tres casos y el formulario decía «No se pudo cargar
  // el catálogo de comunas» también MIENTRAS cargaba.
  const [comunas, setComunas] = useState<
    { value: string; label: string }[] | null | undefined
  >(undefined);
  const [comunaCut, setComunaCut] = useState('');
  const [creando, setCreando] = useState(false);

  const reload = useCallback(async () => {
    try {
      setLoading(true);
      const result = await listOrganizations();
      setRows(result);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
  }, []);

  /** El catálogo de comunas para el formulario de alta. */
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
    if (!session?.platformAdmin) {
      setLoading(false);
      return;
    }
    cargarComunas();
    reload();
  }, [session?.platformAdmin, reload, cargarComunas]);

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((o) =>
      o.organizationName.toLowerCase().includes(q) ||
      o.kind.toLowerCase().includes(q),
    );
  }, [rows, busqueda]);

  /** Recortado, como lo mide `POST /admin/organizations`. */
  const nombreCorto = esCorto(legalName, MIN_NOMBRE_LEGAL_ORGANIZACION);

  async function onCreateOrganization(e: React.FormEvent) {
    e.preventDefault();
    /*
     * Un alta a la vez (#338). El botón en `loading` ya no es un `disabled`
     * nativo —conserva el foco— y se niega a activarse otra vez, también ante
     * el Enter desde un campo; pero un envío que no pase por él
     * (`requestSubmit()`) llegaría hasta aquí, y aquí se escribe.
     */
    if (creando) return;
    // El botón está apagado por debajo del mínimo; si el envío llega igual (uno
    // programático), se dice qué falta y no se viaja al API por un 400 seguro (#280).
    if (nombreCorto) {
      setError(avisoDelMinimo('El nombre legal', MIN_NOMBRE_LEGAL_ORGANIZACION));
      return;
    }
    setCreando(true);
    setError(null);
    try {
      const created = await createOrganization({
        legalName: legalName.trim(),
        kind,
        comunaCut: comunaCut || null,
      });
      setRows((prev) =>
        [...prev, created].sort((a, b) =>
          a.organizationName.localeCompare(b.organizationName, 'es'),
        ),
      );
      /*
       * Con el nombre vacío el botón vuelve a ser un `disabled` nativo, y si el
       * foco estaba en él lo suelta: caía a <body> (medido en Chromium, #338).
       * El formulario queda listo para otra alta, así que el foco pasa a su
       * primer campo ANTES de vaciarlo; el resultado lo anuncia `role="status"`.
       */
      const conFoco = document.activeElement;
      if (conFoco instanceof HTMLButtonElement && conFoco.type === 'submit') {
        document.getElementById('org-legal-name')?.focus();
      }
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

  // Sólo la PRIMERA carga de sesión tapa: cambiar de contexto no desmonta.
  if (sessionLoading && !session) {
    return <Cargando />;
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

      {/* Rama única: cargando / fallo / vacío / datos. Nunca dos a la vez. */}
      {loading ? (
        <Cargando>Cargando organizaciones…</Cargando>
      ) : fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar las organizaciones."
          detalle={fallo.detalle}
          onReintentar={() => void reload()}
        />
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
          Nombre legal (entre {MIN_NOMBRE_LEGAL_ORGANIZACION} y 200 caracteres), tipo
          (universidad, empresa, estado, operador), y opcionalmente la comuna donde está
          ubicada.
        </p>
        <RequiredLegend />

        <Input
          id="org-legal-name"
          label="Nombre legal"
          value={legalName}
          onChange={(e) => setLegalName(e.target.value)}
          maxLength={200}
          required
          aria-describedby={nombreCorto ? 'org-legal-name-minimo' : undefined}
        />
        {nombreCorto && (
          <NotaDelMinimo
            id="org-legal-name-minimo"
            minimo={MIN_NOMBRE_LEGAL_ORGANIZACION}
            para="dar de alta la organización"
          />
        )}
        <Select
          id="org-kind"
          label="Tipo"
          value={kind}
          onChange={(e) =>
            setKind(e.target.value as TipoDeOrganizacion)
          }
          // Los tipos del contrato (el CHECK de organization.kind), con su
          // etiqueta. Escrita a mano, esta lista se quedó en cuatro y la
          // organización territorial no se podía dar de alta (#469).
          options={TIPOS_DE_ORGANIZACION.map((tipo) => ({
            value: tipo,
            label: organizationKindLabel(tipo),
          }))}
        />
        {comunas === undefined ? (
          <Cargando variante="linea">Cargando el catálogo de comunas…</Cargando>
        ) : comunas === null ? (
          <FalloDeCarga
            tono="nota"
            que="No se pudo cargar el catálogo de comunas, así que el selector de comuna no está disponible ahora. Puedes dar de alta la organización igual; quedará sin ubicar."
            onReintentar={cargarComunas}
          />
        ) : comunas.length === 0 ? (
          <p className={styles.subtitle}>
            El catálogo de comunas está vacío: la organización quedará sin ubicar.
          </p>
        ) : (
          <Combobox
            id="org-comuna"
            label="Comuna (opcional)"
            placeholder="Escribe el nombre de la comuna"
            options={comunas}
            value={comunaCut}
            onValueChange={setComunaCut}
            clearable
          />
        )}

        <div className={formStyles.actions}>
          <Button
            type="submit"
            loading={creando}
            disabled={nombreCorto}
            aria-describedby={nombreCorto ? 'org-legal-name-minimo' : undefined}
          >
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
