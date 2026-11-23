import type { PlataformaId } from './types';

/**
 * Catálogo de plataformas.
 *
 * Las URLs las decide siempre **el servidor** a partir del id: el cliente solo
 * manda el id (y usa `nombre` para el desplegable). Si pudiera mandar una URL,
 * el servidor enviaría las credenciales del usuario a donde le dijeran.
 *
 * `urlApi` es la API REST que usa por debajo el propio backoffice: la SPA la
 * deriva quitando el primer subdominio (`publisher.edelvivesdigitalplus.com` →
 * `edelvivesdigitalplus.com/api/`). Comprobado en EPD; en ByME se asume el
 * mismo esquema.
 */
export const PLATAFORMAS = {
  EPD: {
    id: 'EPD',
    nombre: 'Edelvives Digital Plus',
    urlBase: 'https://publisher.edelvivesdigitalplus.com',
    urlApi: 'https://edelvivesdigitalplus.com/api/',
  },
  BYME: {
    id: 'BYME',
    nombre: 'ByME Digital',
    urlBase: 'https://publisher.bymedigital.com',
    urlApi: 'https://bymedigital.com/api/',
  },
} as const satisfies Record<PlataformaId, { id: PlataformaId; nombre: string; urlBase: string; urlApi: string }>;

export const PLATAFORMAS_LISTA = Object.values(PLATAFORMAS);

export function esPlataformaId(valor: unknown): valor is PlataformaId {
  return typeof valor === 'string' && Object.hasOwn(PLATAFORMAS, valor);
}

export function urlBaseDe(id: PlataformaId): string {
  return PLATAFORMAS[id].urlBase;
}

export function urlApiDe(id: PlataformaId): string {
  return PLATAFORMAS[id].urlApi;
}

/** Enlace directo al editor de una actividad en el backoffice. */
export function urlEditorActividad(id: PlataformaId, guid: string): string {
  return `${urlBaseDe(id)}/contents/activities/${encodeURIComponent(guid)}/2`;
}
