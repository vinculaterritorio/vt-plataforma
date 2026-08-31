/**
 * LoginPage — S-001 (Autenticación y sesión)
 * Public route (no authentication required)
 * Displays "Acceder con Google" button that initiates OAuth2 PKCE flow
 */

'use client';

import styles from './page.module.css';

export default function LoginPage() {
  const handleLogin = () => {
    // Redirect to backend OAuth2 login endpoint
    // Backend will handle PKCE generation and redirect to OIDC provider
    window.location.href = '/api/v1/auth/login';
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1 className={styles.title}>VinculaTerritorio</h1>
          <p className={styles.subtitle}>Gestión de necesidades y desafíos</p>
        </div>

        <div className={styles.content}>
          <p className={styles.description}>
            Accede con tu cuenta para comenzar
          </p>

          <button
            onClick={handleLogin}
            className={styles.button}
            aria-label="Acceder con Google"
          >
            <span className={styles.buttonText}>Acceder con Google</span>
          </button>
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
