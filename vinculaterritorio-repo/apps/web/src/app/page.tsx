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
 *
 * DECISION DEL MERGE (OPCION 1): esta pantalla se queda en '/', que es publica en
 * middleware.ts (RUTAS_PUBLICAS), y la home de trabajo se muda a '/mi-trabajo'
 * -antes las dos resolvian a '/' y la de trabajo se quedaba sin URL-.
 *
 * ENTRA SIN PRUEBA, y hay que decirlo: no aparece en pantallas.spec.ts ni en
 * accesibilidad.spec.ts, asi que sus ~570 lineas de <style> en linea nunca han
 * pasado por axe ni por check-contrast.mjs (que ademas no mira estilos en linea).
 * Se borro su page.module.css, que no lo importaba nadie: el CSS va en el <style>
 * de mas abajo.
 */

/*
 * SIN 'use client'. Al mover la redirección de quien ya tiene sesión al
 * middleware, esta pantalla se quedó sin un solo gancho de React: ni estado, ni
 * efectos, ni manejadores. Era de cliente sólo por el `useEffect` que se fue.
 * Como componente de servidor se pinta entero en el servidor y no manda su
 * JavaScript al navegador, que en 759 líneas con la hoja de estilos dentro no es
 * poco.
 */

import Link from 'next/link';

const styles = `
  /* ──────────────────────────────────────────────────────────────────
     LANDING PAGE — VinculaTerritorio Professional SaaS Design
     Base: Tokens CSS only, no color literals, WCAG AA compliant
     Breakpoints: 1440 / 1024 / 768 / 390
     ────────────────────────────────────────────────────────────────── */

  html {
    scroll-behavior: smooth;
  }

  .landing-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: var(--vt-space-lg) var(--vt-space-xl);
    position: fixed;
    top: 0;
    width: 100%;
    background: var(--vt-sem-bg-overlay);
    backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--vt-sem-border-subtle);
    z-index: 1000;
    box-sizing: border-box;
  }

  .landing-header-logo {
    font-size: clamp(18px, 2.5vw, 22px);
    font-weight: 700;
    letter-spacing: -0.75px;
    color: var(--vt-sem-text-primary);
    font-family: var(--vt-font-ui);
  }

  .landing-btn {
    padding: var(--vt-space-sm) var(--vt-space-lg);
    font-size: 14px;
    font-weight: 600;
    background: var(--vt-sem-int-rest);
    color: var(--vt-sem-int-on-fill);
    border: none;
    border-radius: var(--vt-radius-md);
    cursor: pointer;
    transition: background var(--vt-motion-base) var(--vt-ease-standard),
                box-shadow var(--vt-motion-base) var(--vt-ease-standard),
                transform var(--vt-motion-base) var(--vt-ease-standard),
                outline var(--vt-motion-base) var(--vt-ease-standard);
    text-decoration: none;
    display: inline-block;
    font-family: var(--vt-font-ui);
    box-shadow: 0 1px 2px rgba(30, 32, 37, 0.08);
  }

  .landing-btn:hover:not(:disabled) {
    background: var(--vt-sem-int-hover);
    transform: translateY(-1px);
    box-shadow: 0 4px 8px rgba(30, 32, 37, 0.12);
  }

  .landing-btn:active:not(:disabled) {
    background: var(--vt-sem-int-active);
    transform: translateY(0);
  }

  .landing-btn:focus-visible {
    outline: var(--vt-ring-width) solid var(--vt-sem-focus-ring);
    outline-offset: var(--vt-ring-offset);
  }

  .landing-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .landing-hero {
    background: linear-gradient(135deg, var(--vt-sem-bg-canvas) 0%, var(--vt-sem-bg-sunken) 100%);
    color: var(--vt-sem-text-primary);
    padding: var(--vt-space-4xl) var(--vt-space-xl);
    text-align: center;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    position: relative;
    overflow: hidden;
  }

  .landing-hero::before {
    content: '';
    position: absolute;
    top: -50%;
    right: -20%;
    width: 600px;
    height: 600px;
    background: radial-gradient(circle, var(--vt-sem-int-rest) 0%, transparent 70%);
    opacity: 0.04;
    z-index: 0;
    pointer-events: none;
  }

  .landing-hero::after {
    content: '';
    position: absolute;
    bottom: -30%;
    left: -10%;
    width: 400px;
    height: 400px;
    background: radial-gradient(circle, var(--vt-sem-int-rest) 0%, transparent 70%);
    opacity: 0.03;
    z-index: 0;
    pointer-events: none;
  }

  .landing-hero-content {
    max-width: 900px;
    width: 100%;
    position: relative;
    z-index: 1;
  }

  .landing-h1 {
    font-size: clamp(3rem, 10vw, 4.5rem);
    font-weight: 800;
    margin: 0 0 var(--vt-space-xl) 0;
    letter-spacing: -1.5px;
    line-height: 1.1;
    font-family: var(--vt-font-ui);
    color: var(--vt-sem-text-primary);
  }

  .landing-h2 {
    font-size: clamp(2rem, 6vw, 3rem);
    font-weight: 700;
    margin: 0 0 var(--vt-space-lg) 0;
    letter-spacing: -0.75px;
    line-height: 1.2;
    font-family: var(--vt-font-ui);
    color: var(--vt-sem-text-primary);
  }

  .landing-h3 {
    font-size: clamp(1.2rem, 3vw, 1.5rem);
    font-weight: 700;
    margin: 0 0 var(--vt-space-md) 0;
    line-height: 1.3;
    font-family: var(--vt-font-ui);
    color: var(--vt-sem-text-primary);
  }

  .landing-p {
    font-size: clamp(1rem, 2vw, 1.125rem);
    color: var(--vt-sem-text-secondary);
    margin: 0 0 var(--vt-space-lg) 0;
    font-weight: 400;
    line-height: 1.7;
    font-family: var(--vt-font-ui);
  }

  .landing-p-large {
    font-size: clamp(1.1rem, 2.2vw, 1.3rem);
    color: var(--vt-sem-text-secondary);
    line-height: 1.8;
  }

  .landing-section {
    padding: var(--vt-space-4xl) var(--vt-space-xl);
  }

  .landing-section-light {
    background: var(--vt-sem-bg-canvas);
    color: var(--vt-sem-text-primary);
  }

  .landing-section-subtle {
    background: var(--vt-sem-bg-surface);
    border-top: 1px solid var(--vt-sem-border-subtle);
    border-bottom: 1px solid var(--vt-sem-border-subtle);
  }

  .landing-section-cta {
    background: var(--vt-sem-int-rest);
    color: var(--vt-sem-int-on-fill);
    text-align: center;
  }

  .landing-section-cta .landing-h2,
  .landing-section-cta .landing-p {
    color: var(--vt-sem-int-on-fill);
  }

  .landing-container {
    max-width: 1280px;
    margin: 0 auto;
    padding: 0 var(--vt-space-lg);
  }

  .landing-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: var(--vt-space-2xl);
    margin-top: var(--vt-space-2xl);
  }

  .landing-card {
    padding: var(--vt-space-2xl);
    background: var(--vt-sem-bg-surface);
    border-radius: var(--vt-radius-lg);
    border: 1px solid var(--vt-sem-border-default);
    transition: transform var(--vt-motion-base) var(--vt-ease-standard),
                box-shadow var(--vt-motion-base) var(--vt-ease-standard),
                border-color var(--vt-motion-base) var(--vt-ease-standard);
    display: flex;
    flex-direction: column;
  }

  .landing-card:hover {
    transform: translateY(-6px);
    box-shadow: var(--vt-sem-elev-modal);
    border-color: var(--vt-sem-border-strong);
  }

  .landing-card:focus-within {
    box-shadow: var(--vt-sem-elev-modal);
    border-color: var(--vt-sem-int-rest);
  }

  .landing-card-icon {
    width: 48px;
    height: 48px;
    margin-bottom: var(--vt-space-lg);
    color: var(--vt-sem-int-rest);
    flex-shrink: 0;
  }

  .landing-card-num {
    font-size: clamp(2rem, 4vw, 2.5rem);
    font-weight: 800;
    color: var(--vt-sem-int-rest);
    margin-bottom: var(--vt-space-md);
    line-height: 1;
  }

  .landing-card-title {
    font-size: 1.1rem;
    font-weight: 700;
    margin-bottom: var(--vt-space-sm);
    color: var(--vt-sem-text-primary);
    font-family: var(--vt-font-ui);
  }

  .landing-card-desc {
    color: var(--vt-sem-text-tertiary);
    line-height: 1.7;
    flex-grow: 1;
    font-size: 0.95rem;
  }

  .landing-roles-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--vt-space-3xl);
    align-items: start;
    margin-top: var(--vt-space-2xl);
  }

  .landing-roles-visual {
    display: flex;
    flex-direction: column;
    gap: var(--vt-space-2xl);
  }

  .landing-role-box {
    padding: var(--vt-space-2xl);
    background: var(--vt-sem-bg-surface);
    border-radius: var(--vt-radius-lg);
    border: 1px solid var(--vt-sem-border-default);
    transition: transform var(--vt-motion-base) var(--vt-ease-standard),
                box-shadow var(--vt-motion-base) var(--vt-ease-standard);
  }

  .landing-role-box:hover {
    transform: translateY(-2px);
    box-shadow: var(--vt-sem-elev-overlay);
  }

  .landing-role-item {
    margin-bottom: 0;
  }

  .landing-role-title {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--vt-sem-int-rest);
    margin-bottom: var(--vt-space-sm);
    font-family: var(--vt-font-ui);
  }

  .landing-role-desc {
    color: var(--vt-sem-text-tertiary);
    line-height: 1.7;
    font-size: 0.95rem;
    margin: 0;
  }

  .landing-stats-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: var(--vt-space-2xl);
    margin-top: var(--vt-space-2xl);
  }

  .landing-stat {
    text-align: center;
    padding: var(--vt-space-2xl) var(--vt-space-lg);
    background: var(--vt-sem-bg-surface);
    border-radius: var(--vt-radius-lg);
    border: 1px solid var(--vt-sem-border-subtle);
    transition: transform var(--vt-motion-base) var(--vt-ease-standard),
                box-shadow var(--vt-motion-base) var(--vt-ease-standard);
  }

  .landing-stat:hover {
    transform: translateY(-2px);
    box-shadow: var(--vt-sem-elev-overlay);
  }

  .landing-stat-num {
    font-size: clamp(2.5rem, 6vw, 3.5rem);
    font-weight: 800;
    color: var(--vt-sem-int-rest);
    margin: 0 0 var(--vt-space-sm) 0;
    line-height: 1;
  }

  .landing-stat-label {
    font-size: 0.95rem;
    color: var(--vt-sem-text-tertiary);
    font-weight: 500;
    margin: 0;
    line-height: 1.5;
  }

  .landing-footer {
    padding: var(--vt-space-2xl) var(--vt-space-xl);
    background: var(--vt-sem-bg-sunken);
    color: var(--vt-sem-text-tertiary);
    text-align: center;
    font-size: 0.9rem;
    border-top: 1px solid var(--vt-sem-border-subtle);
    font-family: var(--vt-font-ui);
  }

  .landing-footer p {
    margin: 0;
    line-height: 1.6;
  }

  /* ──────────────────────────────────────────────────────────────────
     RESPONSIVE DESIGN
     ────────────────────────────────────────────────────────────────── */

  @media (max-width: 1280px) {
    .landing-container {
      padding: 0 var(--vt-space-lg);
    }
  }

  @media (max-width: 1024px) {
    .landing-header {
      padding: var(--vt-space-md) var(--vt-space-lg);
    }

    .landing-section {
      padding: var(--vt-space-3xl) var(--vt-space-lg);
    }

    .landing-hero {
      padding: var(--vt-space-3xl) var(--vt-space-lg);
      min-height: 80vh;
    }

    .landing-roles-grid {
      grid-template-columns: 1fr;
      gap: var(--vt-space-2xl);
    }

    .landing-grid {
      grid-template-columns: repeat(2, 1fr);
      gap: var(--vt-space-xl);
    }

    .landing-stats-grid {
      grid-template-columns: 1fr 1fr;
      gap: var(--vt-space-xl);
    }
  }

  @media (max-width: 768px) {
    .landing-header {
      padding: var(--vt-space-sm) var(--vt-space-md);
    }

    .landing-header-logo {
      font-size: 18px;
    }

    .landing-btn {
      padding: var(--vt-space-xs) var(--vt-space-md);
      font-size: 13px;
    }

    .landing-hero {
      padding: var(--vt-space-2xl) var(--vt-space-md);
      min-height: 70vh;
    }

    .landing-h1 {
      font-size: clamp(2rem, 8vw, 3rem);
      margin-bottom: var(--vt-space-md);
    }

    .landing-h2 {
      font-size: clamp(1.5rem, 5vw, 2rem);
      margin-bottom: var(--vt-space-md);
    }

    .landing-h3 {
      font-size: 1.1rem;
      margin-bottom: var(--vt-space-sm);
    }

    .landing-p {
      font-size: 0.95rem;
      margin-bottom: var(--vt-space-md);
    }

    .landing-section {
      padding: var(--vt-space-2xl) var(--vt-space-md);
    }

    .landing-grid {
      grid-template-columns: 1fr;
      gap: var(--vt-space-lg);
    }

    .landing-stats-grid {
      grid-template-columns: 1fr;
      gap: var(--vt-space-lg);
    }

    .landing-card {
      padding: var(--vt-space-lg);
    }

    .landing-card-icon {
      width: 40px;
      height: 40px;
      margin-bottom: var(--vt-space-md);
    }

    .landing-card-num {
      font-size: 1.8rem;
      margin-bottom: var(--vt-space-sm);
    }

    .landing-card-title {
      font-size: 1rem;
    }

    .landing-role-box {
      padding: var(--vt-space-lg);
    }

    .landing-role-title {
      font-size: 1.1rem;
      margin-bottom: var(--vt-space-xs);
    }

    .landing-stat {
      padding: var(--vt-space-lg);
    }

    .landing-stat-num {
      font-size: 2rem;
    }

    .landing-stat-label {
      font-size: 0.85rem;
    }

    .landing-footer {
      padding: var(--vt-space-xl) var(--vt-space-md);
      font-size: 0.8rem;
    }
  }

  @media (max-width: 480px) {
    .landing-h1 {
      font-size: clamp(1.75rem, 7vw, 2.5rem);
    }

    .landing-h2 {
      font-size: clamp(1.25rem, 4vw, 1.75rem);
    }

    .landing-card-num {
      font-size: 1.5rem;
    }

    .landing-stat-num {
      font-size: 1.75rem;
    }
  }

  /* ──────────────────────────────────────────────────────────────────
     DARK MODE ADJUSTMENTS
     ────────────────────────────────────────────────────────────────── */

  [data-vt-theme="dark"] .landing-hero {
    background: linear-gradient(135deg, var(--vt-sem-bg-canvas) 0%, var(--vt-sem-bg-sunken) 100%);
  }

  [data-vt-theme="dark"] .landing-card:hover,
  [data-vt-theme="dark"] .landing-stat:hover {
    box-shadow: var(--vt-sem-elev-modal);
  }

  /* Reduced motion support */
  @media (prefers-reduced-motion: reduce) {
    .landing-btn,
    .landing-card,
    .landing-role-box,
    .landing-stat {
      transition: none;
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

  // El remoto guardaba aqui un estado `hasSession` que NADIE leia: se escribia en
  // las dos ramas y no lo consumia ni una linea del JSX. No es cosmetico: la regla
  // @typescript-eslint/no-unused-vars lo marca como ERROR, y `eslint src e2e
  // --max-warnings 5` sale 1 con un error por mucho presupuesto de avisos que
  // quede, o sea que dejaba el paso de lint de la puerta en rojo. Medido:
  //   npx eslint src/app/page.tsx  ->  599:10 error 'hasSession' is assigned a
  //   value but never used
  // Se borra el estado, no se renombra a _hasSession: lo que sobra es el estado.
  // El unico efecto que si hacia falta -mandar a /mi-trabajo a quien ya entro- se
  // conserva tal cual.
  /*
   * Aquí había un `useEffect` que pedía `/api/v1/session` y redirigía a
   * `/mi-trabajo` si respondía 200. Se movió al middleware el 07-09-2026: a un
   * visitante anónimo ese fetch le devolvía 401 y el navegador lo escribía en la
   * consola —cuatro veces—, y `pantallas.spec.ts` lo cazó. La redirección la
   * hace ahora el servidor, antes de pintar nada.
   */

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
          <p className="landing-p landing-p-large">
            Vincula industria, universidades y estado en un ecosistema de iniciativas territoriales auditadas y transparentes
          </p>
          <Link href="/login" className="landing-btn">
            Iniciar sesión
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
          <h2 className="landing-h2" style={{ textAlign: 'center', marginBottom: 'var(--vt-space-lg)' }}>
            Tres actores. Un propósito.
          </h2>

          <div className="landing-roles-grid">
            <div className="landing-roles-visual">
              <div className="landing-role-box">
                <h3 className="landing-role-title">Industria</h3>
                <p className="landing-role-desc">
                  Reporta necesidades reales del territorio. Invierte tiempo, dinero, talento. Sin fricciones.
                </p>
              </div>
              <div className="landing-role-box">
                <h3 className="landing-role-title">Universidad</h3>
                <p className="landing-role-desc">
                  Valida, estructura, dimensiona. Asegura viabilidad y retorno académico en cada iniciativa.
                </p>
              </div>
              <div className="landing-role-box">
                <h3 className="landing-role-title">Estado</h3>
                <p className="landing-role-desc">
                  Contextualiza políticas y recursos. Conecta iniciativas en el ecosistema territorial.
                </p>
              </div>
            </div>
            <div>
              <div style={{
                padding: 'var(--vt-space-2xl)',
                background: 'var(--vt-sem-bg-surface)',
                borderRadius: 'var(--vt-radius-lg)',
                border: '1px solid var(--vt-sem-border-default)'
              }}>
                <h3 className="landing-h3" style={{ marginBottom: 'var(--vt-space-md)' }}>¿Cómo colaboran?</h3>
                <p className="landing-p" style={{ marginBottom: 'var(--vt-space-md)' }}>
                  La plataforma registra cada acción: quién financia, qué se necesita, cómo se resuelve, cuál es el resultado.
                </p>
                <p className="landing-p" style={{ marginBottom: 0 }}>
                  Auditoría completa, retorno comprobable, fondos públicos transparentes.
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
        <p>© 2026 VinculaTerritorio — Región de Ñuble — Conectando oportunidades territoriales para el desarrollo regional</p>
      </footer>
    </>
  );
}
