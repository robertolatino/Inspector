import type { PlataformaId } from './types';

/**
 * Catálogo de plataformas.
 *
 * Importante: las URLs las decide **el servidor** a partir del id. Antes el
 * cliente enviaba `url_base` y el servidor tecleaba las credenciales del
 * usuario en la dirección que le dijeran — lo que además convertía el
 * contenedor en un proxy de navegación arbitraria. El cliente solo manda el id
 * (usa `nombre` para las etiquetas del desplegable).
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
