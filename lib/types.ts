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
  /**
   * Actividades con soluciones alternativas o con huecos que aceptan varias
   * respuestas. Opcional: los libros guardados en el navegador antes de que
   * existiera no lo traen.
   */
  conAlternativas?: number;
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

// ---------------------------------------------------------------------------
// Revisión editorial con IA (`lib/ia/`, `app/api/analisis`).

/** Qué tipo de problema es. El orden es el de los filtros de la interfaz. */
export const CATEGORIAS_IA = {
  solucion: 'Solución incorrecta o dudosa',
  alternativas: 'Faltan o sobran soluciones alternativas',
  instruccion: 'Instrucción que no encaja con la actividad',
  ambiguedad: 'Enunciado ambiguo',
  ortografia: 'Ortografía',
  gramatica: 'Gramática',
  puntuacion: 'Puntuación',
  tratamiento: 'Tratamiento del alumno',
  adecuacion: 'Adecuación a la edad',
  coherencia: 'Incoherencia',
  estilo: 'Estilo',
  otro: 'Otro',
} as const;
export type CategoriaIA = keyof typeof CATEGORIAS_IA;

export const GRAVEDADES_IA = { alta: 'Alta', media: 'Media', baja: 'Baja' } as const;
export type GravedadIA = keyof typeof GRAVEDADES_IA;

/** En qué parte de la actividad está el problema. */
export const UBICACIONES_IA = {
  enunciado: 'Enunciado',
  ejercicio: 'Ejercicio',
  solucion: 'Solución',
  alternativas: 'Soluciones alternativas',
  general: 'General',
} as const;
export type UbicacionIA = keyof typeof UBICACIONES_IA;

/** Un problema que la IA ha encontrado en una actividad. */
export interface HallazgoIA {
  codigo: string;
  guid: string;
  /** Tipo de actividad legible ("Unir"). */
  tipo: string;
  /** Enlace al editor de la actividad en el backoffice. */
  enlace: string;
  ubicacion: UbicacionIA;
  categoria: CategoriaIA;
  gravedad: GravedadIA;
  /** Texto original con el problema, copiado de la actividad. */
  fragmento: string;
  /** Texto corregido, o qué cambiar si no se arregla reescribiendo. */
  sugerencia: string;
  motivo: string;
}

export interface OpcionesAnalisis {
  /** Curso o edad de los alumnos ("1.º de Primaria"), por si no viene en los metadatos. */
  curso: string;
  /** Criterios del libro de estilo u otras indicaciones del editor, en texto libre. */
  instrucciones: string;
  /** true = no se llama a la IA: se prepara el texto que se enviaría y se estima el coste. */
  soloEstimar: boolean;
}

export const MAX_CARACTERES_INSTRUCCIONES = 20_000;
const MAX_CARACTERES_CURSO = 200;

/** Lee las opciones del análisis que manda el cliente, recortando lo que no tenga sentido. */
export function leerOpcionesAnalisis(valor: unknown): OpcionesAnalisis {
  const v = (valor && typeof valor === 'object' ? valor : {}) as Record<string, unknown>;
  const texto = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
  return {
    curso: texto(v.curso, MAX_CARACTERES_CURSO),
    instrucciones: texto(v.instrucciones, MAX_CARACTERES_INSTRUCCIONES),
    soloEstimar: v.soloEstimar === true,
  };
}

/** Resultado de cada tanda de actividades revisada (mensaje `parcial`). */
export interface TandaRevisada {
  hallazgos: HallazgoIA[];
  /** Actividades revisadas en esta tanda (tengan o no hallazgos). */
  revisadas: number;
}

export interface UsoIA {
  entrada: number;
  salida: number;
  /** Tokens de entrada servidos desde la caché de prompts (más baratos). */
  cacheLeida: number;
  cacheEscrita: number;
}

/** Fin del análisis de un libro (mensaje `success`). */
export interface FinAnalisis {
  codigo: string;
  /** Actividades del libro. */
  actividades: number;
  /** Actividades enviadas a revisar (las vacías no se envían). */
  revisables: number;
  /** Actividades que se revisaron de verdad (0 si `soloEstimar`). */
  revisadas: number;
  /** Actividades cuya tanda falló. */
  conError: number;
  modelo: string;
  soloEstimar: boolean;
  /** Tokens gastados, o los estimados si `soloEstimar`. */
  uso: UsoIA;
  /** En dólares (USD): según el uso real si se revisó, aproximado si `soloEstimar`. null si el modelo no tiene precio en `lib/ia/precios.ts`. */
  coste: number | null;
  /** Solo con `soloEstimar`: el texto que se enviaría a la IA, para descargarlo. */
  texto?: string;
}
