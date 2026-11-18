import { buscarTipo } from './catalogo.ts';
import { esCodigoVacio, esIdentificadorInterno } from './codigos.ts';
import type { Actividad, ContenidoApi, Metadatos, Pregunta, TipoActividad } from './tipos.ts';

/**
 * Convierte un contenido de la API en una `Actividad`.
 *
 * El JSON de la pregunta llega en tres formas distintas según la versión del
 * editor con que se creó (comprobado sobre un libro entero y 3 ejemplos de
 * cada tipo):
 *
 * 1. Plana: `{ type, stimulus, options, validation, editorType, ... }`.
 * 2. Anidada: `{ title, type, editorType, data: { type, stimulus, ... } }`.
 * 3. Anidada sin `type` arriba: `{ data: { type, stimulus, ... } }`.
 *
 * Aquí se reducen a una sola: el cuerpo de la pregunta (`pregunta`) más el
 * tipo resuelto. Las actividades vacías (`data: null`, típicamente las que se
 * llaman "Lemonade") se conservan con `pregunta: null`: en el Word aparecen
 * marcadas en lugar de desaparecer.
 */

function parsearJson(valor: unknown): Record<string, unknown> | null {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'object') return Array.isArray(valor) ? null : (valor as Record<string, unknown>);
  if (typeof valor !== 'string') return null;
  try {
    const resultado: unknown = JSON.parse(valor);
    return resultado && typeof resultado === 'object' && !Array.isArray(resultado)
      ? (resultado as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function texto(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null;
}

function booleano(valor: unknown): boolean | null {
  if (valor === null || valor === undefined) return null;
  return valor === true || valor === 1 || valor === '1';
}

function nombres<T>(lista: T[] | null | undefined, campo: (e: T) => string | null | undefined): string[] {
  if (!Array.isArray(lista)) return [];
  return [...new Set(lista.map(campo).filter((v): v is string => typeof v === 'string' && v.trim() !== ''))];
}

/** Separa el cuerpo de la pregunta del envoltorio, sea cual sea la forma. */
export function extraerPregunta(bruto: Record<string, unknown> | null): {
  pregunta: Pregunta | null;
  envoltorio: Record<string, unknown> | null;
} {
  if (!bruto) return { pregunta: null, envoltorio: null };

  const interior = bruto.data;
  if (interior && typeof interior === 'object' && !Array.isArray(interior)) {
    return { pregunta: interior as Pregunta, envoltorio: bruto };
  }
  return { pregunta: bruto, envoltorio: bruto };
}

function resolverTipo(
  contenido: ContenidoApi,
  pregunta: Pregunta | null,
  envoltorio: Record<string, unknown> | null,
): TipoActividad {
  const editorType = texto(envoltorio?.editorType) ?? texto(pregunta?.editorType);
  const editorSubtype = texto(envoltorio?.editorSubtype) ?? texto(pregunta?.editorSubtype);
  const claveEditor = editorType && editorSubtype ? `${editorType}.${editorSubtype}` : null;
  const interno = texto(pregunta?.type) ?? texto(envoltorio?.type);

  const catalogo = buscarTipo({
    clave: claveEditor ?? contenido.question_type_name ?? null,
    qt: contenido.question_type_guid ?? null,
    tipoInterno: interno,
  });

  return {
    qt: catalogo?.qt ?? texto(contenido.question_type_guid),
    clave: catalogo?.clave ?? claveEditor ?? texto(contenido.question_type_name),
    etiqueta: catalogo?.etiqueta ?? claveEditor ?? interno ?? (pregunta ? 'Desconocido' : 'Sin contenido'),
    interno,
    autocorregible: catalogo?.autocorregible ?? null,
  };
}

function metadatosDe(c: ContenidoApi): Metadatos {
  const autor = [texto(c.author_name), texto(c.author_lastname)].filter(Boolean).join(' ');
  return {
    estado: texto(c.status),
    estadoPregunta: texto(c.question_status),
    etapas: nombres(c.educationLevels, (e) => e.education_level_name),
    cursos: nombres(c.educationYears, (e) => e.education_year_name),
    asignaturas: nombres(c.disciplines, (e) => e.discipline_name),
    idiomas: nombres(c.langs, (e) => e.name),
    evaluable: booleano(c.is_evaluable),
    soloDocente: booleano(c.is_teacher_only),
    generadaConIA: booleano(c.is_ai_generated),
    autor: autor || null,
    creada: texto(c.created_at),
    modificada: texto(c.updated_at),
  };
}

export function normalizarActividad(contenido: ContenidoApi): Actividad {
  // El listado trae `data`; el detalle trae además `question_data` (lo mismo).
  const bruto = parsearJson(contenido.data) ?? parsearJson(contenido.question_data);
  const { pregunta, envoltorio } = extraerPregunta(bruto);

  const erp =
    esCodigoVacio(contenido.erp_id) || esIdentificadorInterno(contenido.erp_id) ? null : (contenido.erp_id ?? '').trim();
  const nombre = texto(contenido.name);
  const codigo = erp ?? nombre ?? contenido.guid;
  const titulo = erp && nombre && nombre !== erp ? nombre : null;

  return {
    guid: contenido.guid,
    codigo,
    titulo,
    tipo: resolverTipo(contenido, pregunta, envoltorio),
    metadatos: metadatosDe(contenido),
    pregunta,
    original: bruto,
  };
}
