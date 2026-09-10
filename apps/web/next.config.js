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
      { source: '/memberships', destination: '/admin/memberships', permanent: false },
    ];
  },

  /**
   * Same-origin `/api/v1/*` lo atiende `src/app/api/v1/[...path]/route.ts` (runtime).
   * No rewrites aquí: en Vercel un API_ORIGIN ausente/mal en el build dejaba
   * `/session` en 404 HTML cacheada. El route handler lee API_ORIGIN por request.
   */
};

module.exports = nextConfig;
