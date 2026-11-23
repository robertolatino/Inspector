import { compararCodigos, nombreArchivo } from './actividad/codigos';
import { imagenesDe } from './actividad/nodos';
import { normalizarActividad } from './actividad/normalizar';
import type { Actividad, ContenidoApi } from './actividad/tipos';
import { vistaDeActividad, type Vista } from './actividad/vista';
import { mapConLimite } from './concurrencia';
import { generarDocumento, type EntradaDocumento } from './docx/documento';
import { prepararImagenes, type ImagenLista } from './docx/imagenes';
import { listarActividadesPorCodigo, obtenerActividad } from './publisher/api/actividades';
import type { ClienteApi } from './publisher/api/cliente';
import { MotorVistaPreviaError, type MotorVistaPrevia } from './publisher/capturas';
import { SesionCaducadaError } from './publisher/errores';
import type { ActividadRef, OpcionesExtraccion, PlataformaId, ResultadoLibro } from './types';

/**
 * Extracción de un libro de principio a fin: actividades por API → vista y
 * solución de cada una → (vistas previas e imágenes, en paralelo) → Word.
 *
 * La comparten la ruta de lotes (un código padre por libro) y la del Excel
 * (una lista de GUIDs). Los errores de un libro los gestiona quien llama; una
 * sesión caducada (`SesionCaducadaError`) debe interrumpir el lote entero.
 */

export interface ContextoExtraccion {
  plataforma: PlataformaId;
  cliente: ClienteApi;
  /** Motor de vista previa compartido por todos los libros de la petición (ver `conMotorVistaPrevia`). */
  vistaPrevia: MotorVistaPrevia;
  log: (mensaje: string) => void;
  cancelado: () => boolean;
  signal: AbortSignal;
}

/** Por encima de esto, los avisos por actividad se resumen para no inundar la terminal. */
const MAX_AVISOS_LOG = 25;
const CONCURRENCIA_DETALLE = 8;

function resultadoVacio(codigo: string, estado: ResultadoLibro['estado'], error?: string): ResultadoLibro {
  return { codigo, estado, error, actividades: 0, porTipo: {}, vacias: 0, sinSolucion: 0, archivo: null };
}

async function construirLibro(
  ctx: ContextoExtraccion,
  codigo: string,
  contenidos: ContenidoApi[],
  opciones: OpcionesExtraccion,
  /** false = respetar el orden recibido (el del Excel, p. ej. la posición en Tangerine). */
  ordenar = true,
): Promise<ResultadoLibro> {
  const actividades: Actividad[] = contenidos.map(normalizarActividad);
  if (ordenar) actividades.sort((a, b) => compararCodigos(a.codigo, b.codigo));
  if (!actividades.length) return resultadoVacio(codigo, 'vacio');

  const porTipo: Record<string, number> = {};
  for (const a of actividades) porTipo[a.tipo.etiqueta] = (porTipo[a.tipo.etiqueta] ?? 0) + 1;
  const vacias = actividades.filter((a) => !a.pregunta).length;

  // Vista previa y solución (solo modo completo).
  const completo = opciones.modo === 'completo';
  const vistas: (Vista | null)[] = completo ? actividades.map(vistaDeActividad) : actividades.map(() => null);
  const avisos = actividades.flatMap((a, i) => (vistas[i]?.avisos ?? []).map((aviso) => `Aviso en ${a.codigo}: ${aviso}`));
  avisos.slice(0, MAX_AVISOS_LOG).forEach(ctx.log);
  if (avisos.length > MAX_AVISOS_LOG) ctx.log(`... y ${avisos.length - MAX_AVISOS_LOG} avisos más.`);
  const sinSolucion = vistas.filter((v) => v && !v.solucion.length).length;
  const conAlternativas = vistas.filter((v) => v && (v.alternativas.length || v.variantes)).length;
  if (conAlternativas) ctx.log(`${conAlternativas} actividades con soluciones alternativas o huecos con varias respuestas.`);

  // Vista previa como imagen, pintada con el motor de la plataforma (modo
  // "solo vistas previas", o en el completo si está marcada la opción).
  const vistasPrevias = async (): Promise<Map<string, ImagenLista | null>> => {
    if (completo && !opciones.capturaReal) return new Map();
    try {
      return await ctx.vistaPrevia.capturar({ actividades, log: ctx.log, cancelado: ctx.cancelado });
    } catch (e) {
      // En "solo vistas previas" la imagen es todo el contenido: sin ella no hay libro.
      if (!completo || !(e instanceof MotorVistaPreviaError)) throw e;
      ctx.log(`Aviso: ${e.message}. El Word se genera sin las imágenes de vista previa.`);
      return new Map();
    }
  };

  // Imágenes propias de las actividades: descargadas una vez y reducidas.
  const imagenesPropias = async (): Promise<Map<string, ImagenLista | null>> => {
    if (!completo || !opciones.incluirImagenes) return new Map();
    const refs = vistas.flatMap((v) =>
      v ? imagenesDe([...v.previa, ...v.solucion, ...v.alternativas.flatMap((alt) => alt.nodos), ...v.respuestaModelo]) : [],
    );
    if (!refs.length) return new Map();
    ctx.log(`Preparando ${new Set(refs.map((r) => r.url)).size} imágenes...`);
    return prepararImagenes(refs, { signal: ctx.signal, avisar: ctx.log });
  };

  // Las dos cosas son independientes (navegador una, red y CPU la otra): a la vez.
  const [capturas, imagenes] = await Promise.all([vistasPrevias(), imagenesPropias()]);
  if (ctx.cancelado()) return resultadoVacio(codigo, 'error', 'Cancelado.');

  ctx.log('Generando el documento Word...');
  const entradas: EntradaDocumento[] = actividades.map((actividad, i) => ({
    actividad,
    vista: vistas[i],
    captura: capturas.get(actividad.guid) ?? null,
  }));
  const buffer = await generarDocumento(entradas, imagenes, {
    titulo: codigo,
    plataforma: ctx.plataforma,
    modo: opciones.modo,
    incluirImagenes: opciones.incluirImagenes,
  });
  ctx.log(`Word listo: ${actividades.length} actividades, ${(buffer.length / 1024 / 1024).toFixed(1)} MB.`);

  return {
    codigo,
    estado: 'ok',
    actividades: actividades.length,
    porTipo,
    vacias,
    sinSolucion,
    conAlternativas,
    archivo: {
      nombre: nombreArchivo(completo ? codigo : `${codigo}_capturas`, 'docx'),
      base64: buffer.toString('base64'),
    },
  };
}

/** Un libro a partir de su código padre. */
export async function extraerPorCodigo(
  ctx: ContextoExtraccion,
  codigo: string,
  opciones: OpcionesExtraccion,
): Promise<ResultadoLibro> {
  ctx.log(`Buscando las actividades de ${codigo}...`);
  const { actividades, descartadas } = await listarActividadesPorCodigo(ctx.cliente, codigo, ctx.log);
  if (descartadas > 0) ctx.log(`Se descartan ${descartadas} resultados que no empiezan por ${codigo}.`);
  ctx.log(`${actividades.length} actividades encontradas.`);
  if (!actividades.length) return resultadoVacio(codigo, 'vacio');

  return construirLibro(ctx, codigo, actividades, opciones);
}

/** Una lista de actividades por GUID (Excel del recolector o de Tangerine). */
export async function extraerPorGuids(
  ctx: ContextoExtraccion,
  refs: ActividadRef[],
  titulo: string,
  opciones: OpcionesExtraccion,
): Promise<ResultadoLibro> {
  ctx.log(`Leyendo ${refs.length} actividades...`);
  let leidas = 0;

  const contenidos = await mapConLimite(
    refs,
    CONCURRENCIA_DETALLE,
    async (ref) => {
      const contenido = await obtenerActividad(ctx.cliente, ref['GUID/ERP'].trim()).catch((e: unknown) => {
        // Sin sesión no tiene sentido seguir: se propaga.
        if (e instanceof SesionCaducadaError) throw e;
        return null;
      });
      leidas++;
      if (!contenido) ctx.log(`No se encontró ${ref.Name} (${ref['GUID/ERP']}).`);
      else if (leidas % 50 === 0) ctx.log(`${leidas}/${refs.length} actividades leídas...`);
      return contenido;
    },
    ctx.cancelado,
  );

  const encontradas = contenidos.filter((c): c is ContenidoApi => !!c);
  ctx.log(`${encontradas.length} de ${refs.length} actividades encontradas.`);
  return construirLibro(ctx, titulo, encontradas, opciones, false);
}
