/**
 * Contratos de datos compartidos entre el servidor y el cliente.
 *
 * Antes cada ruta y cada `useState` declaraba `any[]`, así que un cambio en la
 * forma de los datos no lo detectaba nadie hasta que fallaba en pantalla.
 */

export type PlataformaId = 'EPD' | 'BYME';

/**
 * Una actividad tal y como viaja en el Excel: las claves son literalmente las
 * cabeceras de las columnas, tanto en el archivo que genera el recolector como
 * en el que se exporta desde Tangerine.
 */
export interface ActividadRef {
  'GUID/ERP': string;
  Name: string;
}

/**
 * Valida una fila de actividad. Lo usan tanto la lectura del Excel en el cliente
 * como la ruta del extractor: el servidor no se fía de lo que le llega.
 */
export function esActividadRef(valor: unknown): valor is ActividadRef {
  if (typeof valor !== 'object' || valor === null) return false;
  const fila = valor as Record<string, unknown>;
  return (
    typeof fila['GUID/ERP'] === 'string' &&
    fila['GUID/ERP'].trim() !== '' &&
    typeof fila.Name === 'string' &&
    fila.Name.trim() !== ''
  );
}

/**
 * `completo` (por defecto): tipo, metadatos, vista previa convertida a texto,
 * solución e imágenes. `captura`: solo la captura visual de cada actividad.
 */
export type ModoExtraccion = 'completo' | 'captura';

export interface OpcionesExtraccion {
  modo: ModoExtraccion;
  /** Incrustar las imágenes de las actividades en el Word (modo completo). */
  incluirImagenes: boolean;
  /** Añadir la vista previa como imagen, pintada con el motor de la plataforma (modo completo). */
  capturaReal: boolean;
}

export const OPCIONES_POR_DEFECTO: OpcionesExtraccion = {
  modo: 'completo',
  incluirImagenes: true,
  capturaReal: true,
};

/** Lee las opciones que manda el cliente, con los valores por defecto para lo que falte. */
export function leerOpciones(valor: unknown): OpcionesExtraccion {
  const v = (valor && typeof valor === 'object' ? valor : {}) as Record<string, unknown>;
  return {
    modo: v.modo === 'captura' ? 'captura' : 'completo',
    incluirImagenes: typeof v.incluirImagenes === 'boolean' ? v.incluirImagenes : OPCIONES_POR_DEFECTO.incluirImagenes,
    capturaReal: typeof v.capturaReal === 'boolean' ? v.capturaReal : OPCIONES_POR_DEFECTO.capturaReal,
  };
}

/** Resultado de un libro (un código padre) o de un Excel de actividades. */
export interface ResultadoLibro {
  codigo: string;
  estado: 'ok' | 'vacio' | 'error';
  /** Mensaje para el usuario si `estado` es `error`. */
  error?: string;
  actividades: number;
  /** Nº de actividades por tipo ("Unir": 13...). */
  porTipo: Record<string, number>;
  /** Actividades vacías en el editor. */
  vacias: number;
  /** Actividades sin solución automática (corrección manual o sin definir). */
  sinSolucion: number;
  /** Word en base64. null si no hay nada que descargar. */
  archivo: { nombre: string; base64: string } | null;
}

/**
 * Códigos que se mandan en cada petición del lote. No es un límite para el
 * usuario: si pega más, la interfaz los reparte en tandas sucesivas. Existe
 * porque cada petición puede durar como mucho una hora (`maxDuration` y el
 * timeout de Cloud Run).
 */
export const CODIGOS_POR_TANDA = 50;

/** Fin de una tanda del lote. `pendientes`: códigos que no dio tiempo a empezar y hay que reenviar. */
export interface FinTanda {
  procesados: number;
  correctos: number;
  pendientes: string[];
}

/** Protocolo del stream NDJSON: una línea de JSON por mensaje. */
export type MensajeStream<T, P = never> =
  | { type: 'log'; message: string }
  | { type: 'parcial'; data: P }
  | { type: 'success'; data: T }
  | { type: 'error'; error: string };
