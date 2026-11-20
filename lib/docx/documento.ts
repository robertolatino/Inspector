import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type ParagraphChild,
} from 'docx';
import { claveImagen, esImagen, esSalto, type Celda, type EnLinea, type Nodo, type RefImagen } from '../actividad/nodos';
import type { Actividad } from '../actividad/tipos';
import type { Vista } from '../actividad/vista';
import { PLATAFORMAS, urlEditorActividad } from '../plataformas';
import type { ModoExtraccion, PlataformaId } from '../types';
import type { ImagenLista } from './imagenes';

/**
 * Word de un libro (o de un Excel de actividades).
 *
 * Toda la interpretación de cada tipo de actividad está en
 * `lib/actividad/vista.ts`, que es donde están los tests. Aquí solo se pasan
 * los nodos a párrafos y tablas de Word, editables: los editores trabajan
 * directamente sobre este documento.
 */

const FUENTE = 'Calibri';
/** Tamaños en semipuntos (formato OOXML): 24 = 12pt, el tamaño base pedido. */
const TAMANO_BASE = 24;
const TAMANO_REJILLA = 18;
const TAMANO_H1 = 36;
const TAMANO_H2 = 28;
/** Mismo azul que usa la propia interfaz de Inspector (botones, marca). */
const COLOR_MARCA = '2A40B3';
const COLOR_H3 = '444444';
const COLOR_TENUE = '808080';
const COLOR_RESPUESTA = '1B5E20';
const FONDO_RESPUESTA = 'E8F5E9';
const FONDO_ETIQUETA = 'F2F2F2';
const FONDO_BLOQUEADA = '595959';
const COLOR_BORDE = 'BFBFBF';

/** Ancho útil aproximado de la página en píxeles (A4 con márgenes por defecto). */
const ANCHO_BLOQUE = 560;
const ANCHO_EN_LINEA = 220;
const ALTO_EN_LINEA = 160;
/** Ancho útil en twips (1/1440 de pulgada) para las rejillas. */
const ANCHO_UTIL_TWIPS = 9000;

const BORDE = { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDE };
const BORDES_TABLA = { top: BORDE, bottom: BORDE, left: BORDE, right: BORDE, insideHorizontal: BORDE, insideVertical: BORDE };
const MARGENES_CELDA = { top: 60, bottom: 60, left: 100, right: 100 };

export interface EntradaDocumento {
  actividad: Actividad;
  /** null en el modo "solo capturas". */
  vista: Vista | null;
  /** Captura real de la vista previa, si se pidió. */
  captura: ImagenLista | null;
}

export interface OpcionesDocumento {
  titulo: string;
  plataforma: PlataformaId;
  modo: ModoExtraccion;
  incluirImagenes: boolean;
}

interface Contexto {
  imagenes: Map<string, ImagenLista | null>;
  incluirImagenes: boolean;
  alineacion?: (typeof AlignmentType)[keyof typeof AlignmentType];
  tamano?: number;
}

// ---------------------------------------------------------------------------
// Nodos → Word

function imagenRun(ref: RefImagen, ctx: Contexto, enBloque: boolean): ParagraphChild {
  const lista = ctx.incluirImagenes ? ctx.imagenes.get(claveImagen(ref)) : null;
  if (!lista) {
    const marcas = ref.marcas?.length ?? 0;
    return new TextRun({
      text: marcas ? `[IMAGEN con ${marcas} recuadros numerados]` : '[IMAGEN]',
      color: COLOR_TENUE,
      italics: true,
    });
  }

  // Tamaño con el que la plataforma la muestra, sin pasar del ancho de página.
  const anchoBase = ref.ancho ?? lista.ancho;
  const maxAncho = enBloque ? ANCHO_BLOQUE : ANCHO_EN_LINEA;
  let ancho = Math.min(anchoBase, maxAncho);
  let alto = Math.round((ancho * lista.alto) / lista.ancho);
  if (!enBloque && alto > ALTO_EN_LINEA) {
    alto = ALTO_EN_LINEA;
    ancho = Math.round((alto * lista.ancho) / lista.alto);
  }

  return new ImageRun({ type: 'jpg', data: lista.datos, transformation: { width: Math.max(1, Math.round(ancho)), height: Math.max(1, alto) } });
}

function runs(contenido: EnLinea[], ctx: Contexto): ParagraphChild[] {
  const soloImagen = contenido.length === 1 && esImagen(contenido[0]);
  return contenido.map((e) => {
    if (esSalto(e)) return new TextRun({ break: 1 });
    if (esImagen(e)) return imagenRun(e.imagen, ctx, soloImagen);
    return new TextRun({
      text: e.texto,
      bold: e.negrita || e.respuesta || undefined,
      italics: e.cursiva || undefined,
      underline: e.subrayado ? {} : undefined,
      strike: e.tachado || undefined,
      subScript: e.subindice || undefined,
      superScript: e.superindice || undefined,
      color: e.respuesta ? COLOR_RESPUESTA : e.tenue ? COLOR_TENUE : undefined,
      shading: e.respuesta ? { type: ShadingType.CLEAR, fill: FONDO_RESPUESTA, color: 'auto' } : undefined,
      size: ctx.tamano,
    });
  });
}

function celdaWord(c: Celda, ctx: Contexto, rejilla: boolean): TableCell {
  const hijo: Contexto = {
    ...ctx,
    alineacion: c.centrada ? AlignmentType.CENTER : undefined,
    tamano: rejilla ? TAMANO_REJILLA : ctx.tamano,
  };
  const contenido = nodosAWord(c.contenido, hijo);
  return new TableCell({
    children: contenido.length ? contenido : [new Paragraph({ alignment: hijo.alineacion, children: [] })],
    shading: c.sombreada ? { type: ShadingType.CLEAR, fill: rejilla ? FONDO_BLOQUEADA : FONDO_ETIQUETA, color: 'auto' } : undefined,
    verticalAlign: VerticalAlign.CENTER,
    margins: rejilla ? { top: 20, bottom: 20, left: 20, right: 20 } : MARGENES_CELDA,
  });
}

function tablaWord(nodo: Extract<Nodo, { tipo: 'tabla' }>, ctx: Contexto): Table {
  const columnas = Math.max(1, ...nodo.filas.map((f) => f.length));
  const rejilla = nodo.rejilla === true;
  const anchoColumna = rejilla ? Math.min(420, Math.floor(ANCHO_UTIL_TWIPS / columnas)) : 0;

  return new Table({
    ...(rejilla
      ? { width: { size: anchoColumna * columnas, type: WidthType.DXA }, columnWidths: Array(columnas).fill(anchoColumna), layout: TableLayoutType.FIXED }
      : { width: { size: 100, type: WidthType.PERCENTAGE } }),
    borders: BORDES_TABLA,
    rows: nodo.filas.map(
      (fila, i) =>
        new TableRow({
          tableHeader: nodo.cabecera && i === 0,
          children: [...fila, ...Array.from({ length: columnas - fila.length }, () => ({ contenido: [] }) as Celda)].map((c) =>
            celdaWord(c, ctx, rejilla),
          ),
        }),
    ),
  });
}

export function nodosAWord(nodos: Nodo[], ctx: Contexto): (Paragraph | Table)[] {
  const salida: (Paragraph | Table)[] = [];
  for (const nodo of nodos) {
    if (nodo.tipo === 'tabla') {
      salida.push(tablaWord(nodo, ctx));
      // Word pega dos tablas seguidas en una sola: un párrafo vacío las separa.
      salida.push(new Paragraph({ children: [], spacing: { after: 0 } }));
    } else if (nodo.tipo === 'imagen') {
      salida.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 80, after: 80 }, children: [imagenRun(nodo.imagen, ctx, true)] }));
    } else {
      const hijos = runs(nodo.contenido, ctx);
      if (nodo.numero) hijos.unshift(new TextRun({ text: `${nodo.numero} `, bold: true, size: ctx.tamano }));
      salida.push(
        new Paragraph({
          children: hijos,
          alignment: ctx.alineacion,
          spacing: { after: 60 },
          ...(nodo.vineta !== undefined ? { bullet: { level: Math.min(nodo.vineta, 8) } } : {}),
        }),
      );
    }
  }
  return salida;
}

// ---------------------------------------------------------------------------
// Estructura del documento

const ESTADOS: Record<string, string> = { active: 'Activa', inactive: 'Inactiva', draft: 'Borrador', done: 'Completada' };

function fecha(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' });
}

function siNo(v: boolean | null): string | null {
  return v === null ? null : v ? 'Sí' : 'No';
}

function filaInfo(etiqueta: string, valor: string | ParagraphChild[]): TableRow {
  return new TableRow({
    children: [
      new TableCell({
        width: { size: 28, type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.CLEAR, fill: FONDO_ETIQUETA, color: 'auto' },
        margins: MARGENES_CELDA,
        children: [new Paragraph({ children: [new TextRun({ text: etiqueta, bold: true })] })],
      }),
      new TableCell({
        width: { size: 72, type: WidthType.PERCENTAGE },
        margins: MARGENES_CELDA,
        children: [new Paragraph({ children: typeof valor === 'string' ? [new TextRun(valor)] : valor })],
      }),
    ],
  });
}

function tablaFicha(a: Actividad, plataforma: PlataformaId): Table {
  const m = a.metadatos;
  const estado = [m.estado, m.estadoPregunta].filter(Boolean).map((e) => ESTADOS[e as string] ?? e).join(' · ');
  const filas: [string, string | null][] = [
    ['Tipo de actividad', `${a.tipo.etiqueta}${a.tipo.qt ? ` (${a.tipo.qt})` : ''}`],
    ['Título', a.titulo],
    ['Etapa y curso', [...m.etapas, ...m.cursos].join(' · ') || null],
    ['Asignatura', m.asignaturas.join(' · ') || null],
    ['Idioma', m.idiomas.join(' · ') || null],
    ['Evaluable', siNo(m.evaluable)],
    ['Solo para el docente', m.soloDocente ? 'Sí' : null],
    ['Generada con IA', m.generadaConIA ? 'Sí' : null],
    ['Estado', estado || null],
    ['Autor', m.autor],
    ['Creada', fecha(m.creada)],
    ['Modificada', fecha(m.modificada)],
    ['GUID', a.guid],
  ];

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: BORDES_TABLA,
    rows: [
      ...filas.filter((f): f is [string, string] => !!f[1]).map(([e, v]) => filaInfo(e, v)),
      filaInfo('Backoffice', [
        new ExternalHyperlink({
          link: urlEditorActividad(plataforma, a.guid),
          children: [new TextRun({ text: 'Abrir en el editor', color: '0563C1', underline: {} })],
        }),
      ]),
    ],
  });
}

function titulo3(texto: string): Paragraph {
  return new Paragraph({ text: texto, heading: HeadingLevel.HEADING_3, spacing: { before: 200, after: 80 } });
}

function separador(): Paragraph {
  return new Paragraph({
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CCCCCC' } },
    spacing: { before: 200, after: 300 },
  });
}

function parrafoCaptura(captura: ImagenLista): Paragraph {
  const escala = Math.min(1, ANCHO_BLOQUE / captura.ancho);
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 80, after: 80 },
    children: [
      new ImageRun({
        type: 'jpg',
        data: captura.datos,
        transformation: { width: Math.round(captura.ancho * escala), height: Math.round(captura.alto * escala) },
      }),
    ],
  });
}

function bloqueActividad(e: EntradaDocumento, ctx: Contexto, opciones: OpcionesDocumento): (Paragraph | Table)[] {
  const { actividad: a, vista, captura } = e;
  const bloques: (Paragraph | Table)[] = [
    new Paragraph({
      text: a.titulo ? `${a.codigo} — ${a.titulo}` : a.codigo,
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 300, after: 120 },
    }),
  ];

  if (opciones.modo === 'captura') {
    bloques.push(new Paragraph({ children: [new TextRun({ text: a.tipo.etiqueta, color: COLOR_TENUE, italics: true })] }));
    bloques.push(captura ? parrafoCaptura(captura) : new Paragraph({ children: [new TextRun({ text: '[SIN VISTA PREVIA]', color: COLOR_TENUE })] }));
    bloques.push(separador());
    return bloques;
  }

  bloques.push(tablaFicha(a, opciones.plataforma));

  if (captura) bloques.push(titulo3('Vista previa'), parrafoCaptura(captura));

  if (vista) {
    bloques.push(titulo3('Vista previa en texto'), ...nodosAWord(vista.previa, ctx));
    bloques.push(titulo3('Solución'));
    if (vista.solucion.length) bloques.push(...nodosAWord(vista.solucion, ctx));
    if (vista.sinSolucion) {
      bloques.push(new Paragraph({ children: [new TextRun({ text: vista.sinSolucion, italics: true, color: COLOR_TENUE })] }));
    }
    if (vista.correccion) {
      bloques.push(
        new Paragraph({
          spacing: { before: 60 },
          children: [
            new TextRun({ text: 'Corrección del texto: ', bold: true, color: COLOR_TENUE }),
            new TextRun({ text: vista.correccion, italics: true, color: COLOR_TENUE }),
          ],
        }),
      );
    }
    if (vista.alternativas.length) {
      bloques.push(titulo3('Soluciones alternativas'));
      for (const alternativa of vista.alternativas) {
        bloques.push(
          new Paragraph({ spacing: { before: 120, after: 60 }, children: [new TextRun({ text: alternativa.titulo, bold: true })] }),
          ...nodosAWord(alternativa.nodos, ctx),
        );
      }
    }
    if (vista.respuestaModelo.length) bloques.push(titulo3('Respuesta modelo'), ...nodosAWord(vista.respuestaModelo, ctx));
  }

  bloques.push(separador());
  return bloques;
}

function tablaResumen(entradas: EntradaDocumento[]): Table {
  const porTipo = new Map<string, number>();
  for (const { actividad } of entradas) porTipo.set(actividad.tipo.etiqueta, (porTipo.get(actividad.tipo.etiqueta) ?? 0) + 1);
  const filas = [...porTipo.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));

  const fila = (a: string, b: string, cabecera = false) =>
    new TableRow({
      tableHeader: cabecera,
      children: [a, b].map(
        (t, i) =>
          new TableCell({
            width: { size: i === 0 ? 80 : 20, type: WidthType.PERCENTAGE },
            margins: MARGENES_CELDA,
            shading: cabecera ? { type: ShadingType.CLEAR, fill: FONDO_ETIQUETA, color: 'auto' } : undefined,
            children: [new Paragraph({ alignment: i === 1 ? AlignmentType.RIGHT : undefined, children: [new TextRun({ text: t, bold: cabecera })] })],
          }),
      ),
    });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: BORDES_TABLA,
    rows: [fila('Tipo de actividad', 'Nº', true), ...filas.map(([t, n]) => fila(t, String(n))), fila('Total', String(entradas.length), true)],
  });
}

export async function generarDocumento(
  entradas: EntradaDocumento[],
  imagenes: Map<string, ImagenLista | null>,
  opciones: OpcionesDocumento,
): Promise<Buffer> {
  const ctx: Contexto = { imagenes, incluirImagenes: opciones.incluirImagenes };
  const ahora = new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' });
  const modo = opciones.modo === 'captura' ? 'Solo vistas previas' : 'Toda la información';

  const contenido: (Paragraph | Table)[] = [
    new Paragraph({ text: opciones.titulo, heading: HeadingLevel.HEADING_1, spacing: { after: 120 } }),
    new Paragraph({
      spacing: { after: 300 },
      children: [
        new TextRun({
          text: `${PLATAFORMAS[opciones.plataforma].nombre} · ${modo} · ${entradas.length} actividades · generado el ${ahora}`,
          color: COLOR_TENUE,
        }),
      ],
    }),
  ];

  if (entradas.length) contenido.push(tablaResumen(entradas), new Paragraph({ children: [], spacing: { after: 200 } }));
  else contenido.push(new Paragraph({ text: 'No se ha encontrado ninguna actividad.' }));

  for (const e of entradas) contenido.push(...bloqueActividad(e, ctx, opciones));

  const doc = new Document({
    creator: 'Inspector · Edelvives',
    title: opciones.titulo,
    styles: {
      default: {
        document: { run: { font: FUENTE, size: TAMANO_BASE } },
        heading1: { run: { font: FUENTE, size: TAMANO_H1, bold: true, color: COLOR_MARCA } },
        heading2: { run: { font: FUENTE, size: TAMANO_H2, bold: true, color: COLOR_MARCA } },
        heading3: { run: { font: FUENTE, size: TAMANO_BASE, bold: true, color: COLOR_H3 } },
      },
    },
    sections: [{ properties: {}, children: contenido }],
  });

  return Packer.toBuffer(doc);
}
