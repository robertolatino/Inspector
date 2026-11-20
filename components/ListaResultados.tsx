'use client';

import { useState } from 'react';
import { descargarBlob, descargarZip, type LibroDescargable } from '@/lib/cliente/archivos';

function megas(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function resumenTipos(porTipo: Record<string, number>): string {
  const ordenados = Object.entries(porTipo).sort((a, b) => b[1] - a[1]);
  const visibles = ordenados.slice(0, 3).map(([t, n]) => `${t} (${n})`);
  return ordenados.length > 3 ? `${visibles.join(' · ')} · y ${ordenados.length - 3} tipos más` : visibles.join(' · ');
}

/** Libros extraídos: descarga uno a uno o todos juntos en un ZIP. */
export function ListaResultados({
  libros,
  nombreZip,
  onLimpiar,
  enCurso,
}: {
  libros: LibroDescargable[];
  nombreZip: string;
  onLimpiar?: () => void;
  enCurso?: boolean;
}) {
  // null = no se está preparando; si no, cuántos Word van ya en el ZIP.
  const [comprimiendo, setComprimiendo] = useState<number | null>(null);
  const [errorZip, setErrorZip] = useState('');
  const descargables = libros.filter((l) => l.archivo);

  const bajarZip = async () => {
    setComprimiendo(0);
    setErrorZip('');
    try {
      await descargarZip(descargables, nombreZip, (hechos) => setComprimiendo(hechos));
    } catch {
      setErrorZip('No se pudo preparar el ZIP. Prueba a descargar los Word uno a uno.');
    } finally {
      setComprimiendo(null);
    }
  };

  if (!libros.length) return null;

  return (
    <div className="border border-slate-200 rounded-lg overflow-hidden">
      <div className="bg-slate-50 p-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-700">
          {enCurso ? 'Resultados (se añaden según terminan)' : 'Resultados'} · {descargables.length} de {libros.length} con Word
        </span>
        <div className="flex items-center gap-2">
          {onLimpiar && !enCurso ? (
            <button onClick={onLimpiar} className="text-sm text-slate-500 hover:text-slate-700 px-2 py-1">
              Limpiar
            </button>
          ) : null}
          {descargables.length > 1 ? (
            <button
              onClick={bajarZip}
              disabled={comprimiendo !== null || enCurso}
              className="bg-[#2a40b3] text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-[#1e2e85] transition-colors disabled:bg-slate-400 disabled:cursor-not-allowed"
            >
              {comprimiendo !== null
                ? `Preparando ZIP (${comprimiendo}/${descargables.length})...`
                : `Descargar todo (ZIP, ${descargables.length})`}
            </button>
          ) : null}
        </div>
      </div>

      {errorZip ? <p className="px-4 py-2 text-sm text-red-700 bg-red-50 border-b border-red-100">{errorZip}</p> : null}

      <ul className="divide-y divide-slate-100">
        {libros.map((libro) => (
          <li key={libro.codigo} className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-[#2a40b3]">
                {libro.estado === 'ok' ? '✓ ' : libro.estado === 'vacio' ? '○ ' : '✕ '}
                {libro.codigo}
              </p>
              {libro.estado === 'ok' ? (
                <>
                  <p className="text-sm text-slate-600">
                    {libro.actividades} actividades
                    {libro.sinSolucion ? ` · ${libro.sinSolucion} sin solución automática` : ''}
                    {libro.conAlternativas ? ` · ${libro.conAlternativas} con soluciones alternativas` : ''}
                    {libro.vacias ? ` · ${libro.vacias} vacías` : ''}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{resumenTipos(libro.porTipo)}</p>
                </>
              ) : libro.estado === 'vacio' ? (
                <p className="text-sm text-amber-700">No se ha encontrado ninguna actividad con este código.</p>
              ) : (
                <p className="text-sm text-red-700">{libro.error ?? 'Error durante la extracción.'}</p>
              )}
            </div>

            {libro.archivo ? (
              <button
                onClick={() => libro.archivo && descargarBlob(libro.archivo.blob, libro.archivo.nombre)}
                className="bg-emerald-600 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-emerald-700 transition-colors shadow-sm"
              >
                Descargar Word ({megas(libro.archivo.blob.size)})
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
