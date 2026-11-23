import { ErrorVisible, mensajeParaUsuario } from './errores';
import type { MensajeStream } from './types';

/**
 * Canal de progreso hacia el cliente. Lo reciben los motores de extracción
 * para emitir logs sin saber nada de streams ni de HTTP.
 */
export interface CanalNdjson<T, P = never> {
  log(mensaje: string): void;
  /** Resultado intermedio (p. ej. un libro terminado dentro de un lote). */
  parcial(data: P): void;
  exito(data: T): void;
  error(mensaje: string): void;
  /** true si el cliente se fue: los bucles largos deben consultarlo y parar. */
  cancelado(): boolean;
}

/**
 * Envuelve un trabajo largo en una respuesta NDJSON (una línea de JSON por
 * mensaje).
 *
 * Centraliza tres cosas que toda ruta larga necesita: el `finally` que cierra
 * el stream, ignorar los envíos posteriores a un abort (`enqueue` lanzaría y
 * taparía el error real) y convertir cualquier excepción en un mensaje de error
 * en lugar de un stream cortado. Al usuario solo le llega el texto de los
 * `ErrorVisible`; el resto se registra en el servidor (ver `lib/errores.ts`).
 */
export function respuestaNdjson<T, P = never>(
  signal: AbortSignal,
  trabajo: (canal: CanalNdjson<T, P>) => Promise<void>,
): Response {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let cerrado = false;

      const enviar = (mensaje: MensajeStream<T, P>) => {
        if (cerrado || signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(mensaje) + '\n'));
        } catch {
          cerrado = true; // el cliente cerró el stream por su lado
        }
      };

      const canal: CanalNdjson<T, P> = {
        log: (mensaje) => enviar({ type: 'log', message: mensaje }),
        parcial: (data) => enviar({ type: 'parcial', data }),
        exito: (data) => enviar({ type: 'success', data }),
        error: (mensaje) => enviar({ type: 'error', error: mensaje }),
        cancelado: () => signal.aborted,
      };

      try {
        await trabajo(canal);
      } catch (e) {
        if (!(e instanceof ErrorVisible) && !signal.aborted) console.error('[stream]', e);
        canal.error(mensajeParaUsuario(e));
      } finally {
        if (!cerrado) {
          cerrado = true;
          try {
            controller.close();
          } catch {
            /* ya estaba cerrado */
          }
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson',
      // no-transform es imprescindible: un proxy que bufferice rompe el streaming.
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
