import { coincideConCodigo } from '../../actividad/codigos';
import type { ContenidoApi } from '../../actividad/tipos';
import type { ClienteApi } from './cliente';

/**
 * Lectura de actividades por API.
 *
 * El listado (`cms/contents`) ya trae, por cada actividad, el JSON completo de
 * la pregunta (enunciado, opciones y solución): un libro de 739 actividades se
 * descarga entero en 4 peticiones y ~5 s. Antes eran minutos de paginar la
 * tabla con un navegador, más 5-10 s por actividad para abrir su editor.
 */

/** Tipo de contenido "pregunta" (actividad) en el backoffice. */
const TIPO_ACTIVIDAD = 'CTTY_14';
const TAM_PAGINA = 200;
/** Tope de seguridad: 20.000 resultados. Nadie revisa tanto de una vez. */
const MAX_PAGINAS = 100;

interface RespuestaListado {
  data?: { contents?: unknown };
}

interface RespuestaDetalle {
  data?: unknown;
}

function esContenido(valor: unknown): valor is ContenidoApi {
  return !!valor && typeof valor === 'object' && typeof (valor as ContenidoApi).guid === 'string';
}

export interface Listado {
  /** Actividades cuyo código empieza por el código padre. */
  actividades: ContenidoApi[];
  /** Resultados de la búsqueda que no empiezan por el código (otros libros). */
  descartadas: number;
}

/**
 * Todas las actividades de un código padre.
 *
 * La búsqueda de la plataforma es por subcadena y puede traer actividades de
 * otros libros (`search` también mira la descripción): se filtran por prefijo
 * del código ERP o del nombre (`coincideConCodigo`). Y el `total` que devuelve
 * no es fiable (dio 501 y luego 739 para la misma búsqueda), así que se pagina
 * hasta recibir una página incompleta.
 */
export async function listarActividadesPorCodigo(
  cliente: ClienteApi,
  codigo: string,
  avisar: (mensaje: string) => void = () => {},
): Promise<Listado> {
  const porGuid = new Map<string, ContenidoApi>();

  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const respuesta = await cliente.get<RespuestaListado>('cms/contents', {
      offset: pagina * TAM_PAGINA,
      page: pagina + 1,
      pageSize: TAM_PAGINA,
      search: codigo,
      'type[]': [TIPO_ACTIVIDAD],
      isEditorial: 1,
    });

    const contenidos = Array.isArray(respuesta.data?.contents) ? respuesta.data.contents.filter(esContenido) : [];
    for (const c of contenidos) porGuid.set(c.guid, c);

    if (contenidos.length > 0) avisar(`Página ${pagina + 1}: ${porGuid.size} resultados de la búsqueda...`);
    if (contenidos.length < TAM_PAGINA) break;
    if (pagina === MAX_PAGINAS - 1) avisar(`Se alcanzó el tope de ${MAX_PAGINAS} páginas: el resultado puede estar incompleto.`);
  }

  const todas = [...porGuid.values()];
  const actividades = todas.filter((c) => coincideConCodigo(c, codigo));
  return { actividades, descartadas: todas.length - actividades.length };
}

/** Una actividad por su GUID (para los Excel que solo traen GUIDs). null si no existe. */
export async function obtenerActividad(cliente: ClienteApi, guid: string): Promise<ContenidoApi | null> {
  const respuesta = await cliente.get<RespuestaDetalle>(`cms/contents/${encodeURIComponent(guid)}`);
  const datos = Array.isArray(respuesta.data) ? respuesta.data[0] : respuesta.data;
  return esContenido(datos) ? datos : null;
}
