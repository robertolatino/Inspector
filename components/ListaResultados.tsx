'use client';

import { useState } from 'react';
import { descargarBlob, descargarZip, type LibroDescargable } from '@/lib/cliente/archivos';
import { AvisoError } from './ui/Aviso';
import { Boton, BotonEnlace } from './ui/Boton';
import { cifra, Estado } from './ui/Indicadores';
import { Panel } from './ui/Panel';

function megas(bytes: number): string {
  return `${(bytes / 1024 / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} MB`;
}

function resumenTipos(porTipo: Record<string, number>): string {
  const ordenados = Object.entries(porTipo).sort((a, b) => b[1] - a[1]);
  const visibles = ordenados.slice(0, 3).map(([t, n]) => `${t} (${n})`);
  const resto = ordenados.length - 3;
  return resto > 0 ? `${visibles.join(' · ')} · y ${resto} ${resto === 1 ? 'tipo' : 'tipos'} más` : visibles.join(' · ');
}

function detalles(libro: LibroDescargable): string {
  return [
    libro.sinSolucion ? `${libro.sinSolucion} sin solución automática` : '',
    libro.conAlternativas ? `${libro.conAlternativas} con soluciones alternativas` : '',
    libro.vacias ? `${libro.vacias} vacías` : '',
  ]
    .filter(Boolean)
    .join(' · ');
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
    <Panel
      titulo="Libros extraídos"
      icono="file-text"
      subtitulo={`${descargables.length} de ${libros.length} con Word${enCurso ? ' · se añaden según terminan' : ''}`}
      accion={
        descargables.length > 1 ? (
          <Boton icono="download" onClick={bajarZip} disabled={comprimiendo !== null || enCurso}>
            {comprimiendo !== null
              ? `Preparando ZIP (${comprimiendo} de ${descargables.length})…`
              : `Descargar todo en ZIP (${descargables.length})`}
          </Boton>
        ) : null
      }
      pie={
        <>
          <span>{libros.length === 1 ? '1 libro' : `${cifra(libros.length)} libros`}</span>
          {onLimpiar && !enCurso ? <BotonEnlace onClick={onLimpiar}>Limpiar resultados</BotonEnlace> : null}
        </>
      }
    >
      <AvisoError mensaje={errorZip} className="mx-5 mb-4" />

      <div className="ev-tabla-contenedor">
        <table className="ev-tabla">
          <thead>
            <tr>
              <th scope="col">Libro</th>
              <th scope="col">Estado</th>
              <th scope="col" className="ev-num">
                Actividades
              </th>
              <th scope="col">Word</th>
            </tr>
          </thead>
          <tbody>
            {libros.map((libro) => (
              <tr key={libro.codigo}>
                <td>
                  <span className="ev-tabla__principal break-all">{libro.codigo}</span>
                  <span className="ev-tabla__secundario">
                    {libro.estado === 'ok'
                      ? resumenTipos(libro.porTipo)
                      : libro.estado === 'vacio'
                        ? 'No hay ninguna actividad con este código.'
                        : (libro.error ?? 'Error durante la extracción.')}
                  </span>
                </td>
                <td>
                  {libro.estado === 'ok' ? (
                    <Estado tipo="exito">Extraído</Estado>
                  ) : libro.estado === 'vacio' ? (
                    <Estado tipo="aviso">Sin actividades</Estado>
                  ) : (
                    <Estado tipo="error">Error</Estado>
                  )}
                </td>
                <td className="ev-num">
                  {libro.estado === 'ok' ? (
                    <>
                      <span className="ev-tabla__principal">{cifra(libro.actividades)}</span>
                      {detalles(libro) ? <span className="ev-tabla__secundario">{detalles(libro)}</span> : null}
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  {libro.archivo ? (
                    <>
                      <button
                        type="button"
                        className="ev-tabla__enlace cursor-pointer"
                        aria-label={`Descargar el Word de ${libro.codigo}`}
                        onClick={() => libro.archivo && descargarBlob(libro.archivo.blob, libro.archivo.nombre)}
                      >
                        Descargar
                      </button>
                      <span className="ev-tabla__secundario">{megas(libro.archivo.blob.size)}</span>
                    </>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
