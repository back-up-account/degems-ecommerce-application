import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));
const backendApiUrl = process.env.BACKEND_API_URL ?? 'http://localhost:3003';
const backendUrl = new URL(backendApiUrl);
const production = process.env.NODE_ENV === 'production';
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${production ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(production ? ['upgrade-insecure-requests'] : []),
].join('; ');

if (backendUrl.username || backendUrl.password || backendUrl.pathname !== '/'
  || (process.env.BACKEND_API_URL && process.env.NODE_ENV === 'production' && backendUrl.protocol !== 'https:')) {
  throw new Error('BACKEND_API_URL must be an HTTPS origin without credentials or a path in production.');
}

const nextConfig: NextConfig = {
  allowedDevOrigins: ['127.0.0.1'],
  output: 'standalone',
  outputFileTracingRoot: repositoryRoot,
  turbopack: {
    root: repositoryRoot,
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        { key: 'Content-Security-Policy', value: contentSecurityPolicy },
        { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
        ...(production ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : []),
      ],
    }];
  },
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/api/:path*',
          destination: `${backendUrl.origin}/api/:path*`,
        },
      ],
      fallback: [
        {
          source: '/account/:path*',
          destination: `${backendUrl.origin}/account/:path*`,
        },
        {
          source: '/invoice/:path*',
          destination: `${backendUrl.origin}/invoice/:path*`,
        },
      ],
    };
  },
};

export default nextConfig;
