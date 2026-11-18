/**
 * Modelo de una actividad tal como la usa Inspector, ya independiente de la
 * forma en que la sirve la API del publisher (ver `normalizar.ts`).
 */

/** Lo que devuelve la API por cada contenido. Solo los campos que se usan. */
export interface ContenidoApi {
  guid: string;
  name?: string | null;
  erp_id?: string | null;
  description?: string | null;
  /** JSON (en texto) de la pregunta. null en las actividades vacías. */
  data?: unknown;
  /** Solo en el detalle (`cms/contents/{guid}`): misma pregunta que `data`. */
  question_data?: unknown;
  question_type_guid?: string | null;
  question_type_name?: string | null;
  status?: string | null;
  question_status?: string | null;
  is_evaluable?: number | boolean | null;
  is_teacher_only?: number | boolean | null;
  is_ai_generated?: number | boolean | null;
  author_name?: string | null;
  author_lastname?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  educationLevels?: { education_level_name?: string | null }[] | null;
  educationYears?: { education_year_name?: string | null }[] | null;
  disciplines?: { discipline_name?: string | null }[] | null;
  langs?: { name?: string | null }[] | null;
}

export interface TipoActividad {
  /** `QT_n` del catálogo, o null si el tipo no está catalogado. */
  qt: string | null;
  /** `editorType.editorSubtype` (p. ej. `classify.LinkingLines`). */
  clave: string | null;
  /** Nombre legible en español (p. ej. "Unir"). */
  etiqueta: string;
  /** `type` interno de Lemonade (`mcq`, `clozetext`...): decide cómo se pinta. */
  interno: string | null;
  /** false = corrección manual. null si el tipo no está catalogado. */
  autocorregible: boolean | null;
}

export interface Metadatos {
  estado: string | null;
  estadoPregunta: string | null;
  etapas: string[];
  cursos: string[];
  asignaturas: string[];
  idiomas: string[];
  evaluable: boolean | null;
  soloDocente: boolean | null;
  generadaConIA: boolean | null;
  autor: string | null;
  creada: string | null;
  modificada: string | null;
}

/** Cuerpo de la pregunta de Lemonade (`stimulus`, `options`, `validation`...). */
export type Pregunta = Record<string, unknown>;

export interface Actividad {
  guid: string;
  /** Código de la actividad: el ERP si lo tiene, si no el nombre. */
  codigo: string;
  /** Título legible, solo cuando es distinto del código (actividades con ERP). */
  titulo: string | null;
  tipo: TipoActividad;
  metadatos: Metadatos;
  /** null si la actividad está vacía en el editor. */
  pregunta: Pregunta | null;
  /**
   * El JSON completo tal como lo guarda la plataforma (con su envoltorio).
   * Es lo que necesita el motor de la plataforma para pintar la vista previa
   * (`lib/publisher/capturas.ts`).
   */
  original: Record<string, unknown> | null;
}
