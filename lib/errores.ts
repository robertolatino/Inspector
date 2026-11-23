/**
 * Qué errores se le pueden enseñar al usuario.
 *
 * Solo los `ErrorVisible` llevan un mensaje escrito para él. Cualquier otro
 * (de Node, Playwright, sharp, un fallo de programación...) puede incluir rutas
 * del servidor, URLs o detalles internos: al usuario le llega un mensaje
 * genérico y el detalle se queda en el registro del servidor.
 */
export class ErrorVisible extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorVisible';
  }
}

export const MENSAJE_ERROR_INTERNO = 'Error interno del servidor. El detalle ha quedado en el registro.';

export function mensajeParaUsuario(e: unknown): string {
  return e instanceof ErrorVisible ? e.message : MENSAJE_ERROR_INTERNO;
}
