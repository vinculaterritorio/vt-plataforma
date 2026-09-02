/** @type {import('next').NextConfig} */
const nextConfig = {
  // Evita que otro `next dev` borre este build a mitad de request (ENOENT chunks).
  distDir: process.env.VT_NEXT_DIST || ".next",
  typescript: {
    tsconfigPath: './tsconfig.json',
  },
  reactStrictMode: true,
  transpilePackages: ["@vt/ui"],
  // BFF pattern: proxear /api/v1/* hacia backend en puerto 3001
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/api/v1/:path*',
          destination: `${process.env.API_ORIGIN || 'http://localhost:3001'}/api/v1/:path*`,
        },
      ],
    };
  },
};

module.exports = nextConfig;
