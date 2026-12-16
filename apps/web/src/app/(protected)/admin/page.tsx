/**
 * Administración de plataforma (C-16). No es un rol de membresía.
 *
 * El CRUD de organizaciones vive en `/admin/organizations`. Esta pantalla muestra
 * el consumo de IA y enlaces rápidos a los mantenedores (personas, organizaciones).
 */

'use client';

import Link from 'next/link';
import { useSession } from '@/contexts/SessionContext';
import { AiUsagePanel } from '@/components/AiUsagePanel';
import styles from '../needs/page.module.css';
import formStyles from '../needs/[id]/page.module.css';
import adminStyles from './page.module.css';
import { Cargando } from '@/components/Cargando';

export default function PlatformAdminPage() {
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando />;
  }

  if (!session?.platformAdmin) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Plataforma</h1>
        <p className={styles.subtitle}>
          Esta pantalla es de quien administra la plataforma. Si necesitas ese
          acceso, pídeselo a quien la administra.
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
        {' · '}
        <Link href="/admin/organizations">Ir al mantenedor de organizaciones</Link>
        {' · '}
        <Link href="/admin/practicas">Políticas de prácticas</Link>
        {' · '}
        <Link href="/admin/indicadores">Firma de indicadores</Link>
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

      {/* Esta sección repetía el `id` y el `aria-labelledby` de la de arriba
          («consumo-ia»): dos ids iguales en la página, y el ancla «Consumo de
          IA» con dos destinos. Lleva los suyos. */}
      <section
        id="accion-rapida"
        aria-labelledby="titulo-accion-rapida"
        className={adminStyles.seccionSiguiente}
      >
        <h2 id="titulo-accion-rapida" className={styles.title}>
          Acción rápida
        </h2>
        <p className={formStyles.caption}>
          Las operaciones de mantenimiento viven en sus pantallas dedicadas: usa
          los enlaces de arriba para crear personas, crear organizaciones e
          importar en lote.
        </p>
      </section>
    </div>
  );
}
