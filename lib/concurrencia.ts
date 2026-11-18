/**
 * `map` asíncrono con un máximo de tareas a la vez, conservando el orden de
 * entrada en el resultado aunque terminen desordenadas.
 */
export async function mapConLimite<T, R>(
  elementos: readonly T[],
  limite: number,
  fn: (elemento: T, indice: number) => Promise<R>,
  cancelado: () => boolean = () => false,
): Promise<R[]> {
  const resultados = new Array<R>(elementos.length);
  let siguiente = 0;

  const trabajador = async () => {
    for (;;) {
      const i = siguiente++;
      if (i >= elementos.length || cancelado()) return;
      resultados[i] = await fn(elementos[i], i);
    }
  };

  await Promise.all(Array.from({ length: Math.max(1, Math.min(limite, elementos.length)) }, trabajador));
  return resultados;
}
