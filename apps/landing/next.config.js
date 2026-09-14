/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    tsconfigPath: './tsconfig.json',
  },
  reactStrictMode: true,

  /**
   * Configurable, y aquí importa MÁS que en la plataforma.
   *
   * Dos procesos de Next sobre el mismo directorio de salida se pisan: Next 16
   * rehúsa arrancar un segundo servidor de desarrollo y un `next build` en
   * paralelo le reescribe los tipos al que estaba corriendo. Ahora hay DOS
   * aplicaciones Next en este repositorio, así que el caso dejó de ser
   * hipotético: cada una escribe en su propio `apps/<app>/.next` por estar en
   * directorios distintos, y esta variable permite además separarlas cuando algo
   * las corra desde la misma carpeta.
   */
  distDir: process.env.NEXT_DIST_DIR || '.next',

  /**
   * Next 16 escribe AGENTS.md y CLAUDE.md en la raíz de la aplicación en cada
   * arranque. En `apps/web` esos dos archivos entraron al control de versiones
   * por accidente y hubo que sacarlos. Aquí se desactiva desde el primer día:
   * que el repositorio lleve instrucciones para agentes es decisión del dueño,
   * no efecto colateral del framework.
   */
  agentRules: false,

  /**
   * `@vt/ui` se publica como TypeScript sin compilar (paquete del monorepo). Sin
   * esta línea Next no lo transpila y el build revienta al importarlo — y esta
   * aplicación lo importa sí o sí, porque de ahí salen los tokens y el proveedor
   * de apariencia.
   */
  transpilePackages: ['@vt/ui', '@vt/contracts'],

  /*
   * AQUÍ NO HAY `rewrites()` DE /api/v1, y es deliberado.
   *
   * La portada no habla con el API: no hace ni una petición. Añadir la
   * reescritura «por si acaso» le daría a la cara pública un camino hacia la API
   * que nadie usa y que ampliaría su superficie sin motivo.
   *
   * Lo único que esta aplicación necesita de la plataforma es COMPARTIR DOMINIO,
   * para que su middleware vea la cookie `vt_sid` —que se emite sin atributo
   * `Domain` y por tanto es host-only—. Eso lo resuelve el enrutado por ruta de
   * delante, no una reescritura de aquí.
   */
};

module.exports = nextConfig;
