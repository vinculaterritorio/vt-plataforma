/**
 * Panel de plataforma — Ciclo 2
 * Pantalla de administración de plataforma con métricas, organizaciones y membresías.
 *
 * Se llama «Panel de plataforma» porque así la nombra el menú que lleva a ella
 * (`SideNav`). Hasta el 01-10-2026 el título decía «Admin Dashboard» y el error
 * llevaba el prefijo «Error:», en inglés los dos, en un producto en español
 * (#311). Y la tarjeta «Usuarios Activos» cuenta OTRA cosa: personas distintas
 * con alguna membresía (`COUNT(DISTINCT vt_identity_id) FROM membership`), sin
 * mirar si la membresía está activa ni si la persona ha entrado alguna vez.
 * Acceso: PLATFORM_ADMIN solamente
 *
 * Estructura:
 * - Header con breadcrumb
 * - 4 tarjetas de conteo bruto (Total Necesidades, Total Desafíos, Personas
 *   con membresía, Organizaciones). No son M-01…M-04: cada una lleva como pie
 *   la definición que manda el API (`definicion`, #315), no una escrita aquí.
 * - Tabla de organizaciones (nombre, tipo, miembros, necesidades)
 * - Tabla de membresías (org, usuario, rol, estado, acciones)
 * - Filtros: por rol, por organización, rango de fechas
 * - Responsive: 1440 / 1024 / 768 / 390
 */

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Select } from '@vt/ui';
import { Badge } from '@/components/Badge';
import { getRoleLabel } from '@/services/roles';
import { useSession } from '@/contexts/SessionContext';
import {
  getMetrics,
  listOrganizationsAudit,
  listMembershipsAudit,
  AVISO_TABLA_DE_PLATAFORMA,
  type PlatformMetrics,
  type AdminOrganization,
  type AdminMembership,
} from '@/services/platform';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import styles from './page.module.css';
import { ROLE_LABELS, rolesQueSePuedenDar } from '@/services/roles';

/**
 * Una cifra de plataforma con lo que cuenta.
 *
 * El pie es la `definicion` del servidor (#315): qué entra en el número —todas
 * las organizaciones, cualquier estado, desde el inicio—, en español llano.
 * Sin ella la tarjeta se leía como M-03 o M-02 y no lo es; a qué indicador NO
 * equivale viaja aparte (`definicion.noEquivaleA`) y aquí no se pinta: un
 * código del diccionario no le dice nada a quien mira la tarjeta. `pieCorto`
 * sólo queda para un API anterior a #315, que no la manda.
 *
 * El título es un <h3> porque las tarjetas cuelgan del <h2> «Conteos de la
 * plataforma». La estructura tarjeta > cabecera > h3 la usa el e2e de roles
 * para llegar de un título a su cifra.
 */
function TarjetaDeCifra({
  cifra,
  titulo,
  valor,
  definicion,
  pieCorto,
}: {
  cifra: string;
  titulo: string;
  valor: number;
  definicion?: string;
  pieCorto: string;
}) {
  return (
    <div className={styles.card} data-cifra={cifra}>
      <div className={styles.cardHeader}>
        <h3>{titulo}</h3>
      </div>
      <div className={styles.cardValue}>{valor}</div>
      {definicion ? (
        <p className={styles.cardDefinicion}>{definicion}</p>
      ) : (
        <div className={styles.cardCaption}>{pieCorto}</div>
      )}
    </div>
  );
}

export default function AdminDashboardPage() {
  const { session, loading } = useSession();
  const [metrics, setMetrics] = useState<PlatformMetrics | null>(null);
  const [organizations, setOrganizations] = useState<AdminOrganization[]>([]);
  /**
   * El aviso de la tabla de organizaciones. Decisión del dueño del 06-10-2026,
   * #282 (P-16): los recuentos por organización llevan el umbral small-N y los
   * suprimidos se escriben «No se muestra», nunca 0. Manda el texto del
   * servidor, que es quien aplica el umbral; si no lo trae, uno que no lo afirma.
   */
  const [avisoOperativo, setAvisoOperativo] = useState<string>(AVISO_TABLA_DE_PLATAFORMA);
  const [memberships, setMemberships] = useState<AdminMembership[]>([]);
  /**
   * La carga falló. Es una RAMA, no un aviso encima (#310): antes se pintaba el
   * error y, debajo, las dos tablas con «No hay organizaciones registradas» y
   * «No hay membresías registradas», que es falso si no se pudo preguntar.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [dataLoading, setDataLoading] = useState(true);
  /** Sube con «Reintentar»: vuelve a pedir las tres lecturas. */
  const [intento, setIntento] = useState(0);

  // Filtros
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [orgFilter, setOrgFilter] = useState<string>('');

  useEffect(() => {
    if (!session?.platformAdmin) return;

    const loadData = async () => {
      setDataLoading(true);
      try {
        const [metricsData, orgsData, membershipsData] = await Promise.all([
          getMetrics(),
          listOrganizationsAudit(),
          listMembershipsAudit(),
        ]);

        setMetrics(metricsData);
        setOrganizations(orgsData.data);
        setAvisoOperativo(orgsData.clasificacion?.aviso ?? AVISO_TABLA_DE_PLATAFORMA);
        setMemberships(membershipsData.data);
        setFallo(null);
      } catch (err) {
        setFallo({ detalle: detalleDelFallo(err) });
      } finally {
        setDataLoading(false);
      }
    };

    loadData();
  }, [session?.platformAdmin, intento]);

  /*
   * Los roles del filtro (#333, I-4). Con una organización elegida, sólo el rol
   * que corresponde a su tipo: es el único que ahí se puede dar. Sin
   * organización, los tres del catálogo, porque la tabla mezcla tipos.
   *
   * Una membresía anterior a la regla —con un rol que no es el de su tipo—
   * sigue saliendo en la tabla con «Todos»; no se esconde, sólo no tiene opción
   * propia en este selector.
   */
  const tipoDeLaOrganizacionFiltrada = organizations.find(
    (o) => o.organizationId === orgFilter,
  )?.kind;
  const rolesDelFiltro = orgFilter
    ? rolesQueSePuedenDar(tipoDeLaOrganizacionFiltrada)
    : Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }));

  // Filtrar membresías
  const filteredMemberships = memberships.filter((m) => {
    if (roleFilter && m.role !== roleFilter) return false;
    if (orgFilter && m.organizationId !== orgFilter) return false;
    return true;
  });

  // Sólo la PRIMERA carga de sesión tapa (#311): cambiar de contexto no desmonta.
  if (loading && !session) {
    return (
      <div className={styles.page}>
        <Cargando />
      </div>
    );
  }

  if (!session?.platformAdmin) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <nav className={styles.breadcrumb} aria-label="Ruta de navegación">
            <Link href="/needs">Inicio</Link>
            <span>Panel de plataforma</span>
          </nav>
          <h1>Panel de plataforma</h1>
        </div>
        {/* El mismo texto que `/admin`: dice de quién es y qué se puede hacer. */}
        <p>
          Esta pantalla es de quien administra la plataforma. Si necesitas ese
          acceso, pídeselo a quien la administra.
        </p>
      </div>
    );
  }

  if (fallo) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <nav className={styles.breadcrumb} aria-label="Ruta de navegación">
            <Link href="/needs">Inicio</Link>
            <span>Panel de plataforma</span>
          </nav>
          <h1>Panel de plataforma</h1>
        </div>
        <FalloDeCarga
          que="No se pudieron cargar los datos del panel."
          detalle={fallo.detalle}
          onReintentar={() => setIntento((n) => n + 1)}
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {/* Header */}
      <div className={styles.header}>
        <nav className={styles.breadcrumb} aria-label="Ruta de navegación">
          <Link href="/needs">Inicio</Link>
          <span>Panel de plataforma</span>
        </nav>
        <h1>Panel de plataforma</h1>
        <p className={styles.subtitle}>Administración global de la plataforma</p>
      </div>

      {/*
        * Las cuatro cifras, en su propia sección con título (#315).
        *
        * Las tarjetas llevan <h3>, y colgaban directamente del <h1>: un salto
        * de nivel que axe marca (`heading-order`) y que quien navega por
        * encabezados oye como una sección que falta. Faltaba de verdad: las
        * tablas de abajo tienen su <h2> y las cifras no tenían ninguno. No se
        * suben las tarjetas a <h2> porque «Organizaciones» ya es el <h2> de la
        * tabla, y dos encabezados iguales del mismo nivel no se distinguen.
        *
        * La sección entera espera a las cifras: un título sin nada debajo es
        * peor que no tenerlo.
        */}
      {!dataLoading && metrics && (
        <section className={styles.section} aria-labelledby="titulo-conteos">
          <h2 id="titulo-conteos">Conteos de la plataforma</h2>
          <div className={styles.metricsGrid}>
          <TarjetaDeCifra
            cifra="totalNeeds"
            titulo="Total Necesidades"
            valor={metrics.totalNeeds}
            definicion={metrics.definicion?.totalNeeds}
            pieCorto="necesidades registradas"
          />
          <TarjetaDeCifra
            cifra="totalChallenges"
            titulo="Total Desafíos"
            valor={metrics.totalChallenges}
            definicion={metrics.definicion?.totalChallenges}
            pieCorto="desafíos en plataforma"
          />
          <TarjetaDeCifra
            cifra="totalUsers"
            titulo="Personas con membresía"
            valor={metrics.totalUsers}
            definicion={metrics.definicion?.totalUsers}
            pieCorto="personas distintas con alguna membresía"
          />
          <TarjetaDeCifra
            cifra="totalOrganizations"
            titulo="Organizaciones"
            valor={metrics.totalOrganizations}
            definicion={metrics.definicion?.totalOrganizations}
            // Decía «tenants registrados»: jerga interna en un producto en español.
            pieCorto="organizaciones registradas"
          />
          </div>
        </section>
      )}

      {/* Organizations Table */}
      <div className={styles.section}>
        <h2>Organizaciones</h2>
        {/* #282 (dueño, 06-10-2026): con umbral small-N; dato operativo, no publicable. */}
        <p id="aviso-tabla-operativa" className={styles.subtitle}>
          {avisoOperativo}
        </p>
        {dataLoading ? (
          <Cargando>Cargando organizaciones…</Cargando>
        ) : (
          <div className={styles.tableContainer}>
            <table className={styles.table} aria-describedby="aviso-tabla-operativa">
              <thead>
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Miembros</th>
                  <th scope="col">Necesidades</th>
                </tr>
              </thead>
              <tbody>
                {organizations.length === 0 ? (
                  <tr>
                    <td colSpan={4} className={styles.empty}>
                      No hay organizaciones registradas
                    </td>
                  </tr>
                ) : (
                  organizations.map((org) => (
                    <tr key={org.organizationId}>
                      <td data-label="Nombre">
                        {/* No existe page `/admin/organizations/[id]` en main (L-109).
                            La ficha viva es `/organizations/[id]` (financiamiento / sujeto). */}
                        <Link href={`/organizations/${org.organizationId}`}>
                          {org.organizationName}
                        </Link>
                      </td>
                      <td data-label="Tipo">{org.kind}</td>
                      <td data-label="Miembros" className={styles.number}>
                        {org.totalMembers ?? 'No se muestra'}
                      </td>
                      <td data-label="Necesidades" className={styles.number}>
                        {org.totalNeeds ?? 'No se muestra'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Memberships Table with Filters */}
      <div className={styles.section}>
        <h2>Membresías</h2>

        {/*
          * Filtros con el Select de `@vt/ui`, no con dos `<select>` a mano.
          *
          * Eran los DOS ULTIMOS controles nativos del producto, y estaban justo
          * al lado de un `Button` del sistema: la misma barra mezclaba un boton
          * VT con dos desplegables del navegador. Su CSS local (`.select`)
          * escribia `border: 1px` y `outline: 2px/2px` en vez de
          * `--vt-border-hair`, `--vt-ring-width` y `--vt-ring-offset`; no tenia
          * estado deshabilitado ni de error; no respondia a la densidad —padding
          * fijo, sin `--vt-density-control`—; no llevaba chevron, asi que la
          * flecha la dibujaba el navegador y cambiaba de forma en cada sistema
          * operativo; y animaba con `transition: all`, que incluye la geometria.
          *
          * El Select del sistema trae los cinco estados, las dos densidades, el
          * chevron Lucide y su etiqueta propia. Los rotulos pierden los dos
          * puntos porque ahora son `label` del componente y no texto suelto.
          */}
        <div className={styles.filterBar}>
          <div className={styles.filterGroup}>
            <Select
              id="filter-role"
              label="Rol"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              options={[{ value: '', label: 'Todos' }, ...rolesDelFiltro]}
            />
          </div>

          <div className={styles.filterGroup}>
            <Select
              id="filter-org"
              label="Organización"
              value={orgFilter}
              onChange={(e) => {
                const elegida = e.target.value;
                setOrgFilter(elegida);
                // Si el rol filtrado no es uno de los de esa organización, el
                // filtro quedaría puesto sin poder verse en el selector.
                const tipo = organizations.find((o) => o.organizationId === elegida)?.kind;
                if (
                  elegida &&
                  roleFilter &&
                  !rolesQueSePuedenDar(tipo).some((r) => r.value === roleFilter)
                ) {
                  setRoleFilter('');
                }
              }}
              options={[
                { value: '', label: 'Todas' },
                ...organizations.map((org) => ({
                  value: org.organizationId,
                  label: org.organizationName,
                })),
              ]}
            />
          </div>

          {(roleFilter || orgFilter) && (
            <Button
              variant="tertiary"
              size="compact"
              onClick={() => {
                setRoleFilter('');
                setOrgFilter('');
              }}
            >
              Limpiar filtros
            </Button>
          )}
        </div>

        {/* Memberships Table */}
        {dataLoading ? (
          <Cargando>Cargando membresías…</Cargando>
        ) : (
          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Usuario</th>
                  <th scope="col">Organización</th>
                  <th scope="col">Rol</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Desde</th>
                </tr>
              </thead>
              <tbody>
                {filteredMemberships.length === 0 ? (
                  <tr>
                    <td colSpan={5} className={styles.empty}>
                      {roleFilter || orgFilter
                        ? 'No hay membresías que coincidan con los filtros'
                        : 'No hay membresías registradas'}
                    </td>
                  </tr>
                ) : (
                  filteredMemberships.map((m) => (
                    <tr key={m.membershipId}>
                      <td data-label="Usuario">{m.fullName}</td>
                      <td data-label="Organización">{m.organizationName}</td>
                      <td data-label="Rol">{getRoleLabel(m.role)}</td>
                      <td data-label="Estado">
                        <Badge status={m.status === 'active' ? 'converted' : 'archived'}>
                          {m.status === 'active' ? 'Activo' : 'Revocado'}
                        </Badge>
                      </td>
                      <td data-label="Desde" className={styles.date}>
                        {new Date(m.validFrom).toLocaleDateString('es-CL')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Summary */}
      <div className={styles.summary}>
        <p>
          Total de membresías mostradas: <strong>{filteredMemberships.length}</strong>
        </p>
      </div>
    </div>
  );
}
