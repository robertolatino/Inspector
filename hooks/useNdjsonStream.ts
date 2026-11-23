'use client';

import { useCallback, useRef, useState } from 'react';
import { crearLectorLineas } from '@/lib/lectorLineas';
import type { MensajeStream } from '@/lib/types';

/**
 * Lector del stream NDJSON del servidor, el único para todas las vistas.
 *
 * Un mensaje puede llegar partido en varios chunks de red (sobre todo el
 * `success`, que es el más grande): `lib/lectorLineas` recompone las líneas
 * antes de leerlas. Tener un solo lector evita que una vista lo haga bien y
 * otra no.
 *
 * `alParcial` recibe los resultados intermedios (p. ej. cada libro de un lote)
 * en cuanto llegan, sin esperar al final.
 */
export function useNdjsonStream<T, P = never>() {
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [ejecutando, setEjecutando] = useState(false);
  const abortoRef = useRef<AbortController | null>(null);

  const ejecutar = useCallback(
    async (
      url: string,
      cuerpo: unknown,
      alParcial?: (parcial: P) => void,
      /** `conservarLogs`: no vaciar la terminal (p. ej. en las tandas 2, 3... de un lote). */
      { conservarLogs = false }: { conservarLogs?: boolean } = {},
    ): Promise<T | null> => {
      const aborto = new AbortController();
      abortoRef.current = aborto;

      setEjecutando(true);
      setError('');
      if (!conservarLogs) setLogs([]);

      // Envuelto en un objeto: TypeScript no ve las asignaciones hechas dentro del
      // closure de `procesar` y estrecharía el tipo a null.
      const salida: { valor: T | null } = { valor: null };

      try {
        const respuesta = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cuerpo),
          signal: aborto.signal,
        });

        // Los errores de validación y de sesión son JSON normal, no NDJSON.
        if (!respuesta.ok) {
          const datos = await respuesta.json().catch(() => null);
          setError(datos?.error ?? `El servidor respondió ${respuesta.status}.`);
          return null;
        }
        if (!respuesta.body) {
          setError('El servidor no devolvió ningún flujo de datos.');
          return null;
        }

        const lector = crearLectorLineas((linea) => {
          let mensaje: MensajeStream<T, P>;
          try {
            mensaje = JSON.parse(linea);
          } catch {
            console.error('Línea NDJSON ilegible:', linea.slice(0, 200));
            return;
          }

          if (mensaje.type === 'log') setLogs((prev) => [...prev, mensaje.message]);
          else if (mensaje.type === 'parcial') alParcial?.(mensaje.data);
          else if (mensaje.type === 'success') salida.valor = mensaje.data;
          else if (mensaje.type === 'error') setError(mensaje.error);
        });

        const flujo = respuesta.body.getReader();
        const decodificador = new TextDecoder();
        for (;;) {
          const { done, value } = await flujo.read();
          if (done) break;
          lector.escribir(decodificador.decode(value, { stream: true }));
        }
        lector.escribir(decodificador.decode());
        lector.terminar();

        return salida.valor;
      } catch (e) {
        // Cancelar es una acción del usuario, no un error que haya que mostrar.
        if (!(e instanceof Error && e.name === 'AbortError')) {
          setError('Error de conexión con el servidor.');
        }
        return null;
      } finally {
        setEjecutando(false);
        abortoRef.current = null;
      }
    },
    [],
  );

  /** Aborta la petición: el servidor lo detecta y deja de trabajar. */
  const cancelar = useCallback(() => abortoRef.current?.abort(), []);

  /** Añade una línea propia de la vista a la terminal. */
  const anotar = useCallback((mensaje: string) => setLogs((prev) => [...prev, mensaje]), []);
  /** Vacía la terminal (para vistas que encadenan varias peticiones con `conservarLogs`). */
  const vaciarLogs = useCallback(() => setLogs([]), []);

  return { logs, error, ejecutando, ejecutar, cancelar, anotar, vaciarLogs };
}
