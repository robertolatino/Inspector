import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearLectorLineas } from '../lib/lectorLineas.ts';

function leer(trozos: string[]): string[] {
  const lineas: string[] = [];
  const lector = crearLectorLineas((l) => lineas.push(l));
  trozos.forEach((t) => lector.escribir(t));
  lector.terminar();
  return lineas;
}

test('una línea partida en varios trozos llega entera', () => {
  // El bug original: un JSON cortado por un chunk de red se perdía.
  assert.deepEqual(leer(['{"type":"suc', 'cess","data":', '[1,2]}\n']), ['{"type":"success","data":[1,2]}']);
});

test('varias líneas en un mismo trozo', () => {
  assert.deepEqual(leer(['a\nb\nc\n']), ['a', 'b', 'c']);
});

test('la última línea sin salto final también se emite', () => {
  assert.deepEqual(leer(['a\nb']), ['a', 'b']);
});

test('ignora las líneas vacías', () => {
  assert.deepEqual(leer(['\n\na\n\n', '\n']), ['a']);
});

test('una línea muy larga troceada en miles de partes', () => {
  const larga = 'x'.repeat(200_000);
  const trozos = larga.match(/.{1,64}/g) ?? [];
  assert.deepEqual(leer([...trozos, '\nfin\n']), [larga, 'fin']);
});
