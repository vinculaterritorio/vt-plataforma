/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    tsconfigPath: './tsconfig.json',
  },
  reactStrictMode: true,
  transpilePackages: ['@vt/ui'],

  /**
   * `/mi-trabajo` es un alias de URL, no una pantalla. Resolverlo con una página que
   * navega en un efecto obliga a React a montar y desmontar un componente en el mismo
   * tick: la medición de rendimiento del render queda abierta, se cierra después de la
   * navegación y `performance.measure` recibe una duración negativa. Un redirect HTTP
   * no monta nada, así que no hay nada que medir.
   *
   * 307 (no permanente) a propósito: el destino de «mi trabajo» depende del producto y
   * un 308 quedaría cacheado en el navegador de cada persona sin forma de revertirlo.
   */
  async redirects() {
    return [
      { source: '/mi-trabajo', destination: '/needs', permanent: false },
      { source: '/memberships', destination: '/', permanent: false },
    ];
  },

  /**
   * La cookie de sesión es HttpOnly y SameSite=Lax: sólo viaja si la API responde en
   * el mismo origen que la aplicación. Con la API en otro host, se reescribe aquí.
   * Sin API_ORIGIN no hay reescritura y /api/v1 lo sirve quien esté delante.
   */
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
