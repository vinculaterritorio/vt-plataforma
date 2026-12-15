/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    tsconfigPath: './tsconfig.json',
  },
  reactStrictMode: true,

  /**
   * Por defecto `.next`, y configurable a proposito.
   *
   * Dos procesos de Next sobre el MISMO directorio de salida se pisan: Next 16
   * rehusa arrancar un segundo servidor de desarrollo -«Another next dev server
   * is already running»- y un `next build` en paralelo le reescribe los tipos al
   * que estaba corriendo. Eso bloqueo de verdad: con un `next dev` ocupando el
   * 3000, quien quisiera compilar o abrir un navegador aparte no podia, y la
   * verificacion que no se puede correr no se corre.
   *
   * Con esto cada uno pone lo suyo:  NEXT_DIST_DIR=.next-mio npx next build
   */
  distDir: process.env.NEXT_DIST_DIR || '.next',

  // Next 16 escribe AGENTS.md y CLAUDE.md en apps/web en cada arranque. Que el
  // repositorio lleve o no instrucciones para agentes es decision del dueno, no
  // efecto colateral del framework: se desactiva y esos dos archivos se
  // eliminaron del control de versiones, donde entraron por accidente.
  agentRules: false,

  // Next 16.4+ con agentUpgrade:'security' (defecto) DETIENE `next dev` cuando
  // detecta un agente (Cursor) y hay aviso de vulnerabilidad: sale 1 con el
  // texto del nudge y Playwright no alcanza el arnés. Desactivar el nudge no
  // niega el aviso; evita que un arranque de prueba quede bloqueado.
  experimental: {
    agentUpgrade: false,
  },

  // @vt/ui se publica como TypeScript sin compilar (workspace del monorepo): sin
  // esta linea Next no lo transpila y el build del front revienta al importarlo.
  // Viene del remoto; HEAD no lo tenia porque su arbol no llegaba a ese import.
  transpilePackages: ['@vt/ui'],

  /*
   * AQUÍ NO HAY REDIRECT DE `/mi-trabajo`, y es una decisión del merge del
   * 08-09-2026, no un olvido.
   *
   * `origin/main` traía `redirects() -> [{ source: '/mi-trabajo', destination:
   * '/needs' }]`. Su razón era buena y se conserva escrita porque vuelve a valer
   * si alguien reintroduce una página-redirectora: resolver un alias con una
   * página que navega en un efecto obliga a React a montar y desmontar un
   * componente en el mismo tick, la medición del render queda abierta y se
   * cierra después de la navegación, y `performance.measure` recibe una
   * duración negativa.
   *
   * Pero en esta rama `/mi-trabajo` NO es un alias: es la pantalla de verdad,
   * en `app/(protected)/mi-trabajo/page.tsx`, y no navega en ningún efecto. Un
   * redirect aquí la dejaría sin URL alcanzable.
   *
   * Por qué la pantalla no está en `(protected)/page.tsx`, que es donde la tiene
   * `origin/main`: esa ruta resuelve a `/`, igual que la landing pública de
   * `app/page.tsx`. Dos páginas paralelas sobre el mismo camino, que en el App
   * Router no es una preferencia sino un error de compilación. `origin/main`
   * tiene HOY los dos archivos a la vez.
   */

  /**
   * #139 — `vercel build` mapea mal la lambda de `/admin/ai-usage` (función
   * creada, ruta no asociada). El consumo vive en `/admin#consumo-ia`; esta
   * redirect evita la página que tumba prod/preview.
   */
  async redirects() {
    return [
      {
        source: '/admin/ai-usage',
        destination: '/admin#consumo-ia',
        permanent: false,
      },
    ];
  },

  /**
   * La cookie de sesión es HttpOnly y SameSite=Lax: sólo viaja si la API responde en
   * el mismo origen que la aplicación. Con la API en otro host, se reescribe aquí.
   * Sin API_ORIGIN no hay reescritura y /api/v1 lo sirve quien esté delante.
   */
  /**
   * Cabeceras de seguridad para TODO el portal. La API ya las pone con helmet;
   * `apps/web` servía el HTML sin ninguna, así que un portal público nacional
   * viajaba sin HSTS —el primer salto podía ir en claro—, sin defensa de
   * clickjacking y dejando que el navegador adivinara tipos. Se replica la
   * postura del API: HSTS de un año con subdominios y preload, marco DENEGADO,
   * no-sniff, referrer que no se filtra en claro, y sin permisos de hardware.
   *
   * NO se añade aún una Content-Security-Policy estricta: Next hidrata con
   * scripts en línea y una CSP sin `nonce` rompería la aplicación. La CSP va en
   * su propia tanda, con nonce por middleware, para que niegue de verdad sin
   * apagar la página.
   */
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload',
          },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
        ],
      },
    ];
  },

  async rewrites() {
    const fromPublic = (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').trim();
    const derivedFromPublic = fromPublic
      ? fromPublic.replace(/\/+$/, '').replace(/\/api\/v1$/, '')
      : '';
    const origenApi = (process.env.API_ORIGIN ?? '').trim() || derivedFromPublic;
    if (!origenApi) return [];
    return [{ source: '/api/v1/:path*', destination: `${origenApi}/api/v1/:path*` }];
  },
};

module.exports = nextConfig;
