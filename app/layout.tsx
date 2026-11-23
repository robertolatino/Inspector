import type { Metadata } from 'next';
import './globals.css';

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
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
