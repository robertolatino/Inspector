'use client';

import { Zip, ZipPassThrough } from 'fflate';
import type { ResultadoLibro } from '@/lib/types';

/**
 * Archivos generados, del lado del navegador: el Word llega en base64 dentro
 * del stream y aquí se convierte en un `Blob` descargable (y en ZIP).
 */

const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** Por encima de esto el ZIP se escribe directamente a disco si el navegador lo permite. */
const UMBRAL_DISCO = 400 * 1024 * 1024;

/** Un libro listo para descargar: como `ResultadoLibro`, pero con el Word ya como Blob. */
export interface LibroDescargable extends Omit<ResultadoLibro, 'archivo'> {
  archivo: { nombre: string; blob: Blob } | null;
}

/** base64 → Blob sin bucles en JS: el navegador decodifica la data URL de forma nativa. */
async function base64ABlob(base64: string, tipo: string): Promise<Blob> {
  const respuesta = await fetch(`data:${tipo};base64,${base64}`);
  return new Blob([await respuesta.arrayBuffer()], { type: tipo });
}

export async function aDescargable(resultado: ResultadoLibro): Promise<LibroDescargable> {
  const { archivo, ...resto } = resultado;
  return {
    ...resto,
    archivo: archivo ? { nombre: archivo.nombre, blob: await base64ABlob(archivo.base64, MIME_DOCX) } : null,
  };
}

export function descargarBlob(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  // Margen para que el navegador empiece la descarga antes de liberar la URL.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

interface Destino {
  escribir(trozo: Uint8Array): Promise<void>;
  /** Devuelve el Blob si el ZIP se montó en memoria; null si ya está en disco. */
  cerrar(): Promise<Blob | null>;
}

function destinoEnMemoria(): Destino {
  const partes: Uint8Array[] = [];
  return {
    escribir: async (trozo) => void partes.push(trozo),
    cerrar: async () => new Blob(partes as BlobPart[], { type: 'application/zip' }),
  };
}

type ElegirArchivo = (opciones: unknown) => Promise<{
  createWritable(): Promise<{ write(datos: Uint8Array): Promise<void>; close(): Promise<void> }>;
}>;

/** Escribe directamente al archivo que elija el usuario (Chrome y Edge): no ocupa memoria. */
async function destinoEnDisco(nombre: string): Promise<Destino | null> {
  const elegir = (window as unknown as { showSaveFilePicker?: ElegirArchivo }).showSaveFilePicker;
  if (!elegir) return null;
  const archivo = await elegir({ suggestedName: nombre, types: [{ description: 'ZIP', accept: { 'application/zip': ['.zip'] } }] });
  const flujo = await archivo.createWritable();
  return {
    escribir: (trozo) => flujo.write(trozo),
    cerrar: async () => {
      await flujo.close();
      return null;
    },
  };
}

/**
 * Descarga todos los Word en un ZIP, montado por partes (un libro cada vez)
 * en lugar de cargarlos todos en memoria a la vez. Si pasa de
 * `UMBRAL_DISCO`, se escribe directamente a disco. Sin comprimir: un .docx ya
 * es un ZIP comprimido.
 */
export async function descargarZip(
  libros: LibroDescargable[],
  nombre: string,
  alAvanzar?: (hechos: number, total: number) => void,
): Promise<void> {
  const conArchivo = libros.filter((l): l is LibroDescargable & { archivo: NonNullable<LibroDescargable['archivo']> } => !!l.archivo);
  const bytes = conArchivo.reduce((suma, l) => suma + l.archivo.blob.size, 0);

  // El selector de archivo tiene que abrirse sin esperas previas: el navegador
  // solo lo permite justo después del clic del usuario.
  let destino: Destino | null = null;
  if (bytes > UMBRAL_DISCO) {
    try {
      destino = await destinoEnDisco(nombre);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // canceló el diálogo
    }
  }
  const salida = destino ?? destinoEnMemoria();

  let escrituras = Promise.resolve();
  let fallo: unknown = null;
  const zip = new Zip((error, trozo) => {
    if (error) fallo = error;
    else escrituras = escrituras.then(() => salida.escribir(trozo));
  });

  const usados = new Set<string>();
  for (const [i, libro] of conArchivo.entries()) {
    let nombreEntrada = libro.archivo.nombre;
    for (let n = 2; usados.has(nombreEntrada.toLowerCase()); n++) {
      nombreEntrada = libro.archivo.nombre.replace(/(\.docx)$/i, `_${n}$1`);
    }
    usados.add(nombreEntrada.toLowerCase());

    const entrada = new ZipPassThrough(nombreEntrada);
    zip.add(entrada);
    const lector = libro.archivo.blob.stream().getReader();
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      entrada.push(value);
      await escrituras; // no acumular más de lo que ya se ha podido escribir
    }
    entrada.push(new Uint8Array(0), true);
    alAvanzar?.(i + 1, conArchivo.length);
  }

  zip.end();
  await escrituras;
  if (fallo) throw fallo;

  const blob = await salida.cerrar();
  if (blob) descargarBlob(blob, nombre);
}
