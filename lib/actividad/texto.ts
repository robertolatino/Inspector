import { esImagen, esSalto, type EnLinea, type Nodo } from './nodos.ts';

/**
 * Texto plano de unos nodos. Lo usan los tests y la comprobación de que la
 * conversión no repite palabras; también sirve para leer el valor de una
 * respuesta que viene en HTML (`<p>visit&agrave;rem</p>` → "visitàrem").
 */

export interface OpcionesTexto {
  /** Envuelve las respuestas insertadas en las plantillas: «respuesta». */
  marcarRespuestas?: boolean;
  /**
   * Marcas de apertura y cierre de las respuestas («» por defecto). El texto
   * para la IA usa otras: en castellano y catalán «» también son comillas.
   */
  marcas?: readonly [string, string];
}

export function enLineaATexto(contenido: EnLinea[], opciones: OpcionesTexto = {}): string {
  const [abre, cierra] = opciones.marcas ?? ['«', '»'];
  return contenido
    .map((e) => {
      if (esSalto(e)) return '\n';
      if (esImagen(e)) return marcadorImagen(e.imagen.marcas?.length ?? 0);
      return opciones.marcarRespuestas && e.respuesta ? `${abre}${e.texto}${cierra}` : e.texto;
    })
    .join('');
}

function marcadorImagen(marcas: number): string {
  return marcas > 0 ? `[IMAGEN con ${marcas} recuadros numerados]` : '[IMAGEN]';
}

export function nodosATexto(nodos: Nodo[], opciones: OpcionesTexto = {}): string {
  const lineas: string[] = [];

  for (const nodo of nodos) {
    if (nodo.tipo === 'parrafo') {
      const prefijo = nodo.numero
        ? `${nodo.numero} `
        : nodo.vineta !== undefined
          ? `${'  '.repeat(nodo.vineta)}• `
          : '';
      lineas.push(prefijo + enLineaATexto(nodo.contenido, opciones));
    } else if (nodo.tipo === 'imagen') {
      lineas.push(marcadorImagen(nodo.imagen.marcas?.length ?? 0));
    } else {
      for (const fila of nodo.filas) {
        lineas.push(fila.map((c) => nodosATexto(c.contenido, opciones).replace(/\n/g, ' / ')).join(' | '));
      }
    }
  }

  return lineas.join('\n');
}

/** Colapsa espacios: útil para comparar textos sin ruido de formato. */
export function compactar(texto: string): string {
  return texto.replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').trim();
}
