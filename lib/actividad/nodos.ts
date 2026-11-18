/**
 * Representación intermedia de lo que se pinta de una actividad.
 *
 * `vista.ts` traduce cada tipo de pregunta a estos nodos, y luego hay dos
 * salidas: el Word (`lib/docx`) y el texto plano (`texto.ts`, que usan los
 * tests y la comprobación de duplicados). Separarlo así permite verificar el
 * contenido sin abrir un .docx.
 */

export interface Texto {
  texto: string;
  negrita?: boolean;
  cursiva?: boolean;
  subrayado?: boolean;
  tachado?: boolean;
  subindice?: boolean;
  superindice?: boolean;
  /** Respuesta correcta insertada en una plantilla: se destaca en el Word. */
  respuesta?: boolean;
  /** Texto atenuado (marcadores como [AUDIO] o el hueco "______"). */
  tenue?: boolean;
}

export interface Salto {
  salto: true;
}

/**
 * Recuadro dibujado sobre una imagen (los huecos de "Completar imagen" o las
 * zonas de "Selecciona para descubrir"). `px` = coordenadas sobre el tamaño
 * con el que la plataforma pinta la imagen (`ancho`/`alto` de la referencia);
 * `%` = porcentaje del tamaño de la imagen.
 */
export interface Marca {
  x: number;
  y: number;
  ancho: number;
  alto: number;
  etiqueta: string;
  unidad: 'px' | '%';
}

export interface RefImagen {
  url: string;
  alt?: string | null;
  /** Tamaño con el que la pinta la plataforma, si se conoce. */
  ancho?: number | null;
  alto?: number | null;
  marcas?: Marca[];
}

export interface ImagenEnLinea {
  imagen: RefImagen;
}

export type EnLinea = Texto | Salto | ImagenEnLinea;

export interface Celda {
  contenido: Nodo[];
  /** Celda de cabecera o bloqueada (crucigrama): fondo gris. */
  sombreada?: boolean;
  centrada?: boolean;
}

export type Nodo =
  | {
      tipo: 'parrafo';
      contenido: EnLinea[];
      /** Nivel de viñeta (0 = primer nivel). */
      vineta?: number;
      /** Prefijo de lista numerada ("1.", "a)"). */
      numero?: string;
      /** Nota explicativa de Inspector (cursiva gris), no contenido de la actividad. */
      nota?: boolean;
    }
  | { tipo: 'tabla'; filas: Celda[][]; cabecera?: boolean; rejilla?: boolean }
  | { tipo: 'imagen'; imagen: RefImagen };

export function esTexto(e: EnLinea): e is Texto {
  return 'texto' in e;
}

export function esSalto(e: EnLinea): e is Salto {
  return 'salto' in e;
}

export function esImagen(e: EnLinea): e is ImagenEnLinea {
  return 'imagen' in e;
}

export function parrafo(contenido: EnLinea[] | string, extra: Partial<Extract<Nodo, { tipo: 'parrafo' }>> = {}): Nodo {
  return {
    tipo: 'parrafo',
    contenido: typeof contenido === 'string' ? [{ texto: contenido }] : contenido,
    ...extra,
  };
}

export function nota(textoNota: string): Nodo {
  return { tipo: 'parrafo', contenido: [{ texto: textoNota, cursiva: true, tenue: true }], nota: true };
}

export function celda(contenido: Nodo[] | EnLinea[] | string, extra: Omit<Celda, 'contenido'> = {}): Celda {
  if (typeof contenido === 'string') return { contenido: contenido ? [parrafo(contenido)] : [], ...extra };
  const sonNodos = contenido.length > 0 && 'tipo' in contenido[0];
  return {
    contenido: sonNodos ? (contenido as Nodo[]) : contenido.length ? [parrafo(contenido as EnLinea[])] : [],
    ...extra,
  };
}

/** Todas las imágenes referenciadas, para descargarlas antes de montar el Word. */
export function imagenesDe(nodos: Nodo[]): RefImagen[] {
  const salida: RefImagen[] = [];
  const recorrer = (lista: Nodo[]) => {
    for (const nodo of lista) {
      if (nodo.tipo === 'imagen') salida.push(nodo.imagen);
      else if (nodo.tipo === 'parrafo') {
        for (const e of nodo.contenido) if (esImagen(e)) salida.push(e.imagen);
      } else for (const fila of nodo.filas) for (const c of fila) recorrer(c.contenido);
    }
  };
  recorrer(nodos);
  return salida;
}

/** Clave estable de una imagen con sus marcas: la misma URL puede pintarse con y sin recuadros. */
export function claveImagen(ref: RefImagen): string {
  if (!ref.marcas?.length) return ref.url;
  return `${ref.url}#${ref.marcas.map((m) => `${m.unidad}:${m.x},${m.y},${m.ancho},${m.alto},${m.etiqueta}`).join(';')}`;
}
