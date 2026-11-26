import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

/**
 * Titillium Web, la única familia de las interfaces de Edelvives, autoalojada (nunca desde el CDN de
 * Google). Sustituye a `--font-titillium` de tokens.css, que los componentes del sistema ya usan.
 */
const titillium = localFont({
  src: [
    { path: '../styles/edelvives/fuentes/TitilliumWeb-Regular.ttf', weight: '400', style: 'normal' },
    { path: '../styles/edelvives/fuentes/TitilliumWeb-Italic.ttf', weight: '400', style: 'italic' },
    { path: '../styles/edelvives/fuentes/TitilliumWeb-SemiBold.ttf', weight: '600', style: 'normal' },
    { path: '../styles/edelvives/fuentes/TitilliumWeb-Bold.ttf', weight: '700', style: 'normal' },
  ],
  variable: '--font-titillium',
  display: 'swap',
  fallback: ['sans-serif', 'system-ui'],
});

export const metadata: Metadata = {
  title: 'Inspector',
  description: 'Herramienta interna de extracción y revisión para Edelvives',
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${titillium.variable} h-full`}>
      {/* `ev`: base de los componentes del sistema (familia, color de texto, box-sizing). */}
      <body className="ev min-h-full bg-neutro-000">{children}</body>
    </html>
  );
}
