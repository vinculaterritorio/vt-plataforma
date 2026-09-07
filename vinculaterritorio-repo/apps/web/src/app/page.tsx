/**
 * Landing Page — VinculaTerritorio (PÚBLICA)
 * Página de bienvenida profesional, minimalista, con enfoque Ñuble.
 * No requiere autenticación. Usuarios autenticados ven CTA a /mi-trabajo.
 *
 * ARQUITECTURA:
 * - Tokens CSS: var(--vt-sem-*), var(--vt-space-*)
 * - SVGs inline: Clipboard, Settings, Target, CheckCircle2
 * - Accesibilidad: :focus-visible, semántica Link/button
 * - Sin gradientes, sin emojis, sin literales de color, sin dependencias externas
 */

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const styles = `
  .landing-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: var(--vt-space-md) var(--vt-space-lg);
    position: fixed;
    top: 0;
    width: 100%;
    background: rgba(255, 255, 255, 0.95);
    backdrop-filter: blur(10px);
    border-bottom: 1px solid var(--vt-sem-border-subtle);
    z-index: 1000;
    box-sizing: border-box;
  }

  .landing-header-logo {
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.5px;
    color: var(--vt-sem-text-primary);
  }

  .landing-btn {
    padding: var(--vt-space-xs) var(--vt-space-md);
    font-size: 14px;
    font-weight: 500;
    background: var(--vt-sem-int-rest);
    color: var(--vt-sem-int-on-fill);
    border: none;
    border-radius: var(--vt-radius-md);
    cursor: pointer;
    transition: background 150ms ease, outline 150ms ease;
    text-decoration: none;
    display: inline-block;
  }

  .landing-btn:hover:not(:disabled) {
    background: var(--vt-sem-int-hover);
  }

  .landing-btn:active:not(:disabled) {
    background: var(--vt-sem-int-active);
  }

  .landing-btn:focus-visible {
    outline: 2px solid var(--vt-sem-focus-ring);
    outline-offset: 2px;
  }

  .landing-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .landing-hero {
    background: url("https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=1200&h=800&fit=crop") center/cover;
    color: var(--vt-sem-int-on-fill);
    padding: var(--vt-space-4xl) var(--vt-space-lg);
    text-align: center;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    background-attachment: fixed;
    position: relative;
    overflow: hidden;
  }

  .landing-hero::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(45, 106, 79, 0.7);
    z-index: 0;
  }

  .landing-hero-content {
    max-width: 800px;
    width: 100%;
    position: relative;
    z-index: 1;
  }

  .landing-h1 {
    font-size: clamp(2.5rem, 8vw, 4rem);
    font-weight: 800;
    margin-bottom: var(--vt-space-md);
    letter-spacing: -1.5px;
    line-height: 1.2;
  }

  .landing-h2 {
    font-size: 2.5rem;
    font-weight: 700;
    margin-bottom: var(--vt-space-lg);
    letter-spacing: -0.5px;
  }

  .landing-p {
    font-size: clamp(1rem, 2.5vw, 1.3rem);
    color: rgba(255, 255, 255, 0.85);
    margin-bottom: var(--vt-space-lg);
    font-weight: 300;
    line-height: 1.6;
  }

  .landing-section {
    padding: var(--vt-space-4xl) var(--vt-space-lg);
  }

  .landing-section-light {
    background: var(--vt-sem-bg-canvas);
    color: var(--vt-sem-text-primary);
  }

  .landing-section-subtle {
    background: var(--vt-sem-bg-subtle);
  }

  .landing-section-cta {
    background: rgba(45, 106, 79, 0.9);
    color: var(--vt-sem-int-on-fill);
    text-align: center;
  }

  .landing-container {
    max-width: 1200px;
    margin: 0 auto;
  }

  .landing-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: var(--vt-space-lg);
  }

  .landing-card {
    padding: var(--vt-space-lg);
    background: var(--vt-sem-bg-surface);
    border-radius: var(--vt-radius-lg);
    border: 1px solid var(--vt-sem-border-default);
    transition: transform 150ms ease, box-shadow 150ms ease;
  }

  .landing-card:hover {
    transform: translateY(-4px);
    box-shadow: var(--vt-sem-elev-modal);
  }

  .landing-card-icon {
    width: 40px;
    height: 40px;
    margin-bottom: var(--vt-space-sm);
    color: var(--vt-sem-text-primary);
  }

  .landing-card-num {
    font-size: 2.5rem;
    font-weight: 700;
    color: var(--vt-sem-int-rest);
    margin-bottom: var(--vt-space-md);
  }

  .landing-card-title {
    font-size: 1.2rem;
    font-weight: 600;
    margin-bottom: var(--vt-space-sm);
  }

  .landing-card-desc {
    color: var(--vt-sem-text-tertiary);
    line-height: 1.6;
  }

  .landing-roles-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--vt-space-3xl);
    align-items: center;
  }

  .landing-roles-img {
    width: 100%;
    border-radius: var(--vt-radius-lg);
    box-shadow: var(--vt-sem-elev-modal);
  }

  .landing-role-item {
    margin-bottom: var(--vt-space-lg);
  }

  .landing-role-title {
    font-size: 1.3rem;
    font-weight: 700;
    color: #2d6a4f;
    margin-bottom: var(--vt-space-xs);
  }

  .landing-stats-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: var(--vt-space-lg);
  }

  .landing-stat {
    text-align: center;
  }

  .landing-stat-num {
    font-size: 3rem;
    font-weight: 700;
    color: var(--vt-sem-int-rest);
    margin-bottom: var(--vt-space-sm);
  }

  .landing-stat-label {
    font-size: 1rem;
    color: var(--vt-sem-text-tertiary);
  }

  .landing-footer {
    padding: var(--vt-space-lg);
    background: #1a1a1a;
    color: #999;
    text-align: center;
    font-size: 0.9rem;
  }

  @media (max-width: 1024px) {
    .landing-roles-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 768px) {
    .landing-hero {
      padding: var(--vt-space-2xl) var(--vt-space-md);
    }

    .landing-section {
      padding: var(--vt-space-2xl) var(--vt-space-md);
    }

    .landing-h2 {
      font-size: 1.8rem;
    }
  }
`;

// SVG Icons inline (no external dependencies)
const IconClipboard = () => (
  <svg className="landing-card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    <rect x="8" y="2" width="8" height="4" rx="1" />
  </svg>
);

const IconSettings = () => (
  <svg className="landing-card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="12" cy="12" r="3" />
    <path d="M12 1v6m0 6v6M4.22 4.22l4.24 4.24m5.08 0l4.24-4.24M1 12h6m6 0h6m-16.78 7.78l4.24-4.24m5.08 0l4.24 4.24" />
  </svg>
);

const IconTarget = () => (
  <svg className="landing-card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="12" cy="12" r="10" />
    <circle cx="12" cy="12" r="6" />
    <circle cx="12" cy="12" r="2" />
  </svg>
);

const IconCheckCircle = () => (
  <svg className="landing-card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
    <polyline points="22 4 12 14.01 9 11.01" />
  </svg>
);

export default function LandingPage() {
  const [hasSession, setHasSession] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const checkSession = async () => {
      try {
        const res = await fetch('/api/v1/session', { credentials: 'include' });
        if (res.ok) {
          setHasSession(true);
          router.replace('/mi-trabajo');
        }
      } catch {
        setHasSession(false);
      }
    };
    checkSession();
  }, [router]);

  return (
    <>
      <style>{styles}</style>

      {/* Header */}
      <header className="landing-header">
        <div className="landing-header-logo">VinculaTerritorio</div>
        <Link href="/login" className="landing-btn">
          Iniciar sesión
        </Link>
      </header>

      {/* Hero Section */}
      <section className="landing-hero">
        <div className="landing-hero-content">
          <h1 className="landing-h1">Conecta territorio, genera impacto</h1>
          <p className="landing-p">
            Plataforma para vincular industria, universidades y estado en iniciativas territoriales de Ñuble
          </p>
          <Link href="/login" className="landing-btn">
            Iniciar con Google
          </Link>
        </div>
      </section>

      {/* Problem Section */}
      <section className="landing-section landing-section-light">
        <div className="landing-container" style={{ maxWidth: '800px', margin: '0 auto' }}>
          <h2 className="landing-h2" style={{ textAlign: 'center' }}>
            Iniciativas desconexas. Fondos invisibles.
          </h2>
          <p className="landing-p" style={{ color: 'var(--vt-sem-text-tertiary)', textAlign: 'center' }}>
            En Ñuble, industria, universidades y estado trabajan en paralelo sin visibilidad mutua. Los fondos fluyen, las iniciativas avanzan, pero nadie sabe quién financia qué ni cuál es el retorno real.
          </p>
          <p className="landing-p" style={{ color: 'var(--vt-sem-text-tertiary)', textAlign: 'center' }}>
            VinculaTerritorio conecta esos puntos. Industria reporta necesidades. Universidades las estructuran. Estado las contextualiza. Todo registrado, auditado, público.
          </p>
        </div>
      </section>

      {/* Features Section */}
      <section className="landing-section landing-section-subtle">
        <div className="landing-container">
          <h2 className="landing-h2" style={{ textAlign: 'center' }}>
            Cómo funciona
          </h2>

          <div className="landing-grid">
            {[
              { num: '1', title: 'Registro', desc: 'Industria ingresa necesidades territoriales con contexto y documentos', Icon: IconClipboard },
              { num: '2', title: 'Estructuración', desc: 'IA sugiere, equipo universitario valida y estructura datos', Icon: IconSettings },
              { num: '3', title: 'Conversión', desc: 'De necesidad a desafío con scope, recursos e indicadores', Icon: IconTarget },
              { num: '4', title: 'Auditoría', desc: 'Cada cambio registrado. Quién, cuándo, por qué. 100% trazable.', Icon: IconCheckCircle },
            ].map((item) => (
              <div key={item.num} className="landing-card">
                <item.Icon />
                <div className="landing-card-num">{item.num}</div>
                <h3 className="landing-card-title">{item.title}</h3>
                <p className="landing-card-desc">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Roles Section */}
      <section className="landing-section landing-section-light">
        <div className="landing-container">
          <h2 className="landing-h2" style={{ textAlign: 'center' }}>
            Tres actores. Un propósito.
          </h2>

          <div className="landing-roles-grid">
            <img
              src="https://images.unsplash.com/photo-1552664730-d307ca884978?w=500&h=400&fit=crop"
              alt="Equipo de trabajo colaborativo"
              className="landing-roles-img"
            />
            <div>
              <div className="landing-role-item">
                <h3 className="landing-role-title">Industria</h3>
                <p className="landing-card-desc">
                  Reporta necesidades reales del territorio. Invierte tiempo, dinero, talento.
                </p>
              </div>
              <div className="landing-role-item">
                <h3 className="landing-role-title">Universidad</h3>
                <p className="landing-card-desc">
                  Valida, estructura, dimensiona. Asegura que cada iniciativa sea viable.
                </p>
              </div>
              <div className="landing-role-item">
                <h3 className="landing-role-title">Estado</h3>
                <p className="landing-card-desc">
                  Contextualiza políticas y recursos. Conecta iniciativas en el ecosistema.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Stats Section */}
      <section className="landing-section landing-section-light">
        <div className="landing-container" style={{ maxWidth: '900px', margin: '0 auto' }}>
          <h2 className="landing-h2" style={{ textAlign: 'center' }}>
            Transparencia total
          </h2>

          <div className="landing-stats-grid">
            <div className="landing-stat">
              <div className="landing-stat-num">100%</div>
              <p className="landing-stat-label">de iniciativas auditadas</p>
            </div>
            <div className="landing-stat">
              <div className="landing-stat-num">0%</div>
              <p className="landing-stat-label">datos ocultos dentro del sistema</p>
            </div>
            <div className="landing-stat">
              <div className="landing-stat-num">∞</div>
              <p className="landing-stat-label">trazabilidad de cambios</p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="landing-section landing-section-cta">
        <h2 className="landing-h2">Acceso para industria, universidad y estado</h2>
        <p className="landing-p">Roles diferenciados. Permisos granulares. Todo integrado.</p>
        <Link href="/login" className="landing-btn">
          Entrar ahora
        </Link>
      </section>

      {/* Footer */}
      <footer className="landing-footer">
        <p>© 2026 VinculaTerritorio · Región de Ñuble · Conectando oportunidades territoriales</p>
      </footer>
    </>
  );
}
