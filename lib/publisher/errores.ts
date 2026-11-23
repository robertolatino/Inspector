import { ErrorVisible } from '../errores';

/**
 * Errores de la conversación con el publisher que la interfaz trata de forma
 * distinta a un fallo genérico.
 */

/** La plataforma rechazó usuario/contraseña. */
export class CredencialesInvalidasError extends ErrorVisible {
  constructor(mensaje = 'Usuario o contraseña incorrectos.') {
    super(mensaje);
    this.name = 'CredencialesInvalidasError';
  }
}

/**
 * La cuenta ya tiene una sesión abierta (el backoffice solo permite una). Si
 * se fuerza el login, la otra sesión se cierra.
 */
export class SesionActivaError extends ErrorVisible {
  constructor() {
    super(
      'Ya tienes una sesión abierta en el backoffice con esta cuenta. Si continúas, esa sesión se cerrará.',
    );
    this.name = 'SesionActivaError';
  }
}

/** El token ya no vale (caducado, o revocado por un login en otro sitio). */
export class SesionCaducadaError extends ErrorVisible {
  constructor(mensaje = 'La sesión con la plataforma ha caducado. Vuelve a iniciar sesión.') {
    super(mensaje);
    this.name = 'SesionCaducadaError';
  }
}

/** Respuesta de error de la API que no encaja en los casos anteriores. */
export class ErrorApi extends ErrorVisible {
  readonly status: number;
  readonly clave: string | null;

  constructor(mensaje: string, status: number, clave: string | null = null) {
    super(mensaje);
    this.name = 'ErrorApi';
    this.status = status;
    this.clave = clave;
  }
}

/** Saca la clave de error de una respuesta de la API: `{ error: { errorKey } }` o variantes. */
export function claveDeError(cuerpo: unknown): string | null {
  if (!cuerpo || typeof cuerpo !== 'object') return null;
  const c = cuerpo as Record<string, unknown>;
  const error = c.error && typeof c.error === 'object' ? (c.error as Record<string, unknown>) : null;
  const clave = error?.errorKey ?? c.errorKey ?? (typeof c.error === 'string' ? c.error : null);
  return typeof clave === 'string' && clave ? clave : null;
}
