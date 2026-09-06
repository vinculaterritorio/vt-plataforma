/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    tsconfigPath: './tsconfig.json',
  },
  reactStrictMode: true,
  transpilePackages: ['@vt/ui'],

  /**
   * La cookie de sesión es HttpOnly y SameSite=Lax: sólo viaja si la API responde en
   * el mismo origen que la aplicación. Con la API en otro host, se reescribe aquí.
   * Sin API_ORIGIN no hay reescritura y /api/v1 lo sirve quien esté delante.
   */
  async rewrites() {
    const origenApi = process.env.API_ORIGIN;
    if (!origenApi) return [];
    return [{ source: '/api/v1/:path*', destination: `${origenApi}/api/v1/:path*` }];
  },
};

module.exports = nextConfig;
