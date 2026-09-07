/**
 * Landing Page — VinculaTerritorio (PÚBLICA)
 * Página de bienvenida profesional, minimalista, con enfoque Ñuble.
 * No requiere autenticación. Usuarios autenticados ven CTA a /mi-trabajo.
 */

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LandingPage() {
  const [hasSession, setHasSession] = useState(false);
  const router = useRouter();

  // Verificar sesión SIN usar SessionContext (evita redirección automática)
  useEffect(() => {
    const checkSession = async () => {
      try {
        const res = await fetch('/api/v1/session', { credentials: 'include' });
        if (res.ok) {
          setHasSession(true);
          // Si hay sesión, redirigir a home
          router.replace('/mi-trabajo');
        }
      } catch {
        // Sin sesión, mostrar landing page
        setHasSession(false);
      }
    };
    checkSession();
  }, [router]);

  return (
    <div style={{ fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', margin: 0, padding: 0, color: '#1a1a1a' }}>
      {/* Header */}
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '20px 40px',
          position: 'fixed',
          top: 0,
          width: '100%',
          background: 'rgba(255, 255, 255, 0.95)',
          backdropFilter: 'blur(10px)',
          borderBottom: '1px solid #f0f0f0',
          zIndex: 1000,
          boxSizing: 'border-box',
        }}
      >
        <div style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.5px' }}>
          VinculaTerritorio
        </div>
        <Link href="/login">
          <button
            style={{
              padding: '8px 20px',
              fontSize: '14px',
              fontWeight: 500,
              background: '#2563eb',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer',
              transition: 'background 0.3s',
            }}
            onMouseOver={(e) => ((e.target as HTMLButtonElement).style.background = '#1d4ed8')}
            onMouseOut={(e) => ((e.target as HTMLButtonElement).style.background = '#2563eb')}
          >
            Iniciar sesión
          </button>
        </Link>
      </header>

      {/* Hero Section */}
      <section
        style={{
          background: 'linear-gradient(135deg, rgba(45, 106, 79, 0.85) 0%, rgba(27, 77, 53, 0.85) 50%, rgba(15, 76, 58, 0.85) 100%), url("https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=1200&h=800&fit=crop") center/cover',
          color: '#fff',
          padding: '160px 40px 120px',
          textAlign: 'center',
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          backgroundAttachment: 'fixed',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'radial-gradient(circle at 20% 80%, rgba(79, 172, 254, 0.1) 0%, transparent 50%), radial-gradient(circle at 80% 20%, rgba(34, 197, 94, 0.05) 0%, transparent 50%)',
            pointerEvents: 'none',
          }}
        />

        <div style={{ maxWidth: '800px', width: '100%', position: 'relative', zIndex: 1 }}>
          <h1
            style={{
              fontSize: 'clamp(2.5rem, 8vw, 4rem)',
              fontWeight: 800,
              marginBottom: '20px',
              letterSpacing: '-1.5px',
              lineHeight: 1.2,
            }}
          >
            Conecta territorio, genera impacto
          </h1>

          <p
            style={{
              fontSize: 'clamp(1rem, 2.5vw, 1.3rem)',
              color: 'rgba(255, 255, 255, 0.85)',
              marginBottom: '40px',
              fontWeight: 300,
              lineHeight: 1.6,
            }}
          >
            Plataforma para vincular industria, universidades y estado en iniciativas territoriales de Ñuble
          </p>

          <Link href="/login">
            <button
              style={{
                padding: '14px 50px',
                fontSize: '16px',
                fontWeight: 600,
                background: '#fff',
                color: '#2d6a4f',
                border: 'none',
                borderRadius: '8px',
                cursor: 'pointer',
                transition: 'all 0.3s',
                boxShadow: '0 10px 30px rgba(0, 0, 0, 0.2)',
              }}
              onMouseOver={(e) => {
                (e.target as HTMLButtonElement).style.transform = 'translateY(-2px)';
                (e.target as HTMLButtonElement).style.boxShadow = '0 15px 40px rgba(0, 0, 0, 0.3)';
              }}
              onMouseOut={(e) => {
                (e.target as HTMLButtonElement).style.transform = 'translateY(0)';
                (e.target as HTMLButtonElement).style.boxShadow = '0 10px 30px rgba(0, 0, 0, 0.2)';
              }}
            >
              Iniciar con Google
            </button>
          </Link>
        </div>
      </section>

      {/* Problem Section */}
      <section
        style={{
          padding: '80px 40px',
          background: '#fff',
          color: '#1a1a1a',
        }}
      >
        <div style={{ maxWidth: '800px', margin: '0 auto', textAlign: 'center' }}>
          <h2 style={{ fontSize: '2.5rem', fontWeight: 700, marginBottom: '30px', letterSpacing: '-0.5px' }}>
            Iniciativas desconexas. Fondos invisibles.
          </h2>
          <p style={{ fontSize: '1.1rem', lineHeight: 1.8, color: '#666', marginBottom: '20px' }}>
            En Ñuble, industria, universidades y estado trabajan en paralelo sin visibilidad mutua. Los fondos fluyen, las iniciativas avanzan, pero nadie sabe quién financia qué ni cuál es el retorno real.
          </p>
          <p style={{ fontSize: '1.1rem', lineHeight: 1.8, color: '#666' }}>
            VinculaTerritorio conecta esos puntos. Industria reporta necesidades. Universidades las estructuran. Estado las contextualiza. Todo registrado, auditado, público.
          </p>
        </div>
      </section>

      {/* Features Section */}
      <section
        style={{
          padding: '80px 40px',
          background: '#f9fafb',
        }}
      >
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <h2 style={{ fontSize: '2.5rem', fontWeight: 700, textAlign: 'center', marginBottom: '60px', letterSpacing: '-0.5px' }}>
            Cómo funciona
          </h2>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: '40px',
            }}
          >
            {[
              {
                num: '1',
                title: 'Registro',
                desc: 'Industria ingresa necesidades territoriales con contexto y documentos',
                icon: '📋',
              },
              {
                num: '2',
                title: 'Estructuración',
                desc: 'IA sugiere, equipo universitario valida y estructura datos',
                icon: '⚙️',
              },
              {
                num: '3',
                title: 'Conversión',
                desc: 'De necesidad a desafío con scope, recursos e indicadores',
                icon: '🎯',
              },
              {
                num: '4',
                title: 'Auditoría',
                desc: 'Cada cambio registrado. Quién, cuándo, por qué. 100% trazable.',
                icon: '✓',
              },
            ].map((item, idx) => (
              <div
                key={idx}
                style={{
                  padding: '30px',
                  background: '#fff',
                  borderRadius: '12px',
                  border: '1px solid #e5e7eb',
                  transition: 'all 0.3s',
                }}
                onMouseOver={(e) => {
                  (e.currentTarget as HTMLDivElement).style.transform = 'translateY(-4px)';
                  (e.currentTarget as HTMLDivElement).style.boxShadow = '0 12px 24px rgba(0,0,0,0.08)';
                }}
                onMouseOut={(e) => {
                  (e.currentTarget as HTMLDivElement).style.transform = 'translateY(0)';
                  (e.currentTarget as HTMLDivElement).style.boxShadow = 'none';
                }}
              >
                <div
                  style={{
                    fontSize: '2.5rem',
                    marginBottom: '10px',
                  }}
                >
                  {item.icon}
                </div>
                <div
                  style={{
                    fontSize: '2.5rem',
                    fontWeight: 700,
                    color: '#2563eb',
                    marginBottom: '15px',
                  }}
                >
                  {item.num}
                </div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '10px' }}>
                  {item.title}
                </h3>
                <p style={{ color: '#666', lineHeight: 1.6 }}>{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Roles Section */}
      <section
        style={{
          padding: '80px 40px',
          background: 'linear-gradient(135deg, #f9fafb 0%, #f3f4f6 100%)',
        }}
      >
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <h2 style={{ fontSize: '2.5rem', fontWeight: 700, textAlign: 'center', marginBottom: '60px', letterSpacing: '-0.5px' }}>
            Tres actores. Un propósito.
          </h2>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '50px',
              alignItems: 'center',
            }}
          >
            <div>
              <img
                src="https://images.unsplash.com/photo-1552664730-d307ca884978?w=500&h=400&fit=crop"
                alt="Equipo de trabajo colaborativo"
                style={{
                  width: '100%',
                  borderRadius: '12px',
                  boxShadow: '0 20px 40px rgba(0, 0, 0, 0.1)',
                }}
              />
            </div>
            <div>
              {[
                {
                  role: 'Industria',
                  desc: 'Reporta necesidades reales del territorio. Invierte tiempo, dinero, talento.',
                },
                {
                  role: 'Universidad',
                  desc: 'Valida, estructura, dimensiona. Asegura que cada iniciativa sea viable.',
                },
                {
                  role: 'Estado',
                  desc: 'Contextualiza políticas y recursos. Conecta iniciativas en el ecosistema.',
                },
              ].map((item, idx) => (
                <div key={idx} style={{ marginBottom: '30px' }}>
                  <h3 style={{ fontSize: '1.3rem', fontWeight: 700, color: '#2d6a4f', marginBottom: '8px' }}>
                    {item.role}
                  </h3>
                  <p style={{ color: '#666', lineHeight: 1.6 }}>{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Stats Section */}
      <section
        style={{
          padding: '80px 40px',
          background: '#fff',
          textAlign: 'center',
        }}
      >
        <div style={{ maxWidth: '900px', margin: '0 auto' }}>
          <h2 style={{ fontSize: '2rem', fontWeight: 700, marginBottom: '50px', letterSpacing: '-0.5px' }}>
            Transparencia total
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '40px',
            }}
          >
            {[
              { metric: '100%', label: 'de iniciativas auditadas' },
              { metric: '0%', label: 'datos ocultos dentro del sistema' },
              { metric: '∞', label: 'trazabilidad de cambios' },
            ].map((item, idx) => (
              <div key={idx}>
                <div style={{ fontSize: '3rem', fontWeight: 700, color: '#2563eb', marginBottom: '10px' }}>
                  {item.metric}
                </div>
                <p style={{ fontSize: '1rem', color: '#666' }}>{item.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section
        style={{
          background: 'linear-gradient(135deg, #2d6a4f 0%, #1b4d35 100%)',
          color: '#fff',
          padding: '80px 40px',
          textAlign: 'center',
        }}
      >
        <h2 style={{ fontSize: '2rem', fontWeight: 700, marginBottom: '20px', letterSpacing: '-0.5px' }}>
          Acceso para industria, universidad y estado
        </h2>
        <p style={{ fontSize: '1.1rem', color: 'rgba(255, 255, 255, 0.85)', marginBottom: '40px', maxWidth: '600px', margin: '0 auto 40px' }}>
          Roles diferenciados. Permisos granulares. Todo integrado.
        </p>
        <Link href="/login">
          <button
            style={{
              padding: '14px 50px',
              fontSize: '16px',
              fontWeight: 600,
              background: '#fff',
              color: '#2d6a4f',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
              transition: 'all 0.3s',
            }}
            onMouseOver={(e) => {
              (e.target as HTMLButtonElement).style.transform = 'translateY(-2px)';
            }}
            onMouseOut={(e) => {
              (e.target as HTMLButtonElement).style.transform = 'translateY(0)';
            }}
          >
            Entrar ahora
          </button>
        </Link>
      </section>

      {/* Footer */}
      <footer
        style={{
          padding: '40px',
          background: '#1a1a1a',
          color: '#999',
          textAlign: 'center',
          fontSize: '0.9rem',
        }}
      >
        <p>© 2026 VinculaTerritorio · Región de Ñuble · Conectando oportunidades territoriales</p>
      </footer>
    </div>
  );
}
