import type { NextConfig } from 'next';

/** Cabeceras de seguridad de todas las respuestas, páginas y API. */
const CABECERAS_SEGURIDAD = [
  // Nadie puede incrustar Inspector en un iframe (clickjacking del login) ni cambiar la base de las URLs.
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Los enlaces al backoffice no revelan la dirección interna de Inspector.
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()' },
];

/**
 * Archivos que estas dependencias cargan en tiempo de ejecución sin que el
 * trazado de `standalone` los vea (las librerías nativas de sharp, el
 * `browsers.json` de Playwright...). Sin ellos, las rutas que generan el Word
 * fallan al cargar.
 */
const DEPENDENCIAS_ENTERAS = ['./node_modules/@img/**/*', './node_modules/playwright/**/*', './node_modules/playwright-core/**/*'];

const nextConfig: NextConfig = {
  // Servidor mínimo con solo las dependencias que usa: es lo que ejecuta la imagen Docker.
  output: 'standalone',
  outputFileTracingIncludes: {
    '/api/lote': DEPENDENCIAS_ENTERAS,
    '/api/extractor': DEPENDENCIAS_ENTERAS,
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: CABECERAS_SEGURIDAD }];
  },
};

export default nextConfig;
