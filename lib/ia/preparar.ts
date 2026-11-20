import { nodosATexto, type OpcionesTexto } from '../actividad/texto.ts';
import type { Actividad } from '../actividad/tipos.ts';
import type { Vista } from '../actividad/vista.ts';

/**
 * Lo que se envía a la IA de cada actividad: la misma conversión a texto que
 * va al Word (vista previa, solución, alternativas), más el contexto que
 * necesita un revisor (tipo de actividad, curso, idioma).
 *
 * Es texto plano, no el JSON de la pregunta: cuesta muchos menos tokens y la
 * IA lo lee igual que un editor.
 */

/** Marcas de las respuestas dentro de la solución (ver `OpcionesTexto.marcas`). */
export const MARCAS_RESPUESTA = ['⟦', '⟧'] as const;

const CON_RESPUESTAS: OpcionesTexto = { marcarRespuestas: true, marcas: MARCAS_RESPUESTA };

export interface ActividadParaRevisar {
  /** Identificador dentro de la tanda: con él responde la IA. */
  id: string;
  actividad: Actividad;
  texto: string;
}

/** Que el contenido de una actividad no pueda cerrar su propia etiqueta. */
function sinEtiquetas(texto: string): string {
  return texto.replace(/<\/?actividad/gi, (m) => m.replace('<', '‹'));
}

export function textoDeActividad(id: string, a: Actividad, v: Vista): string {
  const m = a.metadatos;
  const lineas: string[] = [`<actividad id="${id}">`, `Código: ${a.codigo}`];
  if (a.titulo) lineas.push(`Título: ${a.titulo}`);
  lineas.push(`Tipo de actividad: ${a.tipo.etiqueta}${a.tipo.autocorregible === false ? ' (corrección manual)' : ''}`);
  const curso = [...m.etapas, ...m.cursos].join(', ');
  if (curso) lineas.push(`Curso: ${curso}`);
  if (m.asignaturas.length) lineas.push(`Asignatura: ${m.asignaturas.join(', ')}`);
  if (m.idiomas.length) lineas.push(`Idioma: ${m.idiomas.join(', ')}`);

  const cuerpo: string[] = ['', 'Lo que ve el alumno:', nodosATexto(v.previa)];
  if (v.solucion.length) cuerpo.push('', 'Solución:', nodosATexto(v.solucion, CON_RESPUESTAS));
  else if (v.sinSolucion) cuerpo.push('', `Solución: no tiene (${v.sinSolucion})`);
  if (v.alternativas.length) {
    cuerpo.push('', 'Otras soluciones que también se dan por buenas:');
    for (const alt of v.alternativas) cuerpo.push(`${alt.titulo}:`, nodosATexto(alt.nodos, CON_RESPUESTAS));
  }
  if (v.correccion) cuerpo.push('', `Cómo se corrige el texto escrito: ${v.correccion}`);
  if (v.respuestaModelo.length) cuerpo.push('', 'Respuesta modelo para el docente:', nodosATexto(v.respuestaModelo));

  lineas.push(sinEtiquetas(cuerpo.join('\n')), '</actividad>');
  return lineas.join('\n');
}

export interface LimitesTanda {
  /** Actividades por petición. Más = menos peticiones, pero cada una tarda más. */
  maxActividades: number;
  /** Tope de texto por petición, para que una tanda de actividades largas no se dispare. */
  maxCaracteres: number;
}

export const LIMITES_TANDA: LimitesTanda = { maxActividades: 15, maxCaracteres: 40_000 };

/**
 * Reparte las actividades en tandas consecutivas (se conserva el orden del
 * libro: la IA ve juntas las actividades de una misma página o sesión). Una
 * actividad que sola ya pasa del tope va en una tanda propia.
 */
export function repartirEnTandas<T extends { texto: string }>(elementos: readonly T[], limites: LimitesTanda = LIMITES_TANDA): T[][] {
  const tandas: T[][] = [];
  let actual: T[] = [];
  let caracteres = 0;

  for (const e of elementos) {
    const lleno = actual.length >= limites.maxActividades || (actual.length > 0 && caracteres + e.texto.length > limites.maxCaracteres);
    if (lleno) {
      tandas.push(actual);
      actual = [];
      caracteres = 0;
    }
    actual.push(e);
    caracteres += e.texto.length;
  }
  if (actual.length) tandas.push(actual);
  return tandas;
}
