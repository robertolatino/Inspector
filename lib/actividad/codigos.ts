/**
 * Reglas sobre los códigos de actividad y de libro.
 *
 * Una actividad "pertenece" a un código padre si su código ERP **o** su nombre
 * empiezan por él (sin distinguir mayúsculas). Hacen falta los dos porque hay
 * libros donde el código va en el nombre (`199390_LLENCAT_BAU_SA1_11_02`, sin
 * ERP) y otros donde el nombre es un título ("Ordena las sílabas") y el código
 * va en el ERP (`ENTRE_L1_LET_CQU_04`).
 *
 * Funciones puras, sin dependencias: se testean sin red ni navegador.
 */

/** Un ERP vacío o con guiones ("-", "--") es un hueco, no un código. */
export function esCodigoVacio(valor: string | null | undefined): boolean {
  const limpio = (valor ?? '').trim();
  return limpio === '' || /^-+$/.test(limpio);
}

/**
 * Algunas actividades traen en el ERP un identificador interno
 * (`3c13c824-0ac0-4f47-baaa-fd8b24bb9a8a`) en lugar de un código: entonces el
 * código legible es el nombre.
 */
export function esIdentificadorInterno(valor: string | null | undefined): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test((valor ?? '').trim());
}

function normalizar(valor: string): string {
  return valor.trim().toLocaleUpperCase('es');
}

/** true si el ERP o el nombre empiezan por `codigoPadre`. */
export function coincideConCodigo(
  actividad: { erp_id?: string | null; name?: string | null },
  codigoPadre: string,
): boolean {
  const prefijo = normalizar(codigoPadre);
  if (!prefijo) return false;

  const candidatos = [actividad.erp_id, actividad.name].filter(
    (v): v is string => typeof v === 'string' && !esCodigoVacio(v),
  );
  return candidatos.some((c) => normalizar(c).startsWith(prefijo));
}

/** Orden natural: `_SA1_2` antes que `_SA1_10`. */
export function compararCodigos(a: string, b: string): number {
  return a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });
}

/** Caracteres admitidos en un código padre: letras, números, `_`, `-` y `.`. */
const PATRON_CODIGO = /^[\p{L}\p{N}_.-]+$/u;
const MAX_LONGITUD_CODIGO = 80;

/**
 * Lee la lista de códigos que el usuario pega en el lote: separados por
 * saltos de línea, comas, punto y coma, tabuladores o espacios (lo que sale al
 * copiar una columna de Excel). Quita duplicados sin distinguir mayúsculas,
 * conservando el orden y la grafía de la primera aparición.
 */
export function leerCodigos(texto: string): { validos: string[]; invalidos: string[] } {
  const vistos = new Set<string>();
  const validos: string[] = [];
  const invalidos: string[] = [];

  for (const trozo of texto.split(/[\s,;]+/)) {
    const codigo = trozo.trim();
    if (!codigo) continue;

    const clave = normalizar(codigo);
    if (vistos.has(clave)) continue;
    vistos.add(clave);

    if (codigo.length <= MAX_LONGITUD_CODIGO && PATRON_CODIGO.test(codigo)) validos.push(codigo);
    else invalidos.push(codigo);
  }

  return { validos, invalidos };
}

/** Nombre de archivo seguro a partir de un código (Windows es el más exigente). */
export function nombreArchivo(base: string, extension: string): string {
  const limpio = base.trim().replace(/[^\p{L}\p{N}_.-]+/gu, '_').replace(/^\.+/, '') || 'actividades';
  return `${limpio.slice(0, 100)}.${extension}`;
}
