import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Nodo, RefImagen } from '../lib/actividad/nodos.ts';
import { imagenesDe } from '../lib/actividad/nodos.ts';
import { normalizarActividad } from '../lib/actividad/normalizar.ts';
import { nodosATexto } from '../lib/actividad/texto.ts';
import type { ContenidoApi } from '../lib/actividad/tipos.ts';
import { buscarEnRejilla, latexLegible, MARCADOR_VACIA, vistaDeActividad } from '../lib/actividad/vista.ts';

const FIXTURES: Record<string, ContenidoApi> = JSON.parse(
  readFileSync(new URL('./fixtures/actividades.json', import.meta.url), 'utf8'),
);

function vista(clave: string) {
  const v = vistaDeActividad(normalizarActividad(FIXTURES[clave]));
  return {
    ...v,
    previaTexto: nodosATexto(v.previa),
    solucionTexto: nodosATexto(v.solucion, { marcarRespuestas: true }),
  };
}

const ocurrencias = (texto: string, buscado: string) => texto.split(buscado).length - 1;

// ---------------------------------------------------------------------------
// Garantías generales sobre todas las actividades reales.

test('ninguna actividad deja restos sin convertir', () => {
  const RESTOS = /\{\{|undefined|\[object Object\]|\bNaN\b||<\/?[a-zA-Z][^>]*>|&[a-zA-Z]+;/;
  for (const clave of Object.keys(FIXTURES)) {
    const v = vista(clave);
    for (const t of [v.previaTexto, v.solucionTexto, nodosATexto(v.respuestaModelo)]) {
      assert.doesNotMatch(t, RESTOS, `${clave}: ${t.match(RESTOS)?.[0]}`);
    }
  }
});

test('no se repiten palabras seguidas que no estén ya en el original', () => {
  const DUPLICADA = /(?<![\p{L}\p{N}])(\p{L}{3,})\s+\1(?![\p{L}\p{N}])/iu;
  for (const clave of Object.keys(FIXTURES)) {
    const m = vista(clave).previaTexto.match(DUPLICADA);
    if (m) assert.match(String(FIXTURES[clave].data), new RegExp(`${m[1]}\\s+${m[1]}`, 'iu'), `${clave}: "${m[0]}"`);
  }
});

test('toda actividad con contenido tiene vista previa, y solución o motivo de que no la haya', () => {
  for (const clave of Object.keys(FIXTURES)) {
    const v = vista(clave);
    assert.ok(v.previa.length > 0, clave);
    assert.ok(v.solucion.length > 0 || v.sinSolucion, clave);
  }
});

// ---------------------------------------------------------------------------
// Tipo por tipo.

test('Lista de selección (V/F): tabla con la respuesta marcada', () => {
  const v = vista('vfPlano');
  assert.match(v.previaTexto, /^Digues si les afirmacions/);
  assert.match(v.previaTexto, / \| Cert \| Fals/);
  assert.match(v.solucionTexto, /mirar a través del finestró\. \| ✔ \| $/m);
  assert.match(v.solucionTexto, /part alta del castell\. \|  \| ✔$/m);
});

test('Test de respuesta única: opciones y la correcta', () => {
  const v = vista('QT_1');
  assert.equal(ocurrencias(v.previaTexto, '○'), 4);
  assert.equal(v.solucionTexto, '✔ A lo que ya han hecho, lo que están haciendo y lo que harán.');
});

test('Test de respuesta múltiple: casillas y varias correctas', () => {
  const v = vista('QT_2');
  assert.equal(ocurrencias(v.previaTexto, '☐'), 3);
  assert.equal(v.solucionTexto, '✔ reflexionar\n✔ meditar');
});

test('Completar huecos con texto: huecos numerados y solución en su sitio', () => {
  const v = vista('huecosSilabas');
  assert.match(v.previaTexto, /llen\[5\] ________ol/);
  assert.match(v.solucionTexto, /llen«ç»ol/);
  assert.match(v.solucionTexto, /impre«ss»ionant/);
});

test('Completar huecos: las respuestas alternativas se listan aparte', () => {
  const v = vista('QT_7');
  assert.match(v.solucionTexto, /guarda \+ roba = «guarda-roba»/);
  assert.match(v.solucionTexto, /También se aceptan:\n• \[1\] guarda-roba\./);
});

test('Arrastrar y soltar: cada palabra aparece una sola vez (en la bandeja)', () => {
  const v = vista('QT_8');
  assert.match(v.previaTexto, /Palabras para arrastrar: visitàrem/);
  assert.equal(ocurrencias(v.previaTexto, 'visitàrem'), 1);
  assert.match(v.solucionTexto, /jo «visitàrem» la comarca/);
});

test('Desplegable: las opciones dentro del hueco y la elegida en la solución', () => {
  const v = vista('QT_28');
  assert.match(v.previaTexto, /\[1\] primera \/ última/);
  assert.match(v.solucionTexto, /Marta entra la «última» en clase/);
});

test('Fórmulas: el LaTeX se muestra legible', () => {
  assert.match(vista('QT_9').solucionTexto, /Resultado: «64·10\^3»/);
  assert.equal(latexLegible('\\frac{1}{2}\\cdot x^{2}'), '(1)/(2)·x^2');
});

test('Clasificar: elementos, categorías y solución por categoría', () => {
  const v = vista('QT_13');
  assert.match(v.previaTexto, /Elementos para clasificar:\n• pintura/);
  assert.match(v.solucionTexto, /^Porten accent \| No porten accent$/m);
  assert.match(v.solucionTexto, /• plàtan \/ • núvol .* \| • pintura/);
});

test('Clasificar por filas: el nombre de cada grupo sale de los títulos de fila', () => {
  const v = vista('clasificarPorFilas');
  assert.match(v.solucionTexto, /Interrogació retòrica \| Hipèrbaton \| Paradoxa \| Hipèrbole/);
  assert.match(v.solucionTexto, /• Ens acompanyes\? \/ • Què més pots demanar\?/);
});

test('Emparejar: huecos junto a cada elemento y las parejas en la solución', () => {
  const v = vista('QT_14');
  assert.match(v.previaTexto, /50000 \+ 30000 × 2 - 10000 \| ________/);
  assert.match(v.solucionTexto, /50000 \+ 30000 × 2 - 10000 \| «100000»/);
});

test('Unir: dos columnas y las uniones en la solución', () => {
  const v = vista('QT_16');
  assert.match(v.previaTexto, /^guix \| a-be-lli-a$/m);
  assert.match(v.solucionTexto, /^turmell \| → \| «tur-mell»$/m);
});

test('Ordenar: la solución sigue el orden de valid_response', () => {
  // "co / zón / ra" con [0,2,1] → co-ra-zón.
  assert.equal(vista('ordenarSilabas').solucionTexto, '1. co\n2. ra\n3. zón');
});

test('Completar imagen: imagen con los huecos numerados y la solución por número', () => {
  const v = vista('QT_10');
  const [img] = imagenesDe(v.previa) as RefImagen[];
  assert.equal(img.marcas?.length, 6);
  assert.equal(img.marcas?.[0].unidad, 'px');
  assert.match(v.solucionTexto, /• \[1\] «els»/);
});

test('Completar imagen con desplegable: las opciones de cada hueco', () => {
  assert.match(vista('QT_11').previaTexto, /\[1\] ga \/ go \/ gu \/ gue \/ gui/);
});

test('Selecciona para descubrir: la solución marca las zonas sobre la imagen', () => {
  const [img] = imagenesDe(vista('QT_21').solucion);
  assert.equal(img.marcas?.length, 10);
  assert.equal(img.marcas?.[0].unidad, '%');
});

test('Sopa de letras: la cuadrícula y las palabras localizadas', () => {
  const v = vista('QT_24');
  assert.match(v.solucionTexto, /Palabras: «CREIXENT, NOVA, PLENA, MINVANT»/);
  assert.match(v.solucionTexto, /W \| A \| «C» \| O/);
  assert.deepEqual(buscarEnRejilla([['A', 'B'], ['C', 'D']], 'DA'), [[1, 1], [0, 0]]);
});

test('Crucigrama: cuadrícula numerada en la vista previa y rellena en la solución', () => {
  const v = vista('QT_25');
  assert.match(v.solucionTexto, /^1\. «ESKALENOA»$/m);
  const tablas = v.previa.filter((n): n is Extract<Nodo, { tipo: 'tabla' }> => n.tipo === 'tabla');
  assert.equal(tablas.length, 1);
  assert.ok(tablas[0].rejilla);
});

test('Respuesta abierta compleja: corrección manual y respuesta modelo', () => {
  const v = vista('QT_18');
  assert.equal(v.sinSolucion, 'Corrección manual del docente.');
  assert.match(nodosATexto(v.respuestaModelo), /^Por la carretera corría un coche/);
});

test('Enunciado: solo texto, sin solución', () => {
  assert.equal(vista('QT_22').sinSolucion, 'Actividad sin respuesta: solo enunciado.');
});

test('Actividad vacía: queda marcada en lugar de desaparecer', () => {
  const v = vista('vacia');
  assert.equal(v.previaTexto, MARCADOR_VACIA);
  assert.ok(v.avisos.length);
});

test('Tipo desconocido: se vuelca su texto y se avisa', () => {
  const v = vistaDeActividad(
    normalizarActividad({
      guid: 'g',
      name: 'X_1',
      data: JSON.stringify({ type: 'clock', stimulus: '<p>¿Qué hora es?</p>', hands: [{ label: 'Las tres' }] }),
    }),
  );
  const t = nodosATexto(v.previa);
  assert.match(t, /¿Qué hora es\?/);
  assert.match(t, /Las tres/);
  assert.ok(v.avisos.some((a) => a.includes('sin interpretar')));
});
