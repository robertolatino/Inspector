/**
 * Partidor de líneas para el stream NDJSON.
 *
 * Una línea puede llegar troceada en muchos chunks de red: con los Word del
 * lote viajando en base64, una sola línea pesa varios MB. Partir el buffer
 * entero (`buffer.split('\n')`) en cada chunk sería cuadrático; aquí solo se
 * busca el salto de línea en lo que acaba de llegar.
 *
 * Función pura (sin React ni `fetch`) para poder testearla.
 */
export function crearLectorLineas(alLeerLinea: (linea: string) => void) {
  let pendientes: string[] = [];

  return {
    /** Añade un trozo de texto; emite las líneas que queden completas. */
    escribir(trozo: string): void {
      let desde = 0;
      for (let salto = trozo.indexOf('\n'); salto !== -1; salto = trozo.indexOf('\n', desde)) {
        pendientes.push(trozo.slice(desde, salto));
        const linea = pendientes.join('');
        pendientes = [];
        if (linea.trim()) alLeerLinea(linea);
        desde = salto + 1;
      }
      if (desde < trozo.length) pendientes.push(trozo.slice(desde));
    },
    /** Al cerrarse el stream puede quedar una última línea sin '\n'. */
    terminar(): void {
      const linea = pendientes.join('');
      pendientes = [];
      if (linea.trim()) alLeerLinea(linea);
    },
  };
}
