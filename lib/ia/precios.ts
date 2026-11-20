import type { UsoIA } from '../types.ts';

/**
 * Precios de la API de Claude en dólares por millón de tokens (noviembre de
 * 2026). Solo sirven para mostrar el coste en la terminal: lo que se cobra de
 * verdad está en la Claude Console (platform.claude.com/cost).
 */
interface Precio {
  entrada: number;
  salida: number;
  /** Lectura de la caché de prompts. */
  cacheLeida: number;
}

export const PRECIOS: Readonly<Record<string, Precio>> = {
  'claude-opus-5-5': { entrada: 4, salida: 20, cacheLeida: 0.2 },
  'claude-sonnet-5-5': { entrada: 2, salida: 10, cacheLeida: 0.1 },
  // Lectura de caché sin precio publicado a mano: se supone el 10 % de la entrada, como en otros modelos.
  'claude-haiku-5-5': { entrada: 0.1, salida: 0.5, cacheLeida: 0.01 },
};

/** Escribir en la caché (TTL de 5 minutos) cuesta 1,25 veces la entrada normal. */
const RECARGO_CACHE_ESCRITA = 1.25;

/** Coste en dólares, o null si el modelo no está en la tabla. */
export function costeDe(modelo: string, uso: UsoIA): number | null {
  const p = PRECIOS[modelo];
  if (!p) return null;
  return (
    (uso.entrada * p.entrada + uso.cacheEscrita * p.entrada * RECARGO_CACHE_ESCRITA + uso.cacheLeida * p.cacheLeida + uso.salida * p.salida) /
    1_000_000
  );
}

/**
 * Para "Solo estimar el coste": tokens aproximados sin llamar a la API.
 * Orientativo. El texto en castellano o catalán sale a unos 3,5 caracteres
 * por token, y la salida (razonamiento incluido) se calcula a unos 300 tokens
 * por actividad. El coste real de cada revisión se muestra al terminarla.
 */
const CARACTERES_POR_TOKEN = 3.5;
const SALIDA_POR_ACTIVIDAD = 300;

export function estimarUso(caracteresEnviados: number, actividades: number): UsoIA {
  return {
    entrada: Math.ceil(caracteresEnviados / CARACTERES_POR_TOKEN),
    salida: actividades * SALIDA_POR_ACTIVIDAD,
    cacheLeida: 0,
    cacheEscrita: 0,
  };
}

export function sumarUso(total: UsoIA, mas: UsoIA): void {
  total.entrada += mas.entrada;
  total.salida += mas.salida;
  total.cacheLeida += mas.cacheLeida;
  total.cacheEscrita += mas.cacheEscrita;
}

export function usoVacio(): UsoIA {
  return { entrada: 0, salida: 0, cacheLeida: 0, cacheEscrita: 0 };
}
