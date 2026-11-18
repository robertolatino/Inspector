import assert from 'node:assert/strict';
import { test } from 'node:test';
import { colaTrasTanda, numeroDeTandas, siguienteTanda, sinProcesar } from '../lib/tandas.ts';

const codigos = (n: number) => Array.from({ length: n }, (_, i) => `C_${i + 1}`);

test('más de 50 códigos se reparten en varias tandas', () => {
  assert.equal(numeroDeTandas(50, 50), 1);
  assert.equal(numeroDeTandas(51, 50), 2);
  assert.equal(numeroDeTandas(120, 50), 3);
  assert.equal(numeroDeTandas(0, 50), 0);
});

test('cada tanda lleva como mucho el tamaño fijado, y en orden', () => {
  const cola = codigos(120);
  assert.deepEqual(siguienteTanda(cola, 50), cola.slice(0, 50));

  const tras1 = colaTrasTanda(cola, 50, []);
  assert.deepEqual(siguienteTanda(tras1, 50), cola.slice(50, 100));

  const tras2 = colaTrasTanda(tras1, 50, []);
  assert.deepEqual(tras2, cola.slice(100));
  assert.deepEqual(colaTrasTanda(tras2, 20, []), []);
});

test('lo que el servidor no llegó a empezar va al principio de la siguiente tanda', () => {
  const cola = codigos(60);
  const tanda = siguienteTanda(cola, 50);
  // El servidor procesó 45 y devolvió 5 por falta de tiempo.
  const siguiente = colaTrasTanda(cola, tanda.length, tanda.slice(45));
  assert.deepEqual(siguiente, [...cola.slice(45, 50), ...cola.slice(50)]);
  assert.equal(siguiente.length, 15);
});

test('si el lote se corta, quedan pendientes solo los no terminados', () => {
  const cola = ['A_1', 'b_2', 'C_3'];
  assert.deepEqual(sinProcesar(cola, new Set(['A_1', 'B_2'])), ['C_3']);
});
