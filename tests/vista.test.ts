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

function vista(actividad: string | ContenidoApi) {
  const v = vistaDeActividad(normalizarActividad(typeof actividad === 'string' ? FIXTURES[actividad] : actividad));
  return {
    ...v,
    previaTexto: nodosATexto(v.previa),
    solucionTexto: nodosATexto(v.solucion, { marcarRespuestas: true }),
    alternativasTexto: v.alternativas.map((a) => `${a.titulo}\n${nodosATexto(a.nodos, { marcarRespuestas: true })}`).join('\n'),
  };
}

/**
 * Una actividad real del fixture con la validación retocada. Sirve para probar
 * alternativas que los ejemplos reales no traen, con la forma que les da el
 * motor Lemonade: `alt_responses` igual que `valid_response`, y
 * `grouped_responses` con las variantes de cada hueco.
 */
interface Validacion {
  valid_response: { score?: number; value?: unknown; grouped_responses: unknown[] };
  alt_responses?: unknown[];
}

function conValidacion(clave: string, retocar: (validacion: Validacion) => void): ContenidoApi {
  const bruto = JSON.parse(String(FIXTURES[clave].data));
  const pregunta = bruto.data && typeof bruto.data === 'object' ? bruto.data : bruto;
  retocar(pregunta.validation);
  return { ...FIXTURES[clave], data: JSON.stringify(bruto) };
}

const ocurrencias = (texto: string, buscado: string) => texto.split(buscado).length - 1;

// ---------------------------------------------------------------------------
// Garantías generales sobre todas las actividades reales.

test('ninguna actividad deja restos sin convertir', () => {
  const RESTOS = /\{\{|undefined|\[object Object\]|\bNaN\b||<\/?[a-zA-Z][^>]*>|&[a-zA-Z]+;/;
  for (const clave of Object.keys(FIXTURES)) {
    const v = vista(clave);
    for (const t of [v.previaTexto, v.solucionTexto, v.alternativasTexto, nodosATexto(v.respuestaModelo)]) {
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

test('Completar huecos: la solución alternativa real del fixture sale aparte', () => {
  const v = vista('QT_7');
  assert.match(v.solucionTexto, /guarda \+ roba = «guarda-roba»/);
  assert.doesNotMatch(v.solucionTexto, /guarda-roba\./);
  // Cambian los 8 huecos: no hace falta aclarar que solo se listan los que cambian.
  assert.match(v.alternativasTexto, /^Solución alternativa 1\n• \[1\] «guarda-roba\.»\n• \[2\] «furgadents\.»/);
  assert.equal(v.correccion, 'No distingue mayúsculas ni acentos; ignora los espacios de más.');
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

test('Selecciona para descubrir: la solución marca solo las zonas que hay que pulsar', () => {
  // `value: [4, 3, 2]` de 10 zonas ("marca los números entre el 31 y el 35").
  const v = vista('QT_21');
  const [img] = imagenesDe(v.solucion);
  assert.deepEqual(img.marcas?.map((m) => m.etiqueta), ['5', '4', '3']);
  assert.equal(img.marcas?.[0].unidad, '%');
  assert.match(v.solucionTexto, /^Zonas que hay que pulsar: «3, 4, 5»/);
  assert.match(v.previaTexto, /Hay 10 zona\(s\) en la imagen; el alumno debe pulsar 3\./);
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

// ---------------------------------------------------------------------------
// Soluciones alternativas (`alt_responses`) y variantes por hueco (`grouped_responses`).

test('Test: una solución alternativa marca otra opción correcta', () => {
  const v = vista(conValidacion('QT_1', (val) => (val.alt_responses = [{ score: 1, value: ['1'] }])));
  assert.equal(v.solucionTexto, '✔ A lo que ya han hecho, lo que están haciendo y lo que harán.');
  assert.equal(v.alternativasTexto, 'Solución alternativa 1\n✔ A lo que están haciendo.');
});

test('Alternativas: se avisa y se descartan las vacías y las que repiten la principal', () => {
  const v = vista(
    conValidacion('QT_1', (val) => (val.alt_responses = [{ score: 1, value: [] }, { score: 1, value: ['3'] }, { score: 1, value: ['0'] }])),
  );
  assert.equal(v.alternativas.length, 1);
  // Se conserva el número de la alternativa en el editor (la tercera).
  assert.match(v.alternativasTexto, /^Solución alternativa 3\n✔ A lo que ya han hecho las protagonistas\.$/);
  assert.ok(v.avisos.includes('la solución alternativa 1 está vacía'));
  assert.ok(v.avisos.includes('la solución alternativa 2 es igual que la principal'));
});

test('Alternativas: la puntuación se indica si no es la de la principal', () => {
  const parcial = vista(conValidacion('QT_1', (val) => (val.alt_responses = [{ score: 0.5, value: ['1'] }])));
  assert.match(parcial.alternativasTexto, /^Solución alternativa 1 \(vale el 50 % de la puntuación\)\n/);
  const cero = vista(conValidacion('QT_1', (val) => (val.alt_responses = [{ score: 0, value: ['1'] }])));
  assert.match(cero.alternativasTexto, /^Solución alternativa 1 \(no puntúa\)\n/);
  assert.ok(cero.avisos.includes('la solución alternativa 1 no puntúa'));
});

test('Huecos: las variantes de un hueco van en la solución y las alternativas solo listan lo que cambia', () => {
  const v = vista(
    conValidacion('QT_10', (val) => {
      val.valid_response.grouped_responses[0] = ['Els', 'els'];
      val.alt_responses = [{ score: 1, value: ['els', 'de', 'pels', 'del', 'pel', ''], grouped_responses: [['Els'], [], [], [], [], []] }];
    }),
  );
  // La variante repetida ("els") no se duplica.
  assert.match(v.solucionTexto, /^• \[1\] «els \/ Els»$/m);
  assert.equal(v.variantes, 1);
  assert.equal(v.alternativasTexto, 'Solución alternativa 1, solo los huecos que cambian\n• [3] «pels»\n• [6] [sin respuesta]');
  assert.ok(v.avisos.includes('la solución alternativa 1 deja vacío el hueco 6'));
});

test('Ordenar: una alternativa es otro orden válido', () => {
  const v = vista(conValidacion('ordenarSilabas', (val) => (val.alt_responses = [{ score: 1, value: [0, 1, 2] }])));
  assert.equal(v.alternativasTexto, 'Solución alternativa 1\n1. co\n2. zón\n3. ra');
});

test('Respuesta abierta simple: otras respuestas aceptadas y cómo compara el texto', () => {
  const v = vista(conValidacion('QT_17', (val) => (val.alt_responses = [{ score: 1, value: 'Amazon River' }])));
  assert.equal(v.alternativasTexto, 'Solución alternativa 1\n«Amazon River»');
  assert.equal(v.correccion, 'Distingue mayúsculas y acentos; los espacios de más cuentan como error.');
});

test('Tablas (lista de selección, clasificar, emparejar, unir): la alternativa se pinta entera', () => {
  const matriz = vista(conValidacion('vfPlano', (val) => (val.alt_responses = [{ score: 1, value: [[0], [0], [1], [1], [1], [0]] }])));
  assert.match(matriz.alternativasTexto, /^La cel·la del senyor de Lames era a la part alta del castell\. \| ✔ \| $/m);

  const clasificar = vista(conValidacion('QT_13', (val) => (val.alt_responses = [{ score: 1, value: [[1, 2, 3, 6], [0, 4, 5, 7, 8, 9]] }])));
  assert.match(clasificar.alternativasTexto, /^Porten accent \| No porten accent$/m);
  assert.match(clasificar.alternativasTexto, /• semàfor \| • pintura/);

  const emparejar = vista(
    conValidacion('QT_14', (val) => (val.alt_responses = [{ score: 1, value: ['<p>100000</p>', '<p>360000</p>', '<p>250000</p>', '<p>570.000</p>'] }])),
  );
  assert.match(emparejar.alternativasTexto, /950000 - 50000 × 8 \+ 20000 \| «570\.000»/);

  const unir = vista(conValidacion('QT_16', (val) => (val.alt_responses = [{ score: 1, value: [[3, 0], [4], [5], [0], [1], [2]] }])));
  assert.match(unir.alternativasTexto, /^guix \| → \| «guix» \/ «a-be-lli-a»$/m);
});

test('Selecciona para descubrir: la alternativa marca su propio conjunto de zonas', () => {
  const v = vista(conValidacion('QT_21', (val) => (val.alt_responses = [{ score: 1, value: [5, 3, 2] }])));
  assert.match(v.alternativasTexto, /Zonas que hay que pulsar: «3, 4, 6»/);
  const [img] = imagenesDe(v.alternativas[0].nodos);
  assert.deepEqual(img.marcas?.map((m) => m.etiqueta), ['6', '4', '3']);
});

test('Solo los tipos en que el alumno escribe indican cómo se compara el texto', () => {
  assert.equal(vista('QT_10').correccion, 'Distingue acentos, pero no mayúsculas; ignora los espacios de más.');
  assert.equal(vista('QT_1').correccion, null);
});
