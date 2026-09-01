/**
 * LoginPage — S-001. Un solo ingreso: Google OIDC (BFF, cookie HttpOnly).
 * Las personas del corpus C1 no viven aquí: están en Postgres (seed) y no
 * se enumeran en el cliente.
 */

'use client';

import styles from './page.module.css';

export default function LoginPage() {
  const startGoogle = () => {
    window.location.href = '/api/v1/auth/login';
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
            Ingresa con tu cuenta Google. La sesión queda en el servidor. Si es
            tu primer acceso, un gestor de tu organización debe asignarte una
            membresía antes de registrar o estructurar necesidades.
          </p>
          <button
            type="button"
            onClick={startGoogle}
            className={styles.button}
            aria-label="Ingresar con Google"
          >
            <span className={styles.buttonText}>Ingresar con Google</span>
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
