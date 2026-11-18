import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contarHuecos, htmlANodos, htmlATexto, htmlEnLinea, plantillaANodos } from '../lib/actividad/html.ts';
import type { EnLinea, Nodo } from '../lib/actividad/nodos.ts';
import { nodosATexto } from '../lib/actividad/texto.ts';

const texto = (html: string) => nodosATexto(htmlANodos(html));
const parrafos = (nodos: Nodo[]) => nodos.filter((n): n is Extract<Nodo, { tipo: 'parrafo' }> => n.tipo === 'parrafo');

test('un HTML vacío no genera nodos', () => {
  assert.deepEqual(htmlANodos(''), []);
  assert.deepEqual(htmlANodos('   '), []);
  assert.deepEqual(htmlANodos(null), []);
});

test('cada <p> es un párrafo independiente', () => {
  assert.equal(texto('<p>Primero</p><p>Segundo</p>'), 'Primero\nSegundo');
});

test('<br> es un salto dentro del mismo párrafo', () => {
  const nodos = htmlANodos('<p>Uno<br>Dos</p>');
  assert.equal(nodos.length, 1);
  assert.equal(nodosATexto(nodos), 'Uno\nDos');
});

test('los estilos se heredan al anidarse', () => {
  const [p] = parrafos(htmlANodos('<p>Normal <b>negrita <i>y cursiva</i></b></p>'));
  assert.deepEqual(
    p.contenido.map((e) => ('texto' in e ? [e.texto, !!e.negrita, !!e.cursiva] : null)),
    [
      ['Normal ', false, false],
      ['negrita ', true, false],
      ['y cursiva', true, true],
    ],
  );
});

test('la negrita también llega por el atributo style', () => {
  const [p] = parrafos(htmlANodos('<ul><li style="font-weight: bold;">pensar</li></ul>'));
  assert.equal((p.contenido[0] as { negrita?: boolean }).negrita, true);
});

test('cada <li> es un párrafo con viñeta, y las anidadas suben de nivel', () => {
  const nodos = parrafos(htmlANodos('<ul><li>Padre<ul><li>Hija</li></ul></li><li>Otra</li></ul>'));
  assert.deepEqual(
    nodos.map((n) => [nodosATexto([n]).replace(/^\s*• /, ''), n.vineta]),
    [
      ['Padre', 0],
      ['Hija', 1],
      ['Otra', 0],
    ],
  );
});

test('las listas numeradas llevan su número', () => {
  assert.equal(texto('<ol><li>Uno</li><li>Dos</li></ol>'), '1. Uno\n2. Dos');
});

test('un salto de línea del código fuente separa palabras en lugar de pegarlas', () => {
  assert.equal(texto('<p>una\ndos\npalabras</p>'), 'una dos palabras');
});

test('los párrafos que solo tienen espacios se descartan', () => {
  assert.equal(texto('<p> </p><p>&nbsp;</p><p>Contenido</p>'), 'Contenido');
});

test('decodifica las entidades HTML', () => {
  assert.equal(texto('<p>Hom&oacute;fonas &iquest;s&iacute;? &laquo;a&raquo;</p>'), 'Homófonas ¿sí? «a»');
});

test('conserva las imágenes con su URL y tamaño', () => {
  const [e] = htmlEnLinea('<p><img src="https://x.s3.amazonaws.com/a.png" width="120" alt="dibujo"></p>');
  assert.deepEqual(e, { imagen: { url: 'https://x.s3.amazonaws.com/a.png', alt: 'dibujo', ancho: 120, alto: null } });
});

test('audio y vídeo dejan un marcador visible', () => {
  assert.equal(texto('<p><audio src="https://a/b.mp3"></audio> Escucha</p>'), '[AUDIO] Escucha');
  assert.equal(texto('<p>Mira <iframe src="https://youtube.com/x"></iframe></p>'), 'Mira [VÍDEO]');
});

test('descarta scripts y estilos con su contenido', () => {
  assert.equal(texto('<p>Hola<script>alert(1)</script><style>p{}</style></p>'), 'Hola');
});

test('las tablas se conservan como tablas', () => {
  const [tabla] = htmlANodos('<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>');
  assert.equal(tabla.tipo, 'tabla');
  assert.equal(nodosATexto([tabla]), 'A | B\n1 | 2');
});

test('htmlATexto de una respuesta en HTML', () => {
  assert.equal(htmlATexto('<p>visit&agrave;rem</p>'), 'visitàrem');
  assert.equal(htmlATexto('texto plano'), 'texto plano');
  assert.equal(htmlATexto(null), '');
  assert.equal(htmlATexto(3), '3');
});

test('una plantilla sustituye cada hueco en orden', () => {
  const hueco = (i: number): EnLinea[] => [{ texto: `<${i + 1}>` }];
  const nodos = plantillaANodos('<p>guarda + roba = {{response}}&nbsp;</p><p>{{ response }}iment</p>', hueco);
  assert.equal(nodosATexto(nodos), 'guarda + roba = <1>\n<2>iment');
  assert.equal(contarHuecos('<p>{{response}} y {{response}}</p>'), 2);
});
