import { urlApiDe, urlBaseDe } from '../../plataformas';
import type { PlataformaId } from '../../types';
import { claveDeError, CredencialesInvalidasError, ErrorApi, SesionActivaError } from '../errores';

/**
 * Login contra la API del publisher, igual que el formulario del backoffice.
 * Lo que se guarda en la sesión de Inspector es el token, no la contraseña.
 *
 * La plataforma solo admite **una sesión activa por cuenta**: si el usuario
 * tiene el backoffice abierto, el login falla con `ACTIVE_SESSION_EXISTS` y
 * hay que repetirlo con `force_login`, que cierra la otra sesión. La interfaz
 * pregunta antes de hacerlo (ver `SesionActivaError`).
 */

/** Roles con acceso al backoffice (admin, helpDesk, adminFixedLayout, publisher), copiados de la SPA. */
const ROLES_ADMITIDOS = ['R04', 'R05', 'R06', 'R07'];

const MENSAJES: Record<string, string> = {
  PASSWORD_INCORRECT: 'La contraseña introducida es incorrecta.',
  USER_NOT_FOUND: 'No existe ningún usuario con ese correo.',
};

export interface TokenPlataforma {
  token: string;
  /** Caducidad del token (ms desde epoch), si se pudo leer. */
  expira: number | null;
}

/** Lee `exp` del JWT sin verificarlo: solo para saber cuánto dura la sesión. */
export function caducidadDeToken(token: string): number | null {
  try {
    const carga = token.split('.')[1];
    if (!carga) return null;
    const json = JSON.parse(Buffer.from(carga, 'base64url').toString('utf8')) as { exp?: unknown };
    return typeof json.exp === 'number' ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

function cabeceras(plataforma: PlataformaId): Record<string, string> {
  const origen = urlBaseDe(plataforma);
  return { 'Content-Type': 'application/json', Accept: 'application/json', Origin: origen, Referer: `${origen}/` };
}

export async function iniciarSesion(
  plataforma: PlataformaId,
  email: string,
  contrasena: string,
  forzar = false,
): Promise<TokenPlataforma> {
  const cuerpo: Record<string, unknown> = {
    email,
    password: contrasena,
    source: 'backoffice',
    admitted_roles: ROLES_ADMITIDOS,
  };
  if (forzar) cuerpo.force_login = true;

  let respuesta: Response;
  try {
    respuesta = await fetch(new URL('login', urlApiDe(plataforma)), {
      method: 'POST',
      headers: cabeceras(plataforma),
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    });
  } catch (e) {
    console.error('[login] sin respuesta de la plataforma', e);
    throw new ErrorApi('No se pudo contactar con la plataforma. Inténtalo de nuevo en unos minutos.', 0);
  }

  const datos: unknown = await respuesta.json().catch(() => null);
  const token = (datos as { data?: { token?: unknown } } | null)?.data?.token;
  if (respuesta.ok && typeof token === 'string' && token) {
    return { token, expira: caducidadDeToken(token) };
  }

  const clave = claveDeError(datos);
  if (clave === 'ACTIVE_SESSION_EXISTS') throw new SesionActivaError();
  if (clave && MENSAJES[clave]) throw new CredencialesInvalidasError(MENSAJES[clave]);
  if (respuesta.status === 401 || respuesta.status === 404 || respuesta.status === 422) {
    throw new CredencialesInvalidasError();
  }
  if (respuesta.status === 403) {
    throw new CredencialesInvalidasError('Tu usuario no tiene acceso al backoffice de esta plataforma.');
  }
  throw new ErrorApi(
    `La plataforma no aceptó el inicio de sesión (${respuesta.status}${clave ? `, ${clave}` : ''}).`,
    respuesta.status,
    clave,
  );
}

/**
 * Cierra la sesión en la plataforma. Así, al salir de Inspector, el usuario
 * puede volver a entrar en el backoffice sin el aviso de "sesión activa".
 * Es best-effort: un fallo aquí no impide cerrar la sesión de Inspector.
 */
export async function cerrarSesionPlataforma(plataforma: PlataformaId, token: string): Promise<void> {
  try {
    await fetch(new URL('logout', urlApiDe(plataforma)), {
      method: 'POST',
      headers: { ...cabeceras(plataforma), Authorization: token },
      body: '{}',
      signal: AbortSignal.timeout(8_000),
      cache: 'no-store',
    });
  } catch {
    /* sin red o ya cerrada: da igual */
  }
}
