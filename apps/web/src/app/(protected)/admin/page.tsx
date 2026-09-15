/**
 * Administración de plataforma (C-16). No es un rol de membresía.
 */

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Input, Select } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import {
  createOrganization,
  listOrganizations,
  type PlatformOrganization,
} from '@/services/platform';
import { AiUsagePanel } from '@/components/AiUsagePanel';
import styles from '../needs/page.module.css';
import listStyles from '@/components/NeedsList.module.css';
import formStyles from '../needs/[id]/page.module.css';

export default function PlatformAdminPage() {
  const { session, loading, actAsOrganization } = useSession();
  const [orgs, setOrgs] = useState<PlatformOrganization[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [legalName, setLegalName] = useState('');
  const [kind, setKind] = useState<'universidad' | 'empresa' | 'estado' | 'operador'>('empresa');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!session?.platformAdmin) return;
    listOrganizations()
      .then((rows) => {
        setOrgs(rows);
        setError(null);
      })
      .catch((err) => {
        setError(
          err instanceof Error ? err.message : 'No se pudieron cargar las organizaciones.',
        );
      });
  }, [session?.platformAdmin]);

  if (loading) {
    return <div className={styles.loading}>Cargando…</div>;
  }

  if (!session?.platformAdmin) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Plataforma</h1>
        <p className={styles.subtitle}>
          Esta pantalla es de quien administra la plataforma. Si el puesto está
          libre, reclámalo desde Inicio.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Plataforma</h1>
        <p className={formStyles.caption}>
          Capacidad de operación del SaaS, no un cuarto rol territorial. Actuar
          en una organización no inventa membresía. El alta de tenant no siembra
          GORE, CORFO ni SERCOTEC. Guardar no publica.
        </p>
      </div>

      <p className={styles.subtitle}>
        <Link href="/admin/users">Ir al mantenedor de personas</Link>
        {/* El remoto borraba SOLO el enlace a /memberships de este parrafo y dejaba
            la pantalla en pie: supresion sin sentido. Se conserva HEAD entero.
            Aviso: este ENLACE no lo mide nadie. Los specs entran por URL
            (m01-sustitucion.spec.ts:69,86,124 hacen goto("/memberships")), y
            accesibilidad/pantallas tambien. Borrarlo saldria verde. */}
        {' · '}
        <Link href="/memberships">Membresías del contexto activo</Link>
        {' · '}
        {/* VT-M12-RF-005: el panel vive en esta misma página (#139 eliminó
            /admin/ai-usage porque tumba el mapeo lambda de Vercel). */}
        <a href="#consumo-ia">Consumo de IA</a>
        {' · '}
        {/* VT-M13-RF-005. «Matching con empresas» necesita una ruta hasta la
            ficha de una empresa; hasta ahora el único listado de organizaciones
            exigía `platform.admin`. */}
        <Link href="/organizations">Directorio de organizaciones</Link>
      </p>

      <section id="consumo-ia" aria-labelledby="titulo-consumo-ia" className={formStyles.form}>
        <h2 id="titulo-consumo-ia" className={styles.title}>
          Consumo de IA
        </h2>
        <p className={formStyles.caption}>
          Lo que ha gastado esta organización, por agente. Sale del registro de
          interacciones (sólo lectura). Los tokens no informados no se pintan como
          cero.
        </p>
        <AiUsagePanel />
      </section>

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

      <form
        className={formStyles.form}
        onSubmit={async (e) => {
          e.preventDefault();
          setCreating(true);
          setError(null);
          setNotice(null);
          try {
            const created = await createOrganization({ legalName, kind });
            setOrgs((prev) =>
              [...prev, created].sort((a, b) =>
                a.organizationName.localeCompare(b.organizationName, 'es'),
              ),
            );
            setLegalName('');
            setNotice(
              `${created.organizationName} quedó dada de alta. Actúa en ella y asigna membresías. No se publica nada.`,
            );
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : 'No se pudo dar de alta la organización.',
            );
          } finally {
            setCreating(false);
          }
        }}
      >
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
        <div className={formStyles.actions}>
          <Button type="submit" loading={creating}>
            Dar de alta organización
          </Button>
        </div>
      </form>

      {orgs.length === 0 ? (
        <p className={styles.subtitle}>
          No hay organizaciones. Da de alta la primera para poder actuar en un
          tenant.
        </p>
      ) : null}

      <div className={listStyles.list}>
        <table className={listStyles.table}>
          <thead>
            <tr>
              <th scope="col">Organización</th>
              <th scope="col">Tipo</th>
              <th scope="col">Acción</th>
            </tr>
          </thead>
          <tbody>
            {orgs.map((o) => (
              <tr key={o.organizationId}>
                <td data-label="Organización">{o.organizationName}</td>
                <td data-label="Tipo">{o.kind}</td>
                <td data-label="Acción">
                  <Button
                    type="button"
                    variant="secondary"
                    size="compact"
                    loading={busy === o.organizationId}
                    onClick={async () => {
                      setBusy(o.organizationId);
                      setError(null);
                      try {
                        await actAsOrganization(o.organizationId);
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : 'No se pudo actuar en esa organización.',
                        );
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    Actuar aquí
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
