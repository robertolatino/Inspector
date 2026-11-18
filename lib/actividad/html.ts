import * as cheerio from 'cheerio';
import type { AnyNode, Element } from 'domhandler';
import { esImagen, esSalto, esTexto, type Celda, type EnLinea, type Nodo, type Texto } from './nodos.ts';
import { compactar, nodosATexto } from './texto.ts';

/**
 * HTML del editor de actividades → nodos.
 *
 * Sustituye al pipeline `sanear` + `parseEnunciado` para la extracción por
 * API: además de párrafos, estilos y listas, entiende imágenes (se conservan
 * para incrustarlas en el Word), tablas de verdad, audio/vídeo (marcadores
 * visibles) y los huecos `{{response}}` de las plantillas.
 *
 * No genera HTML: el resultado son datos, así que no hay nada que sanear. Las
 * etiquetas ejecutables (`script`, `style`...) se descartan con su contenido.
 */

interface Estilo {
  negrita?: boolean;
  cursiva?: boolean;
  subrayado?: boolean;
  tachado?: boolean;
  subindice?: boolean;
  superindice?: boolean;
}

const BLOQUE = new Set([
  'p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'section', 'article',
  'header', 'footer', 'figure', 'figcaption', 'center', 'address', 'dl', 'dt', 'dd', 'hr',
]);
const TITULOS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const DESCARTAR = new Set([
  'script', 'style', 'head', 'title', 'meta', 'link', 'noscript', 'template', 'button', 'input',
  'select', 'textarea', 'form', 'object', 'embed', 'source', 'track', 'canvas', 'colgroup', 'col',
]);

/** Marcadores de lo que no se puede reproducir en un documento. */
export const MARCADOR_AUDIO = '[AUDIO]';
export const MARCADOR_VIDEO = '[VÍDEO]';
export const MARCADOR_IMAGEN = '[IMAGEN]';

function estiloDeAtributo(el: Element, base: Estilo): Estilo {
  const css = (el.attribs?.style ?? '').toLowerCase();
  if (!css) return base;
  return {
    ...base,
    negrita: base.negrita || /font-weight\s*:\s*(bold|[6-9]00)/.test(css),
    cursiva: base.cursiva || /font-style\s*:\s*italic/.test(css),
    subrayado: base.subrayado || /text-decoration[^;]*underline/.test(css),
    tachado: base.tachado || /text-decoration[^;]*line-through/.test(css),
  };
}

function estiloDeEtiqueta(etiqueta: string, base: Estilo): Estilo {
  switch (etiqueta) {
    case 'b':
    case 'strong':
      return { ...base, negrita: true };
    case 'i':
    case 'em':
      return { ...base, cursiva: true };
    case 'u':
    case 'ins':
      return { ...base, subrayado: true };
    case 's':
    case 'strike':
    case 'del':
      return { ...base, tachado: true };
    case 'sub':
      return { ...base, subindice: true };
    case 'sup':
      return { ...base, superindice: true };
    default:
      return TITULOS.has(etiqueta) ? { ...base, negrita: true } : base;
  }
}

function numeroDe(valor: string | undefined): number | null {
  const n = Number.parseFloat(valor ?? '');
  return Number.isFinite(n) && n > 0 ? n : null;
}

function texto(t: string, estilo: Estilo): Texto {
  const salida: Texto = { texto: t };
  for (const [k, v] of Object.entries(estilo)) if (v) (salida as unknown as Record<string, boolean>)[k] = true;
  return salida;
}

/** Prefijo de un elemento de lista numerada según el `type` del `<ol>`. */
function prefijoOl(tipo: string | undefined, n: number): string {
  if (tipo === 'a') return `${String.fromCharCode(96 + ((n - 1) % 26) + 1)})`;
  if (tipo === 'A') return `${String.fromCharCode(64 + ((n - 1) % 26) + 1)})`;
  return `${n}.`;
}

/** Une textos contiguos y recorta los espacios de los bordes del párrafo. */
function limpiarLinea(contenido: EnLinea[]): EnLinea[] {
  const salida: EnLinea[] = [];
  for (const e of contenido) {
    const previo = salida[salida.length - 1];
    if (esTexto(e) && previo && esTexto(previo)) {
      // Dos espacios seguidos entre fragmentos (" </b> ") son uno solo en pantalla.
      const textoActual = previo.texto.endsWith(' ') && e.texto.startsWith(' ') ? e.texto.slice(1) : e.texto;
      const mismoEstilo = JSON.stringify({ ...previo, texto: '' }) === JSON.stringify({ ...e, texto: '' });
      if (mismoEstilo) {
        previo.texto += textoActual;
        continue;
      }
      if (textoActual) salida.push({ ...e, texto: textoActual });
      continue;
    }
    salida.push(esTexto(e) ? { ...e } : e);
  }

  // Bordes: sin espacios al principio ni al final, ni saltos colgando.
  while (salida.length && esSalto(salida[0])) salida.shift();
  while (salida.length && esSalto(salida[salida.length - 1])) salida.pop();
  const primero = salida[0];
  if (primero && esTexto(primero)) primero.texto = primero.texto.replace(/^ +/, '');
  const ultimo = salida[salida.length - 1];
  if (ultimo && esTexto(ultimo)) ultimo.texto = ultimo.texto.replace(/ +$/, '');
  return salida.filter((e) => !esTexto(e) || e.texto !== '');
}

function tieneContenido(contenido: EnLinea[]): boolean {
  return contenido.some((e) => esImagen(e) || (esTexto(e) && e.texto.trim() !== ''));
}

/** Convierte una lista de nodos DOM en nodos de Inspector. */
function convertir($: cheerio.CheerioAPI, raiz: AnyNode[]): Nodo[] {
  const nodos: Nodo[] = [];
  let linea: EnLinea[] = [];
  let extra: { vineta?: number; numero?: string } = {};

  const cerrar = () => {
    if (tieneContenido(linea)) nodos.push({ tipo: 'parrafo', contenido: limpiarLinea(linea), ...extra });
    linea = [];
  };

  const recorrer = (lista: AnyNode[], estilo: Estilo, nivelLista: number) => {
    for (const nodo of lista) {
      if (nodo.type === 'text') {
        const t = nodo.data.replace(/[\s ]+/g, ' ');
        if (t) linea.push(texto(t, estilo));
        continue;
      }
      if (nodo.type !== 'tag' && nodo.type !== 'script' && nodo.type !== 'style') continue;

      const el = nodo as Element;
      const etiqueta = el.name.toLowerCase();
      if (DESCARTAR.has(etiqueta)) continue;

      if (etiqueta === 'br') {
        linea.push({ salto: true });
        continue;
      }

      if (etiqueta === 'img') {
        const src = (el.attribs?.src ?? '').trim();
        if (/^https?:\/\//i.test(src)) {
          const ancho = numeroDe(el.attribs?.width) ?? numeroDe(/width\s*:\s*([\d.]+)px/i.exec(el.attribs?.style ?? '')?.[1]);
          const alto = numeroDe(el.attribs?.height) ?? numeroDe(/height\s*:\s*([\d.]+)px/i.exec(el.attribs?.style ?? '')?.[1]);
          linea.push({ imagen: { url: src, alt: el.attribs?.alt || null, ancho, alto } });
        } else {
          linea.push({ texto: ` ${MARCADOR_IMAGEN} `, tenue: true });
        }
        continue;
      }

      if (etiqueta === 'audio') {
        linea.push({ texto: ` ${MARCADOR_AUDIO} `, tenue: true, cursiva: true });
        continue;
      }
      if (etiqueta === 'video' || etiqueta === 'iframe') {
        linea.push({ texto: ` ${MARCADOR_VIDEO} `, tenue: true, cursiva: true });
        continue;
      }
      if (etiqueta === 'math') {
        const t = $(el).text().replace(/\s+/g, ' ').trim();
        if (t) linea.push(texto(t, estilo));
        continue;
      }

      const estiloHijo = estiloDeAtributo(el, estiloDeEtiqueta(etiqueta, estilo));

      if (etiqueta === 'ul' || etiqueta === 'ol') {
        cerrar();
        const previo = extra;
        let n = numeroDe(el.attribs?.start) ?? 1;
        for (const hijo of el.children) {
          if (hijo.type === 'tag' && (hijo as Element).name.toLowerCase() === 'li') {
            cerrar();
            extra =
              etiqueta === 'ol' ? { numero: prefijoOl(el.attribs?.type, n++) } : { vineta: nivelLista };
            recorrer((hijo as Element).children, estiloDeAtributo(hijo as Element, estiloHijo), nivelLista + 1);
            cerrar();
          } else {
            recorrer([hijo], estiloHijo, nivelLista + 1);
          }
        }
        extra = previo;
        continue;
      }

      if (etiqueta === 'table') {
        cerrar();
        const filas: Celda[][] = [];
        let todasCabecera = true;
        $(el)
          .find('tr')
          .each((indice, tr) => {
            // Solo las filas de esta tabla, no las de tablas anidadas.
            if ($(tr).closest('table')[0] !== el) return;
            const celdas: Celda[] = [];
            $(tr)
              .children('td,th')
              .each((_, td) => {
                const esCabecera = (td as Element).name.toLowerCase() === 'th';
                if (indice === 0 && !esCabecera) todasCabecera = false;
                celdas.push({ contenido: convertir($, (td as Element).children), sombreada: esCabecera || undefined });
              });
            if (celdas.length) filas.push(celdas);
          });
        if (filas.length) nodos.push({ tipo: 'tabla', filas, cabecera: todasCabecera || undefined });
        continue;
      }

      if (BLOQUE.has(etiqueta)) {
        cerrar();
        recorrer(el.children, estiloHijo, nivelLista);
        cerrar();
        continue;
      }

      // Etiqueta en línea (span, a, font...): solo aporta estilo.
      recorrer(el.children, estiloHijo, nivelLista);
    }
  };

  recorrer(raiz, {}, 0);
  cerrar();
  return nodos;
}

export function htmlANodos(html: string | null | undefined): Nodo[] {
  if (!html || !String(html).trim()) return [];
  const $ = cheerio.load(String(html));
  return convertir($, $('body').contents().toArray());
}

/**
 * Para textos cortos (una opción, una celda, una palabra arrastrable): todo en
 * una sola línea, con saltos donde había párrafos.
 */
export function htmlEnLinea(html: string | null | undefined): EnLinea[] {
  const salida: EnLinea[] = [];
  for (const nodo of htmlANodos(html)) {
    if (salida.length) salida.push({ salto: true });
    if (nodo.tipo === 'parrafo') salida.push(...nodo.contenido);
    else if (nodo.tipo === 'imagen') salida.push({ imagen: nodo.imagen });
    else salida.push({ texto: nodosATexto([nodo]) });
  }
  return salida;
}

/** Texto plano de un fragmento HTML: para respuestas y etiquetas. */
export function htmlATexto(html: unknown): string {
  if (typeof html !== 'string') return html === null || html === undefined ? '' : String(html);
  if (!/[<&]/.test(html)) return html.trim();
  return compactar(nodosATexto(htmlANodos(html)));
}

const HUECO = /\{\{\s*response\s*\}\}/gi;
const MARCA_HUECO = /(\d+)/;

/** Cuántos huecos `{{response}}` tiene una plantilla. */
export function contarHuecos(plantilla: string | null | undefined): number {
  return (String(plantilla ?? '').match(HUECO) ?? []).length;
}

/**
 * Convierte una plantilla con huecos `{{response}}` en nodos, poniendo en cada
 * hueco lo que devuelva `hueco(i)`: el hueco vacío en la vista previa, la
 * respuesta en la solución.
 */
export function plantillaANodos(plantilla: string | null | undefined, hueco: (indice: number) => EnLinea[]): Nodo[] {
  let i = 0;
  const marcada = String(plantilla ?? '').replace(HUECO, () => `${i++}`);

  const sustituir = (contenido: EnLinea[]): EnLinea[] =>
    contenido.flatMap((e) => {
      if (!esTexto(e) || !MARCA_HUECO.test(e.texto)) return [e];
      const partes = e.texto.split(/(\d+)/);
      const salida: EnLinea[] = [];
      partes.forEach((parte, j) => {
        if (j % 2 === 1) salida.push(...hueco(Number(parte)));
        else if (parte) salida.push({ ...e, texto: parte });
      });
      return salida;
    });

  const recorrer = (nodos: Nodo[]): Nodo[] =>
    nodos.map((n) => {
      if (n.tipo === 'parrafo') return { ...n, contenido: sustituir(n.contenido) };
      if (n.tipo === 'tabla') return { ...n, filas: n.filas.map((f) => f.map((c) => ({ ...c, contenido: recorrer(c.contenido) }))) };
      return n;
    });

  return recorrer(htmlANodos(marcada));
}
