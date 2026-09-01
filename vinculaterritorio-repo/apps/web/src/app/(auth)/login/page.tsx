/**
 * LoginPage — S-001. En local el mock OIDC exige elegir persona del corpus
 * (T-QA / data/roles.md §3). Cada botón envía login_hint; sin hint el IdP
 * muestra el picker HTML.
 */

'use client';

import styles from './page.module.css';

const PERSONAS = [
  {
    hint: 'google-oauth2|123456',
    label: 'María Fuentes',
    detail: 'UnACh · ST Ñuble',
  },
  {
    hint: 'google-oauth2|rodrigo',
    label: 'Rodrigo Pérez',
    detail: 'Agrícola Las Vegas',
  },
  {
    hint: 'google-oauth2|carla',
    label: 'Carla Muñoz',
    detail: 'Universidad del Biobío',
  },
] as const;

export default function LoginPage() {
  const handleLogin = (hint: string) => {
    window.location.href = `/api/v1/auth/login?login_hint=${encodeURIComponent(hint)}`;
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1 className={styles.title}>VinculaTerritorio</h1>
          <p className={styles.subtitle}>Necesidades del territorio · Región de Ñuble</p>
        </div>

        <div className={styles.content}>
          <p className={styles.description}>
            Entorno local Ñuble: elige con qué persona del corpus ingresas.
            En producción esto será tu cuenta institucional.
          </p>

          <div className={styles.personas}>
            {PERSONAS.map((p) => (
              <button
                key={p.hint}
                type="button"
                onClick={() => handleLogin(p.hint)}
                className={styles.button}
                aria-label={`Ingresar como ${p.label}`}
              >
                <span className={styles.buttonText}>{p.label}</span>
                <span className={styles.personaDetail}>{p.detail}</span>
              </button>
            ))}
          </div>
        </div>

        <div className={styles.footer}>
          <p className={styles.legal}>
            Al acceder, aceptas los{' '}
            <a href="#terms" className={styles.link}>
              términos de servicio
            </a>{' '}
            y la{' '}
            <a href="#privacy" className={styles.link}>
              política de privacidad
            </a>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
