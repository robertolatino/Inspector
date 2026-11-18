/**
 * Reparto de un lote de códigos en tandas (una petición por tanda).
 *
 * El usuario no tiene límite de códigos: la interfaz los manda de
 * `tamano` en `tamano`. Si el servidor no llega a empezar alguno de una tanda
 * (se le acaba el tiempo de la petición), lo devuelve como pendiente y va al
 * principio de la siguiente. Funciones puras, con tests.
 */

/** Cuántas tandas hacen falta para `total` códigos. */
export function numeroDeTandas(total: number, tamano: number): number {
  return total > 0 ? Math.ceil(total / tamano) : 0;
}

/** La siguiente tanda a enviar. */
export function siguienteTanda(cola: readonly string[], tamano: number): string[] {
  return cola.slice(0, tamano);
}

/**
 * La cola después de una tanda: primero lo que el servidor devolvió sin
 * empezar, luego lo que aún no se había enviado.
 */
export function colaTrasTanda(cola: readonly string[], enviados: number, pendientes: readonly string[]): string[] {
  return [...pendientes, ...cola.slice(enviados)];
}

/** Lo que queda sin procesar si el lote se corta (error o cancelación). */
export function sinProcesar(cola: readonly string[], terminados: ReadonlySet<string>): string[] {
  return cola.filter((c) => !terminados.has(c.toLocaleUpperCase('es')));
}
