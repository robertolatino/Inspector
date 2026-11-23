import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { ErrorVisible } from '../errores';
import type { UsoIA } from '../types';
import { esquemaRevision, type RespuestaRevision } from './esquema';
import { INSTRUCCIONES_REVISION, mensajeRevision } from './prompt';

/**
 * Llamada a la API de Claude para revisar una tanda de actividades.
 *
 * La clave va en `ANTHROPIC_API_KEY` (`.env` en el servidor, `.env.local` en
 * desarrollo). Sin ella la revisión no está disponible, pero "Solo estimar el
 * coste" sí, porque no llama a la API.
 */

export const MODELO_POR_DEFECTO = 'claude-opus-5-5';

const ESFUERZOS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
type Esfuerzo = (typeof ESFUERZOS)[number];

export interface ConfiguracionIA {
  modelo: string;
  esfuerzo: Esfuerzo;
}

export function iaConfigurada(): boolean {
  return !!process.env.ANTHROPIC_API_KEY?.trim();
}

export function configuracionIA(): ConfiguracionIA {
  const esfuerzo = process.env.IA_ESFUERZO?.trim();
  return {
    modelo: process.env.IA_MODELO?.trim() || MODELO_POR_DEFECTO,
    // `medium` es el valor por defecto de Opus 5.5; se fija para no depender de él.
    esfuerzo: ESFUERZOS.find((e) => e === esfuerzo) ?? 'medium',
  };
}

/**
 * Error que no se arregla reintentando (clave inválida, sin saldo, modelo que
 * no existe): detiene el análisis entero en lugar de fallar tanda a tanda.
 */
export class IAFatalError extends ErrorVisible {}

export function crearClienteIA(): Anthropic {
  // Lee ANTHROPIC_API_KEY. Los 429, 5xx y cortes de red los reintenta el SDK.
  return new Anthropic({ maxRetries: 4 });
}

export interface ResultadoRevision {
  /** null si la respuesta se cortó por longitud (`truncada`). */
  respuesta: RespuestaRevision | null;
  truncada: boolean;
  uso: UsoIA;
}

export async function revisarTanda(
  cliente: Anthropic,
  config: ConfiguracionIA,
  criterios: string | null,
  textos: readonly string[],
  signal: AbortSignal,
): Promise<ResultadoRevision> {
  // Instrucciones fijas + criterios del libro, cacheados juntos: son iguales en
  // todas las tandas de un libro (la caché solo actúa por encima de un tamaño
  // mínimo; por debajo, la marca no hace nada).
  const sistema: Anthropic.Beta.BetaTextBlockParam[] = [{ type: 'text', text: INSTRUCCIONES_REVISION }];
  if (criterios) sistema.push({ type: 'text', text: criterios });
  sistema[sistema.length - 1].cache_control = { type: 'ephemeral' };

  let mensaje: Anthropic.Beta.BetaMessage;
  try {
    // `create` y no `parse`: `parse` lanza si el JSON llega cortado y se pierde
    // el uso de tokens; así se puede comprobar `stop_reason` antes de leerlo.
    mensaje = await cliente.beta.messages.create(
      {
        model: config.modelo,
        max_tokens: 16000,
        // Si el modelo rechaza la petición por sus filtros de seguridad (falsos
        // positivos con textos escolares), la API la reintenta con otro modelo.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: sistema,
        messages: [{ role: 'user', content: mensajeRevision(textos) }],
        output_config: { effort: config.esfuerzo, format: betaZodOutputFormat(esquemaRevision) },
      },
      { signal },
    );
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      throw new IAFatalError('La clave de la API de Claude (ANTHROPIC_API_KEY) no es válida o no tiene permiso.');
    }
    if (e instanceof Anthropic.NotFoundError) {
      throw new IAFatalError(`El modelo ${config.modelo} no existe o no está disponible para esta cuenta (IA_MODELO).`);
    }
    // 400: petición mal formada o sin saldo ("Your credit balance is too low...").
    if (e instanceof Anthropic.BadRequestError) throw new IAFatalError(`La API de Claude ha rechazado la petición: ${e.message}`);
    // 429, 5xx o sin conexión, ya reintentados por el SDK. Una cancelación se propaga tal cual.
    if (e instanceof Anthropic.APIError && !(e instanceof Anthropic.APIUserAbortError)) {
      throw new ErrorVisible(`La API de Claude no ha respondido (${e.status ?? 'sin conexión'}).`);
    }
    throw e;
  }

  const uso: UsoIA = {
    entrada: mensaje.usage.input_tokens,
    salida: mensaje.usage.output_tokens,
    cacheLeida: mensaje.usage.cache_read_input_tokens ?? 0,
    cacheEscrita: mensaje.usage.cache_creation_input_tokens ?? 0,
  };

  if (mensaje.stop_reason === 'refusal') throw new ErrorVisible('La IA no ha querido revisar esta tanda.');
  if (mensaje.stop_reason === 'max_tokens') return { respuesta: null, truncada: true, uso };

  const texto = mensaje.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  let json: unknown;
  try {
    json = JSON.parse(texto);
  } catch {
    throw new ErrorVisible('La respuesta de la IA no es JSON válido.');
  }
  const leido = esquemaRevision.safeParse(json);
  if (!leido.success) throw new ErrorVisible('La respuesta de la IA no tiene el formato esperado.');
  return { respuesta: leido.data, truncada: false, uso };
}
