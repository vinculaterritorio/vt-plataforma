/**
 * Consumo de IA — VT-M12-RF-005, la mitad de lectura.
 *
 * ─── Por qué vive bajo /admin y no en otro sitio ────────────────────────────
 *
 * La policy que protege el endpoint es `audit.view`: no es una pantalla de
 * trabajo, es una de control. Ponerla dentro de una necesidad o de un proyecto
 * la habría atado a un sujeto, y la pregunta que responde —«cuánto se está
 * gastando y en qué»— no es de ningún sujeto en particular.
 *
 * ─── Lo que esta página NO hace, y es deliberado ────────────────────────────
 *
 * NO comprueba `session.platformAdmin`. `audit.view` la tiene cualquier rol del
 * catálogo con contexto activo (policy.guard.ts), y un administrador de
 * plataforma que sólo actúa como una organización también: es una de las tres
 * lecturas que el modo act-as permite. Exigir aquí `platformAdmin` habría
 * cerrado la pantalla a los tres roles que sí pueden leerla —y esconder algo
 * que el API concede no es un control, es una avería—. Quien no pueda ve el
 * mensaje del API tal cual, que explica la regla mejor que esta pantalla.
 *
 * Queda un hueco real y está en el informe: `SideNav.tsx` es archivo compartido
 * y no lleva entrada a esta ruta. Hoy se llega desde /admin —donde el enlace sí
 * se pudo poner— y por dirección directa. Sin el ítem de navegación, para un
 * gestor institucional la pantalla existe y no se encuentra, que es la misma
 * clase de defecto que esta tarea vino a arreglar.
 */

'use client';

import Link from 'next/link';
import { AiUsagePanel } from '@/components/AiUsagePanel';
import styles from '../../needs/page.module.css';
import formStyles from '../../needs/[id]/page.module.css';

export default function AiUsagePage() {
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Consumo de IA</h1>
        <p className={formStyles.caption}>
          Lo que ha gastado esta organización, por agente. Sale del registro de
          interacciones, que no se edita ni se borra: la aplicación sólo puede
          leerlo y añadirle filas.
        </p>
      </div>

      <p className={formStyles.caption}>
        <Link href="/admin">Volver a Plataforma</Link>
      </p>

      <AiUsagePanel />

      <p className={formStyles.caption}>
        Los tokens se guardan como los declara el proveedor. Cuando no los
        declara —con el proveedor en modo simulado, siempre— la celda dice{' '}
        <strong>«No informado»</strong> y no cero: no saber cuánto costó y que no
        costara nada son dos cosas distintas. Aquí no se convierte a dinero: el
        precio de un modelo cambia sin avisar y una cifra calculada con el de hoy
        miente mañana.
      </p>
    </div>
  );
}
