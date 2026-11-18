import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  coincideConCodigo,
  compararCodigos,
  esIdentificadorInterno,
  leerCodigos,
  nombreArchivo,
} from '../lib/actividad/codigos.ts';

test('coincide por el nombre cuando la actividad no tiene ERP', () => {
  assert.equal(coincideConCodigo({ erp_id: null, name: '199390_LLENCAT_BAU_SA1_11_02' }, '199390_LLENCAT'), true);
});

test('coincide por el ERP cuando el nombre es un título', () => {
  // Caso real: ENTRE_L1_LET_CQU, donde el nombre es "Ordena las sílabas".
  assert.equal(coincideConCodigo({ erp_id: 'ENTRE_L1_LET_CQU_04', name: 'Ordena las sílabas' }, 'ENTRE_L1_LET_CQU'), true);
});

test('un ERP con guiones es un hueco, no un código', () => {
  assert.equal(coincideConCodigo({ erp_id: '-', name: 'X_01' }, '-'), false);
  assert.equal(coincideConCodigo({ erp_id: '--', name: 'X_01' }, 'X_'), true);
});

test('descarta actividades de otros libros', () => {
  // La búsqueda de la plataforma es por subcadena: trae cosas que no empiezan por el código.
  assert.equal(coincideConCodigo({ name: '197961_REL6_SA8_P98_05' }, '225252_MAT1_U06'), false);
  assert.equal(coincideConCodigo({ name: 'Lemonade' }, '225252_MAT1_U06'), false);
});

test('todas las que empiezan por el código, aunque sigan con más letras', () => {
  // Decisión del usuario: el código padre da TODAS las actividades coincidentes.
  assert.equal(coincideConCodigo({ name: '199390_LLENCAT6_BAU_SA3_51_02' }, '199390_LLENCAT'), true);
});

test('ignora mayúsculas y espacios sobrantes', () => {
  assert.equal(coincideConCodigo({ name: '  225252_mat1_u06_01  ' }, ' 225252_MAT1_U06 '), true);
});

test('un código vacío no coincide con nada', () => {
  assert.equal(coincideConCodigo({ name: 'X_01' }, '   '), false);
});

test('orden natural: 2 antes que 10', () => {
  const ordenados = ['AB_SA1_10', 'AB_SA1_2', 'AB_SA1_1'].sort(compararCodigos);
  assert.deepEqual(ordenados, ['AB_SA1_1', 'AB_SA1_2', 'AB_SA1_10']);
});

test('reconoce los identificadores internos que a veces van en el ERP', () => {
  assert.equal(esIdentificadorInterno('3c13c824-0ac0-4f47-baaa-fd8b24bb9a8a'), true);
  assert.equal(esIdentificadorInterno('ENTRE_M5_COM_SRM__035'), false);
});

test('lee códigos separados por líneas, comas, punto y coma o espacios', () => {
  const { validos, invalidos } = leerCodigos('199390_LLENCAT\nENTRE_L1_LET_CQU, 225252_MAT1;  X-1.2\t\n');
  assert.deepEqual(validos, ['199390_LLENCAT', 'ENTRE_L1_LET_CQU', '225252_MAT1', 'X-1.2']);
  assert.deepEqual(invalidos, []);
});

test('quita duplicados sin distinguir mayúsculas, conservando el primero', () => {
  assert.deepEqual(leerCodigos('abc_1\nABC_1\nabc_1').validos, ['abc_1']);
});

test('separa los códigos con caracteres no permitidos', () => {
  const { validos, invalidos } = leerCodigos('BUENO_1\nmalo/2\n<script>');
  assert.deepEqual(validos, ['BUENO_1']);
  assert.deepEqual(invalidos, ['malo/2', '<script>']);
});

test('el nombre de archivo es seguro en Windows', () => {
  assert.equal(nombreArchivo('199390_LLENCAT', 'docx'), '199390_LLENCAT.docx');
  assert.equal(nombreArchivo('a/b:c*d?', 'docx'), 'a_b_c_d_.docx');
  assert.equal(nombreArchivo('   ', 'zip'), 'actividades.zip');
});
