'use client';

import { useCallback, useSyncExternalStore } from 'react';
import type { LibroDescargable } from '@/lib/cliente/archivos';

/**
 * Resultados de extracción (con sus Word) que sobreviven a una recarga.
 *
 * Es el equivalente de `useEstadoPersistido` para datos grandes: los Word de
 * un lote pesan decenas o cientos de MB y `sessionStorage` admite unos 5. Se
 * guardan en IndexedDB, que acepta `Blob` directamente, **un registro por
 * libro** (clave `[lista, orden]`): añadir un libro no reescribe los demás,
 * lo que importa en lotes de cientos. Igual que en `useEstadoPersistido`, se
 * lee con `useSyncExternalStore` (vacío en el servidor y hasta que carga).
 */

const BD = 'inspector';
const VERSION = 2;
const ALMACEN = 'libros';
const VACIO: LibroDescargable[] = [];

const cache = new Map<string, LibroDescargable[]>();
const oyentes = new Map<string, Set<() => void>>();
const cargando = new Set<string>();

function abrirBd(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const peticion = indexedDB.open(BD, VERSION);
    peticion.onupgradeneeded = () => {
      const bd = peticion.result;
      // La versión 1 guardaba la lista entera en un solo registro.
      if (bd.objectStoreNames.contains('resultados')) bd.deleteObjectStore('resultados');
      if (!bd.objectStoreNames.contains(ALMACEN)) bd.createObjectStore(ALMACEN);
    };
    peticion.onsuccess = () => resolve(peticion.result);
    peticion.onerror = () => reject(peticion.error);
  });
}

/**
 * Todas las operaciones van en fila: cada una abre su propia conexión, y sin
 * la fila un "limpiar" cuya conexión tardara más en abrirse podía ejecutarse
 * después del primer "añadir" y borrarlo.
 */
let fila: Promise<unknown> = Promise.resolve();

function operar<T>(modo: IDBTransactionMode, fn: (almacen: IDBObjectStore) => IDBRequest): Promise<T> {
  const operacion = fila.then(async () => {
    const bd = await abrirBd();
    try {
      return await new Promise<T>((resolve, reject) => {
        const peticion = fn(bd.transaction(ALMACEN, modo).objectStore(ALMACEN));
        peticion.onsuccess = () => resolve(peticion.result as T);
        peticion.onerror = () => reject(peticion.error);
      });
    } finally {
      bd.close();
    }
  });
  // Un fallo no debe bloquear las operaciones siguientes.
  fila = operacion.catch(() => {});
  return operacion;
}

/** Todas las claves de una lista: `[lista, 0]` … `[lista, ∞]`. */
function rango(clave: string): IDBKeyRange {
  return IDBKeyRange.bound([clave, 0], [clave, Number.MAX_SAFE_INTEGER]);
}

function notificar(clave: string) {
  oyentes.get(clave)?.forEach((fn) => fn());
}

function suscribir(clave: string, alCambiar: () => void): () => void {
  let conjunto = oyentes.get(clave);
  if (!conjunto) oyentes.set(clave, (conjunto = new Set()));
  conjunto.add(alCambiar);

  if (!cache.has(clave) && !cargando.has(clave)) {
    cargando.add(clave);
    operar<LibroDescargable[]>('readonly', (a) => a.getAll(rango(clave)))
      .then((guardados) => {
        // Si mientras tanto ya se escribió algo nuevo, eso manda.
        if (!cache.has(clave)) {
          cache.set(clave, Array.isArray(guardados) ? guardados : VACIO);
          notificar(clave);
        }
      })
      .catch(() => {
        /* sin IndexedDB (modo privado...): simplemente no se recupera nada */
      })
      .finally(() => cargando.delete(clave));
  }

  return () => {
    conjunto.delete(alCambiar);
  };
}

function anadirLibro(clave: string, libro: LibroDescargable) {
  const actuales = cache.get(clave) ?? VACIO;
  const orden = actuales.length;
  cache.set(clave, [...actuales, libro]);
  notificar(clave);
  operar('readwrite', (a) => a.put(libro, [clave, orden])).catch(() => {
    /* cuota superada o sin IndexedDB: se pierde solo la persistencia */
  });
}

function limpiarLista(clave: string) {
  cache.set(clave, VACIO);
  notificar(clave);
  operar('readwrite', (a) => a.delete(rango(clave))).catch(() => {});
}

/**
 * Borra todos los Word guardados en este navegador. Se llama al cerrar sesión:
 * en un equipo compartido no deben quedar los documentos del usuario anterior.
 */
export async function borrarLibrosGuardados(): Promise<void> {
  // También las listas que se estén cargando, para que su lectura no las reponga.
  for (const clave of new Set([...cache.keys(), ...cargando])) {
    cache.set(clave, VACIO);
    notificar(clave);
  }
  await operar('readwrite', (a) => a.clear()).catch(() => {});
}

export function useLibrosGuardados(clave: string) {
  const libros = useSyncExternalStore(
    useCallback((alCambiar: () => void) => suscribir(clave, alCambiar), [clave]),
    useCallback(() => cache.get(clave) ?? VACIO, [clave]),
    () => VACIO,
  );

  const anadir = useCallback((libro: LibroDescargable) => anadirLibro(clave, libro), [clave]);
  const limpiar = useCallback(() => limpiarLista(clave), [clave]);
  return { libros, anadir, limpiar };
}
