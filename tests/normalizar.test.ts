import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { normalizarActividad } from '../lib/actividad/normalizar.ts';
import type { ContenidoApi } from '../lib/actividad/tipos.ts';

/** Actividades reales del publisher (EPD), una por tipo más algunos casos límite. */
const FIXTURES: Record<string, ContenidoApi> = JSON.parse(
  readFileSync(new URL('./fixtures/actividades.json', import.meta.url), 'utf8'),
);

test('la forma plana (datos en la raíz) se reconoce', () => {
  const a = normalizarActividad(FIXTURES.vfPlano);
  assert.equal(a.pregunta?.type, 'choicematrix');
  assert.equal(a.tipo.qt, 'QT_6');
  assert.equal(a.tipo.etiqueta, 'Lista de selección');
});

test('la forma anidada (datos en `data`) se reconoce', () => {
  const a = normalizarActividad(FIXTURES.QT_16);
  assert.equal(a.pregunta?.type, 'linkinglines');
  assert.ok(Array.isArray(a.pregunta?.stimulus_list));
  assert.equal(a.tipo.etiqueta, 'Unir');
});

test('todas las actividades con contenido resuelven su tipo del catálogo', () => {
  for (const [clave, contenido] of Object.entries(FIXTURES)) {
    const a = normalizarActividad(contenido);
    if (!a.pregunta) continue;
    assert.ok(a.tipo.qt, `${clave}: sin QT`);
    assert.notEqual(a.tipo.etiqueta, 'Desconocido', clave);
  }
});

test('el QT de cada muestra coincide con el filtro con el que se obtuvo', () => {
  for (const [clave, contenido] of Object.entries(FIXTURES)) {
    if (/^QT_\d+$/.test(clave)) assert.equal(normalizarActividad(contenido).tipo.qt, clave);
  }
});

test('el código es el ERP y el nombre pasa a título cuando hay ERP', () => {
  const a = normalizarActividad(FIXTURES.QT_14);
  assert.equal(a.codigo, 'ENTRE_M5_COM_SRM__035');
  assert.equal(a.titulo, 'Cálculos con operaciones combinadas');
});

test('sin ERP, el código es el nombre y no hay título', () => {
  const a = normalizarActividad(FIXTURES.vfPlano);
  assert.equal(a.codigo, '199390_LLENCAT_BAU_SA1_11_02');
  assert.equal(a.titulo, null);
});

test('un ERP que es un identificador interno no se usa como código', () => {
  const a = normalizarActividad(FIXTURES.QT_9);
  assert.equal(a.codigo, '225463_MAT6_U01_32_03_3');
  assert.equal(a.titulo, null);
});

test('una actividad vacía se conserva con la pregunta a null', () => {
  const a = normalizarActividad(FIXTURES.vacia);
  assert.equal(a.pregunta, null);
  assert.ok(a.codigo);
});

test('el tipo se deduce del tipo interno si no hay editorType', () => {
  const a = normalizarActividad({ guid: 'g', name: 'X_1', data: JSON.stringify({ type: 'orderlist', list: [] }) });
  assert.equal(a.tipo.etiqueta, 'Ordenar');
});

test('un tipo desconocido no rompe: se muestra su clave', () => {
  const a = normalizarActividad({
    guid: 'g',
    name: 'X_1',
    data: JSON.stringify({ type: 'clock', editorType: 'other', editorSubtype: 'Nuevo' }),
  });
  assert.equal(a.tipo.qt, null);
  assert.equal(a.tipo.etiqueta, 'other.Nuevo');
});

test('los metadatos se leen de la API', () => {
  const m = normalizarActividad(FIXTURES.QT_14).metadatos;
  assert.deepEqual(m.etapas, ['Primaria']);
  assert.deepEqual(m.asignaturas, ['Matemáticas']);
  assert.deepEqual(m.idiomas, ['Castellano']);
  assert.equal(m.generadaConIA, true);
  assert.equal(m.evaluable, false);
});

test('un JSON corrupto se trata como actividad vacía', () => {
  const a = normalizarActividad({ guid: 'g', name: 'X_1', data: '{no es json' });
  assert.equal(a.pregunta, null);
});
