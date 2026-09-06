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
