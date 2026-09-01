/** @type {import('next').NextConfig} */
const nextConfig = {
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
