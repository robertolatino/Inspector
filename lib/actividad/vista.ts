import { contarHuecos, htmlANodos, htmlATexto, htmlEnLinea, plantillaANodos } from './html.ts';
import { celda, nota, parrafo, type Celda, type EnLinea, type Marca, type Nodo, type RefImagen } from './nodos.ts';
import type { Actividad, Pregunta } from './tipos.ts';

/**
 * Lo que se ve de una actividad, convertido a texto: la vista previa tal como
 * la ve el alumno (enunciado + ejercicio) y, aparte, la solución.
 *
 * Todo sale del JSON de la pregunta, no del DOM del editor. Eso es lo que
 * evita las palabras duplicadas de la extracción anterior: en el DOM, por
 * ejemplo, las palabras de "arrastrar y soltar" aparecían en la bandeja y otra
 * vez junto a cada hueco. Aquí cada pieza se pinta una vez, en su sitio.
 *
 * Cada tipo de plantilla tiene su función; un tipo desconocido no se pierde:
 * se vuelca el texto que haya y se avisa (ver `vistaGenerica`).
 */

export interface Vista {
  /** Enunciado y ejercicio tal como se muestran al alumno. */
  previa: Nodo[];
  /** Solución. Vacía si no hay (ver `sinSolucion`). */
  solucion: Nodo[];
  /** Por qué no hay solución: corrección manual, solución vacía en el editor... */
  sinSolucion: string | null;
  /** Respuesta modelo de las actividades de corrección manual. */
  respuestaModelo: Nodo[];
  /** Incidencias para el log de la extracción (no van al Word). */
  avisos: string[];
}

export const MARCADOR_VACIA = '[ACTIVIDAD VACÍA EN EL EDITOR]';
const LINEA_HUECO = '________';

// ---------------------------------------------------------------------------
// Lectura tolerante del JSON: la pregunta es un objeto sin esquema fijo.

type Dict = Record<string, unknown>;

function dict(v: unknown): Dict {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Dict) : {};
}

function lista(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function cadena(v: unknown): string {
  return typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v);
}

function numero(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number.parseFloat(cadena(v));
  return Number.isFinite(n) ? n : null;
}

function valorValido(p: Pregunta): unknown {
  return dict(dict(dict(p.validation).valid_response)).value;
}

function valoresAlternativos(p: Pregunta): unknown[] {
  return lista(dict(p.validation).alt_responses).map((a) => dict(a).value);
}

/** Etiqueta HTML de una opción: unas veces es un string, otras `{ label, value }`. */
function etiquetaOpcion(o: unknown): string {
  if (typeof o === 'string') return o;
  const d = dict(o);
  return cadena(d.label ?? d.text ?? d.value);
}

function valorOpcion(o: unknown, indice: number): string {
  const d = dict(o);
  return typeof o === 'object' && o !== null && d.value !== undefined ? cadena(d.value) : String(indice);
}

/** Índices seleccionados de una fila de respuesta: `[0]`, `0` o `["0"]`. */
function indices(v: unknown): number[] {
  const valores = Array.isArray(v) ? v : v === null || v === undefined || v === '' ? [] : [v];
  return valores.map((x) => numero(x)).filter((x): x is number => x !== null);
}

function vacia(): Vista {
  return { previa: [], solucion: [], sinSolucion: null, respuestaModelo: [], avisos: [] };
}

function enunciado(p: Pregunta): Nodo[] {
  return htmlANodos(cadena(p.stimulus));
}

function imagenDe(v: unknown, marcas?: Marca[]): RefImagen | null {
  const img = dict(v);
  const url = cadena(img.src).trim();
  if (!/^https?:\/\//i.test(url)) return null;
  const ancho = numero(img.width);
  const alto = numero(img.height);
  return {
    url,
    alt: cadena(img.alt) || null,
    ancho: ancho && ancho > 0 ? ancho : null,
    alto: alto && alto > 0 ? alto : null,
    ...(marcas?.length ? { marcas } : {}),
  };
}

function respuestaModelo(p: Pregunta): Nodo[] {
  return htmlANodos(cadena(p.sample_answer));
}

/** Una línea "Etiqueta: a · b · c" para bandejas de palabras/etiquetas. */
function bandeja(titulo: string, elementos: unknown[]): Nodo[] {
  const piezas = elementos.map((e) => htmlEnLinea(etiquetaOpcion(e))).filter((e) => e.length > 0);
  if (!piezas.length) return [];
  const contenido: EnLinea[] = [{ texto: `${titulo}: `, negrita: true }];
  piezas.forEach((pieza, i) => {
    if (i > 0) contenido.push({ texto: '  ·  ', tenue: true });
    contenido.push(...pieza);
  });
  return [parrafo(contenido)];
}

function huecoVacio(i: number, detalle?: string): EnLinea[] {
  return [
    { texto: `[${i + 1}] `, negrita: true },
    { texto: detalle ? `${detalle}` : LINEA_HUECO, tenue: true },
  ];
}

function respuesta(textoRespuesta: string): EnLinea[] {
  return textoRespuesta
    ? [{ texto: textoRespuesta, respuesta: true }]
    : [{ texto: '[sin respuesta]', tenue: true, cursiva: true }];
}

// ---------------------------------------------------------------------------
// Tests: respuesta única, múltiple, numerada.

const LETRAS = 'abcdefghijklmnopqrstuvwxyz';

function marcadorOpcion(tipoEtiqueta: string, i: number, multiple: boolean): string {
  switch (tipoEtiqueta.toUpperCase()) {
    case 'LOWER_ALPHA':
      return `${LETRAS[i % 26]})`;
    case 'UPPER_ALPHA':
      return `${LETRAS[i % 26].toUpperCase()})`;
    case 'NUMBER':
    case 'NUMERIC':
    case 'DECIMAL':
      return `${i + 1}.`;
    default:
      return multiple ? '☐' : '○';
  }
}

function vistaTest(a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  const opciones = lista(p.options);
  const multiple = p.multiple_responses === true || a.tipo.clave === 'multipleChoice.Multiple';
  const tipoEtiqueta = cadena(dict(p.ui_style).labelType);
  const correctas = new Set(lista(valorValido(p)).map(cadena));

  v.previa = [...enunciado(p)];
  opciones.forEach((o, i) => {
    v.previa.push(parrafo([{ texto: `${marcadorOpcion(tipoEtiqueta, i, multiple)} ` }, ...htmlEnLinea(etiquetaOpcion(o))]));
  });

  opciones.forEach((o, i) => {
    if (!correctas.has(valorOpcion(o, i))) return;
    const marcador = /ALPHA|NUM|DECIMAL/i.test(tipoEtiqueta) ? `${marcadorOpcion(tipoEtiqueta, i, multiple)} ` : '';
    v.solucion.push(parrafo([{ texto: `✔ ${marcador}`, negrita: true }, ...htmlEnLinea(etiquetaOpcion(o))]));
  });

  if (!opciones.length) v.avisos.push('el test no tiene opciones');
  if (!v.solucion.length) v.sinSolucion = 'No hay ninguna opción marcada como correcta en el editor.';
  return v;
}

// ---------------------------------------------------------------------------
// Tabla / lista de selección (verdadero/falso en cuadrícula).

function vistaMatriz(a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  const filas = lista(p.stems);
  const columnas = lista(p.options);
  const marca = p.multiple_responses === true ? '☐' : '○';
  const valores = lista(valorValido(p));

  const cabecera: Celda[] = [celda(''), ...columnas.map((c) => celda(htmlEnLinea(etiquetaOpcion(c)), { sombreada: true, centrada: true }))];
  const tabla = (marcar: (fila: number, columna: number) => string): Nodo => ({
    tipo: 'tabla',
    cabecera: true,
    filas: [
      cabecera,
      ...filas.map((f, i) => [
        celda(htmlEnLinea(etiquetaOpcion(f))),
        ...columnas.map((_, j) => celda(marcar(i, j), { centrada: true })),
      ]),
    ],
  });

  v.previa = [...enunciado(p), tabla(() => marca)];

  const hayRespuesta = valores.some((x) => indices(x).length > 0);
  if (hayRespuesta) v.solucion = [tabla((i, j) => (indices(valores[i]).includes(j) ? '✔' : ''))];
  else v.sinSolucion = 'No hay respuestas marcadas en el editor.';

  if (valores.length && valores.length !== filas.length) {
    v.avisos.push(`la solución tiene ${valores.length} filas y la tabla ${filas.length}`);
  }
  return v;
}

// ---------------------------------------------------------------------------
// Completar huecos: texto, desplegable, arrastrar y soltar, fórmulas.

/** LaTeX legible sin motor de fórmulas: lo justo para revisar el valor. */
export function latexLegible(latex: string): string {
  let t = latex;
  for (let i = 0; i < 3; i++) t = t.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)');
  return t
    .replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
    // El espacio tras un comando LaTeX solo lo separa del siguiente: no es contenido.
    .replace(/\\(cdot|times)\s*/g, (_, op) => (op === 'cdot' ? '·' : '×'))
    .replace(/\\div\s*/g, '÷')
    .replace(/\\pm\s*/g, '±')
    .replace(/\\(le|leq)\b\s*/g, '≤')
    .replace(/\\(ge|geq)\b\s*/g, '≥')
    .replace(/\\neq\b\s*/g, '≠')
    .replace(/\\pi\b\s*/g, 'π')
    .replace(/\\left|\\right/g, '')
    .replace(/\\[,;: ]/g, ' ')
    .replace(/\\text\{([^{}]*)\}/g, '$1')
    .replace(/\^\{([^{}]*)\}/g, '^$1')
    .replace(/_\{([^{}]*)\}/g, '_$1')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function textoRespuestaHueco(valor: unknown): string {
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
    // Fórmulas: `{ value: "64\\cdot10^3", method: "equivSymbolic" }`.
    return latexLegible(cadena(dict(valor).value));
  }
  return htmlATexto(valor);
}

function vistaHuecos(a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  const interno = (a.tipo.interno ?? '').toLowerCase();
  const plantilla = cadena(p.template);
  const valores = lista(valorValido(p));
  const desplegables = lista(p.possible_responses);

  v.previa = [
    ...enunciado(p),
    ...plantillaANodos(plantilla, (i) => {
      if (interno === 'clozedropdown') {
        const opciones = lista(desplegables[i]).map((o) => htmlATexto(etiquetaOpcion(o))).filter(Boolean);
        return huecoVacio(i, opciones.length ? opciones.join(' / ') : undefined);
      }
      return huecoVacio(i);
    }),
  ];

  // La bandeja de palabras se pinta una sola vez, aparte de los huecos.
  if (interno === 'clozeassociation') v.previa.push(...bandeja('Palabras para arrastrar', desplegables));

  const huecosEnPlantilla = contarHuecos(plantilla);
  const hayRespuesta = valores.some((x) => textoRespuestaHueco(x) !== '');

  if (hayRespuesta) {
    v.solucion = plantillaANodos(plantilla, (i) => respuesta(textoRespuestaHueco(valores[i])));

    // Respuestas alternativas que también da por buenas la plataforma.
    const alternativas: Nodo[] = [];
    for (let i = 0; i < huecosEnPlantilla; i++) {
      const principal = textoRespuestaHueco(valores[i]);
      const otras = [
        ...new Set(
          valoresAlternativos(p)
            .map((alt) => textoRespuestaHueco(lista(alt)[i]))
            .filter((t) => t && t !== principal),
        ),
      ];
      if (otras.length) alternativas.push(parrafo([{ texto: `[${i + 1}] `, negrita: true }, { texto: otras.join(' / ') }], { vineta: 0 }));
    }
    if (alternativas.length) v.solucion.push(parrafo([{ texto: 'También se aceptan:', negrita: true }]), ...alternativas);
  } else {
    v.sinSolucion = 'No hay respuestas definidas para los huecos en el editor.';
  }

  if (!huecosEnPlantilla) v.avisos.push('la plantilla no tiene huecos');
  else if (valores.length && valores.length !== huecosEnPlantilla) {
    v.avisos.push(`la plantilla tiene ${huecosEnPlantilla} huecos y la solución ${valores.length}`);
  }
  return v;
}

// ---------------------------------------------------------------------------
// Clasificar.

function vistaClasificar(_a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  const elementos = lista(p.possible_responses);
  const ui = dict(p.ui_style);
  const columnas = Math.max(1, numero(ui.column_count) ?? 1);
  const filas = Math.max(1, numero(ui.row_count) ?? 1);
  const titulosColumna = lista(ui.column_titles).map((t) => htmlATexto(t));
  const titulosFila = lista(ui.row_titles).map((t) => htmlATexto(t));
  const grupos = lista(valorValido(p));
  const total = Math.max(columnas * filas, grupos.length);

  // El índice k de la solución es la celda (fila k ÷ columnas, columna k mod columnas).
  const nombreGrupo = (k: number) =>
    [titulosFila[Math.floor(k / columnas)], titulosColumna[k % columnas]].filter(Boolean).join(' · ') || `Grupo ${k + 1}`;

  v.previa = [...enunciado(p), parrafo([{ texto: 'Elementos para clasificar:', negrita: true }])];
  for (const e of elementos) v.previa.push(parrafo(htmlEnLinea(etiquetaOpcion(e)), { vineta: 0 }));

  const nombres = Array.from({ length: total }, (_, k) => nombreGrupo(k));
  v.previa.push({
    tipo: 'tabla',
    cabecera: true,
    filas: [nombres.map((n) => celda(n, { sombreada: true, centrada: true })), nombres.map(() => celda(''))],
  });

  if (grupos.some((g) => indices(g).length)) {
    v.solucion = [
      {
        tipo: 'tabla',
        cabecera: true,
        filas: [
          nombres.map((n) => celda(n, { sombreada: true, centrada: true })),
          nombres.map((_, k) =>
            celda(indices(grupos[k]).map((i) => parrafo(htmlEnLinea(etiquetaOpcion(elementos[i])), { vineta: 0 }))),
          ),
        ],
      },
    ];
    const usados = new Set(grupos.flatMap(indices));
    const sinGrupo = elementos.filter((_, i) => !usados.has(i));
    if (sinGrupo.length) v.solucion.push(...bandeja('Sin categoría (distractores)', sinGrupo));
  } else {
    v.sinSolucion = 'No hay clasificación definida en el editor.';
  }
  return v;
}

// ---------------------------------------------------------------------------
// Emparejar (arrastrar a cada elemento su pareja).

function vistaEmparejar(_a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  const izquierda = lista(p.stimulus_list);
  const opciones = lista(p.possible_responses);
  const valores = lista(valorValido(p));

  v.previa = [
    ...enunciado(p),
    {
      tipo: 'tabla',
      filas: izquierda.map((e) => [celda(htmlEnLinea(etiquetaOpcion(e))), celda([{ texto: LINEA_HUECO, tenue: true }])]),
    },
    ...bandeja('Opciones para arrastrar', opciones),
  ];

  if (valores.some((x) => htmlATexto(x) !== '')) {
    v.solucion = [
      {
        tipo: 'tabla',
        filas: izquierda.map((e, i) => [celda(htmlEnLinea(etiquetaOpcion(e))), celda(respuesta(htmlATexto(valores[i])))]),
      },
    ];
  } else {
    v.sinSolucion = 'No hay parejas definidas en el editor.';
  }
  return v;
}

// ---------------------------------------------------------------------------
// Unir con líneas.

function vistaUnir(_a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  const izquierda = lista(p.stimulus_list);
  const derecha = lista(p.possible_responses);
  const valores = lista(valorValido(p));
  const alto = Math.max(izquierda.length, derecha.length);

  v.previa = [
    ...enunciado(p),
    {
      tipo: 'tabla',
      filas: Array.from({ length: alto }, (_, i) => [
        celda(i < izquierda.length ? htmlEnLinea(etiquetaOpcion(izquierda[i])) : []),
        celda(i < derecha.length ? htmlEnLinea(etiquetaOpcion(derecha[i])) : []),
      ]),
    },
  ];

  if (valores.some((x) => indices(x).length)) {
    v.solucion = [
      {
        tipo: 'tabla',
        filas: izquierda.map((e, i) => {
          const unidas: EnLinea[] = [];
          indices(valores[i]).forEach((j, k) => {
            if (k > 0) unidas.push({ texto: ' / ' });
            unidas.push(...htmlEnLinea(etiquetaOpcion(derecha[j])).map((x) => ('texto' in x ? { ...x, respuesta: true } : x)));
          });
          return [celda(htmlEnLinea(etiquetaOpcion(e))), celda('→', { centrada: true }), celda(unidas.length ? unidas : respuesta(''))];
        }),
      },
    ];
  } else {
    v.sinSolucion = 'No hay uniones definidas en el editor.';
  }
  return v;
}

// ---------------------------------------------------------------------------
// Ordenar.

function vistaOrdenar(_a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  const elementos = lista(p.list);
  const orden = indices(valorValido(p));

  v.previa = [...enunciado(p), ...elementos.map((e) => parrafo(htmlEnLinea(etiquetaOpcion(e)), { vineta: 0 }))];

  // `valid_response` lista los índices de `list` en el orden correcto
  // (comprobado: "co / zón / ra" con [0,2,1] → "co · ra · zón").
  if (orden.length) {
    v.solucion = orden.map((i, k) => parrafo(htmlEnLinea(etiquetaOpcion(elementos[i])), { numero: `${k + 1}.` }));
    if (orden.length !== elementos.length) v.avisos.push(`la solución ordena ${orden.length} de ${elementos.length} elementos`);
  } else {
    v.sinSolucion = 'No hay orden correcto definido en el editor.';
  }
  return v;
}

// ---------------------------------------------------------------------------
// Completar imagen (texto, desplegable, arrastrar): imagen con huecos numerados.

function vistaImagenConHuecos(a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  const interno = (a.tipo.interno ?? '').toLowerCase();
  const huecos = lista(p.responses).map(dict);
  const valores = lista(valorValido(p));

  const marcas: Marca[] = huecos.map((h, i) => ({
    x: numero(h.x) ?? 0,
    y: numero(h.y) ?? 0,
    ancho: numero(h.width) ?? 40,
    alto: numero(h.height) ?? 24,
    etiqueta: String(i + 1),
    unidad: 'px',
  }));
  const imagen = imagenDe(p.image, marcas);

  v.previa = [...enunciado(p)];
  if (imagen) v.previa.push({ tipo: 'imagen', imagen });
  else v.avisos.push('la actividad no tiene imagen de fondo');

  if (interno.includes('dropdown')) {
    huecos.forEach((h, i) => {
      const opciones = lista(h.valueList).map((o) => htmlATexto(etiquetaOpcion(o))).filter(Boolean);
      v.previa.push(parrafo([...huecoVacio(i, opciones.join(' / ') || undefined)], { vineta: 0 }));
    });
  } else if (interno.includes('dragdrop')) {
    v.previa.push(...bandeja('Etiquetas para arrastrar', lista(p.possible_responses)));
  } else {
    v.previa.push(nota(`El alumno escribe en ${huecos.length} huecos sobre la imagen.`));
  }

  if (valores.some((x) => htmlATexto(x) !== '')) {
    v.solucion = huecos.map((_, i) => parrafo([{ texto: `[${i + 1}] `, negrita: true }, ...respuesta(htmlATexto(valores[i]))], { vineta: 0 }));
  } else {
    v.sinSolucion = 'Los huecos no tienen solución definida en el editor.';
  }
  return v;
}

// ---------------------------------------------------------------------------
// Sopa de letras y crucigrama: la cuadrícula como tabla.

type Rejilla = string[][];

function rejillaDe(p: Pregunta): Rejilla {
  return lista(dict(p.board).letters).map((fila) => lista(fila).map((c) => cadena(c).trim().toUpperCase()));
}

const DIRECCIONES = [
  [0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1],
] as const;

/** Casillas que ocupa `palabra` en la rejilla (en cualquiera de las 8 direcciones). */
export function buscarEnRejilla(rejilla: Rejilla, palabra: string): [number, number][] | null {
  const objetivo = palabra.replace(/\s+/g, '').toUpperCase();
  if (!objetivo) return null;
  for (let f = 0; f < rejilla.length; f++) {
    for (let c = 0; c < (rejilla[f]?.length ?? 0); c++) {
      for (const [df, dc] of DIRECCIONES) {
        const casillas: [number, number][] = [];
        for (let k = 0; k < objetivo.length; k++) {
          const ff = f + df * k;
          const cc = c + dc * k;
          if (rejilla[ff]?.[cc] !== objetivo[k]) break;
          casillas.push([ff, cc]);
        }
        if (casillas.length === objetivo.length) return casillas;
      }
    }
  }
  return null;
}

function tablaRejilla(rejilla: Rejilla, contenido: (f: number, c: number) => { texto: string; sombreada?: boolean; resaltada?: boolean }): Nodo {
  return {
    tipo: 'tabla',
    rejilla: true,
    filas: rejilla.map((fila, f) =>
      fila.map((_, c) => {
        const x = contenido(f, c);
        return celda(x.texto ? [{ texto: x.texto, negrita: x.resaltada, respuesta: x.resaltada }] : '', {
          centrada: true,
          sombreada: x.sombreada,
        });
      }),
    ),
  };
}

function vistaSopaDeLetras(_a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  const rejilla = rejillaDe(p);
  const palabras = lista(valorValido(p)).map(cadena).filter(Boolean);

  v.previa = [...enunciado(p)];
  if (rejilla.length) v.previa.push(tablaRejilla(rejilla, (f, c) => ({ texto: rejilla[f][c] })));

  if (palabras.length) {
    const encontradas = new Set<string>();
    const noEncontradas: string[] = [];
    for (const palabra of palabras) {
      const casillas = buscarEnRejilla(rejilla, palabra);
      if (casillas) casillas.forEach(([f, c]) => encontradas.add(`${f},${c}`));
      else noEncontradas.push(palabra);
    }
    v.solucion = [parrafo([{ texto: 'Palabras: ', negrita: true }, { texto: palabras.join(', '), respuesta: true }])];
    if (rejilla.length) {
      v.solucion.push(tablaRejilla(rejilla, (f, c) => ({ texto: rejilla[f][c], resaltada: encontradas.has(`${f},${c}`) })));
    }
    if (noEncontradas.length) v.avisos.push(`palabras que no aparecen en la sopa de letras: ${noEncontradas.join(', ')}`);
  } else {
    v.sinSolucion = 'No hay palabras definidas en el editor.';
  }
  return v;
}

function vistaCrucigrama(_a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  const rejilla = rejillaDe(p);
  const palabras = lista(p.words).map(dict);
  const respuestas = lista(valorValido(p)).map(cadena).filter(Boolean);
  const listaPalabras = palabras.length ? palabras.map((w) => cadena(w.word)) : respuestas;

  // Numera cada palabra en su casilla de inicio, como en el crucigrama.
  const numeros = new Map<string, string>();
  listaPalabras.forEach((palabra, i) => {
    const casillas = buscarEnRejilla(rejilla, palabra);
    if (!casillas) return;
    const clave = `${casillas[0][0]},${casillas[0][1]}`;
    numeros.set(clave, numeros.has(clave) ? `${numeros.get(clave)}/${i + 1}` : String(i + 1));
  });

  v.previa = [...enunciado(p)];
  if (rejilla.length) {
    v.previa.push(tablaRejilla(rejilla, (f, c) => ({ texto: numeros.get(`${f},${c}`) ?? '', sombreada: !rejilla[f][c] })));
  }
  const pistas = palabras.map((w) => htmlATexto(w.description)).filter(Boolean);
  if (pistas.length) pistas.forEach((pista, i) => v.previa.push(parrafo(pista, { numero: `${i + 1}.` })));

  if (respuestas.length || listaPalabras.some(Boolean)) {
    v.solucion = listaPalabras.filter(Boolean).map((palabra, i) => parrafo([{ texto: palabra, respuesta: true }], { numero: `${i + 1}.` }));
    if (rejilla.length) v.solucion.push(tablaRejilla(rejilla, (f, c) => ({ texto: rejilla[f][c], sombreada: !rejilla[f][c] })));
  } else {
    v.sinSolucion = 'No hay palabras definidas en el editor.';
  }
  return v;
}

// ---------------------------------------------------------------------------
// Corrección manual y actividades sin respuesta.

function vistaAbierta(a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  const interno = (a.tipo.interno ?? '').toLowerCase();
  v.previa = [...enunciado(p)];

  const imagen = imagenDe(p.image);
  if (imagen) v.previa.push({ tipo: 'imagen', imagen });

  switch (interno) {
    case 'shorttext': {
      const max = numero(p.max_length);
      v.previa.push(nota(`Respuesta corta del alumno${max ? ` (máx. ${max} caracteres)` : ''}.`));
      const correcta = htmlATexto(valorValido(p));
      if (correcta) v.solucion = [parrafo(respuesta(correcta))];
      else v.sinSolucion = 'No hay respuesta correcta definida en el editor.';
      break;
    }
    case 'longtextv2':
    case 'longtext': {
      const palabras = numero(p.wordsLimit);
      v.previa.push(nota(`Respuesta abierta del alumno${palabras ? ` (máx. ${palabras} palabras)` : ''}.`));
      v.sinSolucion = 'Corrección manual del docente.';
      break;
    }
    case 'uploadfile': {
      const min = numero(p.minFiles);
      const max = numero(p.maxFiles);
      const cuantos = min && max ? `entre ${min} y ${max} archivos` : max ? `hasta ${max} archivos` : 'archivos';
      v.previa.push(nota(`El alumno sube ${cuantos}.`));
      v.sinSolucion = 'Corrección manual del docente.';
      break;
    }
    case 'audiorecorder': {
      const segundos = numero(p.maxTime);
      v.previa.push(nota(`El alumno graba un audio${segundos ? ` (máx. ${segundos} s)` : ''}.`));
      v.sinSolucion = 'Corrección manual del docente.';
      break;
    }
    case 'pencil':
      v.previa.push(nota('El alumno dibuja o escribe sobre la imagen.'));
      v.sinSolucion = 'Corrección manual del docente.';
      break;
    case 'statement':
      v.sinSolucion = 'Actividad sin respuesta: solo enunciado.';
      break;
    default:
      v.sinSolucion = 'Corrección manual del docente.';
  }

  v.respuestaModelo = respuestaModelo(p);
  return v;
}

function vistaSeleccionaParaDescubrir(_a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  const zonas = lista(p.hotspots).map(dict);
  v.previa = [...enunciado(p)];

  const imagen = imagenDe(p.image);
  if (imagen) v.previa.push({ tipo: 'imagen', imagen });
  v.previa.push(nota(`El alumno busca y pulsa ${zonas.length} elemento(s) en la imagen.`));

  // Las zonas vienen en porcentaje del tamaño de la imagen.
  const marcas: Marca[] = zonas.map((z, i) => ({
    x: numero(z.x) ?? 0,
    y: numero(z.y) ?? 0,
    ancho: numero(z.width) ?? 5,
    alto: numero(z.height) ?? 5,
    etiqueta: String(i + 1),
    unidad: '%',
  }));
  const solucion = imagenDe(p.image, marcas);
  if (solucion && marcas.length) v.solucion = [{ tipo: 'imagen', imagen: solucion }];
  else v.sinSolucion = 'No hay zonas definidas en el editor.';
  return v;
}

// ---------------------------------------------------------------------------
// Tipo desconocido: se vuelca todo el texto que haya, sin interpretar.

const CAMPOS_TECNICOS = new Set([
  'type', 'ui_style', 'feedback', 'feedback_responses', 'metadata', 'validation', 'editorType', 'editorSubtype',
  'reference', 'lemonadeVersion', 'extraValues', 'isBackOffice', 'isEvaluable', 'attempts', 'normalization', 'stimulus',
]);

function textosDe(valor: unknown, salida: string[], profundidad = 0): void {
  if (profundidad > 6) return;
  if (typeof valor === 'string') {
    const t = htmlATexto(valor);
    if (t && !/^https?:\/\//i.test(t) && !/^[0-9a-f-]{20,}$/i.test(t)) salida.push(t);
  } else if (Array.isArray(valor)) {
    for (const x of valor) textosDe(x, salida, profundidad + 1);
  } else if (valor && typeof valor === 'object') {
    for (const [k, x] of Object.entries(valor)) if (!CAMPOS_TECNICOS.has(k)) textosDe(x, salida, profundidad + 1);
  }
}

function vistaGenerica(a: Actividad, p: Pregunta): Vista {
  const v = vacia();
  v.previa = [...enunciado(p)];
  const imagen = imagenDe(p.image);
  if (imagen) v.previa.push({ tipo: 'imagen', imagen });

  const textos: string[] = [];
  textosDe(p, textos);
  const unicos = [...new Set(textos)];
  if (unicos.length) {
    v.previa.push(nota('Tipo de actividad sin interpretar: se muestra el texto que contiene.'));
    v.previa.push(...unicos.map((t) => parrafo(t, { vineta: 0 })));
  }

  const solucion: string[] = [];
  textosDe(valorValido(p), solucion);
  if (solucion.length) v.solucion = [parrafo(respuesta(solucion.join(' · ')))];
  else v.sinSolucion = 'No se ha podido interpretar la solución de este tipo de actividad.';

  v.avisos.push(`tipo de actividad sin interpretar: ${a.tipo.clave ?? a.tipo.interno ?? 'desconocido'}`);
  return v;
}

// ---------------------------------------------------------------------------

const POR_TIPO: Record<string, (a: Actividad, p: Pregunta) => Vista> = {
  mcq: vistaTest,
  choicematrix: vistaMatriz,
  clozetext: vistaHuecos,
  clozedropdown: vistaHuecos,
  clozeassociation: vistaHuecos,
  clozeformula: vistaHuecos,
  classification: vistaClasificar,
  association: vistaEmparejar,
  linkinglines: vistaUnir,
  orderlist: vistaOrdenar,
  labelimagetextv2: vistaImagenConHuecos,
  labelimagedropdownv2: vistaImagenConHuecos,
  labelimagedragdropv2: vistaImagenConHuecos,
  wordsearch: vistaSopaDeLetras,
  crossword: vistaCrucigrama,
  clicktofind: vistaSeleccionaParaDescubrir,
  shorttext: vistaAbierta,
  longtextv2: vistaAbierta,
  longtext: vistaAbierta,
  uploadfile: vistaAbierta,
  audiorecorder: vistaAbierta,
  pencil: vistaAbierta,
  statement: vistaAbierta,
};

export function vistaDeActividad(a: Actividad): Vista {
  if (!a.pregunta) {
    const v = vacia();
    v.previa = [nota(MARCADOR_VACIA)];
    v.sinSolucion = 'La actividad está vacía.';
    v.avisos.push('actividad vacía en el editor');
    return v;
  }

  const funcion = POR_TIPO[(a.tipo.interno ?? '').toLowerCase()] ?? vistaGenerica;
  try {
    const v = funcion(a, a.pregunta);
    if (!v.previa.length) v.previa = [nota('[SIN CONTENIDO]')];
    return v;
  } catch (e) {
    // Un JSON inesperado no puede tumbar el libro entero: se vuelca en bruto.
    const v = vistaGenerica(a, a.pregunta);
    v.avisos.push(`error al interpretar la actividad: ${e instanceof Error ? e.message : String(e)}`);
    return v;
  }
}
