'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { borrarLibrosGuardados } from '@/hooks/useLibrosGuardados';
import { PLATAFORMAS } from '@/lib/plataformas';
import type { PlataformaId } from '@/lib/types';
import { AnalistaView } from './AnalistaView';
import { Cabecera } from './Cabecera';
import { ExtractorView } from './ExtractorView';
import { LotesView } from './LotesView';
import { RecolectorView } from './RecolectorView';

type Vista = 'lotes' | 'excel' | 'recolector' | 'analista';

const VISTAS: { id: Vista; etiqueta: string; titulo: string; intro: string }[] = [
  {
    id: 'lotes',
    etiqueta: 'Por código',
    titulo: 'Extracción por código padre',
    intro: 'Un Word por código padre con todas las actividades cuyo código empieza por él. Descárgalos uno a uno o todos en un ZIP.',
  },
  {
    id: 'excel',
    etiqueta: 'Desde Excel',
    titulo: 'Extracción desde Excel',
    intro: 'Un único Word con las actividades de un Excel, en el mismo orden: el del listado de códigos o uno exportado desde Tangerine.',
  },
  {
    id: 'recolector',
    etiqueta: 'Listado de códigos',
    titulo: 'Listado de códigos de un libro',
    intro: 'Las actividades de un código padre en un Excel (columnas GUID/ERP y Name), listo para la extracción desde Excel.',
  },
  {
    id: 'analista',
    etiqueta: 'Análisis IA',
    titulo: 'Revisión editorial con IA',
    intro: 'Claude revisa cada actividad de un libro (enunciado, solución y alternativas) y devuelve los problemas que encuentra con su corrección.',
  },
];

export function Dashboard({
  usuario,
  plataforma,
  iaDisponible,
}: {
  usuario: string;
  plataforma: PlataformaId;
  /** Si el servidor tiene la clave de la API de Claude (si no, el análisis solo estima el coste). */
  iaDisponible: boolean;
}) {
  const router = useRouter();
  const [vista, setVista] = useState<Vista>('lotes');
  const actual = VISTAS.find((v) => v.id === vista) ?? VISTAS[0];

  const salir = async () => {
    // Primero lo local: en un equipo compartido no deben quedar los resultados de esta sesión.
    sessionStorage.clear();
    await borrarLibrosGuardados();
    await fetch('/api/auth/logout', { method: 'POST' });
    router.refresh();
  };

  return (
    <>
      {/* La plataforma se fija al iniciar sesión: aquí solo se muestra. */}
      <Cabecera
        enlaces={VISTAS}
        actual={vista}
        onElegir={setVista}
        usuario={usuario}
        plataforma={PLATAFORMAS[plataforma].nombre}
        onSalir={salir}
      />

      {/* Bajo la cabecera fija (40 px; 48 desde 1024) y con los márgenes de la rejilla: 16 / 32 / 40. */}
      <main className="mx-auto w-full max-w-[1280px] px-4 pt-18 pb-16 md:px-8 lg:px-10 lg:pt-22">
        <h1 className="ev-titular-seccion">{actual.titulo}</h1>
        <p className="mt-4 max-w-[65ch] text-neutro-500">{actual.intro}</p>

        <div className="mt-8">
          {vista === 'lotes' && <LotesView />}
          {vista === 'excel' && <ExtractorView />}
          {vista === 'recolector' && <RecolectorView />}
          {vista === 'analista' && <AnalistaView iaDisponible={iaDisponible} />}
        </div>
      </main>
    </>
  );
}
